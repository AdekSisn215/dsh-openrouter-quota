# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) where the DSH
`engines.dsh` prerelease range applies.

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
