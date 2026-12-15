# TradingView

Display-only Pine indicator for RS Levels.

The RS Levels indicator is published at [TradingView](https://www.tradingview.com/script/leyC2uqL-RS-Levels-v2026-11-15-1/). This directory contains its source, which also draws VARIS Zones.

For the shortest extension-plus-indicator setup, see [TradingView quickstart](../../docs/tradingview-quickstart.md).

TradingView Pine scripts cannot poll the local API directly. The RS Levels extension can hand the compact payload to the visible settings field, while copy/paste remains the fallback:

1. Capture Rocket Scooter levels with the browser extension or another approved local capture client.
2. Add the [published RS Levels indicator](https://www.tradingview.com/script/leyC2uqL-RS-Levels-v2026-11-15-1/) to a TradingView chart, or paste `rs-levels.pine` into Pine Editor for development.
3. Use `Send to TradingView` in the extension popup, approve the exact site permission on first use, and open indicator settings within 45 seconds if needed.
4. Review `RS Levels Payload` and click `OK` yourself. Or use `Copy payload instead` and paste manually; the local service also exposes text at `http://127.0.0.1:8765/tradingview`.

`rs-levels.pine` also draws display-only VARIS Zones. They use the same sent or copied payload, read the `RI` stat row for the matching chart family, and fall back to a manual risk interval input on ES/NQ charts when no payload RI is present. The VARIS Zones concept is credited to Rocket Scooter community member `IAmTheLiquidity2`.

The extension payload can carry every supported symbol detected in the open Rocket Scooter chart grid. In `Auto`, the indicator maps futures charts to `ES` or `NQ` and matches stock charts by ticker, such as `NVDA`. The manual `Chart family` override remains available for futures.

Rocket Scooter's automatic futures overnight levels are exported as `Dyn MHP` and `Dyn HP`. Legacy manual `OVNMHP`/`OVNHP` rows remain accepted. Stock HP/MHP and liquidity-map context are included only when that stock has a supported chart open, and futures manual yellow/red/CAT lines keep their existing pass-through behavior.

## Payload Format

```text
RSLEVELS|2|2026-08-19T23:00:00.000Z|ES|2026-08-19T22:59:59.500Z|Dyn MHP,7715.75,mhp;Dyn HP,7707.5,hp;RI,68.75,stat|NVDA|2026-08-19T22:59:59.500Z|HP,202.5,hp;MHP,205,mhp;Map BLD,0,stat
```

The payload shape is `RSLEVELS|2|generatedAt|symbol|capturedAt|name,price,kind;...`. Additional symbols repeat the last three fields. User-added Rocket Scooter yellow, red, and purple CAT lines use `yellow-line`, `red-line`, and `cat` kinds, and multiple yellow/red rows are drawn independently when their prices differ. Bull and bear zones use `zone-bull` and `zone-bear`; current TradingView exports name boundaries as `Bull Zone Top`, `Bull Zone Bottom`, `Bear Zone Top`, and `Bear Zone Bottom`, with optional occurrence numbers so repeated pairs remain distinct for fills. Pine labels only the bottom bull boundary as `Bull Zone` and the top bear boundary as `Bear Zone`; the opposite boundaries remain unlabeled. When Rocket Scooter exposes zone rectangles separately from text labels, the extension and API prefer the exact rectangle top/bottom boundaries and consume the matched generic zone label. DD-bounded reconstruction remains only as a compatibility fallback for older captures that expose generic horizontal `Bull Zone` or `Bear Zone` rows without rectangle geometry. Compact `BZT`/`BZB` and `BrZT`/`BrZB` names remain accepted for older pasted payloads and platform adapter feeds. DD/RI/Res/MRes/WRes/Map context uses `stat` rows; the RS Levels indicator renders Map and RI in its stats panel and does not draw stats as price lines. The built-in VARIS Zones read `RI` from the same pasted payload.

## VARIS Zones

The `VARIS Zones` settings group reads RI from the same payload and draws three configurable upper/lower band pairs around a session VWAP that resets at 18:00 ET. Set **Level 1 RI multiplier**, **Level 2 RI multiplier**, and **Level 3 RI multiplier** to positive values; defaults are `0.5`, `1`, and `2`. Each pair is drawn at `VWAP +/- RI * multiplier`. Each upper/lower line has its own visibility, color, and width; each level fill has its own visibility and color, with transparency set in the color picker. Each fill spans from its band to the nearest visible inner band (or VWAP when none is shown), so fills never stack. `Show VARIS zones` hides them all. They draw on ES/MES and NQ/MNQ charts, or wherever the payload section carries `RI`; stock charts without `RI` skip them.

## Safety Boundary

This indicator only draws overlays. They do not contain strategy logic, alerts, order placement, broker connectivity, account reads, PnL reads, or trading automation. The optional extension helper only fills the exact payload setting and never confirms the dialog. Confirm that extension-assisted input is permitted by the TradingView terms that apply to your use before enabling access.

## Indicator Controls

- `RS Levels Payload`: `RSLEVELS|2` text sent or copied from the extension, or copied from the local API, in TradingView's single-row text input.
- `Chart family`: leave on `Auto` for stock ticker matching and normal futures detection; `ES` and `NQ` are futures-only overrides.
- `Labels`: show or hide plain, color-matched labels immediately to the right of each level line.
- `Stats panel`: show or hide Map and RI context from `stat` rows.
- Kind toggles: DD bands, HP, MHP, open/close, references, yellow lines, red lines, CAT lines, bull zones, bear zones, and other levels. Each colored kind keeps its checkbox and color picker on one row.
- Yellow lines default to yellow, red lines default to red, and CAT lines default to purple. The indicator normalizes captured name/kind text before applying these colors.
- `Zone fills` and `Zone fill opacity %`: fill matched explicit top/bottom pairs with a low-opacity version of the bull or bear zone color.
- `Line width`, `Font size`, `Label offset (bars)`, `Max levels`, and `Line style`: display-only drawing preferences. Labels use the consistent `Name · Price` format, inherit their level color, and trim Rocket Scooter drawing metadata such as `horizontal`, `text`, and `Liquidity Map`. `MidGap`, `Mid Gap`, `HalfGap`, and `HG` rows display as `Half Gap`; Half Gap lines are always dashed.

The pasted payload, numeric settings, and VARIS plot values are hidden from TradingView's status line to avoid chart-header clutter; VARIS values remain in the Data Window. The local API export includes all returned levels; the Pine indicator draws up to TradingView's drawing limits.

`Other levels` is the fallback display category for parsed levels whose kind is not one of the recognized DD, HP, MHP, open/close, reference, manual line, bull zone, or bear zone kinds.
