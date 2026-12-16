const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const root = join(__dirname, '..');

const sharedContext = { URL };
vm.createContext(sharedContext);
vm.runInContext(readFileSync(join(root, 'src', 'shared.js'), 'utf8'), sharedContext);

const settings = sharedContext.RS_LEVELS.cleanSettings({
  serviceUrl: ' http://127.0.0.1:8765/// ',
  endpointPatterns: ' level\n\nzone,ddband ',
  maxCaptureBytes: 0
});

assert.equal(settings.serviceUrl, 'http://127.0.0.1:8765');
assert.equal(Object.hasOwn(settings, 'captureEnabled'), false);
assert.equal(JSON.stringify(settings.endpointPatterns), JSON.stringify(['level', 'zone', 'ddband']));
assert.equal(settings.maxCaptureBytes, 1024);
assert.equal(sharedContext.RS_LEVELS.defaults.settingsVersion, 6);
// The popup's line per chart clock read.
assert.equal(
  sharedContext.RS_LEVELS.seriesClockChartsText([
    { index: 0, chart: 'F.US.ENQZ26', resolution: '1', active: true, source: 'candles', candleS: 1_800_000_060, skewS: 1503 },
    { index: 1, chart: 'F.US.EPZ26', resolution: '1', source: 'studies', studyS: 1_800_000_000, skewS: -12 },
    { index: 2, chart: 'F.US.EPZ26', resolution: '1', source: 'failed' }
  ]),
  'F.US.ENQZ26 #0 active 1m: candles 08:01:00Z (+1503 s); F.US.EPZ26 #1 1m: studies 08:00:00Z (-12 s); F.US.EPZ26 #2 1m: failed none'
);
assert.equal(Object.hasOwn(sharedContext.RS_LEVELS.defaults, 'captureEnabled'), false);
assert.equal(Object.hasOwn(sharedContext.RS_LEVELS.cleanSettings({ captureEnabled: false }), 'captureEnabled'), false);
assert.ok(sharedContext.RS_LEVELS.defaults.endpointPatterns.includes('chart'));
assert.ok(sharedContext.RS_LEVELS.defaults.endpointPatterns.includes('indicator'));
assert.ok(sharedContext.RS_LEVELS.defaults.endpointPatterns.includes('hpa'));
assert.ok(sharedContext.RS_LEVELS.defaults.endpointPatterns.includes('tview/settings'));
assert.ok(sharedContext.RS_LEVELS.defaults.endpointPatterns.includes('tview/indicators'));
assert.ok(!sharedContext.RS_LEVELS.defaults.endpointPatterns.includes('history'));
assert.ok(sharedContext.RS_LEVELS.defaults.endpointPatterns.includes('liq-map'));
assert.ok(sharedContext.RS_LEVELS.defaults.endpointPatterns.includes('dyn-hp'));
assert.equal(JSON.stringify(sharedContext.RS_LEVELS.defaults.symbols), JSON.stringify(['ES', 'NQ']));
assert.deepEqual(
  sharedContext.RS_LEVELS.migrateSettings({ settingsVersion: 1, endpointPatterns: ['level'] }).endpointPatterns,
  sharedContext.RS_LEVELS.mergeEndpointPatterns(['level'], sharedContext.RS_LEVELS.defaults.endpointPatterns)
);
assert.equal(Object.hasOwn(sharedContext.RS_LEVELS.migrateSettings({ settingsVersion: 5, captureEnabled: false }), 'captureEnabled'), false);
assert.equal(sharedContext.RS_LEVELS.cleanSettings({ maxCaptureBytes: 99999999 }).maxCaptureBytes, 5 * 1024 * 1024);
// The series fast path: 1 s by default, never under half a second, never over a minute.
assert.equal(sharedContext.RS_LEVELS.cleanSettings({}).seriesLiveMs, 1000);
assert.equal(sharedContext.RS_LEVELS.cleanSettings({ seriesLiveMs: 100 }).seriesLiveMs, 500);
assert.equal(sharedContext.RS_LEVELS.cleanSettings({ seriesLiveMs: 2500.7 }).seriesLiveMs, 2500);
assert.equal(sharedContext.RS_LEVELS.cleanSettings({ seriesLiveMs: 1e9 }).seriesLiveMs, 60000);
assert.equal(sharedContext.RS_LEVELS.cleanSettings({ seriesLiveMs: 'x' }).seriesLiveMs, 1000);
assert.equal(sharedContext.RS_LEVELS.cleanSettings({ seriesLiveMs: '' }).seriesLiveMs, 1000, 'an emptied field');
assert.throws(() => sharedContext.RS_LEVELS.cleanServiceUrl('ftp://example.test'), /http or https/);
assert.throws(() => sharedContext.RS_LEVELS.cleanServiceUrl('not a url'), /Invalid URL/);
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('F.US.EPU26'), 'MES');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('F.US.EPU'), 'MES');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('F.US.EPZ26'), 'MES');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('F.US.EPH27'), 'MES');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('MESH27'), 'MES');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('ESU'), 'MES');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('F.US.ENQU26'), 'MNQ');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('F.US.ENQU'), 'MNQ');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('F.US.ENQZ26'), 'MNQ');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('F.US.ENQH27'), 'MNQ');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('MNQH27'), 'MNQ');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('NQU'), 'MNQ');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('SPY'), 'SPY');
assert.equal(sharedContext.RS_LEVELS.normalizeDisplaySymbol('QQQ'), 'QQQ');
assert.equal(sharedContext.RS_LEVELS.publicDisplaySymbol('MES'), 'ES');
assert.equal(sharedContext.RS_LEVELS.publicDisplaySymbol('F.US.EPU26'), 'ES');
assert.equal(sharedContext.RS_LEVELS.publicDisplaySymbol('MNQ'), 'NQ');
assert.equal(sharedContext.RS_LEVELS.publicDisplaySymbol('F.US.ENQU26'), 'NQ');
assert.equal(sharedContext.RS_LEVELS.tradingViewCopyIssue({ levelCount: 2, source: { connected: true, state: 'live' } }), '');
assert.equal(sharedContext.RS_LEVELS.tradingViewBundleCopyIssue({ levelCount: 2, source: { connected: true, state: 'live' } }), '');
assert.equal(sharedContext.RS_LEVELS.symbolLevelCount({
  levelCount: 3,
  symbolSummaries: [{ symbol: 'ES', levelCount: 3 }]
}, 'ES'), 3);
assert.match(sharedContext.RS_LEVELS.tradingViewCopyIssue({ levelCount: 0, source: { connected: false, state: 'waiting' } }), /No captured display data/);
assert.match(sharedContext.RS_LEVELS.tradingViewBundleCopyIssue({ levelCount: 0, source: { connected: false, state: 'waiting' } }), /No captured display data/);
assert.equal(sharedContext.RS_LEVELS.hasAnyDisplayData({
  levelCount: 0,
  symbolSummaries: [{ symbol: 'ES', levelCount: 0, stats: { mapCode: 'BLD' } }]
}), true);
assert.equal(sharedContext.RS_LEVELS.summaryHasDisplayData({ levelCount: 0, stats: { dd: 0 } }), true);
assert.equal(sharedContext.RS_LEVELS.tradingViewBundleCopyIssue({
  levelCount: 0,
  source: { connected: true, state: 'capturing' },
  symbolSummaries: [{ symbol: 'ES', levelCount: 0, stats: { mapCode: 'BLD' } }]
}), '');
assert.equal(sharedContext.RS_LEVELS.selectedSymbolIssue({
  levelCount: 0,
  symbolSummaries: [{ symbol: 'ES', levelCount: 0, stats: { mapCode: 'BLD' } }]
}, 'ES'), '');
assert.match(sharedContext.RS_LEVELS.selectedSymbolIssue({
  levelCount: 3,
  symbolSummaries: [{ symbol: 'NQ', levelCount: 3 }]
}, 'ES'), /ES/);
assert.match(sharedContext.RS_LEVELS.tradingViewCopyIssue({ levelCount: 2, source: { connected: false, state: 'stale' } }), /stale/);
assert.match(sharedContext.RS_LEVELS.tradingViewCopyIssue({ levelCount: 2, source: { connected: false, state: 'waiting' } }), /not live/);
assert.match(sharedContext.RS_LEVELS.tradingViewBundleCopyIssue({ levelCount: 2, source: { connected: false, state: 'waiting' } }), /not live/);
const ambiguousTradingViewTabs = [
  { id: 30, current: false },
  { id: 31, current: false }
];
assert.equal(sharedContext.RS_LEVELS.preferredTradingViewTabId(ambiguousTradingViewTabs), 0);
assert.equal(sharedContext.RS_LEVELS.preferredTradingViewTabId(ambiguousTradingViewTabs, 31), 31);
assert.equal(sharedContext.RS_LEVELS.preferredTradingViewTabId([{ id: 30, current: false }]), 30);
assert.equal(sharedContext.RS_LEVELS.preferredTradingViewTabId([
  { id: 30, current: false },
  { id: 31, current: true }
]), 31);
assert.equal(sharedContext.RS_LEVELS.preferredTradingViewTabId(ambiguousTradingViewTabs, 99), 0);
const bundlePayload = sharedContext.RS_LEVELS.cleanTradingViewPayload('RSLEVELS|2|2026-06-21T03:47:05.860Z|ES|2026-06-21T03:47:02.097Z|OVNHP,7565,hp;DD,0.66,stat|NQ|2026-06-21T03:47:02.097Z|OVNMHP,30475,mhp;Map BLD,0,stat');
assert.match(bundlePayload, /^RSLEVELS\|2\|/);
const singlePayload = sharedContext.RS_LEVELS.cleanTradingViewPayload('RSLEVELS|2|2026-06-21T03:47:05.860Z|NQ|2026-06-21T03:47:02.097Z|OVNMHP,30475,mhp');
assert.match(singlePayload, /\|NQ\|/);
const stockPayload = sharedContext.RS_LEVELS.cleanTradingViewPayload('RSLEVELS|2|2026-07-09T20:08:23.000Z|NVDA|2026-07-09T20:08:22.000Z|HP,202.5,hp;MHP,205,mhp;Map BLD,0,stat');
assert.match(stockPayload, /\|NVDA\|/);
const generatedNqStudy = sharedContext.RS_LEVELS.createThinkorswimStudy(bundlePayload, 'NQ', {
  generatedAt: '2026-08-26T23:41:00.000Z'
});
assert.match(generatedNqStudy, /^# RS Levels for Thinkorswim/);
assert.match(generatedNqStudy, /# Symbols: NQ\n/);
assert.match(generatedNqStudy, /# Generated: 2026-08-26T23:41:00\.000Z/);
assert.match(generatedNqStudy, /plot L001 = if onNQ and showMHP then 30475 else Double\.NaN;/);
assert.match(generatedNqStudy, /AddLabel\(showStats and onNQ, "Map BLD"/);
assert.doesNotMatch(generatedNqStudy, /AddLabel\(showStats, "[^"]*(?:DD|Res|MRes|WRes)/);
const generatedAllStudy = sharedContext.RS_LEVELS.createThinkorswimStudy(bundlePayload, 'ALL');
assert.match(generatedAllStudy, /# Symbols: ES, NQ\n/);
assert.match(generatedAllStudy, /def onES = if chartFamily == chartFamily\.Auto then \(GetSymbol\(\) == "\/ES:XCME" or GetSymbol\(\) == "\/MES:XCME"\) else chartFamily == chartFamily\.ES;/);
assert.match(generatedAllStudy, /def onNQ = if chartFamily == chartFamily\.Auto then \(GetSymbol\(\) == "\/NQ:XCME" or GetSymbol\(\) == "\/MNQ:XCME"\) else chartFamily == chartFamily\.NQ;/);
assert.match(generatedAllStudy, /plot L\d{3} = if onES and /);
assert.match(generatedAllStudy, /plot L\d{3} = if onNQ and /);
assert.equal((generatedAllStudy.match(/^plot L\d{3} =/gm) || []).length, new Set(generatedAllStudy.match(/^plot L\d{3}/gm)).size, 'plot names stay unique across symbols');
assert.throws(() => sharedContext.RS_LEVELS.createThinkorswimStudy(bundlePayload, 'SPY'), /No current SPY levels/);
const stockStudy = sharedContext.RS_LEVELS.createThinkorswimStudy(stockPayload, 'ALL');
assert.match(stockStudy, /def onNVDA = chartFamily == chartFamily\.Auto and GetSymbol\(\) == "NVDA";/);
assert.match(stockStudy, /def varisSupported = no;/);
const thinkorswimStudy = sharedContext.RS_LEVELS.cleanThinkorswimStudy('# RS Levels for Thinkorswim\n\ndeclare upper;\n\nplot L001 = 123.45;\n');
assert.match(thinkorswimStudy, /^# RS Levels for Thinkorswim/);
assert.ok(thinkorswimStudy.endsWith('\n'));
assert.throws(() => sharedContext.RS_LEVELS.cleanThinkorswimStudy('declare upper;'), /unsupported Thinkorswim study/);
assert.throws(() => sharedContext.RS_LEVELS.cleanThinkorswimStudy('# RS Levels for Thinkorswim\n\nplot L001 = 123.45;'), /unsupported Thinkorswim study/);
assert.throws(() => sharedContext.RS_LEVELS.cleanThinkorswimStudy(''), /invalid Thinkorswim study/);
const blockedThinkorswimTerm = 'Add' + 'Ord' + 'er';
assert.throws(
  () => sharedContext.RS_LEVELS.cleanThinkorswimStudy(`# RS Levels for Thinkorswim\n\ndeclare upper;\n${blockedThinkorswimTerm}();`),
  /unsupported Thinkorswim study/
);
const stockSnapshot = sharedContext.RS_LEVELS.captureToTradingViewSnapshot({
  capturedAt: '2026-07-09T20:08:23.000Z',
  body: JSON.stringify({
    symbol: 'NASDAQ:NVDA',
    capturedAt: '2026-07-09T20:08:22.000Z',
    levels: [
      { name: 'HP', price: 202.5, kind: 'hp' },
      { name: 'MHP', price: 205, kind: 'mhp' }
    ],
    stats: { NVDA: { mapCode: 'BLD' } }
  })
});
assert.deepEqual(Array.from(stockSnapshot.symbols, (row) => row.symbol), ['NVDA']);
const stockScopedPayload = sharedContext.RS_LEVELS.tradingViewPayloadFromSnapshot(stockSnapshot, 'NVDA');
assert.match(stockScopedPayload, /HP,202\.5,hp/);
assert.match(stockScopedPayload, /MHP,205,mhp/);
assert.match(stockScopedPayload, /Map BLD,0,stat/);
const multiOvernightSnapshot = sharedContext.RS_LEVELS.captureToTradingViewSnapshot({
  capturedAt: '2026-07-31T13:31:00.000Z',
  body: JSON.stringify({
    symbol: 'MES',
    capturedAt: '2026-07-31T13:30:59.000Z',
    levels: [
      { name: 'OVNHP', price: 7565, kind: 'hp' },
      { name: 'OVNHP', price: 7548.75, kind: 'hp' },
      { name: 'OVNMHP', price: 7588.5, kind: 'mhp' },
      { name: 'OVNMHP', price: 7600.25, kind: 'mhp' },
      { name: 'Dynamic MHP', price: 7715.75, kind: 'mhp' },
      { name: 'Dynamic HP', price: 7707.5, kind: 'hp' }
    ],
    chartLines: [
      { index: 'ES', text: 'OVNHP', price: 7565, kind: 'hp' },
      { index: 'ES', text: 'OVNMHP', price: 7588.5, kind: 'mhp' }
    ]
  })
});
const multiOvernightPayload = sharedContext.RS_LEVELS.tradingViewPayloadFromSnapshot(multiOvernightSnapshot, 'ES');
assert.equal((multiOvernightPayload.match(/OVNHP,/g) || []).length, 2);
assert.equal((multiOvernightPayload.match(/OVNMHP,/g) || []).length, 2);
assert.match(multiOvernightPayload, /OVNHP,7565,hp/);
assert.match(multiOvernightPayload, /OVNHP,7548\.75,hp/);
assert.match(multiOvernightPayload, /OVNMHP,7588\.5,mhp/);
assert.match(multiOvernightPayload, /OVNMHP,7600\.25,mhp/);
assert.match(multiOvernightPayload, /Dyn MHP,7715\.75,mhp/);
assert.match(multiOvernightPayload, /Dyn HP,7707\.5,hp/);
const localSnapshot = sharedContext.RS_LEVELS.captureToTradingViewSnapshot({
  capturedAt: '2026-06-21T03:47:05.860Z',
  body: JSON.stringify({
    symbol: 'MES',
    capturedAt: '2026-06-21T03:47:02.097Z',
    levels: [
      { name: 'text SPY Open : 7559 Liquidity Map', price: 7559, kind: 'open-close' },
      { name: 'MidGap', price: 7569, kind: 'open-close' },
      { name: 'DD', price: 7579.75, kind: 'dd-band' },
      { name: 'DD', price: 7506, kind: 'dd-band' },
      { name: 'Bull Zone', price: 7566.4, kind: 'zone-bull' },
      { name: 'Bear Zone', price: 7556.2, kind: 'zone-bear' },
      { name: 'Yellow Line', price: 7598, kind: 'yellow-line' },
      { name: 'Red Line', price: 7520, kind: 'red-line' },
      { symbol: 'F.US.ENQU26', name: 'OVNMHP', price: 30475, kind: 'mhp' },
      { symbol: 'F.US.ENQU26', name: 'CAT', price: 31232.74, kind: 'cat' },
      { symbol: 'F.US.ENQU26', name: 'horizontalLine', price: 30380, kind: 'redline', color: '#F23645' },
      { symbol: 'F.US.ENQU26', name: 'horizontal_line RedLine', price: 30182, kind: 'unknown', color: '#F23645' },
      { symbol: 'F.US.ENQU26', name: 'RL2', price: 30090, kind: 'reference', color: '#F23645' },
      { symbol: 'F.US.ENQU26', name: 'YL2', price: 30979, kind: 'unknown', color: '#FFEB3B' },
      { symbol: 'SPY', name: 'Open', price: 740, kind: 'open-close' }
    ],
    stats: {
      ES: { dd: 0.66, riskInterval: 68.75, yellowLineDistance: 568.5, resilience: 14.47, monthlyResilience: 19.87, mapCode: 'BLD' },
      NQ: { dd: 0.66, riskInterval: 266.25, resilience: 73.82, monthlyResilience: 49.87, weeklyResilience: -29.29, mapCode: 'BLD' }
    },
    zoneRectangles: [
      { index: 'ES', chart: 'F.US.EPU26', top: 7571.5, bottom: 7566.4, color: '#555555', source: 'chart_shape' },
      { index: 'ES', chart: 'F.US.EPU26', top: 7556.2, bottom: 7548, color: '#555555', source: 'chart_shape' }
    ]
  })
});
assert.equal(JSON.stringify(localSnapshot.symbols.map((row) => row.symbol)), JSON.stringify(['ES', 'NQ', 'SPY']));
const localPayload = sharedContext.RS_LEVELS.tradingViewPayloadFromSnapshot(localSnapshot, 'ALL');
assert.match(localPayload, /^RSLEVELS\|2\|2026-06-21T03:47:02\.097Z\|ES\|/);
assert.match(localPayload, /Open,7559,open-close/);
assert.match(localPayload, /Half Gap,7569,open-close/);
assert.match(localPayload, /Bull Zone Top 1,7571\.5,zone-bull/);
assert.match(localPayload, /Bull Zone Bottom 1,7566\.4,zone-bull/);
assert.match(localPayload, /Bear Zone Top 1,7556\.2,zone-bear/);
assert.match(localPayload, /Bear Zone Bottom 1,7548,zone-bear/);
assert.doesNotMatch(localPayload, /Bull Zone Top 1,7579\.75,zone-bull/);
assert.doesNotMatch(localPayload, /Bear Zone Bottom 1,7506,zone-bear/);
assert.doesNotMatch(localPayload, /Bull Zone,|Bear Zone,/);
assert.doesNotMatch(localPayload, /\bBZT\d*,|\bBZB\d*,|\bBrZT\d*,|\bBrZB\d*,/);
assert.match(localPayload, /Yellow Line,7598,yellow-line/);
assert.match(localPayload, /Red Line,7520,red-line/);
assert.match(localPayload, /DD,0\.66,stat/);
assert.match(localPayload, /RI,68\.75,stat/);
assert.match(localPayload, /;RI,68\.75,stat;YL,568\.5,stat/);
assert.match(localPayload, /Res,14\.47,stat/);
assert.match(localPayload, /MRes,19\.87,stat/);
assert.match(localPayload, /Map BLD,0,stat/);
assert.match(localPayload, /\|NQ\|2026-06-21T03:47:02\.097Z\|OVNMHP,30475,mhp/);
assert.match(localPayload, /CAT,31232\.74,cat/);
assert.match(localPayload, /Red Line,30380,red-line/);
assert.match(localPayload, /Red Line,30182,red-line/);
assert.match(localPayload, /Red Line,30090,red-line/);
assert.match(localPayload, /Yellow Line,30979,yellow-line/);
assert.match(localPayload, /RI,266\.25,stat/);
assert.equal((localPayload.match(/YL,[^,]*,stat/g) || []).length, 1, 'NQ has no captured YL distance: no YL stat row');
assert.match(localPayload, /WRes,-29\.29,stat/);
assert.doesNotMatch(localPayload, /MidGap|Mid Gap/);
assert.match(localPayload, /\|SPY\|[^|]+\|Open,740,open-close/);
assert.match(sharedContext.RS_LEVELS.tradingViewPayloadFromSnapshot(localSnapshot, 'NQ'), /^RSLEVELS\|2\|[^|]+\|NQ\|/);
const generatedEsStudy = sharedContext.RS_LEVELS.createThinkorswimStudy(localPayload, 'ES', {
  generatedAt: '2026-08-26T23:42:00.000Z'
});
assert.match(generatedEsStudy, /plot L001 = if onES and showOpenClose then 7559 else Double\.NaN;/);
assert.match(generatedEsStudy, /\.SetStyle\(Curve\.SHORT_DASH\);/);
assert.match(generatedEsStudy, /AddCloud\(L\d{3}, L\d{3}, CreateColor\(76, 175, 80\), CreateColor\(76, 175, 80\)\);/);
assert.match(generatedEsStudy, /AddCloud\(L\d{3}, L\d{3}, CreateColor\(240, 98, 146\), CreateColor\(240, 98, 146\)\);/);
assert.match(generatedEsStudy, /AddLabel\(showStats and onES, "RI 68\.75 \| Map BLD"/);

const mismatchedZoneSideSnapshot = sharedContext.RS_LEVELS.captureToTradingViewSnapshot({
  capturedAt: '2026-06-22T14:35:00.000Z',
  body: JSON.stringify({
    symbol: 'F.US.ENQU26',
    capturedAt: '2026-06-22T14:35:00.000Z',
    levels: [
      { name: 'DD', price: 30992.75, kind: 'dd-band' },
      { name: 'DD', price: 30460.25, kind: 'dd-band' },
      { name: 'Bear Zone', price: 30655.75, kind: 'zone-bull' },
      { name: 'Bull Zone', price: 30697.25, kind: 'zone-bear' },
      { name: 'BrZT4', price: 30380, kind: 'zone-bull' },
      { name: 'BZT4', price: 30992.75, kind: 'zone-bear' }
    ]
  })
});
const mismatchedZoneSidePayload = sharedContext.RS_LEVELS.tradingViewPayloadFromSnapshot(mismatchedZoneSideSnapshot, 'NQ');
assert.match(mismatchedZoneSidePayload, /Bear Zone Top 5,30655\.75,zone-bear/);
assert.match(mismatchedZoneSidePayload, /Bear Zone Bottom 5,30460\.25,zone-bear/);
assert.match(mismatchedZoneSidePayload, /Bull Zone Top 5,30992\.75,zone-bull/);
assert.match(mismatchedZoneSidePayload, /Bull Zone Bottom 5,30697\.25,zone-bull/);
assert.match(mismatchedZoneSidePayload, /Bear Zone Top 4,30380,zone-bear/);
assert.match(mismatchedZoneSidePayload, /Bull Zone Top 4,30992\.75,zone-bull/);
assert.doesNotMatch(mismatchedZoneSidePayload, /Bear Zone,|Bull Zone,/);
assert.doesNotMatch(mismatchedZoneSidePayload, /\bBZT\d*,|\bBZB\d*,|\bBrZT\d*,|\bBrZB\d*,/);

const malformedBearZoneSnapshot = sharedContext.RS_LEVELS.captureToTradingViewSnapshot({
  capturedAt: '2026-06-22T18:47:08.322Z',
  body: JSON.stringify({
    symbol: 'MES',
    capturedAt: '2026-06-22T18:47:08.322Z',
    levels: [
      { name: 'DD', price: 7643.5715, kind: 'dd-band' },
      { name: 'DD', price: 7505.9285, kind: 'dd-band' },
      { name: 'Bea Zone Top 1', price: 7556.2, kind: 'zone-bull' }
    ]
  })
});
const malformedBearZonePayload = sharedContext.RS_LEVELS.tradingViewPayloadFromSnapshot(malformedBearZoneSnapshot, 'ES');
assert.match(malformedBearZonePayload, /Bear Zone Top 1,7556\.2,zone-bear/);
assert.doesNotMatch(malformedBearZonePayload, /Bull Zone Top 1,7556\.2,zone-bull/);
assert.doesNotMatch(malformedBearZonePayload, /Bea Zone/);

const derivedRiSnapshot = sharedContext.RS_LEVELS.captureToTradingViewSnapshot({
  capturedAt: '2026-06-21T03:48:01.000Z',
  body: JSON.stringify({
    symbol: 'MES',
    capturedAt: '2026-06-21T03:48:00.000Z',
    levels: [
      { name: 'DD', price: 7643.5, kind: 'dd-band' },
      { name: 'DD', price: 7506, kind: 'dd-band' }
    ],
    stats: {
      ES: { dd: 0.66 }
    }
  })
});
const derivedRiPayload = sharedContext.RS_LEVELS.tradingViewPayloadFromSnapshot(derivedRiSnapshot, 'ES');
assert.match(derivedRiPayload, /RI,68\.75,stat/);

const chartLineOnlySnapshot = sharedContext.RS_LEVELS.captureToTradingViewSnapshot({
  capturedAt: '2026-06-21T03:48:05.860Z',
  body: JSON.stringify({
    type: 'rs_snapshot',
    source: 'page-reader',
    capturedAt: '2026-06-21T03:48:02.097Z',
    chartLines: [
      { index: 'ES', chart: 'F.US.EPU26', price: 7598, color: '#ffeb3b' },
      { index: 'ES', chart: 'F.US.EPU26', price: 7632, color: '#ffeb3b' },
      { index: 'ES', chart: 'F.US.EPU26', text: 'RL', price: 7520, linecolor: 'rgb(242, 54, 69)' },
      { index: 'ES', chart: 'F.US.EPU26', text: 'RL2', price: 7516, linecolor: 'rgb(242, 54, 69)' },
      { index: 'ES', chart: 'F.US.EPU26', text: 'YL2', price: 7608, linecolor: '#ffeb3b' },
      { index: 'NQ', chart: 'F.US.ENQU26', name: 'horizontal_line', price: 30380, color: '#f23645' },
      { index: 'NQ', chart: 'F.US.ENQU26', text: 'CAT', price: 31232.74, color: '#7e57c2' },
      { index: 'SPY', chart: 'SPY', text: 'PrevDayClose', price: 722.51 }
    ],
    referenceLines: [
      { index: 'ES', name: 'Red Line', price: 7496, color: '#f23645' }
    ]
  })
});
const chartLineOnlyPayload = sharedContext.RS_LEVELS.tradingViewPayloadFromSnapshot(chartLineOnlySnapshot, 'ALL');
assert.match(chartLineOnlyPayload, /Yellow Line,7598,yellow-line/);
assert.match(chartLineOnlyPayload, /Yellow Line,7632,yellow-line/);
assert.match(chartLineOnlyPayload, /Red Line,7520,red-line/);
assert.match(chartLineOnlyPayload, /Red Line,7516,red-line/);
assert.match(chartLineOnlyPayload, /Yellow Line,7608,yellow-line/);
assert.match(chartLineOnlyPayload, /Red Line,7496,red-line/);
assert.match(chartLineOnlyPayload, /Red Line,30380,red-line/);
assert.match(chartLineOnlyPayload, /CAT,31232\.74,cat/);
assert.doesNotMatch(chartLineOnlyPayload, /horizontal_line/);
assert.doesNotMatch(chartLineOnlyPayload, /horizontalLine/);
assert.match(chartLineOnlyPayload, /\|SPY\|[^|]+\|Prev Close,722\.51,open-close/);

assert.throws(
  () => sharedContext.RS_LEVELS.cleanTradingViewPayload('RS' + 'LEVELS|1|MES|2026-06-21T03:12:03.127Z|OVNHP,7565.00,hp'),
  /unsupported export format/
);
assert.throws(
  () => sharedContext.RS_LEVELS.cleanTradingViewPayload('RSLEVELS|2|2026-06-21T03:47:05.860Z|NASDAQ:NVDA|2026-06-21T03:47:02.097Z|HP,202.5,hp'),
  /unsupported symbol/
);
assert.throws(
  () => sharedContext.RS_LEVELS.cleanTradingViewPayload('RSLEVELS|2|2026-06-21T03:47:05.860Z|ES|2026-06-21T03:47:02.097Z|OVNHP,not-a-price,hp'),
  /invalid level rows/
);
assert.throws(
  () => sharedContext.RS_LEVELS.cleanTradingViewPayload('RSLEVELS|2|2026-06-21T03:47:05.860Z|ES|2026-06-21T03:47:02.097Z|OVNHP 7565 hp'),
  /invalid level rows/
);

const rulesContext = { URL };
vm.createContext(rulesContext);
vm.runInContext(readFileSync(join(root, 'src', 'capture-rules.js'), 'utf8'), rulesContext);

const rules = rulesContext.RS_LEVELS_CAPTURE_RULES;
assert.equal(rules.isAllowedCaptureUrl('https://example.test/api/levels/MES', ['levels']), true);
assert.equal(rules.isAllowedCaptureUrl('https://example.test/api/profile', ['levels']), false);
assert.equal(rules.isAllowedCaptureUrl('', ['levels']), false);
assert.equal(rules.endpointFromUrl('/api/levels/MES', 'https://example.test/chart'), '/api/levels/MES');
assert.equal(rules.endpointFromUrl('not a url', ''), 'not a url');
assert.equal(rules.isTextLikeContentType('application/json; charset=utf-8'), true);
assert.equal(rules.isTextLikeContentType('application/problem+json'), true);
assert.equal(rules.isTextLikeContentType('text/plain'), true);
assert.equal(rules.isTextLikeContentType(''), true);
assert.equal(rules.isTextLikeContentType('image/png'), false);
assert.equal(rules.isTextLikeContentType('application/octet-stream'), false);

console.log('browser extension logic tests passed');
