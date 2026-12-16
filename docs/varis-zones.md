# VARIS Zones

VARIS Zones is a VWAP-centered band overlay that uses Rocket Scooter risk interval (`RI`) as its distance input.

The VARIS Zones concept is credited to Rocket Scooter community member `IAmTheLiquidity2`. This repository provides display-only, local-first implementations that can read the captured `RI` value from RS Levels. It does not include trading strategy, alerts, broker connectivity, order entry, account reads, PnL reads, or automation.

## TradingView

On TradingView, VARIS Zones are built into the RS Levels indicator (`plugins/tradingview/rs-levels.pine`) and use the same `RSLEVELS|2` payload as the level overlay, because Pine cannot poll localhost directly:

1. Capture Rocket Scooter display data with the browser extension.
2. Add the RS Levels indicator to an ES/MES or NQ/MNQ TradingView chart.
3. Click `Send to TradingView`; approve the exact site permission on first use and choose a target if several chart tabs are open.
4. Open the indicator settings within 45 seconds if needed, review the filled `RS Levels Payload`, and click `OK` yourself.
5. Leave `Chart family` on `Auto`, or force `ES`/`NQ` if TradingView does not expose enough chart symbol context.

`Copy payload instead` retains the manual copy/paste route. All VARIS settings live in the indicator's `VARIS Zones` group; turn off `Show VARIS zones` to hide them.

The indicator reads the `RI` stat row for the matching ES/MES or NQ/MNQ section. RS Levels prefers explicit `RI` captured from Rocket Scooter display data. If explicit `RI` is missing but DD bands are available, the TradingView exporter can include a derived display fallback from the outer DD-band pair. If no pasted `RI` is available on a futures chart, the indicator uses `Manual RI (points)`. Stock charts without `RI` skip VARIS Zones. VARIS input and plot values are kept out of TradingView's chart status line; plot values remain in the Data Window.

## Thinkorswim

On Thinkorswim, VARIS Zones are built into the generated RS Levels study. **Copy Thinkorswim study** in the extension (or `GET /thinkorswim`) writes each symbol's captured `RI` into the study source next to its levels, so it is frozen until the next copy. Thinkorswim computes VWAP from its own chart bars, resetting on the trading-day roll. `manualRI` is the fallback on ES/NQ charts, and stock charts without captured `RI` skip VARIS. Thinkorswim clouds have fixed transparency, so each level fill is on or off; defaults fill only Level 2. See `plugins/thinkorswim/README.md`.

## Bands

VARIS Zones draws:

- VWAP from the current 18:00 ET futures session reset.
- Three configurable upper/lower band pairs at `VWAP +/- RI * multiplier`.
- Level 1 defaults to `0.5` RI, Level 2 to `1` RI, and Level 3 to `2` RI.
- Optional fills for each level, from that band to the nearest visible band inside it (or VWAP when none is shown), so level fills never stack on each other.

The default visual controls follow the original script shape: separate visibility toggles and line colors/widths for the VWAP and each band, plus a toggle and color for each level fill. On TradingView, fill transparency is set in each fill's color picker.

Set **Level 1 RI multiplier**, **Level 2 RI multiplier**, and **Level 3 RI multiplier** to positive values in the indicator's `VARIS Zones` settings group. Each level can be adjusted independently. With RI `40`, the default bands sit `20`, `40`, and `80` points above and below VWAP; setting Level 1 to `0.75` moves its bands to `30` points above and below VWAP.

## Direct Platform Studies

On Sierra Chart, VARIS Zones are built into the combined RS Levels study (`plugins/sierra-chart/rs-levels-sierra.cpp`) so one `/sierra/:symbol` poll feeds both the horizontal levels and VARIS `RI`. NinjaTrader, Quantower, and Bookmap include separate display-only VARIS sources:

- `plugins/sierra-chart/rs-levels-sierra.cpp` (combined `RS Levels` study with built-in VARIS Zones)
- `plugins/ninjatrader/VARISZones.cs`
- `plugins/quantower/VARISZonesQuantower.cs`
- `plugins/bookmap/src/main/java/com/rslevels/bookmap/VARISZonesBookmap.java`

These variants read captured `RI` from the local API and compute VWAP from local chart bars. Sierra Chart uses `GET /sierra/:symbol`, reading both the level rows and the `RI` stat row from that single response, with `Follow chart symbol` and Auto symbol detection from the Sierra chart symbol. NinjaTrader, Quantower, and Bookmap VARIS use `GET /stats/:symbol?format=rows`; non-Sierra adapters also poll `GET /status` for source freshness. When explicit `RI` is not available but both DD bands are present, the local API can expose a display-derived RI equal to half the DD-band distance. Each direct-platform variant falls back to a manual risk interval when API RI is unavailable.

Bookmap's public simplified API provides one-minute bars through its bar listener, so its VARIS source publishes the VWAP and risk bands as display-only indicators rather than filled chart regions. TradingView remains payload-based because Pine has no arbitrary localhost HTTP polling; the extension can fill the visible payload setting, with manual paste as the fallback.

All direct-platform variants use the same three configurable multipliers and defaults. Sierra Chart, NinjaTrader, and Quantower expose multiplier inputs in study or indicator settings. Bookmap uses JVM properties `rslevels.varis.level1Multiplier`, `rslevels.varis.level2Multiplier`, and `rslevels.varis.level3Multiplier`, set before loading the add-on. For example, `-Drslevels.varis.level1Multiplier=0.75` changes the first Bookmap pair to `0.75` RI.
