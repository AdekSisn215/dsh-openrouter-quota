/**
 * dsh-openrouter-quota — Host half.
 *
 * Answers one question for the Client indicator: "does this provider route
 * point at OpenRouter, and how much of the free daily request quota is left?"
 * The numbers come from GET https://openrouter.ai/api/v1/key
 * (`data.free_model_daily_requests`), authenticated with the very API key the
 * route itself uses, resolved through the credentials service — the key is
 * never stored here, never logged and never sent to the page.
 *
 * A route counts as OpenRouter when its actual configuration says so:
 *  - this plugin's `routes` config names it explicitly (providerId -> env ref), or
 *  - the `@deepseek-ai/dsh-llm-pi-ai` provider row declares a `baseURL` on
 *    openrouter.ai, or
 *  - it is the stock `openrouter` row (pi-ai's built-in default endpoint).
 * Display names are never consulted.
 *
 * The Client reaches this half through a prefix route on the Web GUI's own
 * origin (`/__dsh-openrouter-quota`), so there is no second port and no CORS.
 */

const PREFIX = '/__dsh-openrouter-quota'
const KEY_URL = 'https://openrouter.ai/api/v1/key'
const PI_AI_PACKAGE = '@deepseek-ai/dsh-llm-pi-ai'
const CACHE_TTL_MS = 20_000
const FETCH_TIMEOUT_MS = 10_000

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

/**
 * DSH access check for the snapshot route: 0 when the connection service
 * admits the request, otherwise the rejection status (fail-closed 403 when
 * the service is absent or throws). `ctx.get('connection')` returns a
 * traceable proxy whose property reads throw outside an injected scope, so
 * the real service is unwrapped via the `cordis.original` symbol first.
 */
export function admitRequest(ctx, req) {
  try {
    const proxied = typeof ctx?.get === 'function' ? ctx.get('connection') : ctx?.connection
    const connection = proxied?.[Symbol.for('cordis.original')] ?? proxied
    if (!connection || typeof connection.admit !== 'function') return 403
    const admission = connection.admit({
      headers: req?.headers ?? {},
      method: req?.method,
      url: typeof req?.url === 'string' ? req.url : undefined,
      socket: req?.socket,
    })
    if (admission && admission.peer) return 0
    const rejection = admission?.rejection
    return rejection === 401 || rejection === 403 || rejection === 503 ? rejection : 403
  } catch {
    return 403
  }
}

/** @param {unknown} raw @returns {{ routes: Record<string, string> }} */
function normalizeConfig(raw) {
  const routes = {}
  if (isPlainObject(raw) && isPlainObject(raw.routes)) {
    for (const [provider, value] of Object.entries(raw.routes)) {
      const env = typeof value === 'string'
        ? value
        : isPlainObject(value) && typeof value.apiKeyEnv === 'string' ? value.apiKeyEnv : ''
      if (provider.trim() && env.trim()) routes[provider.trim()] = env.trim()
    }
  }
  return { routes }
}

/** Plugin package name of a Loader entry, tolerant of both entry shapes. */
function entryName(entry) {
  if (!entry) return ''
  if (typeof entry.name === 'string' && entry.name) return entry.name
  const fromOptions = entry.options && entry.options.name
  return typeof fromOptions === 'string' ? fromOptions : ''
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)

  /* ---------------------------------------------------------- route lookup */

  /** @type {Record<string, unknown> | null} */
  let providersCache = null

  function piAiProviders() {
    if (providersCache !== null) return providersCache
    let providers = {}
    try {
      const editor = typeof ctx.get === 'function' ? ctx.get('configEditor') : undefined
      const rows = editor && typeof editor.configuration === 'function' ? editor.configuration() : []
      const row = (Array.isArray(rows) ? rows : []).find((r) => entryName(r?.entry) === PI_AI_PACKAGE)
      if (row) {
        const explicit = isPlainObject(row.entry?.options?.config)
          ? row.entry.options.config
          : isPlainObject(row.override) ? row.override : {}
        const inherited = isPlainObject(row.inherited) ? row.inherited : {}
        // Effective providers: inherited layer under the explicit one, merged per route.
        providers = {
          ...(isPlainObject(inherited.providers) ? inherited.providers : {}),
          ...(isPlainObject(explicit.providers) ? explicit.providers : {}),
        }
      }
    } catch {
      providers = {}
    }
    providersCache = providers
    return providers
  }

  function invalidateProviders() {
    providersCache = null
  }

  /**
   * The OpenRouter credential ref behind one provider route, or null when the
   * route does not point at OpenRouter.
   * @param {string} providerId
   * @returns {string | null}
   */
  function resolveRoute(providerId) {
    const explicit = config.routes[providerId]
    if (explicit) return explicit
    const row = piAiProviders()[providerId]
    const profile = isPlainObject(row) ? row : {}
    const baseURL = typeof profile.baseURL === 'string' ? profile.baseURL.trim() : ''
    if (baseURL) {
      let host = ''
      try { host = new URL(baseURL).hostname.toLowerCase() } catch { host = '' }
      if (host !== 'openrouter.ai') return null
      return typeof profile.apiKeyEnv === 'string' && profile.apiKeyEnv.trim()
        ? profile.apiKeyEnv.trim()
        : providerId === 'openrouter' ? 'OPENROUTER_API_KEY' : null
    }
    // No explicit baseURL: only the stock pi-ai row defaults to OpenRouter.
    if (providerId === 'openrouter') {
      return typeof profile.apiKeyEnv === 'string' && profile.apiKeyEnv.trim()
        ? profile.apiKeyEnv.trim()
        : 'OPENROUTER_API_KEY'
    }
    return null
  }

  /** Current API key for one credential ref, via the credentials service (never cached). */
  async function resolveKey(ref) {
    try {
      const credentials = typeof ctx.get === 'function' ? ctx.get('credentials') : undefined
      if (credentials && typeof credentials.resolve === 'function') {
        const resolved = await credentials.resolve(ref)
        if (resolved && typeof resolved.value === 'string' && resolved.value) return resolved.value
      }
    } catch { /* fall through to the ambient environment */ }
    const fromEnv = process.env[ref]
    return typeof fromEnv === 'string' && fromEnv ? fromEnv : null
  }

  /* --------------------------------------------------------------- fetching */

  /**
   * One authenticated read of the free daily quota.
   * @returns {Promise<{ used: number, limit: number, remaining: number }>}
   * @throws {{ kind: string }} a sanitized failure kind — never carries the key.
   */
  async function fetchQuota(apiKey) {
    let response
    try {
      const signal = typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(FETCH_TIMEOUT_MS)
        : undefined
      response = await fetch(KEY_URL, {
        method: 'GET',
        headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
        signal,
      })
    } catch {
      throw { kind: 'network' }
    }
    if (response.status === 401 || response.status === 403) throw { kind: 'auth' }
    if (response.status === 429) throw { kind: 'http-429' }
    if (!response.ok) throw { kind: `http-${response.status}` }
    let body
    try { body = await response.json() } catch { throw { kind: 'bad-response' } }
    const free = isPlainObject(body) && isPlainObject(body.data) ? body.data.free_model_daily_requests : null
    const used = free?.used
    const limit = free?.limit
    const remaining = free?.remaining
    if (!Number.isFinite(used) || !Number.isFinite(limit) || !Number.isFinite(remaining)) {
      throw { kind: 'no-data' }
    }
    return { used, limit, remaining }
  }

  /* ------------------------------------------------------------ cache state */

  /**
   * Per-provider state. `good` is the last successful reading (kept through
   * later failures so the indicator can show it as stale instead of blank).
   * @type {Map<string, { good: object | null, inflight: Promise<object> | null }>}
   */
  const states = new Map()

  function stateOf(providerId) {
    let state = states.get(providerId)
    if (!state) {
      state = { good: null, inflight: null }
      states.set(providerId, state)
    }
    return state
  }

  function failureSnapshot(providerId, kind) {
    const state = stateOf(providerId)
    if (state.good) return { ...state.good, stale: true, error: kind }
    return {
      openrouter: true, provider: providerId,
      used: null, limit: null, remaining: null,
      fetchedAt: null, stale: false, error: kind,
    }
  }

  /**
   * @param {string} providerId
   * @param {{ force?: boolean }} [options]
   * @returns {Promise<object>} the client snapshot
   */
  async function snapshot(providerId, options = {}) {
    if (!providerId || !resolveRoute(providerId)) {
      return { openrouter: false, provider: providerId || null }
    }
    const state = stateOf(providerId)
    if (!options.force && state.good && Date.now() - state.good.fetchedAt < CACHE_TTL_MS) {
      return state.good
    }
    if (state.inflight) return state.inflight
    const run = (async () => {
      try {
        const ref = resolveRoute(providerId)
        if (!ref) return { openrouter: false, provider: providerId }
        const apiKey = await resolveKey(ref)
        if (!apiKey) return failureSnapshot(providerId, 'no-key')
        const quota = await fetchQuota(apiKey)
        const good = {
          openrouter: true, provider: providerId,
          used: quota.used, limit: quota.limit, remaining: quota.remaining,
          fetchedAt: Date.now(), stale: false, error: null,
        }
        state.good = good
        return good
      } catch (error) {
        const kind = isPlainObject(error) && typeof error.kind === 'string' ? error.kind : 'network'
        return failureSnapshot(providerId, kind)
      } finally {
        state.inflight = null
      }
    })()
    state.inflight = run
    return run
  }

  /* --------------------------------------------------------------- web route */

  const handler = (req, res) => {
    const admitted = admitRequest(ctx, req)
    if (admitted !== 0) {
      sendJson(res, admitted, { error: 'forbidden' })
      return
    }
    let url
    try { url = new URL(req.url ?? '/', 'http://quota.invalid') } catch {
      sendJson(res, 400, { error: 'bad url' })
      return
    }
    if (!url.pathname.endsWith('/snapshot')) {
      sendJson(res, 404, { error: 'unknown endpoint' })
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const provider = url.searchParams.get('provider') ?? ''
    const force = url.searchParams.get('refresh') === '1'
    void snapshot(provider, { force }).then((body) => {
      if (res.writableEnded) return
      sendJson(res, 200, body)
    }).catch(() => {
      if (!res.writableEnded) sendJson(res, 200, failureSnapshot(provider, 'network'))
    })
  }

  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (webCtx) => {
      const webServer = webCtx.webServer ?? (typeof webCtx.get === 'function' ? webCtx.get('webServer') : undefined)
      if (!webServer || typeof webServer.register !== 'function') return
      ctx.effect(() => webServer.register({ kind: 'prefix', path: PREFIX, handler }))
    })
  }

  /* ------------------------------------------------------- refresh triggers */

  // After a model call through an OpenRouter route the quota just moved:
  // refresh that route's cache (deduped) without touching the call itself.
  ctx.on('llm/stream', (options, next) => {
    const provider = typeof options?.provider === 'string' ? options.provider : ''
    const inner = next()
    return (async function* () {
      try {
        yield* inner
      } finally {
        if (provider && resolveRoute(provider)) {
          void snapshot(provider, { force: true }).catch(() => {})
        }
      }
    })()
  })

  ctx.on('settings/document-updated', invalidateProviders)
  ctx.on('app-boot/config-reload', invalidateProviders)
  ctx.on('llm/adapters-updated', invalidateProviders)
  ctx.on('credentials/reference-updated', () => states.clear())
}
