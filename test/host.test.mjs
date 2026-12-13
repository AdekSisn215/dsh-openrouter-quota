// Runnable check for the host half: route detection, quota parsing, dedupe.
// Run: node test/host.test.mjs   (any Node >= 20; no network needed)
import assert from 'node:assert'
import { apply, admitRequest } from '../index.js'

process.env.OPENROUTER_API_KEY = 'fake-key-stock'

let fetchCalls = 0
globalThis.fetch = async () => {
  fetchCalls++
  return {
    ok: true,
    status: 200,
    json: async () => ({ data: { free_model_daily_requests: { used: 153, limit: 1000, remaining: 847 } } }),
  }
}

const listeners = {}
let mount
const realConnection = {
  admit(request) {
    return request.headers && request.headers['x-test-allow'] ? { peer: {} } : { rejection: 403 }
  },
}
// Mirrors cordis's traceable proxy: property reads throw outside an injected
// scope; only the cordis.original symbol unwraps to the real service.
const connectionProxy = new Proxy(realConnection, {
  get(target, prop, receiver) {
    if (prop === Symbol.for('cordis.original')) return target
    if (prop === 'admit') throw new Error('cannot get property without inject')
    return Reflect.get(target, prop, receiver)
  },
})
const ctx = {
  get: (name) => {
    if (name === 'configEditor') {
      return {
        configuration: () => [{
          entry: {
            name: '@deepseek-ai/dsh-llm-pi-ai',
            options: {
              config: {
                providers: {
                  or: { baseURL: 'https://openrouter.ai/api/v1', apiKeyEnv: 'OR_API_KEY' },
                  other: { baseURL: 'https://example.com/v1', apiKeyEnv: 'X_API_KEY' },
                },
              },
            },
          },
          inherited: {},
          override: {},
        }],
      }
    }
    if (name === 'credentials') {
      return { resolve: async (ref) => (ref === 'OR_API_KEY' ? { value: 'fake-key-test', source: 'test' } : undefined) }
    }
    if (name === 'connection') return connectionProxy
    return undefined
  },
  inject: (_deps, cb) => cb({
    webServer: {
      register(route) {
        mount = route
        return () => {}
      },
    },
  }),
  effect: (fn) => fn(),
  on: (name, fn) => { listeners[name] = fn },
}

apply(ctx, {})

function requestRaw(query, headers = { 'x-test-allow': '1' }) {
  return new Promise((resolve, reject) => {
    const chunks = []
    const res = {
      writableEnded: false,
      status: undefined,
      writeHead(status) { this.status = status },
      end(chunk) { chunks.push(chunk); this.writableEnded = true },
    }
    mount.handler({ url: `/__dsh-openrouter-quota/snapshot?${query}`, method: 'GET', headers }, res)
    const deadline = Date.now() + 5000
    const poll = () => {
      if (res.writableEnded) resolve({ status: res.status, body: JSON.parse(chunks.join('')) })
      else if (Date.now() > deadline) reject(new Error('timeout'))
      else setTimeout(poll, 5)
    }
    poll()
  })
}

async function request(query) {
  return (await requestRaw(query)).body
}

// OpenRouter route by baseURL: real numbers from the stubbed /key answer.
const or = await request('provider=or')
assert.equal(or.openrouter, true)
assert.equal(or.remaining, 847)
assert.equal(or.used, 153)
assert.equal(or.limit, 1000)

// Non-OpenRouter route: hidden, and no upstream fetch spent on it.
const before = fetchCalls
const other = await request('provider=other')
assert.equal(other.openrouter, false)
assert.equal(fetchCalls, before)

// Stock `openrouter` row: detected, key from the ambient env fallback.
const stock = await request('provider=openrouter')
assert.equal(stock.openrouter, true)
assert.equal(stock.remaining, 847)

// Parallel reads of the same route share one upstream fetch.
const callsBefore = fetchCalls
const [a, b] = await Promise.all([request('provider=or&refresh=1'), request('provider=or&refresh=1')])
assert.equal(a.remaining, 847)
assert.equal(b.remaining, 847)
assert.equal(fetchCalls, callsBefore + 1)

// Route access check: the traceable-proxy unwrap admits authorized requests;
// everything else fails closed without spending an upstream fetch.
assert.equal(admitRequest(ctx, { headers: { 'x-test-allow': '1' } }), 0)
assert.equal(admitRequest(ctx, { headers: {} }), 403)
assert.equal(admitRequest({ get: () => undefined }, { headers: { 'x-test-allow': '1' } }), 403)
const callsBeforeDeny = fetchCalls
const denied = await requestRaw('provider=or&refresh=1', {})
assert.equal(denied.status, 403)
assert.equal(fetchCalls, callsBeforeDeny)

console.log('host.test.mjs OK')
