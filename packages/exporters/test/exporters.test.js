import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  createThinkorswimStudyExport,
  createTradingViewBundlePayloadExport,
  createTradingViewPayloadExport
} from '../src/index.js';

const row = {
  symbol: 'ES',
  capturedAt: '2026-06-19T14:29:59.500Z',
  stats: {
    dd: 0.66,
    riskInterval: 68.75,
    yellowLineDistance: 568.5,
    resilience: 73.82,
    monthlyResilience: 49.87,
    weeklyResilience: -29.29,
    mapCode: 'BLD'
  },
  levels: [
    { name: 'OVNHP', price: 7537, kind: 'hp', color: '#2962FF' },
    { name: 'DD Upper; bad|chars', price: 7579.75, kind: 'dd-band', color: '#29B6F6' },
    { name: 'DD Lower', price: 7506, kind: 'dd-band', color: '#29B6F6' },
    { name: 'BZT1', price: 7588, kind: 'zone-bull', color: '#4CAF50' },
    { name: 'BrZT1', price: 7612, kind: 'zone-bear', color: '#F06292' },
    { name: 'Yellow Line', price: 7598, kind: 'yellow-line', color: '#FFEB3B' },
    { name: 'Red Line', price: 7520, kind: 'red-line', color: '#F23645' },
    { name: 'horizontal_line', price: 7496, kind: 'red-line', color: '#F23645' },
    { name: 'horizontalLine', price: 7488, kind: 'redline', color: '#F23645' },
    { name: 'horizontal_line RedLine', price: 7480, kind: 'unknown', color: '#F23645' },
    { name: 'RL2', price: 7472, kind: 'reference', color: '#F23645' },
    { name: 'YL2', price: 7608, kind: 'unknown', color: '#FFEB3B' },
    { name: 'CAT', price: 7820, kind: 'cat', color: '#7E57C2' },
    { name: 'Dynamic MHP', price: 7715.75, kind: 'mhp' },
    { name: 'text Dyn HP : 7707.5 Liquidity Map', price: 7707.5, kind: 'hp' },
    { name: 'text SPY Open : 7,559 Liquidity Map', price: 7559, kind: 'open-close', color: '#E0E0E0' },
    { name: 'MidGap', price: 7569, kind: 'open-close' },
    { name: 'Bull Zone', price: 7566.4, kind: 'zone-bull' },
    { name: 'Bear Zone', price: 7556.2, kind: 'zone-bear' }
  ]
};

const payload = createTradingViewPayloadExport(row, { generatedAt: '2026-06-19T14:30:00.000Z' });
assert.match(payload, /^RSLEVELS\|2\|2026-06-19T14:30:00\.000Z\|ES\|2026-06-19T14:29:59\.500Z\|/);
assert.match(payload, /DD Upper bad chars,7579\.75,dd-band/);
assert.match(payload, /DD Lower,7506,dd-band/);
assert.match(payload, /Bull Zone Top 1,7588,zone-bull/);
assert.match(payload, /Bear Zone Top 1,7612,zone-bear/);
assert.match(payload, /Yellow Line,7598,yellow-line/);
assert.match(payload, /Red Line,7520,red-line/);
assert.match(payload, /Red Line,7496,red-line/);
assert.match(payload, /Red Line,7488,red-line/);
assert.match(payload, /Red Line,7480,red-line/);
assert.match(payload, /Red Line,7472,red-line/);
assert.match(payload, /Yellow Line,7608,yellow-line/);
assert.match(payload, /CAT,7820,cat/);
assert.match(payload, /Dyn MHP,7715\.75,mhp/);
assert.match(payload, /Dyn HP,7707\.5,hp/);
assert.match(payload, /Open,7559,open-close/);
assert.match(payload, /Half Gap,7569,open-close/);
assert.match(payload, /Bull Zone Top 2,7579\.75,zone-bull/);
assert.match(payload, /Bull Zone Bottom 2,7566\.4,zone-bull/);
assert.match(payload, /Bear Zone Top 2,7556\.2,zone-bear/);
assert.match(payload, /Bear Zone Bottom 2,7506,zone-bear/);
assert.doesNotMatch(payload, /Bull Zone,|Bear Zone,/);
assert.doesNotMatch(payload, /\bBZT\d*,|\bBZB\d*,|\bBrZT\d*,|\bBrZB\d*,/);
assert.doesNotMatch(payload, /MidGap|Mid Gap/);
assert.match(payload, /DD,0\.66,stat/);
assert.match(payload, /RI,68\.75,stat/);
// The yellow line's distance rides as a stat row next to RI.
assert.match(payload, /;RI,68\.75,stat;YL,568\.5,stat;/);
assert.match(payload, /Res,73\.82,stat/);
assert.match(payload, /MRes,49\.87,stat/);
assert.match(payload, /WRes,-29\.29,stat/);
assert.match(payload, /Map BLD,0,stat/);
assert.doesNotMatch(payload, /compactPayload|notes|tradingview-json|tradingview-bundle-json/);
assert.doesNotMatch(payload, /horizontal_line/);
assert.doesNotMatch(payload, /horizontalLine/);

const thinkorswimStudy = createThinkorswimStudyExport(row, { generatedAt: '2026-06-19T14:30:00.000Z' });
assert.match(thinkorswimStudy, /^# RS Levels for Thinkorswim/);
assert.match(thinkorswimStudy, /# Generated display-only study\. This script does not place or manage trades\./);
assert.match(thinkorswimStudy, /# Symbols: ES\n/);
assert.match(thinkorswimStudy, /# Captured ES: 2026-06-19T14:29:59\.500Z/);
assert.match(thinkorswimStudy, /declare upper;/);
assert.match(thinkorswimStudy, /input showDDBands = yes;/);
assert.match(thinkorswimStudy, /input showBullZones = yes;/);
assert.match(thinkorswimStudy, /plot L001 = if onES and showHP then 7537 else Double\.NaN;/);
assert.match(thinkorswimStudy, /L001\.SetDefaultColor\(CreateColor\(41, 98, 255\)\);/);
assert.match(thinkorswimStudy, /AddChartBubble\(showLabels and labelBar and onES and showHP, L001, "OVNHP \| " \+ AsPrice\(L001\)/);
assert.match(thinkorswimStudy, /input labelsInGutter = yes;/);
assert.match(thinkorswimStudy, /def labelBar = if labelsInGutter and hasGutter then IsNaN\(close\) and !IsNaN\(close\[1\]\) else lastRealBar;/);
// Plot values show as price-axis bubbles.
assert.doesNotMatch(thinkorswimStudy, /HideBubble/);
assert.match(thinkorswimStudy, /"Half Gap \| " \+ AsPrice/);
assert.match(thinkorswimStudy, /\.SetStyle\(Curve\.SHORT_DASH\);/);
assert.match(thinkorswimStudy, /AddCloud\(L\d{3}, L\d{3}, CreateColor\(76, 175, 80\), CreateColor\(76, 175, 80\)\);/);
assert.match(thinkorswimStudy, /AddCloud\(L\d{3}, L\d{3}, CreateColor\(240, 98, 146\), CreateColor\(240, 98, 146\)\);/);
assert.match(thinkorswimStudy, /AddLabel\(showStatus and onES, "RS Levels ES \| \d+ levels \| captured 2026-06-19T14:29:59\.500Z"/);
assert.match(thinkorswimStudy, /AddLabel\(showStats and onES, "RI 68\.75 \| Map BLD"/);
assert.doesNotMatch(thinkorswimStudy, /AddLabel\(showStats[^,]*, "[^"]*(?:DD|Res|MRes|WRes)/);
assert.doesNotMatch(thinkorswimStudy, /horizontal_line|horizontalLine|MidGap|Mid Gap/);
assert.match(thinkorswimStudy, /input showVaris = yes;/);
assert.match(thinkorswimStudy, /input manualRI = 25\.0;/);
assert.match(thinkorswimStudy, /input level1Multiplier = 0\.5;/);
assert.match(thinkorswimStudy, /input level2Multiplier = 1\.0;/);
assert.match(thinkorswimStudy, /input level3Multiplier = 2\.0;/);
assert.match(thinkorswimStudy, /input showFill1 = no;/);
assert.match(thinkorswimStudy, /input showFill2 = yes;/);
assert.match(thinkorswimStudy, /input showFill3 = no;/);
assert.match(thinkorswimStudy, /def varisPastedRI = if onES then 68\.75 else Double\.NaN;/);
assert.match(thinkorswimStudy, /def varisNewSession = CompoundValue\(1, GetYYYYMMDD\(\) != GetYYYYMMDD\(\)\[1\], yes\);/);
assert.match(thinkorswimStudy, /plot VarisVWAP = if showVwap then varisMid else Double\.NaN;/);
assert.match(thinkorswimStudy, /VarisVWAP\.SetDefaultColor\(CreateColor\(255, 0, 0\)\);/);
assert.match(thinkorswimStudy, /DefineGlobalColor\("VARIS Fill 2", CreateColor\(255, 255, 255\)\);/);
// Fills run to the nearest visible inner band, never all the way to VWAP for outer levels.
assert.match(thinkorswimStudy, /def varisInnerUpper3 = if showLevel2 then varisMid \+ varisBand2 else varisInnerUpper2;/);
assert.match(thinkorswimStudy, /AddCloud\(if varisFill2On then VarisUpper2 else Double\.NaN, if varisFill2On then varisInnerUpper2 else Double\.NaN,/);
assert.match(thinkorswimStudy, /AddCloud\(if varisFill3On then varisInnerLower3 else Double\.NaN, if varisFill3On then VarisLower3 else Double\.NaN,/);
assert.doesNotMatch(thinkorswimStudy, /AddCloud\(if varisFill[23]On then [^,]+, if varisFill[23]On then varisMid /);
assert.match(createThinkorswimStudyExport({ symbol: 'AAPL', levels: [{ name: 'HP', price: 200, kind: 'hp' }] }), /def varisSupported = no;/);
assert.match(createThinkorswimStudyExport({ symbol: 'NQ', levels: [{ name: 'HP', price: 200, kind: 'hp' }] }), /def varisPastedRI = Double\.NaN;\s+def varisSupported = onNQ;/);

const extensionContext = { URL };
vm.createContext(extensionContext);
vm.runInContext(readFileSync(new URL('../../../apps/browser-extension/src/shared.js', import.meta.url), 'utf8'), extensionContext);
const extensionThinkorswimStudy = extensionContext.RS_LEVELS.createThinkorswimStudy(payload, 'ES', {
  generatedAt: '2026-06-19T14:30:00.000Z'
});
const thinkorswimStructure = (source) => source.split('\n').filter((line) =>
  /^(?:plot L\d{3} =|AddCloud\(|AddLabel\(showStatus|AddLabel\(showStats)/.test(line)
);
assert.deepEqual(thinkorswimStructure(extensionThinkorswimStudy), thinkorswimStructure(thinkorswimStudy));
const varisBlock = (source) => source.slice(source.indexOf('# VARIS Zones'), source.indexOf('AddLabel(showStatus'));
assert.ok(varisBlock(thinkorswimStudy).length > 0);
assert.equal(varisBlock(extensionThinkorswimStudy), varisBlock(thinkorswimStudy));

const zoneLabelRow = {
  symbol: 'ES',
  levels: [
    { name: 'BZT1', price: 110, kind: 'zone-bull' },
    { name: 'BZB1', price: 100, kind: 'zone-bull' },
    { name: 'BrZT1', price: 130, kind: 'zone-bear' },
    { name: 'BrZB1', price: 120, kind: 'zone-bear' },
    { name: 'Bull Zone Top 2', price: 210, kind: 'zone-bull' },
    { name: 'Bull Zone Bottom 2', price: 200, kind: 'zone-bull' },
    { name: 'Bear Zone Top 2', price: 230, kind: 'zone-bear' },
    { name: 'Bear Zone Bottom 2', price: 220, kind: 'zone-bear' },
    { name: 'Demand', price: 300, kind: 'zone-bull' },
    { name: 'Supply', price: 310, kind: 'zone-bear' },
    { name: 'MidGap', price: 320, kind: 'open-close' }
  ]
};
for (const study of [
  createThinkorswimStudyExport(zoneLabelRow),
  extensionContext.RS_LEVELS.createThinkorswimStudy(createTradingViewPayloadExport(zoneLabelRow), 'ES')
]) {
  const plotPrices = new Map(Array.from(study.matchAll(/^plot (L\d{3}) = if [\w ]+ then ([\d.]+) else Double.NaN;/gm),
    ([, plotName, price]) => [plotName, Number(price)]));
  const labels = Array.from(study.matchAll(/^AddChartBubble\([^,]+, (L\d{3}), "([^"]+) \| "/gm),
    ([, plotName, name]) => [plotPrices.get(plotName), name]);
  assert.equal(plotPrices.size, zoneLabelRow.levels.length, 'every zone boundary keeps its price line');
  assert.equal(Array.from(study.matchAll(/^AddCloud\(L/gm)).length, 4, 'repeated zone pairs keep their fills');
  assert.deepEqual(labels, [
    [100, 'Bull Zone'], [130, 'Bear Zone'],
    [200, 'Bull Zone'], [230, 'Bear Zone'],
    [300, 'Bull Zone'], [310, 'Bear Zone'], [320, 'Half Gap']
  ], 'zone labels appear only at bull bottoms and bear tops, with standalone labels preserved');
}

const sanitizedThinkorswimStudy = createThinkorswimStudyExport({
  symbol: 'ES#\nplot INJECTED = close;',
  capturedAt: '2026-06-19T14:29:59.500Z\nAddOrder();',
  levels: [{ name: 'Bad " label \\ value\nplot INJECTED = close;', price: 123.45, kind: 'unknown' }]
}, { generatedAt: '2026-06-19T14:30:00.000Z' });
assert.doesNotMatch(sanitizedThinkorswimStudy, /\nplot INJECTED = close;/);
assert.doesNotMatch(sanitizedThinkorswimStudy, /Bad " label/);
assert.match(sanitizedThinkorswimStudy, /plot L001 = if onES and showOtherLevels then 123\.45 else Double\.NaN;/);
assert.equal(createThinkorswimStudyExport({ symbol: 'ES', levels: [] }), '');

const multiOvernightPayload = createTradingViewPayloadExport({
  symbol: 'ES',
  capturedAt: '2026-07-31T13:30:59.000Z',
  levels: [
    { name: 'OVNHP', price: 7565, kind: 'hp' },
    { name: 'OVNHP', price: 7548.75, kind: 'hp' },
    { name: 'OVNHP', price: 7565, kind: 'hp' },
    { name: 'OVNMHP', price: 7588.5, kind: 'mhp' },
    { name: 'OVNMHP', price: 7600.25, kind: 'mhp' },
    { name: 'OVNMHP', price: 7588.5, kind: 'mhp' }
  ]
}, { generatedAt: '2026-07-31T13:31:00.000Z' });
assert.equal((multiOvernightPayload.match(/OVNHP,/g) || []).length, 2);
assert.equal((multiOvernightPayload.match(/OVNMHP,/g) || []).length, 2);
assert.match(multiOvernightPayload, /OVNHP,7565,hp/);
assert.match(multiOvernightPayload, /OVNHP,7548\.75,hp/);
assert.match(multiOvernightPayload, /OVNMHP,7588\.5,mhp/);
assert.match(multiOvernightPayload, /OVNMHP,7600\.25,mhp/);

const mismatchedZoneSidePayload = createTradingViewPayloadExport({
  symbol: 'NQ',
  capturedAt: '2026-06-22T14:35:00.000Z',
  levels: [
    { name: 'DD', price: 30992.75, kind: 'dd-band' },
    { name: 'DD', price: 30460.25, kind: 'dd-band' },
    { name: 'Bear Zone', price: 30655.75, kind: 'zone-bull' },
    { name: 'Bull Zone', price: 30697.25, kind: 'zone-bear' },
    { name: 'BrZT4', price: 30380, kind: 'zone-bull' },
    { name: 'BZT4', price: 30992.75, kind: 'zone-bear' }
  ]
}, { generatedAt: '2026-06-22T14:35:01.000Z' });
assert.match(mismatchedZoneSidePayload, /Bear Zone Top 5,30655\.75,zone-bear/);
assert.match(mismatchedZoneSidePayload, /Bear Zone Bottom 5,30460\.25,zone-bear/);
assert.match(mismatchedZoneSidePayload, /Bull Zone Top 5,30992\.75,zone-bull/);
assert.match(mismatchedZoneSidePayload, /Bull Zone Bottom 5,30697\.25,zone-bull/);
assert.match(mismatchedZoneSidePayload, /Bear Zone Top 4,30380,zone-bear/);
assert.match(mismatchedZoneSidePayload, /Bull Zone Top 4,30992\.75,zone-bull/);
assert.doesNotMatch(mismatchedZoneSidePayload, /Bear Zone,|Bull Zone,/);
assert.doesNotMatch(mismatchedZoneSidePayload, /\bBZT\d*,|\bBZB\d*,|\bBrZT\d*,|\bBrZB\d*,/);

const malformedBearZonePayload = createTradingViewPayloadExport({
  symbol: 'ES',
  capturedAt: '2026-06-22T18:47:08.322Z',
  levels: [
    { name: 'DD', price: 7643.5715, kind: 'dd-band' },
    { name: 'DD', price: 7505.9285, kind: 'dd-band' },
    { name: 'Bea Zone Top 1', price: 7556.2, kind: 'zone-bull' }
  ]
}, { generatedAt: '2026-06-22T18:47:09.000Z' });
assert.match(malformedBearZonePayload, /Bear Zone Top 1,7556\.2,zone-bear/);
assert.doesNotMatch(malformedBearZonePayload, /Bull Zone Top 1,7556\.2,zone-bull/);
assert.doesNotMatch(malformedBearZonePayload, /Bea Zone/);

const genericManualLinePayload = createTradingViewPayloadExport({
  symbol: 'NQ',
  capturedAt: '2026-06-21T18:00:00.000Z',
  levels: [
    { name: 'Red Line', price: 30182, kind: 'unknown' },
    { name: 'Yellow Line', price: 30979, kind: 'reference' },
    { name: 'CAT', price: 31232.74, kind: 'open-close' }
  ]
}, { generatedAt: '2026-06-21T18:00:01.000Z' });
assert.match(genericManualLinePayload, /Red Line,30182,red-line/);
assert.match(genericManualLinePayload, /Yellow Line,30979,yellow-line/);
assert.match(genericManualLinePayload, /CAT,31232\.74,cat/);

const derivedRiskIntervalPayload = createTradingViewPayloadExport({
  symbol: 'MES',
  capturedAt: '2026-06-21T18:05:00.000Z',
  stats: { dd: 0.66 },
  levels: [
    { name: 'DD', price: 7643.5, kind: 'dd-band' },
    { name: 'DD', price: 7506, kind: 'dd-band' }
  ]
}, { generatedAt: '2026-06-21T18:05:01.000Z' });
assert.match(derivedRiskIntervalPayload, /RI,68\.75,stat/);

const manyLevels = {
  symbol: 'MES',
  capturedAt: '2026-06-19T14:29:59.500Z',
  levels: Array.from({ length: 120 }, (_item, index) => ({
    name: `BZT${index + 1}`,
    price: 7500 + index,
    kind: 'zone-bull'
  }))
};
assert.equal(createTradingViewPayloadExport(manyLevels).split(';').length, 120);
assert.equal(createTradingViewPayloadExport(manyLevels, { maxLevels: 10 }).split(';').length, 10);

const bundleSnapshot = {
  generatedAt: '2026-06-19T14:31:00.000Z',
  symbols: {
    MNQ: {
      symbol: 'MNQ',
      capturedAt: '2026-06-19T14:30:30.000Z',
      levels: [{ name: 'BrZT1', price: 30450, kind: 'zone-bear', color: '#F06292' }]
    },
    MES: row,
    SPY: {
      symbol: 'SPY',
      capturedAt: '2026-06-19T14:30:30.000Z',
      levels: [{ name: 'PrevDayClose', price: 740.96, kind: 'open-close' }]
    },
    QQQ: {
      symbol: 'QQQ',
      capturedAt: '2026-06-19T14:30:30.000Z',
      levels: [{ name: 'LastOpen', price: 747.76, kind: 'open-close' }]
    }
  }
};
const bundlePayload = createTradingViewBundlePayloadExport(bundleSnapshot, { generatedAt: '2026-06-19T14:31:05.000Z' });
assert.match(bundlePayload, /^RSLEVELS\|2\|2026-06-19T14:31:05\.000Z\|ES\|2026-06-19T14:29:59\.500Z\|/);
assert.match(bundlePayload, /\|NQ\|2026-06-19T14:30:30\.000Z\|Bear Zone Top 1,30450,zone-bear/);
assert.match(bundlePayload, /Map BLD,0,stat/);
assert.doesNotMatch(bundlePayload, /\|SPY\|/);
assert.doesNotMatch(bundlePayload, /\|QQQ\|/);
assert.doesNotMatch(bundlePayload, /compactPayload|notes|tradingview-json|tradingview-bundle-json/);

console.log('exporter tests passed');
