# TradingView

For the shortest TradingView-only setup, see [TradingView quickstart](tradingview-quickstart.md). It covers the browser extension plus the published [RS Levels TradingView indicator](https://www.tradingview.com/script/leyC2uqL-RS-Levels-v2026-11-15-1/) without the direct-platform API/plugin details.

TradingView Pine scripts cannot poll the local API directly, so RS Levels transports a compact Pine payload either through an opt-in settings-field handoff or through explicit copy/paste.

1. Capture Rocket Scooter levels with the browser extension.
2. Add the [published RS Levels indicator](https://www.tradingview.com/script/leyC2uqL-RS-Levels-v2026-11-15-1/) to a TradingView chart. For development, the source is `plugins/tradingview/rs-levels.pine`. VARIS Zones are built into the same indicator.
3. Choose a detected scope in the extension popup and click `Send to TradingView`.
4. Approve the exact TradingView site permission on first use and choose a target if several TradingView chart tabs are open.
5. Open the indicator settings within 45 seconds if they are not already visible.
6. Review the filled `RS Levels Payload` input, then click `OK` yourself.

`Copy payload instead` preserves the original paste workflow and remains available if permission is declined or TradingView changes its settings markup.

The helper is injected only for the explicit handoff, into the selected chart's main frame and isolated extension world. It searches visible settings markup for exactly one text input or textarea identified by the exact accessible label `RS Levels Payload` or by that exact visible label aligned with the input. It fills that field, dispatches normal input/change events, verifies the value, and stops. Matcher diagnostics contain only bounded counters and fixed reason codes. The helper never retains or transmits page text, clicks `OK`, presses Enter, blurs the field intentionally, reads chart content, or writes TradingView storage.

The extension export carries supported data from the Rocket Scooter charts that are currently open. In `Auto`, the indicator maps ES/MES and NQ/MNQ futures to their family section and matches stocks by ticker, such as `NVDA`. The `Chart family` setting can still force `ES` or `NQ` for futures. Watchlist rows do not become export choices unless their chart is actually open with supported data.

Rocket Scooter now adds futures overnight levels automatically as `Dyn MHP` and `Dyn HP`; the extension preserves those names in the TradingView payload and indicator labels. Legacy manual `OVNMHP` and `OVNHP` lines remain supported, including multiple distinct prices; an exact duplicate label and price is emitted once. Stock HP/MHP and liquidity-map context still require that stock's chart be open, while yellow, red, and CAT lines must remain visible on the relevant chart. Send or copy a fresh payload after changing the chart grid or its lines.

The extension keeps its latest sanitized detected-chart snapshot in extension-only session storage, so send and copy can work without the local API until the browser restarts or the extension updates. The local `/tradingview` endpoints remain futures-only fallbacks for ES/NQ.

The RS Levels indicator also draws display-only VARIS Zones, based on the concept credited to Rocket Scooter community member `IAmTheLiquidity2`. They use the same payload and read the `RI` stat row for the matching ES/MES or NQ/MNQ chart family. See [VARIS Zones](varis-zones.md).

## API

```text
GET /tradingview
GET /tradingview/ES
GET /tradingview/NQ
GET /tradingview/F.US.EP...
GET /tradingview/F.US.ENQ...
```

All-symbol payload:

```text
RSLEVELS|2|2026-08-19T23:00:00.000Z|ES|2026-08-19T22:59:59.500Z|Dyn MHP,7715.75,mhp;Dyn HP,7707.5,hp;Bull Zone Top 1,7782.07,zone-bull;RI,68.75,stat;YL,568.5,stat|NQ|2026-08-19T22:59:59.500Z|Dyn MHP,29588.25,mhp;Dyn HP,29547,hp;Bear Zone Top 1,29829.61,zone-bear;RI,266.25,stat;YL,2109,stat
```

Single-symbol payload:

```text
RSLEVELS|2|2026-08-19T23:00:00.000Z|ES|2026-08-19T22:59:59.500Z|Dyn MHP,7715.75,mhp;Dyn HP,7707.5,hp;DD,7782.07,dd-band
```

Extension-only stock payload:

```text
RSLEVELS|2|2026-07-09T20:08:23.000Z|NVDA|2026-07-09T20:08:22.000Z|HP,202.5,hp;MHP,205,mhp;Map BLD,0,stat
```

The payload shape is `RSLEVELS|2|generatedAt|symbol|capturedAt|name,price,kind;...`. Additional symbols repeat the last three fields. Bull and bear zones use `zone-bull` and `zone-bear` kinds and current TradingView exports name boundaries as `Bull Zone Top`, `Bull Zone Bottom`, `Bear Zone Top`, and `Bear Zone Bottom`, with optional occurrence numbers to keep repeated top/bottom pairs distinct for fills. Pine labels only the bottom bull boundary as `Bull Zone` and the top bear boundary as `Bear Zone`; the opposite boundaries remain unlabeled. User-added Rocket Scooter yellow, red, and purple CAT lines use `yellow-line`, `red-line`, and `cat` kinds. DD/RI/YL/Res/MRes/WRes/Map context uses `stat` rows and is never drawn as price lines. The `YL` stat row is the RI/DD table's YL column, the yellow line's distance in points (not a price; user-added yellow lines stay `yellow-line` level rows). The indicator classifies a `stat` row by its kind before any name rule, so `YL,568.5,stat` is never drawn, and its stats panel doesn't show it; it is there for indicators that place a yellow line from a chosen anchor, such as an RS event tool. Indicator versions before v2026.11.15.1 checked names first and would draw a `YL` stat row as a yellow line, so update the indicator together with extension 0.4.11. The RS Levels TradingView panel intentionally shows only Map and RI because DD/Res/MRes/WRes can change quickly during regular trading hours while TradingView Pine cannot poll the local live API. The built-in VARIS Zones read `RI` from the same pasted payload as their risk interval. Explicit captured `RI` wins; if Rocket Scooter exposes DD bands but no explicit RI, the TradingView exporter derives a display fallback from the outer DD-band pair. When the browser extension sees Rocket Scooter zone rectangles, those exact rectangle top/bottom prices are preferred and the separate generic zone label is consumed. DD-bounded zone reconstruction is retained only for older captures that expose a generic horizontal `Bull Zone` or `Bear Zone` row without rectangle geometry. Compact `BZT`/`BZB` and `BrZT`/`BrZB` names remain accepted for older pasted payloads and platform adapter feeds.

## VARIS Zone Levels

The `VARIS Zones` settings group has three editable positive RI multipliers, defaulting to `0.5`, `1`, and `2`. Each level draws an upper and lower band at `VWAP +/- RI * multiplier`. For example, with RI `40`, defaults place bands `20`, `40`, and `80` points from VWAP; changing Level 1 to `0.75` moves its bands to `30` points from VWAP. Band visibility, colors, widths, and fills can be set independently; fill transparency is set in each fill's color picker. Each level fill spans from its band to the nearest visible inner band, or to VWAP when no inner band is shown, so turning on Fill 2 shades only the area between Level 1 and Level 2.

VARIS Zones draw on ES/MES and NQ/MNQ charts, or on any chart whose payload section carries `RI`. Stock charts without `RI` skip them. When no pasted `RI` is available on a futures chart, the bands use `Manual RI (points)`. VARIS values appear in the Data Window but stay out of the chart status line.

## Indicator Controls

- `RS Levels Payload`: `RSLEVELS|2` text sent or copied from the extension or copied from the local API. It uses TradingView's single-row text input and is hidden from the status line to avoid chart-header clutter.
- `Chart family`: leave on `Auto` for stock ticker matching and normal futures detection, or force `ES`/`NQ` when you intentionally want a futures bundle section.
- `Labels`: show or hide plain, color-matched labels immediately to the right of each level line.
- `Stats panel`: show or hide Map and RI context from `stat` rows.
- `Stats panel position` and `Stats panel bottom padding`: defaults to bottom-left with a transparent spacer row so the panel sits above TradingView's lower-left watermark; move it or adjust the padding when your chart layout needs it.
- Kind toggles: DD bands, HP, MHP, open/close, references, yellow lines, red lines, CAT lines, bull zones, bear zones, and other levels. Each colored kind keeps its checkbox and color picker on one row. Yellow lines default to yellow, red lines default to red, and CAT lines default to purple; the indicator honors those visible manual-line names even if a captured row arrives with a generic kind.
- `Zone fills` and `Zone fill opacity %`: fill matched explicit top/bottom pairs with a low-opacity version of the bull or bear zone color.
- `Line width`, `Font size`, `Label offset (bars)`, `Max levels`, and `Line style`: display-only drawing preferences.
- `VARIS Zones` group: `Show VARIS zones`, `Use pasted RI` with its `Manual RI (points)` fallback, the VWAP line, and for each of the three levels an RI multiplier, upper and lower band toggles with color and width, and a fill toggle with color.

Level labels use the consistent `Name · Price` format, inherit the level color, and sit on a transparent surface at the line's right endpoint. The line stops at the label anchor so it does not run through the text. Labels trim Rocket Scooter drawing metadata such as `horizontal`, `text`, and `Liquidity Map` from display labels. `MidGap`, `Mid Gap`, `HalfGap`, and `HG` rows display as `Half Gap`; Half Gap lines are dashed even when the default line style is solid.

`Other levels` is the fallback display category for parsed levels whose kind is not one of the recognized DD, HP, MHP, open/close, reference, manual line, bull zone, or bear zone kinds.

## Safety Boundary

This indicator only draws lines, labels, zone fills, and VARIS VWAP bands. It does not contain strategy logic, alerts, order placement, broker connectivity, account reads, PnL reads, or trading automation. The optional extension helper only fills its payload setting and leaves confirmation to the user. Confirm that extension-assisted input is permitted by the TradingView terms that apply to your use before enabling access.
