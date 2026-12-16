# Platform Plugins

Plugins in this repository are display-only. They read the local levels API or accept a manual export and draw overlays inside charting platforms.

If you are deciding which workflow to use, start with [Getting started](getting-started.md). If you need the service-backed setup steps first, use [Local API and extension setup](user-setup.md). Adapter authors should start with the shared [display plugin contract](plugin-contract.md), then use the platform-specific README for implementation details.

## Safety Boundary

Plugins must not:

- place orders
- modify orders
- cancel orders
- flatten positions
- read account balances
- read positions
- read PnL

Plugins may:

- poll the local API
- consume a manual paste/export payload
- draw horizontal level lines
- draw labels and zone fills
- show feed freshness
- show display-only stats such as DD, RI, Res, MRes, WRes, and liquidity-map code

## Plugin Paths

```text
plugins/
  manifest.json
  sierra-chart/
  ninjatrader/
  quantower/
  bookmap/
  thinkorswim/
  tradingview/
```

`plugins/manifest.json` is the public inventory of display adapters included in the release package. It lists each adapter entry file, README, platform, integration mode, and read-only local API endpoints. The local API also serves this manifest at `GET /plugins`.

Sierra Chart, NinjaTrader, Quantower, and Bookmap can consume the local API directly when their platform runtime allows local HTTP polling. Sierra Chart includes a combined display-only ACSIL source file at `plugins/sierra-chart/rs-levels-sierra.cpp` that draws both RS Levels and VARIS Zones from one poll. NinjaTrader includes display-only NinjaScript indicators at `plugins/ninjatrader/RSLevelsDisplay.cs` and `plugins/ninjatrader/VARISZones.cs`. Quantower includes display-only indicators at `plugins/quantower/RSLevelsDisplayQuantower.cs` and `plugins/quantower/VARISZonesQuantower.cs`, plus `plugins/quantower/RSLevels.csproj` so both Quantower indicators can build into one shared DLL. Bookmap includes display-only Java add-on source files at `plugins/bookmap/src/main/java/com/rslevels/bookmap/RSLevelsDisplayBookmap.java` and `plugins/bookmap/src/main/java/com/rslevels/bookmap/VARISZonesBookmap.java`.

The direct-polling adapters consume read-only symbol level feeds. Sierra Chart uses `GET /sierra/:symbol`, a compact text feed that combines source state, levels, and stats in one response because ACSIL studies are more reliable with a single plain-text poll. NinjaTrader, Quantower, and Bookmap consume the generic display row `name,price,red,green,blue,kind` text feed at `GET /levels/:symbol?format=rows`. Adapters use the level `kind` for category-aware colors, including user-added yellow, red, and CAT manual lines. Sierra Chart, NinjaTrader, and Quantower also offset labels away from the level line and fill matched zone top/bottom pairs when their chart drawing APIs support it. Bookmap maps kinds into distinct value-line color slots.

Direct adapters draw what the local API captured from Rocket Scooter. Automatic overnight levels retain the `Dyn MHP` and `Dyn HP` labels; legacy manual `OVNMHP` and `OVNHP` rows remain supported. Yellow, red, and CAT lines still must be added or kept visible on the matching Rocket Scooter chart. The adapters do not synthesize absent levels, so let the extension/API capture a fresh snapshot after chart changes.

Direct adapters also consume display context such as `DD`, `RI`, `Res`, `MRes`, `WRes`, and `Map BLD`. The combined Sierra Chart study receives levels and stats together inside `/sierra/:symbol` and feeds both the RS Levels overlay and its built-in VARIS Zones from that single response. NinjaTrader, Quantower, and Bookmap VARIS adapters use `GET /stats/:symbol?format=rows`. These values are display-only context from Rocket Scooter and are not interpreted as trading signals by this repository. VARIS-style overlays use `RI` as a band-distance input while keeping it separate from the horizontal level overlay. The Sierra Chart study defaults to Auto symbol detection from the chart symbol, so ES/MES and NQ/MNQ charts can select the matching family without manual input. The Sierra Chart, NinjaTrader, Quantower, and Bookmap VARIS variants compute VWAP from local chart bars and fall back to a manual risk interval when captured `RI` is unavailable. The VARIS Zones concept is credited to Rocket Scooter community member `IAmTheLiquidity2`; this repository's adapters are public-safe display implementations.

Thinkorswim's thinkScript environment exposes Thinkorswim market/fundamental series and built-in studies but no arbitrary HTTP client. The Thinkorswim path is therefore a generated-source handoff:

- select one captured chart in the browser extension;
- click **Copy Thinkorswim study** to generate the source inside the extension;
- replace the source of a custom Thinkorswim study and save it;
- repeat after levels change.

The extension copy path uses its session-captured `RSLEVELS|2` data and continues to work when the local service is offline. `GET /thinkorswim` (all symbols) and `GET /thinkorswim/:symbol` provide equivalent generated source from the service's stored snapshot for other local tools. One generated study holds every captured symbol, and each Thinkorswim chart shows only its own. Generated studies include category toggles, standard category colors, labels, status, RI/Map context, Half Gap dashes, matched zone clouds, built-in VARIS Zones using the captured `RI`, and a frozen capture timestamp. DD ratio, Res, MRes, and WRes are omitted from the header while DD band price levels remain available. See `plugins/thinkorswim/README.md` for setup and freshness behavior.

TradingView Pine scripts run inside TradingView's Pine environment. The official Pine documentation lists `request.*` data sources such as other symbols, financial/economic data, footprint data, and Pine Seeds via GitHub; it does not provide arbitrary HTTP calls to localhost. The TradingView path is therefore:

- the published [RS Levels TradingView indicator](https://www.tradingview.com/script/0GMBE4Pb-RS-Levels/), with its display-only Pine source checked into `plugins/tradingview/`
- the implemented `/tradingview` local-service endpoint and extension button to copy an all-symbol `RSLEVELS|2` payload
- the implemented `/tradingview/:symbol` export for selected-symbol users and tooling
- an indicator input where the short payload can be pasted and drawn
- a stats panel fed by `stat` rows inside the same short payload
- built-in VARIS Zones VWAP bands that read `RI` from the same payload; the VARIS Zones concept is credited to Rocket Scooter community member `IAmTheLiquidity2`

References:

- https://www.tradingview.com/pine-script-docs/concepts/other-timeframes-and-data/
- https://www.tradingview.com/pine-script-docs/writing/limitations/
- https://toslc.thinkorswim.com/center/reference/thinkScript/Functions/
- https://toslc.thinkorswim.com/center/reference/thinkScript/tutorials/Advanced/Chapter-13---Referencing-Other-Data.html

## Feed Freshness

Every plugin should show stale/missing data clearly. A chart should never make an old capture look live.
