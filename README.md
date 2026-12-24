**English** | [Русский](README.ru.md) | [中文](README.zh-CN.md)

# OpenRouter Free Quota for DeepSeek Harness

![version](https://img.shields.io/badge/version-1.0.4-blue) ![license](https://img.shields.io/badge/license-MIT-green) ![DeepSeek Harness](https://img.shields.io/badge/DeepSeek%20Harness-0.3.x%20%7C%200.4.0--alpha.1-lightgrey)

A DSH plugin that shows the remaining free daily OpenRouter request quota in the message composer, immediately to the left of the model selector: `remaining / limit` with a thin progress bar underneath.

![Indicator beside the model selector](docs/screenshots/indicator.png)

Hover (or focus) the indicator for the full breakdown:

![Quota tooltip](docs/screenshots/tooltip.png)

_Rendered illustrations of the indicator and tooltip. Real captures from a live DeepSeek Harness session follow below._

## Real screenshots

Captured in a live DeepSeek Harness session (Russian UI):

![Indicator in the live composer](docs/screenshots/real-indicator.png)

![Live quota tooltip](docs/screenshots/real-tooltip.png)

## Features

- **Real quota, no guessing** — numbers come from `GET https://openrouter.ai/api/v1/key` (`data.free_model_daily_requests`: `used`, `limit`, `remaining`). No hard-coded limit, no own request counter, and the money limit (`limit_remaining`) is never used.
- **No key to re-enter** — the plugin resolves the same secret the provider route itself uses (`apiKeyEnv` from the route's configuration) through the DSH credentials service.
- **Shows only for OpenRouter** — visible whenever the selected model belongs to a provider route configured for OpenRouter (free or paid), on the start screen and in open chats. Switching to another provider hides it immediately.
- **Colour cues** — green while more than 25% remains, yellow between 10% and 25%, red below 10%, grey while data is unavailable (`— / —`).
- **Always fresh** — refreshed on provider switch, after model calls through OpenRouter routes, every 30 seconds while visible, and on click. Parallel reads are deduplicated by a shared host-side cache; polling never spends model-request quota.
- **Honest failures** — a temporary API outage keeps the last successful reading, dimmed and labelled as possibly outdated, instead of showing a fake zero.
- **Theme-native** — built from DSH theme tokens, so it follows light and dark themes and never grows the composer height.
- **Localized UI** — English, Russian, and Chinese (container locale `zh`).

## How it works

1. The client half renders into the composer's `conversation.input.right` slot — the seat rendered immediately before the model selector. It reads the session's current model selection from the standard projection/model directory and asks the host for that route's snapshot.
2. The host half decides whether the route points at OpenRouter by its actual configuration: a `baseURL` on `openrouter.ai` in the `@deepseek-ai/dsh-llm-pi-ai` provider config, the stock `openrouter` route, or an explicit entry in this plugin's `routes` config. Display names are never consulted.
3. The host resolves the route's `apiKeyEnv` credential, calls OpenRouter's `/key` endpoint with it, caches the result (20 s TTL, in-flight deduplication), and serves numbers only — the key never reaches the page, logs, or this repository.
4. After a streaming model call through an OpenRouter route, the host refreshes that route's cache in the background.

## Requirements and compatibility

- DeepSeek Harness `^0.3.0-rc.1 || ^0.4.0-alpha.1` (`engines.dsh`). The original 0.3.x support is retained; version 1.0.4 was verified on the actual DSH 0.4.0-alpha.1 Web host and client. An isolated fixture verified the quota indicator, tooltip and manual refresh, route detection, caching, and rejection of unauthenticated requests. No real API keys or model requests were used.

- An OpenRouter provider route configured in DSH (via `@deepseek-ai/dsh-llm-pi-ai` or the stock `openrouter` route) with a working API key.
- No runtime dependencies: the plugin is plain JavaScript using host-provided services only.

DSH 0.4.0-alpha.1 compatibility check (fixture quota, not live account data):

![DSH 0.4.0-alpha.1 compatibility](docs/screenshots/compat-0.4.0-alpha.1.png)

## Installation

1. Clone this repository (or download and unpack the latest release tarball `dsh-openrouter-quota-<version>.tgz` from the Releases page).
2. In DeepSeek Harness, open **Plugins → Add plugin** and choose the cloned/unpacked folder.
3. Make sure the `openrouter-quota` row is enabled, then select an OpenRouter model — the indicator appears beside the model selector.

Alternatively, with the plugin manager tool/agent:

```text
install_bundle target=<path-to-this-folder>
```

To remove the plugin later, disable or remove the `dsh-openrouter-quota` bundle in **Plugins**. Nothing in the DSH core is modified by this plugin.

## Configuration: non-standard routes

Routes are auto-detected when their configured `baseURL` is on `openrouter.ai`. Routes that reach OpenRouter through a local relay/proxy (so their `baseURL` is loopback) are not auto-detected; declare them explicitly in the plugin row config, mapping the provider route id to its credential env var name:

```yaml
- id: openrouter-quota
  name: dsh-openrouter-quota
  config:
    routes:
      my-openrouter-route: OR_API_KEY
```

The value is the *name* of the credential reference the route already uses — never paste an actual API key into plugin configuration.

## Known limitations

- Auto-detection covers `@deepseek-ai/dsh-llm-pi-ai` provider routes. Routes owned by other adapter plugins need an explicit `routes` entry.
- The reset countdown assumes the daily free-tier reset at 00:00 UTC (as documented by OpenRouter). If OpenRouter returns no `free_model_daily_requests` for a key (for example, a key without free-tier allowance), the indicator shows `— / —` and the tooltip explains why.
- The tooltip is positioned above the indicator and clamped to the viewport; in very narrow windows it stays fully on screen but may detach from the indicator.
- The indicator binds to the composer's `conversation.input.right` slot and the model-selection directory. If a future DSH version renames those extension points, the indicator simply never appears (the rest of the composer is unaffected).

## Privacy and security

- The API key is resolved on the host through the DSH credentials service, kept in memory only for the request, and never written to disk, logs, snapshots, or this repository.
- The host endpoint (`GET /__dsh-openrouter-quota/snapshot`) is read-only and returns quota numbers only.
- The plugin makes no requests anywhere except `openrouter.ai` (and only with the route's own key).

## Development

Repository layout:

- `index.js` — host half: route detection, `/key` polling, deduped cache, snapshot endpoint.
- `client.js` — web indicator (composer slot, tooltip, 30 s polling).
- `cordis.patch.yml`, `package.json` — bundle manifest (`engines.dsh`).
- `locale/*.json`, `docs/`, `icon.svg` — Plugin Manager metadata and detail page.
- `test/host.test.mjs` — host logic check on stubs (no network): `node test/host.test.mjs` (Node ≥ 20).

## License

[MIT](LICENSE). The code is original work with no bundled third-party code; at runtime it uses only services the DeepSeek Harness host itself provides.

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
