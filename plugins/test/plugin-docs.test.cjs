const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const platforms = ['sierra-chart', 'ninjatrader', 'quantower', 'bookmap', 'thinkorswim', 'tradingview'];
const pluginIds = [
  'thinkorswim',
  'sierra-chart',
  'ninjatrader',
  'ninjatrader-varis-zones',
  'quantower',
  'quantower-varis-zones',
  'bookmap',
  'bookmap-varis-zones',
  'tradingview'
];
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const validationDoc = readFileSync(join(root, '..', 'docs', 'platform-validation.md'), 'utf8');

assert.equal(manifest.schemaVersion, '0.1.0');
assert.deepEqual(manifest.plugins.map((plugin) => plugin.id).sort(), [...pluginIds].sort());

for (const plugin of manifest.plugins) {
  assert.equal(plugin.displayOnly, true, `${plugin.id} must be display-only`);
  assert.ok(existsSync(join(root, '..', plugin.entry)), `${plugin.id} entry file must exist`);
  assert.ok(existsSync(join(root, '..', plugin.readme)), `${plugin.id} readme must exist`);
  assert.ok(validationDoc.includes(plugin.entry), `${plugin.id} must appear in platform validation`);
  assert.ok(Array.isArray(plugin.api.endpoints) && plugin.api.endpoints.length > 0, `${plugin.id} must list API endpoints`);
  if (plugin.platform === 'TradingView') {
    assert.equal(plugin.api.mode, 'manual-paste');
    assert.ok(plugin.api.endpoints.includes('GET /tradingview'));
    assert.ok(plugin.api.endpoints.some((endpoint) => endpoint.includes('/tradingview/:symbol')));
  } else if (plugin.platform === 'Thinkorswim') {
    assert.equal(plugin.api.mode, 'extension-generated-paste');
    assert.deepEqual(plugin.api.endpoints, ['GET /thinkorswim', 'GET /thinkorswim/:symbol']);
  } else {
    assert.equal(plugin.api.mode, 'local-http');
    if (plugin.platform === 'Sierra Chart') {
      assert.ok(plugin.api.endpoints.includes('GET /sierra/:symbol'), `${plugin.id} must poll the Sierra compatibility feed`);
    } else {
      assert.ok(plugin.api.endpoints.includes('GET /status'), `${plugin.id} must poll status`);
      if (!plugin.id.includes('varis-zones'))
        assert.ok(plugin.api.endpoints.some((endpoint) => endpoint.includes('/levels/:symbol')), `${plugin.id} must poll symbol levels`);
      assert.ok(plugin.api.endpoints.some((endpoint) => endpoint.includes('/stats/:symbol')), `${plugin.id} must poll symbol stats`);
    }
  }
}

assert.match(validationDoc, /npm run scan:private/);
assert.match(validationDoc, /npm run scan:secrets/);
assert.match(validationDoc, /IAmTheLiquidity2/);
assert.match(validationDoc, /Send to TradingView/);
assert.match(validationDoc, /Copy payload instead/);
assert.match(validationDoc, /Copy Thinkorswim study/);
assert.match(validationDoc, /never clicks `OK`/);
assert.match(validationDoc, /\/stats\/ES\?format=rows/);

for (const platform of platforms) {
  const text = readFileSync(join(root, platform, 'README.md'), 'utf8');
  assert.match(text, /display-only/i, `${platform} must state display-only boundary`);
  assert.match(text, /Safety Boundary/i, `${platform} must include a safety boundary`);
  if (platform === 'thinkorswim') {
    assert.match(text, /GET \/thinkorswim\//, `${platform} must document generated study retrieval`);
    assert.match(text, /frozen/i, `${platform} must document frozen snapshot behavior`);
    assert.match(text, /capture timestamp/i, `${platform} must document the capture timestamp`);
  } else if (platform !== 'tradingview') {
    if (platform === 'sierra-chart') {
      assert.match(text, /GET \/sierra\//, `${platform} must document Sierra feed polling`);
      assert.match(text, /VARIS Zones.*RI/s, `${platform} must document VARIS RI polling`);
    } else {
      assert.match(text, /GET \/status/, `${platform} must document status polling`);
      assert.match(text, /GET \/levels\//, `${platform} must document levels polling`);
      assert.match(text, /GET \/stats\//, `${platform} must document stats polling`);
    }
    assert.match(text, /stale/i, `${platform} must document stale handling`);
  } else {
    assert.match(text, /RSLEVELS\|2/, 'tradingview must document the short paste payload');
  }
}

const contract = readFileSync(join(root, '..', 'docs', 'plugin-contract.md'), 'utf8');
assert.match(contract, /GET \/levels\/:symbol/);
assert.match(contract, /GET \/stats\/:symbol/);
assert.match(contract, /Freshness Rules/);
assert.match(contract, /Endpoint Selection/);
assert.match(contract, /narrowest endpoint/);
assert.match(contract, /Sierra Chart RS Levels \(levels and VARIS Zones\)/);
assert.match(contract, /NinjaTrader, Quantower, and Bookmap VARIS Zones/);
assert.match(contract, /GET \/stats\/:symbol\?format=rows/);
assert.match(contract, /GET \/sierra\/:symbol/);
assert.match(contract, /GET \/thinkorswim\/:symbol/);
assert.match(contract, /Plugin manifests, plugin docs, and plugin source must agree/);
assert.match(contract, /Safety Tests/);
assert.match(contract, /name,price,red,green,blue,kind/);
assert.match(contract, /Other levels/);
assertManualKinds(contract);

const thinkorswimSource = readFileSync(join(root, 'thinkorswim', 'rs-levels.ts'), 'utf8');
assert.match(thinkorswimSource, /^# RS Levels for Thinkorswim/);
assert.match(thinkorswimSource, /declare upper;/);
assert.match(thinkorswimSource, /display-only/i);
assert.match(thinkorswimSource, /Copy Thinkorswim study/);
assertNoPlatformApiTerms(thinkorswimSource);

const sierraSource = readFileSync(join(root, 'sierra-chart', 'rs-levels-sierra.cpp'), 'utf8');
assert.ok(!existsSync(join(root, 'sierra-chart', 'varis-zones-sierra.cpp')), 'varis-zones-sierra.cpp should be merged into rs-levels-sierra.cpp');
assert.match(sierraSource, /SCDLLName\("RS Levels"\)/);
assert.match(sierraSource, /SCSFExport scsf_RSLevels/);
assert.match(sierraSource, /sc\.GraphName = "RS Levels"/);
assert.match(sierraSource, /sc\.DisplayStudyInputValues = 0/);
assert.match(sierraSource, /RS_SIERRA_BUILD = "rs-levels-sierra-2026-12-08\.10"/);
assert.match(sierraSource, /IAmTheLiquidity2/);
assert.match(sierraSource, /\/sierra\/%s/);
assert.doesNotMatch(sierraSource, /\/stats\/%s/);
assert.match(sierraSource, /STATE/);
assert.match(sierraSource, /FindFeedSourceState/);
assert.doesNotMatch(sierraSource, /ParseLevelsJson/);
assert.doesNotMatch(sierraSource, /FormatStatsJson/);
assert.doesNotMatch(sierraSource, /JsonStringField/);
assert.match(sierraSource, /DrawStats/);
assert.match(sierraSource, /Hide stats header/);
assert.match(sierraSource, /HideStatsHeader\.SetYesNo\(0\)/);
assert.match(sierraSource, /HideStatsHeader\.GetYesNo\(\) == 0/);
assert.match(sierraSource, /lineTool\.DrawUnderneathMainGraph = 1;/);
assert.match(sierraSource, /FormatSignedOneDecimal/);
assert.match(sierraSource, /FormatFixedTwoDecimals/);
assert.match(sierraSource, /LiftColorTowardWhite/);
assert.match(sierraSource, /p_GDIFunction/);
assert.match(sierraSource, /DRAWING_LINE/);
assert.match(sierraSource, /DRAWING_RECTANGLEHIGHLIGHT/);
assert.match(sierraSource, /RS_MAX_LEVELS = 500/);
assert.match(sierraSource, /Half Gap/);
assert.doesNotMatch(sierraSource, /"Mid Gap"/);
assert.match(sierraSource, /LINESTYLE_DASH/);
assert.match(sierraSource, /fields\.size\(\) >= 6/);
assert.match(sierraSource, /Label offset ticks/);
assert.match(sierraSource, /Show labels/);
assert.match(sierraSource, /Stack overlapping labels/);
assert.match(sierraSource, /StackOverlappingLabels\.SetYesNo\(1\)/);
assert.match(sierraSource, /LabelPriority/);
assert.match(sierraSource, /SharedPriceLineColor/);
assert.match(sierraSource, /if \(level\.kind == "mhp"\)\r?\n\s*return 100;/);
assert.match(sierraSource, /MergeSamePriceLabels/);
assert.match(sierraSource, /StackLabelsByPrice/);
assert.match(sierraSource, /ChartPricePerPixel/);
assert.match(sierraSource, /RegionValueToYPixelCoordinate/);
assert.match(sierraSource, /DrawLevelLabels/);
assert.match(sierraSource, /DD band color/);
assert.match(sierraSource, /HP color/);
assert.match(sierraSource, /MHP color/);
assert.match(sierraSource, /CAT color/);
assert.match(sierraSource, /Bull zone color/);
assert.match(sierraSource, /Bear zone color/);
assert.match(sierraSource, /LevelColor/);
assert.match(sierraSource, /HTTP timeout/);
assert.match(sierraSource, /RS_SIERRA_BUILD/);
assert.match(sierraSource, /Show debug status/);
assert.match(sierraSource, /ShowDebugStatus\.SetYesNo\(0\)/);
assert.match(sierraSource, /DrawDebug/);
assert.match(sierraSource, /ResponseShape/);
assert.match(sierraSource, /parsed=%d/);
assert.match(sierraSource, /IsNumberedAlias/);
assert.match(sierraSource, /OpenCloseDedupeKey/);
assert.match(sierraSource, /ContainsText\(openCloseKeys, openCloseKey\)/);
assert.match(sierraSource, /zone-bull/);
assert.match(sierraSource, /zone-bear/);
assert.match(sierraSource, /ResolveStudySymbol/);
assert.match(sierraSource, /ResolveChartSymbol/);
// Saved symbol overrides must survive chart reloads (no forced reset to Auto).
assert.doesNotMatch(sierraSource, /IsKnownFamilyOverride/);
assert.match(sierraSource, /sc\.Symbol\.GetChars/);
assert.match(sierraSource, /Symbol override \(Auto, ES, MES, NQ, MNQ\)/);
assert.match(sierraSource, /Follow chart symbol/);
assert.match(sierraSource, /FollowChartSymbol\.SetYesNo\(1\)/);
assert.match(sierraSource, /Symbol\.SetString\("Auto"\)/);
assert.match(sierraSource, /lastResolvedSymbol/);
assert.doesNotMatch(sierraSource, /migratedFollowChartSymbol/);
assert.match(sierraSource, /ElapsedSecondsOfDay/);
assert.match(sierraSource, /SessionDayKey/);
assert.match(sierraSource, /ConvertDateTimeFromChartTimeZone\(dateTime, TIMEZONE_NEW_YORK\)/);
assert.doesNotMatch(sierraSource, /isResetMinute/);
assert.match(sierraSource, /Show VARIS Zones/);
assert.match(sierraSource, /ShowVarisZones\.SetYesNo\(1\)/);
assert.match(sierraSource, /ShowLevel3Bands\.SetYesNo\(0\)/);
assert.match(sierraSource, /DRAWSTYLE_TRANSPARENT_FILL_TOP/);
assert.match(sierraSource, /DRAWSTYLE_TRANSPARENT_FILL_BOTTOM/);
assert.match(sierraSource, /SetChartStudyTransparencyLevel/);
assert.match(sierraSource, /FindRiskInterval/);
assert.match(sierraSource, /CompactUpper/);
assert.match(sierraSource, /FirstPositiveNumber/);
assert.match(sierraSource, /STATRI/);
assert.match(sierraSource, /stats=%s/);
assert.match(sierraSource, /SplitLines/);
assert.match(sierraSource, /API RI/);
assert.match(sierraSource, /API RI missing/);
assert.match(sierraSource, /manual RI/);
assert.match(sierraSource, /Upper Level 1/);
assert.match(sierraSource, /Lower Level 2/);
assert.match(sierraSource, /cumulativeTpv/);
assert.match(sierraSource, /sc\.Volume\[i\]/);
assert.match(sierraSource, /Session reset hour ET/);
assert.match(sierraSource, /lastFeedDebug/);
assert.match(sierraSource, /parsedRi=%.2f/);
assertDynamicHpNames(sierraSource);
assert.doesNotMatch(sierraSource, /std::(?:min|max)\s*\(/, 'Sierra headers define min/max macros, so avoid std::min/std::max call syntax');
assertManualKinds(sierraSource);
assertNoPlatformApiTerms(sierraSource);

const ninjaSource = readFileSync(join(root, 'ninjatrader', 'RSLevelsDisplay.cs'), 'utf8');
assert.match(ninjaSource, /class RSLevelsDisplay : Indicator/);
assert.match(ninjaSource, /\/status/);
assert.match(ninjaSource, /format=rows/);
assert.match(ninjaSource, /\/stats\//);
assert.match(ninjaSource, /ParseStats/);
assert.match(ninjaSource, /FormatStats/);
assert.match(ninjaSource, /Draw\.HorizontalLine/);
assert.match(ninjaSource, /Draw\.Rectangle/);
assert.match(ninjaSource, /Draw\.TextFixed/);
assert.match(ninjaSource, /MaxLevels = 500/);
assert.match(ninjaSource, /ShowZoneFills/);
assert.match(ninjaSource, /ZoneFillOpacity/);
assert.match(ninjaSource, /LabelOffsetTicks/);
assert.match(ninjaSource, /string kind = parts\.Length >= 6/);
assert.match(ninjaSource, /Kind = kind/);
assert.match(ninjaSource, /zone-bull/);
assert.match(ninjaSource, /zone-bear/);
assertDynamicHpNames(ninjaSource);
assert.doesNotMatch(ninjaSource, /DashStyleHelper/);
assertManualKinds(ninjaSource);
assertNoPlatformApiTerms(ninjaSource);

const ninjaVarisSource = readFileSync(join(root, 'ninjatrader', 'VARISZones.cs'), 'utf8');
assert.match(ninjaVarisSource, /class VARISZones : Indicator/);
assert.match(ninjaVarisSource, /IAmTheLiquidity2/);
assert.match(ninjaVarisSource, /\/stats\//);
assert.match(ninjaVarisSource, /ParseRiskInterval/);
assert.match(ninjaVarisSource, /AddPlot\(Brushes\.Red, "VWAP"\)/);
assert.match(ninjaVarisSource, /Upper Level 1/);
assert.match(ninjaVarisSource, /Values\[0\]\[0\]/);
assert.match(ninjaVarisSource, /Volume\[0\]/);
assert.match(ninjaVarisSource, /TimeZoneInfo/);
assert.match(ninjaVarisSource, /ManualRiskInterval/);
assertNoPlatformApiTerms(ninjaVarisSource);

const quantowerSource = readFileSync(join(root, 'quantower', 'RSLevelsDisplayQuantower.cs'), 'utf8');
assert.match(quantowerSource, /class RSLevelsDisplayQuantower : Indicator/);
assert.match(quantowerSource, /\/status/);
assert.match(quantowerSource, /format=rows/);
assert.match(quantowerSource, /\/stats\//);
assert.match(quantowerSource, /ParseStats/);
assert.match(quantowerSource, /DrawStats/);
assert.match(quantowerSource, /OnPaintChart/);
assert.match(quantowerSource, /DrawLine/);
assert.match(quantowerSource, /DrawZoneFills/);
assert.match(quantowerSource, /FillRectangle/);
assert.match(quantowerSource, /MaxLevels = 500/);
assert.match(quantowerSource, /ShowZoneFills/);
assert.match(quantowerSource, /Levels\/stats refresh milliseconds/);
assert.match(quantowerSource, /RefreshMilliseconds = 1000/);
assert.match(quantowerSource, /IsHalfGap/);
assert.match(quantowerSource, /Half Gap/);
assert.match(quantowerSource, /DashStyle\.Dash/);
assert.match(quantowerSource, /ZoneFillOpacity/);
assert.match(quantowerSource, /LabelVerticalOffsetPixels/);
assert.match(quantowerSource, /string kind = parts\.Length >= 6/);
assert.match(quantowerSource, /Kind = kind/);
assert.match(quantowerSource, /zone-bull/);
assert.match(quantowerSource, /zone-bear/);
assertDynamicHpNames(quantowerSource);
assertManualKinds(quantowerSource);
assertNoPlatformApiTerms(quantowerSource);

const quantowerProject = readFileSync(join(root, 'quantower', 'RSLevels.csproj'), 'utf8');
assert.match(quantowerProject, /<TargetFramework>net10\.0<\/TargetFramework>/);
assert.match(quantowerProject, /System\.Drawing\.Common/);
assert.match(quantowerProject, /TradingPlatform\.BusinessLayer/);
assert.match(quantowerProject, /QuantowerRoot/);
assert.match(quantowerProject, /QuantowerVersion/);
assert.match(quantowerProject, /AppendTargetFrameworkToOutputPath/);
assert.match(quantowerProject, /AppendRuntimeIdentifierToOutputPath/);
const quantowerReadme = readFileSync(join(root, 'quantower', 'README.md'), 'utf8');
assert.match(quantowerProject, /QuantowerScriptsDir/);
assert.match(quantowerReadme, /RSLevels\.csproj/);
assert.match(quantowerReadme, /Status panel bottom offset pixels/);
assert.match(quantowerReadme, /QuantowerScriptsDir/);

const quantowerVarisSource = readFileSync(join(root, 'quantower', 'VARISZonesQuantower.cs'), 'utf8');
assert.match(quantowerVarisSource, /class VARISZonesQuantower : Indicator/);
assert.match(quantowerVarisSource, /\/stats\//);
assert.match(quantowerVarisSource, /ParseRiskInterval/);
assert.match(quantowerVarisSource, /AddLineSeries\("VWAP"/);
assert.match(quantowerVarisSource, /Upper Level 1/);
assert.match(quantowerVarisSource, /this\.Volume\(\)/);
assert.match(quantowerVarisSource, /this\.Time\(\)/);
assert.match(quantowerVarisSource, /BeginCloud/);
assert.match(quantowerVarisSource, /AddLineSeries\("VWAP Fill Anchor", Color\.Transparent/);
assert.match(quantowerVarisSource, /int upperInner3 = ShowFullRiskBands \? 3 : upperInner2;/);
assert.doesNotMatch(quantowerVarisSource, /BeginCloud\(0, [3-6],/, 'outer fills no longer anchor on VWAP');
assert.match(quantowerVarisSource, /ManualRiskInterval/);
assert.match(quantowerVarisSource, /StatusPanelBottomOffsetPixels/);
assertNoPlatformApiTerms(quantowerVarisSource);

const bookmapSource = readFileSync(join(root, 'bookmap', 'src', 'main', 'java', 'com', 'rslevels', 'bookmap', 'RSLevelsDisplayBookmap.java'), 'utf8');
assert.match(bookmapSource, /class RSLevelsDisplayBookmap implements CustomModule/);
assert.match(bookmapSource, /\/status/);
assert.match(bookmapSource, /format=rows/);
assert.match(bookmapSource, /\/stats\//);
assert.match(bookmapSource, /formatStatsSummary/);
assert.match(bookmapSource, /setHorizontalValueLinesInfo/);
assert.match(bookmapSource, /MAX_LEVELS = 500/);
assert.match(bookmapSource, /parts\.length >= 6/);
assert.match(bookmapSource, /COLOR_PINK/);
assert.match(bookmapSource, /new Color\(0, 188, 212\)/);
assert.match(bookmapSource, /new Color\(255, 255, 255\)/);
assert.match(bookmapSource, /zone-bull/);
assert.match(bookmapSource, /zone-bear/);
assertManualKinds(bookmapSource);
assertNoPlatformApiTerms(bookmapSource);

const bookmapVarisSource = readFileSync(join(root, 'bookmap', 'src', 'main', 'java', 'com', 'rslevels', 'bookmap', 'VARISZonesBookmap.java'), 'utf8');
assert.match(bookmapVarisSource, /class VARISZonesBookmap implements CustomModule, BarDataListener/);
assert.match(bookmapVarisSource, /IAmTheLiquidity2/);
assert.match(bookmapVarisSource, /\/stats\//);
assert.match(bookmapVarisSource, /parseRiskInterval/);
assert.match(bookmapVarisSource, /registerLine\("VARIS VWAP"/);
assert.match(bookmapVarisSource, /api\.registerIndicator\(name/);
assert.match(bookmapVarisSource, /Intervals\.INTERVAL_1_MINUTE/);
assert.match(bookmapVarisSource, /bar\.getVwap\(\)/);
assert.match(bookmapVarisSource, /bar\.getVolumeTotal\(\)/);
assert.match(bookmapVarisSource, /currentEasternSessionKey/);
assert.match(bookmapVarisSource, /manualRiskInterval/);
assertNoPlatformApiTerms(bookmapVarisSource);

const tradingViewSource = readFileSync(join(root, 'tradingview', 'rs-levels.pine'), 'utf8');
assert.match(tradingViewSource, /^indicator\(/m);
assertManualKinds(tradingViewSource);
assertDynamicHpNames(tradingViewSource);
assert.doesNotMatch(tradingViewSource, /\bstrategy\s*\(/i);
assert.doesNotMatch(tradingViewSource, /\bstrategy\./i);
assert.doesNotMatch(tradingViewSource, /\balertcondition\s*\(/i);
assert.doesNotMatch(tradingViewSource, /\brequest\./i);
assert.match(tradingViewSource, /IAmTheLiquidity2/);
assert.match(tradingViewSource, /statValue\(levelTextForChart\(payload\), "RI"\)/);

console.log('plugin documentation tests passed');

function assertManualKinds(source) {
  assert.match(source, /yellow-line/);
  assert.match(source, /red-line/);
  assert.match(source, /cat/);
}

function assertDynamicHpNames(source) {
  assert.match(source, /Dyn MHP/);
  assert.match(source, /Dyn HP/);
  assert.match(source, /OVNMHP/);
  assert.match(source, /OVNHP/);
}

function assertNoPlatformApiTerms(source) {
  for (const term of [
    'ord' + 'er',
    'acc' + 'ount',
    'flat' + 'ten',
    'can' + 'cel',
    'exec' + 'ution',
    'strat' + 'egy'
  ]) {
    assert.doesNotMatch(source, new RegExp('\\b' + term + '\\b', 'i'));
  }
}
