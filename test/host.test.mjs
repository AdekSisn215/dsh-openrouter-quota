// Runnable check for the host half: route detection, quota parsing, dedupe.
// Run: node test/host.test.mjs   (any Node >= 20; no network needed)
import assert from 'node:assert'
import { apply } from '../index.js'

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

function request(query) {
  return new Promise((resolve, reject) => {
    const chunks = []
    const res = {
      writableEnded: false,
      writeHead() {},
      end(chunk) { chunks.push(chunk); this.writableEnded = true },
    }
    mount.handler({ url: `/__dsh-openrouter-quota/snapshot?${query}`, method: 'GET' }, res)
    const deadline = Date.now() + 5000
    const poll = () => {
      if (res.writableEnded) resolve(JSON.parse(chunks.join('')))
      else if (Date.now() > deadline) reject(new Error('timeout'))
      else setTimeout(poll, 5)
    }
    poll()
  })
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

console.log('host.test.mjs OK')
