# API

Default base URL:

```text
http://127.0.0.1:8765
```

The local service is read-mostly. The only write endpoint is browser-capture ingest.

The browser extension can send either captured Rocket Scooter API responses or its display-only page-reader fallback to `POST /capture/api`. Page-reader captures use the scrubbed endpoint key `/page-reader/display` and contain only display levels read from visible futures chart objects.

HTTP responses include `Cache-Control: no-store` so browser tools, dashboards, and chart plugins should always receive the latest local snapshot instead of a cached level export.

A machine-readable OpenAPI 3.1 spec is checked in at [openapi.yaml](openapi.yaml) and served by the running API at `http://127.0.0.1:8765/openapi.yaml`. A lightweight local docs page is available at `http://127.0.0.1:8765/docs`.

## Endpoints

```text
GET  /
GET  /docs
GET  /openapi.yaml
GET  /swagger.yaml
GET  /diagnostics
GET  /health
GET  /status
GET  /plugins
GET  /snapshot
GET  /levels
GET  /levels/:symbol
GET  /levels/:symbol?format=rows
GET  /levels/:symbol/rows
GET  /stats
GET  /stats/:symbol
GET  /stats/:symbol?format=rows
GET  /stats/:symbol/rows
GET  /history/:symbol
GET  /series/:symbol/stream
GET  /sierra/:symbol
GET  /ddbands
GET  /zones
GET  /references
GET  /tradingview
GET  /tradingview/:symbol
GET  /thinkorswim
GET  /thinkorswim/:symbol
GET  /stream
POST /capture/api
```

WebSockets are not implemented. Both streams (`GET /stream`, `GET /series/:symbol/stream`) are Server-Sent Events: easy for browsers, dashboards, and local tools, and plain HTTP under the same CORS and host rules as every other endpoint.

## GET /

Returns service metadata and endpoint hints.

```json
{
  "ok": true,
  "name": "RS Levels local service",
  "version": "0.0.0",
  "build": {
    "revision": "",
    "generatedAt": "",
    "source": "source"
  },
  "endpoints": ["/docs", "/openapi.yaml", "/diagnostics", "/health", "/status", "/plugins", "/snapshot", "/levels", "/stats", "/stats/:symbol", "/sierra/:symbol", "/zones", "/tradingview", "/tradingview/:symbol", "/thinkorswim", "/thinkorswim/:symbol", "/stream"],
  "network": {}
}
```

## GET /docs

Returns a lightweight local HTML page with links to the OpenAPI spec and common read endpoints.

## GET /openapi.yaml

Returns the OpenAPI 3.1 YAML spec. Use this URL with Swagger UI, Redoc, Postman, Insomnia, or other OpenAPI-compatible tools.

`/swagger.yaml` is an alias for tools that look for Swagger-named specs.

## GET /diagnostics

Returns a scrubbed setup and support bundle for local API and browser-extension troubleshooting. It includes network posture, source state, symbol count, level count, setup checks, and hints.

Public source endpoint summaries intentionally omit raw captured URLs. Endpoint diagnostics include the normalized endpoint key, status, parser name, timestamp, and parse result only.

`source.ageMs` is calculated when diagnostics are requested. It measures how long it has been since the local service accepted the latest capture. Once it exceeds the local service stale threshold, `source.state` becomes `stale` and `source.connected` becomes `false`. The default threshold is 23 hours because Rocket Scooter levels are expected to remain stable after the daily post-open update window.

```json
{
  "ok": true,
  "service": "rs-levels",
  "version": "0.0.0",
  "build": {
    "revision": "",
    "generatedAt": "",
    "source": "source"
  },
  "docs": {
    "local": "/docs",
    "openApi": "/openapi.yaml",
    "swagger": "/swagger.yaml"
  },
  "source": {
    "state": "waiting",
    "connected": false,
    "lastCaptureAt": "",
    "ageMs": null,
    "endpointCount": 0,
    "endpoints": []
  },
  "symbols": [],
  "levelCount": 0,
  "checks": [
    { "id": "service", "label": "Local API", "status": "ok", "detail": "HTTP API is responding." }
  ],
  "hints": []
}
```

## GET /health

Health includes network posture, source state, symbol count, and level count. Source freshness is computed on each read, so `ageMs`, `state`, and `connected` reflect current service-side freshness instead of the ingest-time snapshot only.

Service settings can be saved in an explicitly selected `--config` JSON file; see the [configuration reference](../apps/local-service/README.md#configuration). `/health` reports the effective network posture and warnings after defaults, saved settings, environment variables, and programmatic overrides are resolved. It does not expose the configuration file path or contents. Changes require a restart; there is no settings-write API or live reload.

```json
{
  "ok": true,
  "service": "rs-levels",
  "version": "0.0.0",
  "build": {
    "revision": "",
    "generatedAt": "",
    "source": "source"
  },
  "schemaVersion": "0.1.0",
  "generatedAt": "2026-06-19T14:30:00.000Z",
  "network": {
    "host": "127.0.0.1",
    "requestedHost": "127.0.0.1",
    "port": 8765,
    "remoteAccess": false,
    "corsOrigins": [
      "http://127.0.0.1",
      "http://127.0.0.1:*",
      "http://localhost",
      "http://localhost:*",
      "http://[::1]:*",
      "null",
      "chrome-extension://*",
      "moz-extension://*"
    ],
    "warnings": []
  },
  "source": {
    "state": "waiting",
    "connected": false,
    "lastCaptureAt": "",
    "ageMs": null,
    "warnings": []
  },
  "symbolCount": 0,
  "levelCount": 0
}
```

## GET /status

Returns a compact status payload for UI badges and plugin diagnostics. Display plugins should use `source.state`, `source.connected`, and `source.ageMs` to avoid making stale captures look live.

```json
{
  "ok": true,
  "version": "0.0.0",
  "build": {
    "revision": "",
    "generatedAt": "",
    "source": "source"
  },
  "network": {},
  "source": {},
  "symbolCount": 1,
  "levelCount": 6,
  "symbols": ["ES"],
  "symbolSummaries": [
    {
      "symbol": "ES",
      "displaySymbol": "ES",
      "levelCount": 6,
      "stats": {
        "dd": 0.66,
        "riskInterval": 68.75,
        "resilience": 73.82,
        "weeklyResilience": -29.29,
        "monthlyResilience": 49.87,
        "mapCode": "BLD"
      },
      "capturedAt": "2026-06-19T14:29:59.500Z",
      "warnings": []
    }
  ]
}
```

`symbolSummaries` is scrubbed and safe for display plugins. User-facing status uses `ES` and `NQ` labels to avoid exposing the internal micro-contract storage aliases. It lets UI clients verify that a selected symbol has captured levels before requesting `/levels/:symbol` or `/tradingview/:symbol`.

`build.source` is `source` for local source checkouts and `package` for generated release packages. Packaged builds include a short git `build.revision`.

## GET /plugins

Returns the public display-plugin manifest from `plugins/manifest.json` with a response timestamp. The manifest lists included adapter entry files, README paths, platform names, integration modes, and read-only local API endpoints.

```json
{
  "schemaVersion": "0.1.0",
  "generatedAt": "2026-06-19T14:30:00.000Z",
  "plugins": []
}
```

## GET /snapshot

Returns the full versioned snapshot. See [schema reference](schema-reference.md).

## GET /levels

Returns all known levels as a flat array.

```json
{
  "levels": []
}
```

## GET /levels/:symbol

Returns one user-facing symbol snapshot. Aliases resolve through the public schema package, so `ES`, `MES`, and CQG `F.US.EP...` contracts share the ES family, while `NQ`, `MNQ`, and CQG `F.US.ENQ...` contracts share the NQ family. JSON responses and TradingView payloads present those families as `ES` and `NQ`; full internal snapshots may still use canonical `MES` and `MNQ` storage keys.

Unknown symbols return `404`:

```json
{
  "ok": false,
  "error": "symbol not found"
}
```

## GET /levels/:symbol?format=rows

Returns a simple generic display row text feed:

```text
OVNHP,7537.00,41,98,255,hp
DD Upper,7579.75,41,182,246,dd-band
```

Columns are `name,price,red,green,blue,kind`. Display clients should read `kind` to distinguish `zone-bull`, `zone-bear`, `yellow-line`, `red-line`, `cat`, and other display categories for fills and settings. Missing symbols return a blank-line text body with status `200` so chart studies can poll safely before capture begins.

`GET /levels/:symbol/rows` returns the same body without a query string for clients that prefer compact text parsing. The included Sierra Chart study uses `GET /sierra/:symbol`, which combines state, levels, and stats in one plain-text response.

## GET /stats

Returns display context stats for every symbol with captured stats:

```json
{
  "symbols": [
    {
      "symbol": "ES",
      "displaySymbol": "ES",
      "capturedAt": "2026-06-19T14:29:59.500Z",
      "stats": {
        "dd": 0.66,
        "riskInterval": 68.75,
        "yellowLineDistance": 545,
        "ddBandUpper": 7643.5,
        "ddBandLower": 7506,
        "prevSessionClose": 7574.75,
        "dynHp": null,
        "resilience": 73.82,
        "weeklyResilience": -29.29,
        "monthlyResilience": 49.87,
        "mapCode": "BLD"
      }
    }
  ]
}
```

Stats are display-only Rocket Scooter context. `mapCode` is the liquidity-map code as exposed by Rocket Scooter, for example `BLD`.
`riskInterval` is the Rocket Scooter RI value for the ES/NQ futures family and is used by VARIS-style display indicators. When explicit `RI` has not been captured yet but the API has both DD band prices for a symbol, display stats may include a derived RI equal to half the outer DD-band distance.

The page's RI/DD table (columns Contract, Month, Ticker, Product Name, Prev Session Close, RI, YL, DD-Band-U, DD-Band-L, Dyn-HP) gives the rest of each family's row, read under the table's header row only (a cell showing "-" is absent, `null` here). They are stats like RI, on `/stats` and `/stats/:symbol` and in the stats history, keyed by the same family (`MES` and `ES` share them, `MNQ` and `NQ`):

| Field | Column | Meaning |
|---|---|---|
| `yellowLineDistance` | YL | The yellow line's distance, in points. |
| `ddBandUpper` | DD-Band-U | The upper DD band's price. |
| `ddBandLower` | DD-Band-L | The lower DD band's price. |
| `prevSessionClose` | Prev Session Close | The previous session's close. |
| `dynHp` | Dyn-HP | The table's dynamic HP, when it shows one. |

They are display context only. Of them, only `yellowLineDistance` is in `/stats/:symbol?format=rows`, `/sierra/:symbol` and the TradingView payload, as a `YL` stat row (`YL,568.5` in rows, `YL,568.5,stat` in the payload). The others stay out of those feeds. As with RI, a value stays until a capture brings a new one: a cell that later shows "-" leaves the last value in place, and the history's freshness (`/status`) says how old it is.

## GET /stats/:symbol?format=rows

Returns simple display-context rows for direct plugins:

```text
DD,0.66
RI,68.75
YL,568.5
Res,73.82
MRes,49.87
WRes,-29.29
Map,BLD
```

Aliases resolve the same way as `/levels/:symbol`. Missing stats return a blank-line text body with status `200` for row format so direct clients can observe a completed empty response.

`GET /stats/:symbol/rows` returns the same body without a query string for clients that prefer compact text parsing.

## GET /history/:symbol

Stats over time for one symbol, from a local file. Read-only. It is off until a data directory is chosen (see the [configuration reference](../apps/local-service/README.md#configuration)); while off, the answer has `"enabled": false` and nothing is written to disk.

Query parameters, all optional:

- `from`, `to`: ISO 8601 dates, or times with `Z` or an offset (`2026-11-09T14:30:00Z`), from 1970 through 9999-12-29. Defaults: the last 24 hours, ending now. A bad time, or `from` after `to`, returns `400`. If the history files can't be read, the answer is `503` with an error code, never a path.
- `fields`: comma-separated field names. Default: every known stats field, plus the study series fields stored for that symbol (such as `res.hg`, about one point a minute each).

```json
{
  "ok": true,
  "enabled": true,
  "symbol": "NQ",
  "from": "2026-06-20T14:00:00.000Z",
  "to": "2026-06-20T15:00:00.000Z",
  "fields": ["resilience", "somethingElse"],
  "absentFields": ["somethingElse"],
  "gapMs": 300000,
  "segments": {
    "resilience": [{ "from": "2026-06-20T14:00:00.000Z", "to": "2026-06-20T14:40:00.000Z" }],
    "somethingElse": []
  },
  "opening": {
    "resilience": { "t": "2026-06-20T13:55:00.000Z", "value": 1.5 }
  },
  "points": [
    { "t": "2026-06-20T14:10:00.000Z", "values": { "resilience": 1.75 } }
  ],
  "truncated": false,
  "nextFrom": null
}
```

How to read it, per field:

- `segments` are the spans the field was being reported. **Outside them nothing is known: that is a gap, and nothing is interpolated across it.** Two reports more than `gapMs` apart are a gap.
- `points` are the times a value was stored: changes, the first value after a gap, and each point of a backfilled series batch. A value holds from its point until the field's next point or the end of its segment, and no further.
- `opening` is the value already in force at `from`, present only when a segment reaches `from`.
- A field with no segment and no opening value is listed in `absentFields`. That includes a name this version has never heard of: an unknown field reads as absent, not as an error or a zero.
- At most 20000 points are returned. If there were more, `truncated` is `true`; continue with `from` set to `nextFrom`.

Stats are stored by field name in `<dataDir>/history/stats-YYYY-MM-DD.jsonl`, one UTC day per file, with no capture bodies, URLs, or levels. Days older than `historyRetentionDays` are deleted, and over `historyMaxBytes` the oldest days go first. If today's file alone reaches the limit, new values are dropped and counted in `/status`, which shows as a gap. The list of fields is `STATS_FIELDS` in `packages/schemas`.

`/status` reports `history`. A symbol's `fresh` means any of its fields was reported in the last `gapMs`; `freshFields` names which. `droppedWrites` and `lastError` say whether reports are reaching the disk. The keys: `enabled`, `retentionDays`, `maxBytes`, `bytes`, `gapMs`, `oldestDay`, `lastWriteAt`, `droppedWrites`, `skippedLines`, `lastError` (a code, never a path), and per symbol `lastSampleAt`, `lastChangeAt`, `ageMs`, `fresh`, and `freshFields`.

## GET /sierra/:symbol

Returns a Sierra Chart compatibility feed that combines source state, display levels, and display stats in one plain-text response:

```text
STATE,capturing
OVNHP,7537.00,41,98,255,hp
DD,0.66
RI,68.75
YL,568.5
Res,73.82
MRes,49.87
WRes,-29.29
Map,BLD
```

The first row is always `STATE,<state>` so ACSIL studies can observe a completed response before levels are available. Level rows use `name,price,red,green,blue,kind`. Stats rows use `name,value`. Aliases resolve the same way as `/levels/:symbol`.

## GET /tradingview

Returns the all-symbol futures `RSLEVELS|2` paste payload for the included TradingView Pine indicator. These local endpoints remain ES/NQ-only fallbacks for the extension. The popup's primary page-reader path can additionally build stock sections directly from supported Rocket Scooter charts that are open in the browser; those stock sections are not exposed by this local API. CQG current-contract symbols are normalized by root and contract suffix pattern, so rollover from `F.US.EPU26` to later `F.US.EP...` contracts and from `F.US.ENQU26` to later `F.US.ENQ...` contracts keeps exporting the same ES/NQ families.

```text
RSLEVELS|2|2026-08-19T23:00:00.000Z|ES|2026-08-19T22:59:59.500Z|Dyn MHP,7715.75,mhp;Dyn HP,7707.5,hp;Bull Zone Top 1,7782.07,zone-bull;RI,68.75,stat;YL,568.5,stat|NQ|2026-08-19T22:59:59.500Z|Dyn MHP,29588.25,mhp;Dyn HP,29547,hp;RI,266.25,stat;YL,2109,stat
```

The local API includes every finite-price level in each section unless a caller explicitly requests a smaller set. Automatic Rocket Scooter overnight levels retain the names `Dyn MHP` and `Dyn HP`; legacy `OVNMHP` and `OVNHP` rows remain accepted. The static `HP` and `MHP` (Rocket Scooter computes them from the index ETFs, as the page header shows, and draws them on the futures charts) come from the page reader's reading of the futures chart, at the price the chart plots them: rows named `HP` and `MHP`, kinds `hp` and `mhp`, next to `Dyn HP` and `Dyn MHP`. Only a chart line or study plot on an ES or NQ family futures chart counts (its `metadata` says which: `reader`, `shape-line` or `study-plot`, and `rawSymbol`, such as `F.US.EPZ26`); scanner rows and index or ETF charts (`SP500`, `NQ100`, `SPY`) never do, since their HP is the ETF's. The service never converts an ETF value. A bare `HP` or `MHP` from anything else (a quote's field) is never a level. If the chart draws more than one line named HP (another session's map, a hand-drawn line), each distinct price is its own `HP` row. TradingView zone boundaries are exported with friendly `Bull Zone Top`, `Bull Zone Bottom`, `Bear Zone Top`, and `Bear Zone Bottom` names plus optional occurrence numbers so repeated zone pairs do not collapse before Pine fills them. Pine labels only the bottom bull boundary as `Bull Zone` and the top bear boundary as `Bear Zone`; the opposite boundaries remain unlabeled. Compact `BZT`/`BZB` and `BrZT`/`BrZB` names remain accepted for older pasted payloads and platform adapter feeds. When the browser extension captures Rocket Scooter zone rectangle geometry, exact rectangle top/bottom prices are preferred over DD-bounded reconstruction; generic `Bull Zone` or `Bear Zone` label rows are consumed once matched to a rectangle. DD-bounded reconstruction remains a compatibility fallback for older captures that expose a generic zone label but no rectangle geometry. User-added Rocket Scooter yellow, red, and purple CAT chart lines are exported as `yellow-line`, `red-line`, and `cat` kinds when they are captured. Multiple legacy `OVNHP`, `OVNMHP`, yellow, or red lines are preserved as separate rows when they have distinct prices; exact duplicate name-kind-price rows are emitted once. A hand-drawn line the page reader names (`OVNHP`, `metadata.reader: shape-line`) is also seen as its chart shape (`horizontal_line OVNHP`, `metadata.source: chart_shape`); the service serves it once, as the named row, everywhere (levels, rows, snapshot, stream and every export). A chart shape with no named twin, or a different name at the same price, stays its own row. Display context travels as `stat` rows; the included Pine indicator uses those rows for its stats panel and does not draw them as price levels. VARIS-style indicators can read the `RI` stat row from the same payload. If explicit `RI` is missing but both DD bands are present, the exported display payload can include derived RI from the outer DD-band pair.

## GET /tradingview/:symbol

Returns a single-symbol `RSLEVELS|2` paste payload. Aliases normalize the same way as `/levels/:symbol`, including CQG-style Rocket Scooter contracts such as `F.US.EPU26` and `F.US.ENQU26`.

```text
RSLEVELS|2|2026-06-19T14:30:00.000Z|ES|2026-06-19T14:29:59.500Z|OVNHP,7537,hp;DD Upper,7579.75,dd-band
```

The included Pine indicator accepts this payload directly. The local API includes every finite-price level in the export unless a caller explicitly requests a smaller set. See [TradingView](tradingview.md).

## GET /thinkorswim

Returns one paste-ready, display-only ThinkScript chart study containing the latest stored levels for every stored symbol. Each Thinkorswim chart shows only its own symbol's levels and VARIS Zones, matched with `GetSymbol()` (`/ES` and `/MES` charts show ES, `/NQ` and `/MNQ` show NQ, stocks match their ticker); the study's `chartFamily` input can force ES or NQ on charts that `Auto` does not match, such as a specific contract month. Returns `404` when no symbol has finite-price levels.

## GET /thinkorswim/:symbol

Returns the same study limited to one symbol. ThinkScript cannot poll HTTP endpoints, so this response is a frozen source snapshot for direct tools and compatibility workflows. The browser extension normally generates equivalent source locally from its current capture and does not call these endpoints.

The generated study includes category visibility inputs, captured colors, right-edge chart bubbles, filled bull/bear zones when matching boundaries are available, Half Gap dash styling, RI/Map context labels, built-in VARIS Zones, and the capture timestamp. DD bands remain price levels, but DD ratio, Res, MRes, and WRes are intentionally omitted from the Thinkorswim header. Aliases normalize the same way as `/levels/:symbol`; `ES` and `MES` return the ES-family study, while `NQ` and `MNQ` return the NQ-family study.

Unknown symbols or symbols without finite-price levels return `404`. See the [Thinkorswim adapter](../plugins/thinkorswim/README.md) for the install and refresh workflow.

## GET /ddbands

Returns all flat levels whose kind is `dd-band`.

## GET /zones

Returns all flat levels whose kind is `zone`, `zone-bull`, or `zone-bear`.

## GET /references

Returns flat reference levels, including `reference`, `open-close`, `hp`, `mhp`, `yellow-line`, `red-line`, and `cat` kinds.

## GET /stream

Server-Sent Events stream. The service sends the current snapshot immediately:

```text
event: snapshot
data: {"schemaVersion":"0.1.0"}
```

Each accepted capture broadcasts another `snapshot` event.

## GET /series/:symbol/stream

Server-Sent Events: a symbol's study series as they change, about a second behind the chart. Live only: nothing here is read from or written to disk by the stream itself.

- On connect, one `bar` event per bar the service holds for the symbol: the forming minute and up to the last two closed minutes, with every value it has for each.
- Then one `bar` event each time a value changes, carrying only the changed values:

```text
event: bar
data: {"symbol":"NQ","t":"2026-06-20T14:00:00.000Z","values":{"res.hg":22.9},"forming":true}
```

- `t` is the bar's start (one bar a minute). `forming` is true while that minute hasn't ended: its values still move and the bar isn't stored yet. A value for a closed bar (`forming: false`) is a late correction.
- `fields`: comma-separated field names to receive (`?fields=res.hg,arb.speed`). Default: every field. An event whose values are all filtered out isn't sent.
- With nothing to send, a comment line (`: keepalive`) every 15 seconds, so a client can tell a dead connection from a quiet one.
- `symbol` takes the same names as the other endpoints (`NQ` and `MNQ` are one symbol).

History keeps one value per minute: when a bar's minute ends, its last value is stored (as with `rs_series` posts, idempotent), and a later correction is stored again (the latest wins). A forming value is never stored. A service without this endpoint answers `404`: clients fall back to `GET /history/:symbol` once a minute.

## POST /capture/api

Browser-extension ingest endpoint. Public display clients should not post here.

Accepted payload shape:

```json
{
  "endpoint": "/platform/api/v1/ddbands/MES",
  "status": 200,
  "capturedAt": "2026-06-19T14:29:59.500Z",
  "body": {
    "symbol": "MES",
    "levels": [
      { "name": "OVNHP", "price": 7537, "color": [41, 98, 255] }
    ]
  }
}
```

`body` may be an object or a JSON string. The parser walks the response and keeps display levels with a recognizable name/label and finite price/value. If one response contains both ES/MES and NQ/MNQ sections, including CQG-style keys such as `F.US.EP...` and `F.US.ENQ...`, both symbols are stored from the same capture. Bull and bear zones are represented as `zone-bull` and `zone-bear` when names, keys, or range groups distinguish the side.

The page-reader fallback may also post a display snapshot with top-level `chartLines`, `referenceLines`, `zoneRectangles`, and `stats` data. These are normalized by futures chart family (`index: "ES"` becomes `MES`, `index: "NQ"` becomes `MNQ`) so one live Rocket Scooter page can populate both ES/MES and NQ/MNQ exports. User-added yellow, red, and purple CAT chart lines are captured from visible futures chart objects when they expose a finite price, and repeated same-kind manual lines stay separate by price. Zone rectangles are captured as geometry even when the rectangle itself is unlabeled; if a matching generic bull or bear zone label is visible inside the rectangle, the parser emits exact top/bottom zone boundaries from the rectangle. Header/study/scanner context such as DD, RI, Res, MRes, WRes, and liquidity-map `Map` codes is stored as stats, not price levels. Non-futures panels such as SPY, QQQ, or watchlist quotes are ignored unless they are merely text labels on a recognized futures chart line or the source of display-only map context.

The page reader also posts study series as `endpoint: "/page-reader/series"` with a body of `{ "type": "rs_series", "series": { "MNQ": { "fields": ["arb.speed", "res.hg"], "rows": [[1782136800, 0.75, 1.5]] } } }`: each row is unix seconds, then one value or `null` per field. The columns are deliberate: a service older than series support finds no named prices in them, so it can never turn them into levels. These go to the stats history only (see `GET /history/:symbol`) and never change the snapshot or its levels. Field names are the study's source and plot title, lower-cased: `res.hg`, `res.mhp`, `res.hp`, and `arb.speed` today. Only names of that shape with a finite number are stored. Writes are idempotent by symbol, field, and time, so a batch may be sent again; points in the future or past retention are dropped. A bar whose minute hasn't ended (the forming bar a minute read carries) is never stored: it feeds `GET /series/:symbol/stream`, and its minute is stored within a few seconds of its end (with the last value the service saw; a later read's value replaces it). A minute read's forming value never replaces a newer one the fast path sent. Series captures change no levels: the answer is a short `{ "ok": true }`, and `GET /stream` gets no snapshot for them. With history off, series captures are accepted and dropped.

The page reader's fast path posts `endpoint: "/page-reader/series-live"` with the same columns under `"type": "rs_series_live"`: the last two bars of each study, about once a second, only when a value changed. These feed `GET /series/:symbol/stream` at once; each bar reaches history only when its minute has ended, with its last value. A service older than this ignores them the same way (no named prices, so no levels).

## CORS

The service is origin-aware by default. It allows loopback browser tools, file-open dashboards, and browser-extension origins, but it does not return `Access-Control-Allow-Origin` for arbitrary websites.

Default allowed origins:

```text
http://127.0.0.1
http://127.0.0.1:*
http://localhost
http://localhost:*
http://[::1]:*
null
chrome-extension://*
moz-extension://*
```

Use saved `corsOrigins` or comma-separated `RS_LEVELS_CORS_ORIGINS` to replace the default list. Include any default origins you still need, particularly browser-extension origins for capture. An empty saved array restores defaults. File entries accept exact HTTP/HTTPS and browser-extension origins, `"null"`, and the default patterns above; unrestricted wildcards and credential-bearing URLs are rejected. CORS does not enable remote binding, which still requires both an explicit non-loopback host and effective remote permission; see [networking](networking.md).
