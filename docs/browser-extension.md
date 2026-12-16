# Browser Extension

The RS Levels browser extension is the first-priority capture UX.

## What It Does

- Runs as a Manifest V3 extension on Chrome/Chromium and Firefox Desktop 140+. Firefox for Android is not currently supported or validated.
- Shares the same runtime source across browsers through a small `browser.*`/`chrome.*` API adapter while keeping separate manifests for Chrome's service worker and Firefox's background scripts.
- Loads capture code only on Rocket Scooter app host patterns: `rocket.place` and `rocketscooter.com`; TradingView receives a one-shot helper only after an explicit send and site-permission grant.
- Injects a page hook at `document_start` so fetch/XHR responses can be observed from the page context.
- Captures only response URLs that match the configured allowlist.
- Falls back to a frame-aware display-only page reader for the TradingView charts currently open in Rocket Scooter, including futures `Dyn MHP`/`Dyn HP`, other display data, and stock HP/MHP/liquidity-map data.
- Posts capture payloads to the local service at `/capture/api`.
- Provides an opt-in TradingView settings-field handoff, explicit TradingView payload copy, generated Thinkorswim study copy, scrubbed diagnostics, local API docs, and display-plugin manifest workflows.
- Provides a popup `Reconnect Tab` action for the active Rocket Scooter tab when the extension was loaded after the page was already open.
- Keeps scrubbed capture-hook counters for observed, ignored, skipped, and posted responses in nested technical details under `Tools & diagnostics`.
- Keeps local service and extension build identities under `Tools & diagnostics` for support without adding header clutter.

Rocket Scooter's automatic futures overnight levels pass through as `Dyn MHP` and `Dyn HP`. Legacy manual `OVNMHP`/`OVNHP` lines remain accepted. Yellow, red, and CAT lines are still manual pass-through data and must be visible in Rocket Scooter to be exported.

## What It Avoids

- No arbitrary page text scraping.
- No request auth data forwarding.
- No stored credentials.
- No strategy, broker, or trading/execution automation.
- No order-entry, cancel, flatten, account, position, or PnL capture.

## User Flow

1. Start the local service.
2. [Install RS Levels Capture from the Chrome Web Store](https://chromewebstore.google.com/detail/rs-levels-capture/jgfonimhhihgemjnejboonidkgplkiko), load `apps/browser-extension` unpacked for Chrome/Chromium development, or load the packaged Firefox ZIP temporarily from `about:debugging`.
3. Open Rocket Scooter.
4. Check the popup status.
5. Choose a symbol from `Chart`. Only open charts with supported data appear; use `All charts (N)` when more than one is available.
6. Open a TradingView chart with the RS Levels indicator added, click `Send to TradingView`, and grant the exact TradingView site permission on first use. Choose a target if several chart tabs are open. The selected tab is focused and the helper fills only the visible `RS Levels Payload` field; if settings are not open, open them within 45 seconds. Review the value and click `OK` yourself. Use `Copy payload instead` for the original paste workflow.
7. For Thinkorswim, click `Copy Thinkorswim study`, then replace the source of a custom study and save it. One study holds every captured chart, and each Thinkorswim chart shows only its own levels. The extension generates this source locally and does not require the local API.
8. Expand `Tools & diagnostics` to inspect plugins, open options or API docs, reconnect capture, or copy support diagnostics.
9. Use `Reconnect Tab` if the popup is waiting and the Rocket Scooter page was already open when the extension was loaded or reloaded.
10. Expand `Technical details` when troubleshooting local API, extension, or stale-source setup.
11. Use `Copy Diagnostics` for a scrubbed support bundle.

The popup distinguishes ready, waiting, offline, and stale states so an old capture is not presented as live data. When the local API is offline but the session snapshot can still be sent to TradingView, the popup says so explicitly instead of presenting that condition as a blocking failure.

Packaged releases include `dist/rs-levels-browser-extension-<extension-version>.zip` for Chrome/Chromium and `dist/rs-levels-browser-extension-firefox-<extension-version>.zip` for Firefox. Normal Chrome installs should use the published Chrome Web Store listing; unzip the Chrome artifact and use `Load unpacked` for development or manual Chromium installation. For a temporary Firefox install, select the Firefox ZIP from `about:debugging` or select its extracted `manifest.json`. The Firefox manifest declares `browsingActivity` and `websiteContent` so Firefox can show its built-in data consent prompt. Firefox removes temporary add-ons on restart, and permanent distribution requires Mozilla signing.

The `Tools & diagnostics` metadata shows the extension version. Packaged releases add the short git revision, for example `ext 0.4.11+abc1234`. Nested `Technical details` show the local service version and packaged service revision when the running service exposes one. `Copy Diagnostics` includes both build identities.

Nested `Technical details` include aggregate capture-hook counters and `Refresh status`, which manually re-reads the local API and extension state. Capture does not depend on this button.

Capture-hook counters are aggregate only:

- `Observed`: fetch/XHR responses seen by the page hook.
- `Ignored`: responses skipped because the URL did not match the allowlist.
- `Skipped`: allowlisted responses skipped because they are too large, empty, non-text, or unreadable.
- `Hook`: the most recent scrubbed hook reason, including `hook-installed`, `settings-synced`, `published`, or skip reasons.

These counters do not include ignored URLs, response bodies, request headers, cookies, or page text.

![RS Levels browser extension popup](images/rslevels-extension.png)

The popup screenshot shows the normal capture controls. Current builds label the selector `Chart`, summarize the supported open-chart count, and keep troubleshooting utilities collapsed by default.

## Settings

Default service URL:

```text
http://127.0.0.1:8765
```

Default endpoint allowlist:

```text
level
levels
line
lines
chart
charts
ddband
ddbands
dd-band
band
bands
zone
zones
pivot
pivots
reference
references
indicator
indicators
hpa
tview/settings
tview/indicators
liq-map
liquidity
dyn-hp
db/sp
db/nq
```

Users can change these in the options page. The allowlist is intentionally URL-substring based so users can adapt to harmless Rocket Scooter endpoint naming changes without code edits. Existing extension installs migrate older defaults to include these display-feed patterns. Version 0.4.5 adds first-class `Dyn MHP`/`Dyn HP` capture while retaining the legacy `OVNMHP`/`OVNHP` names.

Capture is not limited by the popup selection. The extension keeps the latest sanitized page-reader snapshot in extension-only `storage.session`, allowing both TradingView actions to work without the local API while the browser session remains open. It stores no raw capture body, and the snapshot is cleared by a browser restart or extension update. The selector is derived from payload-capable symbols in `tvWidget.chartsCount()/chart(i)`, not from Rocket Scooter's watchlist table. Futures contract symbols continue to normalize to public `ES` and `NQ` families. Stock charts use their ticker, so an open `NVDA` chart with HP, MHP, or map context produces an `NVDA` choice and payload section. A watchlist row alone does not create a choice.

When the page reader is active, it posts a synthetic `/page-reader/display` capture through the same local `/capture/api` endpoint. That fallback is intentionally display-only: it runs in Rocket Scooter child frames as well as the top page, reads TradingView chart shapes and study plots, emits level names/prices/kinds/colors, and includes `chartLines`, `referenceLines`, and `zoneRectangles` arrays. Futures keep their automatic `Dyn MHP`/`Dyn HP` study plots plus existing zone, legacy/manual-line, reference, and stat extraction. Detected stocks can add visible HP/MHP prices and a liquidity-map code from the matching scanner row. Scanner rows are consulted only for symbols already detected in the open chart grid, so the full watchlist is never turned into popup options. The reader does not read whole-page text or transmit browser credentials, request headers, cookies, account data, or order/execution state.

Once a minute the reader also posts a `/page-reader/series` capture: the `NQ100`/`SP500` `Resilience` and `Arb` study values from the matching 1-minute ES/NQ chart, as timestamped numbers only, for the service's stats history. It is read-only, skips daily charts and rows after the current time, and never changes the snapshot, the popup's post status, or the chart. A chart whose newest candle (a main-series row with a real trade: volume above zero where the feed gives it, and prices that are neither the last close carried forward nor an exact repeat of the last bar; never a study row, an overlay, or whitespace drawn ahead of the last candle) is more than 2 minutes after the current time has a broken clock: nothing from it is stored, and the popup's diagnostics say which chart, with a reload hint (`series-chart-clock`). The popup's `Technical details` also show each 1-minute ES/NQ chart's clock read under `Clocks` (layout index, active chart, where the time came from, how far ahead), and `Copy Diagnostics` includes the full `seriesClockCharts` read (columns and the last 5 export rows); it stays local. About once a second (a setting, at least 0.5 s) a fast path also posts the last two bars' changed values as `/page-reader/series-live`, for the service's live stream; it never reads a chart whose clock is off. See the browser extension README for details.

Because these levels are read from Rocket Scooter's visible chart state, changing a study or manual line requires a fresh capture before downstream indicators/studies/plugins can update. Thinkorswim also requires copying and replacing the generated study source after that fresh capture.

## Tailscale And Private Networks

For local-only use, keep the default service URL. For Tailscale or another trusted private network, start the local service with remote access explicitly enabled and then set the extension service URL to that private address.

When a non-default service URL is saved, the browser will ask for permission to reach that specific origin. The broad optional host permission exists only so the extension can support user-selected localhost, LAN, and Tailscale service URLs without granting those origins by default.

The extension does not discover or broadcast service locations.
