# RS Levels Thinkorswim Study

This adapter is a display-only generated ThinkScript study. ThinkScript cannot make HTTP requests, so the browser extension generates and copies one complete study holding the latest captured levels for every chart. The copy workflow does not require the local service.

## Install or refresh the study

1. Open Rocket Scooter and let the RS Levels extension capture fresh levels.
2. Open the RS Levels Capture extension popup and click **Copy Thinkorswim study**.
3. In Thinkorswim, open **Studies > Edit studies… > Create…** (or the source of your existing RS Levels study).
4. Replace the study source with the clipboard contents and save it.
5. Add the same study to each chart. Each chart shows only its own symbol's levels and VARIS Zones.

## Which levels a chart shows

The study matches the chart with `GetSymbol()`: `/ES` and `/MES` charts show the ES levels, `/NQ` and `/MNQ` charts show NQ, and stock charts match their ticker. On a chart that `Auto` does not match, such as a specific contract month like `/MESH27`, set the study's `chartFamily` input to `ES` or `NQ`. A chart with no captured levels shows a label listing the symbols the study holds.

Repeat the copy-and-replace steps when the captured levels change. Each chart's label shows its symbol, capture timestamp, and level count so users can see which snapshot is installed.

The checked-in [`rs-levels.ts`](rs-levels.ts) file is a valid starter study with installation guidance. The generated study copied from the extension contains the actual levels.

## Display controls

Generated studies include inputs for:

- chart family (`Auto`, `ES`, or `NQ`);
- labels (in the right gutter by default, or on the last bar), capture status, and RI/Map display context;
- DD bands, HP, MHP, open/close, reference, yellow, red, and CAT levels;
- bull and bear zone boundaries and filled zone clouds;
- uncategorized levels and line weight;
- VARIS Zones: VWAP, each band level, each level fill, the three RI multipliers, pasted or manual RI, and band line weight.

Half Gap levels use a dashed line. Extension-generated studies use the standard RS Levels category colors.

## VARIS Zones

Generated studies include VARIS Zones in the same study, so there is no second study to add. VARIS draws a VWAP that resets on the trading-day roll (18:00 ET for futures) with three band pairs at `VWAP +/- RI * multiplier`. The defaults match the other platforms:

- red VWAP and gray band lines at `0.5`, `1`, and `2` RI;
- only Level 2 filled, in white, from the Level 2 band to the Level 1 band;
- Level 1 and Level 3 fills off.

Each fill runs from its band to the nearest visible band inside it (or VWAP when none is shown), so fills never stack. Change the fill colors under the study's Globals settings, and line colors under its Plots settings. Thinkorswim draws clouds with fixed transparency, so a fill is either on or off.

Each symbol's `RI` is frozen into the generated study when it is copied, like the levels. Turn off `usePastedRI` to use `manualRI` instead, which is also the fallback on ES/NQ charts when no `RI` was captured. Stock charts without captured `RI` skip VARIS. Turn off `showVaris` to hide it. The VARIS Zones concept is credited to Rocket Scooter community member `IAmTheLiquidity2`.

## Direct endpoint

The local service remains optional tooling. When it is running, tools can retrieve an equivalent study from:

```text
GET /thinkorswim
GET /thinkorswim/:symbol
```

`http://127.0.0.1:8765/thinkorswim` returns the all-symbol study from the service's stored snapshot, and `http://127.0.0.1:8765/thinkorswim/ES` returns the same study limited to the ES family. ES/MES and NQ/MNQ aliases resolve to the same stored families.

## Freshness

Thinkorswim receives a frozen source snapshot. It does not poll the API, auto-refresh, or automatically clear stale levels. Check the capture timestamp shown by the study and copy a new study after refreshing Rocket Scooter levels.

## Safety Boundary

This integration is display-only. It does not place orders, manage trades, read broker state, or access a Thinkorswim account. Generated source contains captured display levels and display-context labels only.
