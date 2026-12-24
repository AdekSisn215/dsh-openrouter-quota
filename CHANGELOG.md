# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) where the DSH
`engines.dsh` prerelease range applies.

## [1.0.4] - 2026-12-25

### Fixed

- Support DeepSeek Harness 0.4.0-alpha.1 without an exact-version risk
  exemption: extend the declared compatible range to
  `^0.3.0-rc.1 || ^0.4.0-alpha.1`.
- Verified the existing host and client APIs on the actual 0.4.0-alpha.1 Web
  runtime: authorized quota snapshots, rejection of unauthenticated reads,
  official/custom OpenRouter and explicit relay routes, non-OpenRouter
  exclusion, cache, composer indicator, tooltip, and manual refresh.
  The isolated test used synthetic quota data and credentials with no model
  requests. Runtime JavaScript is unchanged.
- Updated the English, Russian and Chinese documentation and added a
  screenshot from the compatibility test.

## [1.0.3] - 2026-12-13

### Fixed

- Installation instructions in all three READMEs named a stale tarball
  (`dsh-openrouter-quota-1.0.0.tgz`); they now point at the latest release
  tarball on the Releases page (`dsh-openrouter-quota-<version>.tgz`), so
  the instructions cannot go stale again. Documentation only — no code
  changes. (Requirements were already `^0.3.0-rc.1` in the READMEs and
  `engines.dsh` since 1.0.1.)

## [1.0.2] - 2026-12-13

### Fixed

- The snapshot route (`/__dsh-openrouter-quota/snapshot`) now requires DSH
  access: the handler asks the connection service to admit every request
  (`connection.admit`) and answers with the rejection status (403 when the
  service is absent or throws) instead of serving quota data to any local
  web page that guessed the route. The traceable-proxy service handle is
  unwrapped via the `cordis.original` symbol, since property reads on the
  proxy throw outside an injected scope.

## [1.0.1] - 2026-12-13

### Fixed

- Compatibility with DeepSeek Harness 0.3.0-rc.1: `engines.dsh` widened from
  `^0.2.3-alpha.3` (which rejects 0.3.0 prereleases, so the bundle was
  skipped at startup) to `^0.3.0-rc.1`. The 0.2.3-alpha.3 → 0.3.0 upgrade
  guides touch none of this plugin's surfaces — the
  `conversation.input.right` slot, `webServer` prefix routes,
  `configEditor.configuration()`, `credentials.resolve()`, the `llm/stream`
  waterfall, and the client `modelDirectories` service are all unchanged
  and were verified live on the new runtime — so no code changes were
  needed.

## [1.0.0] - 2026-12-10

Initial public release.

### Added

- Composer indicator beside the model selector showing remaining free daily
  OpenRouter requests (`remaining / limit`) with a thin quota bar.
- Colour states: green (>25% left), yellow (10–25%), red (<10%), grey (no data).
- Hover/focus tooltip: daily limit, used, remaining, reset at 00:00 UTC,
  time until reset, and last-update time.
- Automatic OpenRouter route detection from the actual provider configuration
  (pi-ai `baseURL` on openrouter.ai, or the stock `openrouter` route), plus an
  explicit `routes` config for relay/proxy routes.
- Refresh on provider switch, after OpenRouter model calls, every 30 seconds
  while visible, and on click; host-side cache with in-flight deduplication.
- Stale-data handling: the last successful reading stays visible, dimmed and
  labelled, through temporary API failures; `— / —` before any data arrives.
- Localized bundle metadata and indicator UI in English, Russian, and Chinese.
- Documentation in English, Russian, and Chinese; host logic check in
  `test/host.test.mjs` (no network).
