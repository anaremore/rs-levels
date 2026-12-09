# Sierra Chart Plugin

Display-only Sierra Chart study (`RS Levels`) for drawing RS Levels overlays and VARIS Zones from the local API in one study and one HTTP poll.

## Status

The combined ACSIL source is at:

- `rs-levels-sierra.cpp` — draws both horizontal RS Levels overlays and VWAP-centered VARIS Zones using captured `RI`.

## API Path

The combined `RS Levels` study polls one endpoint per refresh cycle:

```text
GET /sierra/:symbol
```

The Sierra feed is a compact plain-text response with source state, levels, and stats in one body:

```text
STATE,capturing
name,price,red,green,blue,kind
DD,0.66
RI,70
Res,73.82
MRes,49.87
WRes,-29.29
Map,BLD
```

The `STATE` row provides source freshness. The level `kind` lets the study distinguish `zone-bull`, `zone-bear`, `yellow-line`, `red-line`, `cat`, and other display categories. Empty feeds still return a `STATE` row so Sierra Chart can observe that the HTTP request completed before levels are available.

Sierra Chart uses this single compatibility feed for reliability. Each response feeds both the horizontal RS Levels overlay (and stats marker) and the built-in VARIS Zones overlay (reading the `RI` stat row from that same response, then computing session VWAP and three configurable upper/lower RI band pairs from local chart bars). VARIS falls back to a manual risk interval input only until the API provides explicit `RI` or a display-derived RI from the captured DD bands. ES and MES resolve to the same ES-family stats, and NQ and MNQ resolve to the same NQ-family stats.

## Study Inputs

Connection and symbol:

- `Service URL`, default `http://127.0.0.1:8765`
- `Follow chart symbol`, default on, with automatic ES/MES and NQ/MNQ family detection from the Sierra chart symbol
- `Symbol override (Auto, ES, MES, NQ, MNQ)`, default `Auto`
- `Refresh interval milliseconds`, default `1000` ms
- `Local stale seconds`, default `82800` (23 hours)
- `Show status`, default on (hidden while healthy live with API RI; shown for waiting, stale, manual RI fallback, and issue states)

RS Levels display and colors:

- `Show labels`, default on
- `Stack overlapping labels`, default on (appended at the end of the input list to preserve existing saved input indices; merges same-price labels and nudges nearby labels apart in pixel space as the chart scale changes)
- `Show stats header`, default on (appended at the end to preserve saved input indices; draws a two-line top-left stats header with a dark backing box)
- `Show zone fills`, default on
- `Zone fill opacity percent`, default `12`
- `Label offset ticks`, default `2`
- `Line width`, default `1`
- per-kind colors for DD bands, HP, MHP, open/close, references, yellow lines, red lines, CAT, bull zones, bear zones, and other levels

VARIS Zones:

- `Show VARIS Zones`, master toggle, default on
- `VARIS: Use captured RI when available`, default on
- `VARIS: Manual Risk Interval points`, default `25.0`
- `VARIS: Session reset hour ET`, default `18`
- `VARIS: Show VWAP`, default on; red line (`RGB(255, 0, 0)`), width `1`
- `VARIS: Show Level 1 RI bands`, default on; multiplier `0.5`, light gray/white thin line (`RGB(220, 220, 220)`)
- `VARIS: Show Level 2 RI bands`, default on; multiplier `1.0`, light gray/white thin line (`RGB(200, 200, 200)`)
- `VARIS: Show Level 3 RI bands`, default off; multiplier `2.0`, gray line (`RGB(120, 120, 120)`)
- `VARIS: Band line width`, default `1`
- `VARIS: Show band fills (0.5 to 1 RI)`, default on — shades the upper region between `+0.5 RI` and `+1 RI` and the lower region between `-0.5 RI` and `-1 RI`, leaving the inner region between `-0.5 RI` and `+0.5 RI` open
- `VARIS: Band fill color`, default subtle gray (`RGB(180, 180, 180)`)
- `VARIS: Band fill opacity percent`, default `18`

Diagnostics:

- `Show debug status`, default off — shows scrubbed transport details (`/sierra/:symbol`, response length, row count, parsed level count, response shape, source state, detected stat keys, parsed RI, and build tag)

## Install

1. Copy `rs-levels-sierra.cpp` to the Sierra Chart `ACS_Source` folder.
2. In Sierra Chart, open **Analysis -> Build Custom Studies DLL**.
3. Select `rs-levels-sierra.cpp` and build it.
4. Add **RS Levels** to a chart.
5. Set `Service URL` if different from `http://127.0.0.1:8765`. By default, `Follow chart symbol` automatically detects ES/MES and NQ/MNQ from the chart symbol.

The VARIS Zones concept is credited to Rocket Scooter community member `IAmTheLiquidity2`.

## Migration from Earlier Separate Studies

If you previously installed the two separate studies, remove both **RS Levels Display** and **VARIS Zones** from your charts (and delete any old `varis-zones-sierra.cpp` / compiled DLL from `ACS_Source`), build the combined `rs-levels-sierra.cpp`, and add **RS Levels** to each chart.

## Rendering Plan

- Poll `/sierra/:symbol` once per refresh interval for source state, display levels, DD/RI/Res/MRes/WRes/Map context, and VARIS `RI`, with `Auto` symbol detection from the Sierra chart symbol.
- Draw level lines in the chart region at each price, up to 500 rows, using two-point ACSIL line drawings. Multiple yellow-line and red-line rows are drawn independently, including numbered Rocket Scooter aliases such as `YL2` and `RL3`.
- Draw cleaned labels near the right edge of the chart, offset above or below the line. When `Stack overlapping labels` is enabled, labels sharing a price (within half a tick) merge into a single prioritized label (for example `MHP / Bear Zone 26523.90`) and nearby labels nudge apart by one label height in pixels, re-laying out automatically when the chart vertical scale changes. Labels can be hidden from the study inputs.
- Suppress duplicate same-name open/close rows from noisy feeds, so only one `Close` label is drawn while independent manual lines still remain separate by price.
- Fill matched bull and bear zone top/bottom pairs with low-opacity zone color.
- Draw VARIS session VWAP and RI bands as chart subgraphs, with translucent fill-pair subgraphs shading the `+0.5..+1 RI` and `-0.5..-1 RI` regions underneath the crisp VWAP and band lines.
- Draw a two-line top-left stats header (`NQ · Map ...  DD ...  RI ...` / `Res ...  WRes ...  MRes ...`) on a dark backing box using Sierra's GDI paint callback (`p_GDIFunction`), with color-coded bold values when live and an amber `STALE` badge with dimmed non-bold values when stale or on an HTTP issue.
- Hide the bottom-left status marker while healthy live (live with API RI), and show waiting, stale, manual RI fallback, and issue states in the bottom-left status marker when attention is needed.
- When debug status is enabled, show the latest request path, response length, response shape, raw row count, parsed row count, source state, detected stat keys, parsed RI, and build tag (`rs-levels-sierra-...`). This is intentionally scrubbed and hidden by default: it does not include captured Rocket Scooter URLs, response bodies, account data, or credentials.

## Safety Boundary

This plugin must be display-only. It must not call Sierra order-entry, trade-management, position, or account APIs.

Static test coverage in `plugins/test/plugin-docs.test.cjs` checks the included source for display endpoints and blocks common Sierra trade/account API terms. The source draws chart lines, labels, subgraph bands/fills, and status markers only.
