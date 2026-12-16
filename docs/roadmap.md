# Roadmap

## Milestone 0: Public Skeleton

Status: complete.

- Public-safe README and docs.
- Explicit privacy/security boundary.
- No extracted private code.

## Milestone 1: Schemas

Status: complete.

- Versioned snapshot, level, source freshness, and stream message schemas.
- Schema examples and validation tests.

## Milestone 2: Local Service

Status: public API foundation complete; launch scripts included; app wrapper planned.

- Cross-platform localhost service.
- Implemented `/docs`, `/openapi.yaml`, `/swagger.yaml`, `/health`, `/status`, `/plugins`, `/diagnostics`, `/snapshot`, `/levels`, `/stats`, `/stats/:symbol`, `/sierra/:symbol`, `/ddbands`, `/references`, `/tradingview`, `/tradingview/:symbol`, `/thinkorswim`, `/thinkorswim/:symbol`, `/stream`, and `/capture/api`.
- Safe loopback default with explicit Tailscale/private-network opt-in.
- Generic display parser normalizes object, compact row, and keyed map level shapes.
- Recaptures replace previous levels from the same scrubbed endpoint key while preserving other display endpoints.
- Source freshness is reported through dynamic `ageMs`, `connected`, and `stale` state with a 23-hour default stale window for daily Rocket Scooter levels.
- Public source endpoint summaries omit raw URLs and scrub identifier-like path segments.
- API responses report the local service version and use `Cache-Control: no-store`.
- `/status` and diagnostics expose scrubbed per-symbol summaries for plugin and extension readiness checks.
- Service CLI includes non-binding `--help` and `--version` smoke paths.
- Explicit `--config` JSON settings persist across restarts, with environment/programmatic overrides and loopback safeguards.
- Optional local stats history: changed values per symbol, per-field coverage so gaps stay gaps, and age and size limits, served at `/history/:symbol`, including the Resilience and Arb study series, which also stream live at `/series/:symbol/stream`.
- Next: native packaged app wrapper.

## Milestone 3: Browser Extension

Status: published on the Chrome Web Store (0.4.11); Firefox Desktop 140+ package built from the same source.

- Manifest V3 extension shell.
- Capture only allowlisted Rocket Scooter responses.
- Skip clearly non-text response content types before body reads.
- Show connection status, service version, post timing, capture counters, and last issue in a popup.
- Keep capture automatic on the extension's declared Rocket Scooter hosts without a redundant pause/resume control.
- Add popup `Send to TradingView` for all-symbol and selected-scope exports, plus `Copy payload instead` and scrubbed diagnostics.
- Make the `RSLEVELS|2` payload fillable through an opt-in, fail-closed TradingView settings helper and directly pasteable through the manual fallback.
- Add quick links to local API docs and the display-plugin manifest.
- Add options-page service reachability check for localhost and trusted private-network URLs.
- Guard TradingView copy while source data is waiting or stale.
- Generate the Thinkorswim study inside the extension from one selected chart, with no local service needed.
- Capture the RI/DD table's YL, DD bands, previous close, and Dyn-HP.
- Read the Resilience and Arb studies on open 1-minute ES and NQ charts for the local service's history and live stream, skipping and flagging any chart whose clock runs ahead.
- Package Firefox Desktop 140+ from the shared runtime.

## Milestone 4: Display Plugins

Status: public source artifacts complete; platform compile/install validation planned.

- Sierra Chart display study with local polling, kind-aware labels, and zone fills.
- NinjaTrader display indicator with local polling, kind-aware labels, and zone fills.
- Quantower display indicator with local polling, kind-aware labels, and zone fills.
- Bookmap display add-on with local polling and kind-aware value-line colors.
- TradingView Pine indicator with settings-field handoff or paste-based level input, kind toggles, color controls, line controls, zone fills, stats panel, label controls, and max-level display control.
- Direct platform adapters display DD/RI/Res/MRes/WRes/liquidity-map context from the platform's display feed: `/sierra/:symbol` for Sierra Chart and `/stats/:symbol?format=rows` for NinjaTrader, Quantower, and Bookmap.
- VARIS Zones consume the same RI context for VWAP band spacing: built into the TradingView indicator and the Sierra Chart RS Levels study, and as separate indicators for NinjaTrader, Quantower, and Bookmap.
- Public `plugins/manifest.json` inventory with static display-only validation.
- Public platform validation checklist for compile/install and live Rocket Scooter field checks.

## Milestone 5: Packaging

Status: in progress.

- Build source-style release directory.
- Add `RELEASE-MANIFEST.json` and `SHA256SUMS.txt`.
- Verify critical API, extension, TradingView, plugin, docs, and scan artifacts in `npm run package:check`.
- Build source zip archive and checksum sidecar.
- Build standalone Chrome/Chromium and Firefox browser-extension ZIP archives and checksum sidecars.
- Include cross-platform local service launch scripts.
- Run CI verification on Ubuntu, Windows, and macOS.
- Next: native packaged app wrapper.
- Test clean install on Windows, macOS, and Linux.
