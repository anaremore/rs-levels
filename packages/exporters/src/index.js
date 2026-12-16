import { displaySymbolFor, normalizeSymbolSnapshot } from '../../schemas/src/index.js';

export function createTradingViewPayloadExport(symbolSnapshot, options = {}) {
  const row = normalizeRow(symbolSnapshot, options);
  const levels = limitLevels(prepareDisplayLevels(row.levels), options.maxLevels).filter((level) => Number.isFinite(level.price));
  const statRows = tradingViewStatsRows(statsWithDerivedRiskInterval(row.stats, levels));
  return tradingViewPayload([{
    symbol: displaySymbolFor(row.symbol),
    capturedAt: row.capturedAt,
    levels: [...levels, ...statRows]
  }], options);
}

export function createTradingViewBundlePayloadExport(snapshot, options = {}) {
  const rows = bundleRows(snapshot, options);
  return tradingViewPayload(rows.map((row) => {
    const levels = limitLevels(prepareDisplayLevels(row.levels), options.maxLevels).filter((level) => Number.isFinite(level.price));
    return {
      symbol: displaySymbolFor(row.symbol),
      capturedAt: row.capturedAt,
      levels: [
        ...levels,
        ...tradingViewStatsRows(statsWithDerivedRiskInterval(row.stats, levels))
      ]
    };
  }), {
    ...options,
    generatedAt: options.generatedAt || snapshot?.generatedAt
  });
}

export function createThinkorswimStudyExport(symbolSnapshot, options = {}) {
  const section = thinkorswimSection(normalizeRow(symbolSnapshot, options), options);
  return section ? thinkorswimStudy([section], options) : '';
}

export function createThinkorswimBundleStudyExport(snapshot, options = {}) {
  const rowOptions = { ...options };
  delete rowOptions.symbol;
  delete rowOptions.capturedAt;
  const symbols = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) ? snapshot.symbols : {};
  const bySymbol = new Map();
  Object.values(symbols || {})
    .map((row) => thinkorswimSection(normalizeRow(row, rowOptions), rowOptions))
    .filter(Boolean)
    .forEach((section) => { if (!bySymbol.has(section.symbol)) bySymbol.set(section.symbol, section); });
  const sections = Array.from(bySymbol.values()).sort((a, b) => a.symbol.localeCompare(b.symbol));
  return sections.length
    ? thinkorswimStudy(sections, { ...options, generatedAt: options.generatedAt || snapshot?.generatedAt })
    : '';
}

function thinkorswimSection(row, options) {
  const preparedLevels = prepareDisplayLevels(row.levels)
    .map(thinkorswimDisplayLevel)
    .filter((level) => Number.isFinite(level.price));
  const levels = limitLevels(preparedLevels, options.maxLevels);
  if (!levels.length) return null;
  return {
    symbol: thinkorswimText(displaySymbolFor(row.symbol) || row.symbol || 'Chart', 32),
    capturedAt: thinkorswimText(options.capturedAt || row.capturedAt || '', 64) || 'unknown',
    levels,
    stats: statsWithDerivedRiskInterval(row.stats, levels)
  };
}

function thinkorswimStudy(sections, options) {
  const generatedAt = thinkorswimText(options.generatedAt || new Date().toISOString(), 64);
  const rgb = (value, kind) => `CreateColor(${thinkorswimRgb(value, kind).join(', ')})`;
  const lines = thinkorswimStudyLines(
    sections,
    generatedAt,
    (level) => rgb(level.color, level.kind),
    (levels, topIndex, bottomIndex, kind) => rgb(levels[topIndex].color || levels[bottomIndex].color, kind)
  );
  return `${lines.join('\n')}\n`;
}

function normalizeRow(symbolSnapshot, options) {
  return normalizeSymbolSnapshot(options.symbol || symbolSnapshot?.symbol, symbolSnapshot || {});
}

function bundleRows(snapshot, options) {
  const symbols = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) ? snapshot.symbols : {};
  const rowOptions = { ...options };
  delete rowOptions.symbol;
  return Object.values(symbols || {})
    .map((row) => normalizeRow(row, rowOptions))
    .filter((row) => isTradingViewBundleSymbol(row.symbol) && hasTradingViewRows(row))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}

function isTradingViewBundleSymbol(symbol) {
  return symbol === 'MES' || symbol === 'MNQ';
}

function tradingViewPayload(rows, options = {}) {
  const generatedAt = field(options.generatedAt || new Date().toISOString());
  const sections = rows
    .filter((row) => row.symbol && Array.isArray(row.levels) && row.levels.length)
    .flatMap((row) => {
      const levelText = row.levels.map(tradingViewLevelRow).filter(Boolean).join(';');
      return levelText ? [field(row.symbol), field(row.capturedAt), levelText] : [];
    });
  return ['RSLEVELS', '2', generatedAt, ...sections].join('|');
}

function tradingViewLevelRow(level) {
  const kind = tradingViewLevelKind(level, level?.name);
  const name = tradingViewLevelName({ ...level, kind });
  const price = tradingViewPrice(level?.price);
  return name && price && kind ? `${name},${price},${kind}` : '';
}

export function prepareDisplayLevels(levels = []) {
  if (!Array.isArray(levels)) return [];
  const prepared = levels.map((level) => ({ ...level }));
  const consumedIndexes = new Set();
  const derivedZones = deriveDdBoundedZones(prepared, consumedIndexes);
  return uniqueDisplayLevels(prepared.filter((_level, index) => !consumedIndexes.has(index)).concat(derivedZones));
}

function uniqueDisplayLevels(levels) {
  const seen = new Set();
  return levels.filter((level) => {
    const price = finiteNumber(level?.price);
    if (price == null) return true;
    const key = [
      field(level?.symbol).toUpperCase(),
      field(level?.name).toUpperCase(),
      canonicalTradingViewKind(level?.kind),
      price.toFixed(6)
    ].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function deriveDdBoundedZones(levels, consumedIndexes) {
  const genericIndexes = levels
    .map((level, index) => [level, index])
    .filter(([level]) => isGenericZoneLevel(level, canonicalTradingViewKind(level?.kind)))
    .map(([_level, index]) => index);
  const ddPrices = uniqueSortedPrices(levels
    .filter((level) => canonicalTradingViewKind(level?.kind) === 'dd-band' || /\bDD\b/i.test(field(level?.name)))
    .map((level) => finiteNumber(level?.price))
    .filter((price) => price != null));
  if (!ddPrices.length) {
    genericIndexes.forEach((index) => consumedIndexes.add(index));
    return [];
  }

  const zones = [];
  let bullOrdinal = highestZoneOrdinal(levels, 'zone-bull') + 1;
  let bearOrdinal = highestZoneOrdinal(levels, 'zone-bear') + 1;
  levels.forEach((level, index) => {
    const kind = tradingViewLevelKind(level, level?.name);
    if (!isGenericZoneLevel(level, kind)) return;
    consumedIndexes.add(index);
    const price = finiteNumber(level?.price);
    if (price == null) return;
    if (kind === 'zone-bull') {
      const top = lowestAbove(ddPrices, price);
      if (top == null || top <= price) return;
      zones.push(zoneBoundaryLevel(level, `BZT${bullOrdinal}`, top, kind));
      zones.push(zoneBoundaryLevel(level, `BZB${bullOrdinal}`, price, kind));
      bullOrdinal += 1;
    } else if (kind === 'zone-bear') {
      const bottom = highestBelow(ddPrices, price);
      if (bottom == null || price <= bottom) return;
      zones.push(zoneBoundaryLevel(level, `BrZT${bearOrdinal}`, price, kind));
      zones.push(zoneBoundaryLevel(level, `BrZB${bearOrdinal}`, bottom, kind));
      bearOrdinal += 1;
    }
  });
  return zones;
}

function uniqueSortedPrices(prices) {
  return Array.from(new Set(prices.map((price) => Number(price.toFixed(6))))).sort((a, b) => a - b);
}

function lowestAbove(prices, price) {
  return prices.find((candidate) => candidate > price) ?? null;
}

function highestBelow(prices, price) {
  for (let index = prices.length - 1; index >= 0; index -= 1) {
    if (prices[index] < price) return prices[index];
  }
  return null;
}

function zoneBoundaryLevel(level, name, price, kind) {
  const { id, ...rest } = level;
  return { ...rest, name, price, kind };
}

function highestZoneOrdinal(levels, kind) {
  let highest = 0;
  for (const level of levels) {
    if (tradingViewLevelKind(level, level?.name) !== kind) continue;
    const ordinal = zoneOrdinal(level?.name, kind);
    highest = Math.max(highest, ordinal);
  }
  return highest;
}

function zoneOrdinal(name, kind) {
  const compact = field(name).toUpperCase().replace(/[^A-Z0-9]+/g, '');
  const prefix = kind === 'zone-bear' ? 'BRZ' : 'BZ';
  const match = compact.match(new RegExp(`^${prefix}[TB](\\d*)$`));
  if (match) return match[1] ? Number(match[1]) : 1;
  const friendlyPrefix = kind === 'zone-bear' ? '(?:BEARZONE|BEAZONE)' : 'BULLZONE';
  const friendlyMatch = compact.match(new RegExp(`^${friendlyPrefix}(?:TOP|BOTTOM)(\\d*)$`));
  if (friendlyMatch) return friendlyMatch[1] ? Number(friendlyMatch[1]) : 1;
  return 0;
}

function isGenericZoneLevel(level, kind = canonicalTradingViewKind(level?.kind)) {
  if (kind !== 'zone-bull' && kind !== 'zone-bear') return false;
  const compact = field(level?.name).toUpperCase().replace(/[^A-Z0-9]+/g, '');
  return compact === 'BULLZONE' || compact === 'BEARZONE' || compact === 'BEAZONE';
}

function hasTradingViewRows(row) {
  return (Array.isArray(row.levels) && row.levels.some((level) => Number.isFinite(level.price))) ||
    tradingViewStatsRows(row.stats).length > 0;
}

function statsWithDerivedRiskInterval(stats = {}, levels = []) {
  const riskInterval = finiteNumber(stats.riskInterval);
  if (riskInterval != null) return stats;
  const derived = riskIntervalFromDdBands(levels);
  return derived == null ? stats : { ...stats, riskInterval: derived };
}

function riskIntervalFromDdBands(levels = []) {
  if (!Array.isArray(levels)) return null;
  const prices = Array.from(new Set(levels
    .filter((level) => canonicalTradingViewKind(level?.kind) === 'dd-band' || /\bDD\b/i.test(field(level?.name)))
    .map((level) => finiteNumber(level?.price))
    .filter((price) => price != null)
    .map((price) => Number(price.toFixed(6)))))
    .sort((a, b) => a - b);
  if (prices.length < 2) return null;
  const derived = (prices[prices.length - 1] - prices[0]) / 2;
  return derived > 0 ? Number(derived.toFixed(6)) : null;
}

function tradingViewStatsRows(stats = {}) {
  const rows = [];
  const dd = finiteNumber(stats.dd);
  const riskInterval = finiteNumber(stats.riskInterval);
  const yellowLineDistance = finiteNumber(stats.yellowLineDistance);
  const resilience = finiteNumber(stats.resilience);
  const monthlyResilience = finiteNumber(stats.monthlyResilience);
  const weeklyResilience = finiteNumber(stats.weeklyResilience);
  const mapCode = field(stats.mapCode);
  if (dd != null) rows.push({ name: 'DD', price: dd, kind: 'stat' });
  if (riskInterval != null) rows.push({ name: 'RI', price: riskInterval, kind: 'stat' });
  // The yellow line's distance in points (a stat, never drawn as a price).
  if (yellowLineDistance != null) rows.push({ name: 'YL', price: yellowLineDistance, kind: 'stat' });
  if (resilience != null) rows.push({ name: 'Res', price: resilience, kind: 'stat' });
  if (monthlyResilience != null) rows.push({ name: 'MRes', price: monthlyResilience, kind: 'stat' });
  if (weeklyResilience != null) rows.push({ name: 'WRes', price: weeklyResilience, kind: 'stat' });
  if (mapCode) rows.push({ name: `Map ${mapCode}`, price: 0, kind: 'stat' });
  return rows;
}

function tradingViewLevelName(level) {
  const raw = field(level?.name);
  if (!raw) return 'Level';
  const kind = canonicalTradingViewKind(level?.kind);
  // A stat row keeps its name: `YL` is the yellow line's distance, not a Yellow Line level.
  if (kind === 'stat') return raw;
  const zoneName = zoneBoundaryDisplayName(raw, kind);
  if (zoneName) return zoneName;
  if (kind === 'red-line') return 'Red Line';
  if (kind === 'yellow-line') return 'Yellow Line';
  if (kind === 'cat') return 'CAT';
  if (isHalfGapName(raw)) return 'Half Gap';
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]+/g, '');
  if (/^(?:DYN|DYNAMIC)MHP$/.test(compact)) return 'Dyn MHP';
  if (/^(?:DYN|DYNAMIC)HP$/.test(compact)) return 'Dyn HP';
  if (/^RL\d*$/.test(compact) || compact.includes('REDLINE')) return 'Red Line';
  if (/^YL\d*$/.test(compact) || compact.includes('YELLOWLINE')) return 'Yellow Line';
  if (!/horizontal|liquidity\s*map|\btext\b|liq-map-history/i.test(raw)) return raw;
  const upper = raw.toUpperCase();
  const displayMatch = raw.match(/\b((?:Dyn|Dynamic)\s+MHP|(?:Dyn|Dynamic)\s+HP|BrZT\d*|BrZB\d*|BZT\d*|BZB\d*|OVNMHP|OVNHP|PrevDayClose|LastOpen|MidGap|HalfGap|HG|man_MHP|man_HP)\b/i);
  if (displayMatch) return normalizedDisplayMatch(displayMatch[1]);
  if (/\bOPEN\b/.test(upper) && !/\bCLOSE\b/.test(upper)) return 'Open';
  if (/\bCLOSE\b/.test(upper)) return 'Close';
  if (/\bMHP\b/.test(upper)) return 'MHP';
  if (/\bHP\b/.test(upper)) return 'HP';
  if (/\bDD\b/.test(upper)) return 'DD';
  return field(raw
    .replace(/horizontal(?:[_\s-]*(?:line|ray)|line|ray)?/ig, ' ')
    .replace(/\btext\b/ig, ' ')
    .replace(/\bLiquidity\s*Map\b/ig, ' ')
    .replace(/\bliq-map-history\b/ig, ' ')
    .replace(/\s*:\s*/g, ' ')) || 'Level';
}

function tradingViewLevelKind(level, name) {
  const explicit = canonicalTradingViewKind(level?.kind);
  const inferred = inferManualKind(name || level?.name);
  const byColor = manualKindFromColor(level?.color);
  if (isZoneSideKind(inferred) && (explicit === '' || explicit === 'reference' || explicit === 'unknown' || explicit === 'zone' || isZoneSideKind(explicit))) return inferred;
  if (['yellow-line', 'red-line', 'cat'].includes(inferred) && ['', 'reference', 'unknown', 'open-close'].includes(explicit)) return inferred;
  if (['yellow-line', 'red-line', 'cat'].includes(byColor) && ['', 'reference', 'unknown', 'open-close'].includes(explicit)) return byColor;
  if (explicit && explicit !== 'unknown') return explicit;
  return inferred || byColor || explicit || 'reference';
}

function canonicalTradingViewKind(value) {
  const raw = field(value).toLowerCase();
  const compact = raw.replace(/[\s_-]+/g, '');
  switch (compact) {
    case 'ddband':
      return 'dd-band';
    case 'openclose':
      return 'open-close';
    case 'yellowline':
      return 'yellow-line';
    case 'redline':
      return 'red-line';
    case 'catline':
      return 'cat';
    case 'zonebull':
    case 'bullzone':
      return 'zone-bull';
    case 'zonebear':
    case 'bearzone':
    case 'beazone':
      return 'zone-bear';
    default:
      if (/^yl\d+$/.test(compact)) return 'yellow-line';
      if (/^rl\d+$/.test(compact)) return 'red-line';
      return raw;
  }
}

function inferManualKind(name) {
  const upper = field(name).toUpperCase();
  const compact = upper.replace(/[^A-Z0-9]+/g, '');
  if (upper.includes('BRZ') || upper.includes('BEAR') || upper.includes('BEA ZONE') || compact.includes('BEAZONE')) return 'zone-bear';
  if (upper.includes('BZ') || upper.includes('BULL')) return 'zone-bull';
  if (upper.includes('CAT') || compact.includes('CAT')) return 'cat';
  if (/\bYL\d*\b/.test(upper) || upper.includes('YELLOW LINE') || compact.includes('YELLOWLINE')) return 'yellow-line';
  if (/\bRL\d*\b/.test(upper) || upper.includes('RED LINE') || compact.includes('REDLINE')) return 'red-line';
  return '';
}

function isZoneSideKind(kind) {
  return kind === 'zone-bull' || kind === 'zone-bear';
}

function zoneBoundaryDisplayName(name, kind = '') {
  const compact = field(name).toUpperCase().replace(/[^A-Z0-9]+/g, '');
  const suffix = zoneBoundaryOrdinalSuffix(compact);
  if (/^BRZT\d*$/.test(compact) || (kind === 'zone-bear' && (compact.includes('TOP') || compact.includes('UPPER')))) return `Bear Zone Top${suffix}`;
  if (/^BRZB\d*$/.test(compact) || (kind === 'zone-bear' && (compact.includes('BOTTOM') || compact.includes('LOWER')))) return `Bear Zone Bottom${suffix}`;
  if (/^BZT\d*$/.test(compact) || (kind === 'zone-bull' && (compact.includes('TOP') || compact.includes('UPPER')))) return `Bull Zone Top${suffix}`;
  if (/^BZB\d*$/.test(compact) || (kind === 'zone-bull' && (compact.includes('BOTTOM') || compact.includes('LOWER')))) return `Bull Zone Bottom${suffix}`;
  return '';
}

function zoneBoundaryOrdinalSuffix(compact) {
  const compactMatch = compact.match(/^(?:BRZ|BZ)[TB](\d+)$/);
  if (compactMatch && compactMatch[1]) return ` ${compactMatch[1]}`;
  const friendlyMatch = compact.match(/(?:TOP|BOTTOM|UPPER|LOWER)(\d+)$/);
  return friendlyMatch && friendlyMatch[1] ? ` ${friendlyMatch[1]}` : '';
}

function manualKindFromColor(color) {
  const rgb = colorRgb(color);
  if (!rgb) return '';
  if (isPurple(rgb)) return 'cat';
  if (isYellow(rgb)) return 'yellow-line';
  if (isRed(rgb)) return 'red-line';
  return '';
}

function normalizedDisplayMatch(matchText) {
  const text = field(matchText);
  if (/^(?:dyn|dynamic)\s+mhp$/i.test(text)) return 'Dyn MHP';
  if (/^(?:dyn|dynamic)\s+hp$/i.test(text)) return 'Dyn HP';
  if (/^man_mhp$/i.test(text)) return 'MHP';
  if (/^man_hp$/i.test(text)) return 'HP';
  if (isHalfGapName(text)) return 'Half Gap';
  if (/^lastopen$/i.test(text)) return 'Open';
  if (/^prevdayclose$/i.test(text)) return 'Prev Close';
  return text;
}

function isHalfGapName(value) {
  const compact = field(value).toUpperCase().replace(/[^A-Z0-9]+/g, '');
  return compact === 'MIDGAP' || compact === 'HALFGAP' || compact === 'HG';
}

function thinkorswimDisplayLevel(level) {
  const kind = tradingViewLevelKind(level, level?.name);
  return {
    ...level,
    name: tradingViewLevelName({ ...level, kind }),
    kind,
    price: finiteNumber(level?.price)
  };
}

function thinkorswimVisibilityInput(kind) {
  switch (canonicalTradingViewKind(kind)) {
    case 'dd-band':
      return 'showDDBands';
    case 'hp':
      return 'showHP';
    case 'mhp':
      return 'showMHP';
    case 'open-close':
      return 'showOpenClose';
    case 'reference':
      return 'showReferences';
    case 'yellow-line':
      return 'showYellowLines';
    case 'red-line':
      return 'showRedLines';
    case 'cat':
      return 'showCAT';
    case 'zone-bull':
      return 'showBullZones';
    case 'zone-bear':
      return 'showBearZones';
    default:
      return 'showOtherLevels';
  }
}

function thinkorswimPlotName(index) {
  return `L${String(index + 1).padStart(3, '0')}`;
}

function thinkorswimZonePairs(levels) {
  const groups = new Map();
  levels.forEach((level, index) => {
    const boundary = thinkorswimZoneBoundary(level);
    if (!boundary) return;
    const key = `${boundary.kind}|${boundary.ordinal}`;
    const group = groups.get(key) || { kind: boundary.kind, topIndex: null, bottomIndex: null };
    group[boundary.edge === 'top' ? 'topIndex' : 'bottomIndex'] = index;
    groups.set(key, group);
  });
  return Array.from(groups.values()).filter((group) => group.topIndex != null && group.bottomIndex != null);
}

function thinkorswimZoneBoundary(level) {
  const kind = canonicalTradingViewKind(level?.kind);
  if (kind !== 'zone-bull' && kind !== 'zone-bear') return null;
  const compact = thinkorswimText(level?.name, 120).toUpperCase().replace(/[^A-Z0-9]+/g, '');
  const pattern = kind === 'zone-bear'
    ? /^(?:BRZT|BEARZONETOP)(\d*)$/
    : /^(?:BZT|BULLZONETOP)(\d*)$/;
  const bottomPattern = kind === 'zone-bear'
    ? /^(?:BRZB|BEARZONEBOTTOM)(\d*)$/
    : /^(?:BZB|BULLZONEBOTTOM)(\d*)$/;
  const top = compact.match(pattern);
  if (top) return { kind, edge: 'top', ordinal: top[1] || '1' };
  const bottom = compact.match(bottomPattern);
  if (bottom) return { kind, edge: 'bottom', ordinal: bottom[1] || '1' };
  return null;
}

function thinkorswimLabelName(level) {
  const kind = canonicalTradingViewKind(level?.kind);
  if (kind === 'zone-bull' || kind === 'zone-bear') {
    const boundary = thinkorswimZoneBoundary(level);
    if (boundary && boundary.edge !== (kind === 'zone-bull' ? 'bottom' : 'top')) return '';
    return kind === 'zone-bull' ? 'Bull Zone' : 'Bear Zone';
  }
  return thinkorswimText(level.name || 'Level', 120);
}

function thinkorswimRgb(value, kind) {
  const raw = String(value || '').trim();
  const hex = raw.match(/^#?([0-9a-f]{6})$/i);
  if (hex) {
    return [
      parseInt(hex[1].slice(0, 2), 16),
      parseInt(hex[1].slice(2, 4), 16),
      parseInt(hex[1].slice(4, 6), 16)
    ];
  }
  if (Array.isArray(value) && value.length >= 3) {
    return value.slice(0, 3).map(thinkorswimColorChannel);
  }
  if (value && typeof value === 'object') {
    return [value.r ?? value.red, value.g ?? value.green, value.b ?? value.blue].map(thinkorswimColorChannel);
  }
  return thinkorswimKindRgb(canonicalTradingViewKind(kind));
}

function thinkorswimColorChannel(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(255, Math.max(0, Math.round(number))) : 255;
}

function thinkorswimKindRgb(kind) {
  switch (kind) {
    case 'dd-band':
      return [0, 188, 212];
    case 'hp':
      return [41, 98, 255];
    case 'mhp':
      return [255, 152, 0];
    case 'open-close':
      return [255, 255, 255];
    case 'reference':
    case 'yellow-line':
      return [255, 235, 59];
    case 'red-line':
      return [242, 54, 69];
    case 'cat':
      return [126, 87, 194];
    case 'zone-bull':
      return [76, 175, 80];
    case 'zone-bear':
      return [240, 98, 146];
    default:
      return [158, 158, 158];
  }
}

// One study for every captured chart. thinkScript cannot fetch data, so the
// levels are baked in per symbol and each chart shows only its own section,
// matched with GetSymbol() (or forced with the chartFamily input).
// sections: [{ symbol, capturedAt, levels, stats }], levels display-ready.
function thinkorswimStudyLines(sections, generatedAt, levelColor, zoneColor) {
  const symbols = sections.map((section) => section.symbol);
  const lines = [
    '# RS Levels for Thinkorswim',
    '# Generated display-only study. This script does not place or manage trades.',
    `# Symbols: ${thinkorswimComment(symbols.join(', '))}`,
    ...sections.map((section) => `# Captured ${thinkorswimComment(section.symbol)}: ${thinkorswimComment(section.capturedAt)}`),
    `# Generated: ${thinkorswimComment(generatedAt)}`,
    '# Update: RS Levels Capture > Copy Thinkorswim study, then replace this study source.',
    '# Each chart shows only the levels captured for its own symbol.',
    '',
    'declare upper;',
    '',
    'input chartFamily = {default Auto, ES, NQ};',
    'input showLabels = yes;',
    'input labelsInGutter = yes;',
    'input showStatus = yes;',
    'input showStats = yes;',
    'input showDDBands = yes;',
    'input showHP = yes;',
    'input showMHP = yes;',
    'input showOpenClose = yes;',
    'input showReferences = yes;',
    'input showYellowLines = yes;',
    'input showRedLines = yes;',
    'input showCAT = yes;',
    'input showBullZones = yes;',
    'input showBearZones = yes;',
    'input showOtherLevels = yes;',
    'input lineWeight = 1;',
    'input showVaris = yes;',
    'input usePastedRI = yes;',
    'input manualRI = 25.0;',
    'input showVwap = yes;',
    'input level1Multiplier = 0.5;',
    'input showLevel1 = yes;',
    'input showFill1 = no;',
    'input level2Multiplier = 1.0;',
    'input showLevel2 = yes;',
    'input showFill2 = yes;',
    'input level3Multiplier = 2.0;',
    'input showLevel3 = yes;',
    'input showFill3 = no;',
    'input varisLineWeight = 1;',
    '',
    'def lastRealBar = BarNumber() == HighestAll(if !IsNaN(close) then BarNumber() else 0);',
    '# Labels sit in the empty right expansion area so they stay off the candles.',
    '# Without a right expansion area, labels fall back to the last bar.',
    'def hasGutter = HighestAll(if IsNaN(close) then 1 else 0) > 0;',
    'def labelBar = if labelsInGutter and hasGutter then IsNaN(close) and !IsNaN(close[1]) else lastRealBar;',
    ...sections.map((section) => `def ${thinkorswimChartDef(section.symbol)} = ${thinkorswimChartCondition(section.symbol)};`),
    ''
  ];

  let plotIndex = 0;
  sections.forEach((section) => {
    const on = thinkorswimChartDef(section.symbol);
    const firstPlot = plotIndex;
    lines.push(`# ${thinkorswimComment(section.symbol)} levels`);
    section.levels.forEach((level) => {
      const plotName = thinkorswimPlotName(plotIndex++);
      const shown = `${on} and ${thinkorswimVisibilityInput(level.kind)}`;
      const color = levelColor(level);
      const label = thinkorswimLabelName(level);
      lines.push(`plot ${plotName} = if ${shown} then ${thinkorswimNumber(level.price)} else Double.NaN;`);
      lines.push(`${plotName}.SetDefaultColor(${color});`);
      lines.push(`${plotName}.SetLineWeight(lineWeight);`);
      if (isHalfGapName(label)) lines.push(`${plotName}.SetStyle(Curve.SHORT_DASH);`);
      lines.push(`${plotName}.HideTitle();`);
      if (label) lines.push(`AddChartBubble(showLabels and labelBar and ${shown}, ${plotName}, "${label} | " + AsPrice(${plotName}), ${color}, yes);`);
    });
    thinkorswimZonePairs(section.levels).forEach(({ topIndex, bottomIndex, kind }) => {
      const color = zoneColor(section.levels, topIndex, bottomIndex, kind);
      lines.push(`AddCloud(${thinkorswimPlotName(firstPlot + topIndex)}, ${thinkorswimPlotName(firstPlot + bottomIndex)}, ${color}, ${color});`);
    });
    lines.push('');
  });

  lines.push(...thinkorswimVarisLines(sections));

  sections.forEach((section) => {
    const on = thinkorswimChartDef(section.symbol);
    const levelWord = section.levels.length === 1 ? 'level' : 'levels';
    lines.push(`AddLabel(showStatus and ${on}, "RS Levels ${section.symbol} | ${section.levels.length} ${levelWord} | captured ${section.capturedAt}", CreateColor(145, 164, 187));`);
    const statsText = thinkorswimStatsText(section.stats);
    if (statsText) lines.push(`AddLabel(showStats and ${on}, "${statsText}", CreateColor(198, 214, 234));`);
  });
  const anyChart = sections.map((section) => thinkorswimChartDef(section.symbol)).join(' or ');
  lines.push(`AddLabel(showStatus and !(${anyChart}), "RS Levels: no captured levels for this chart (study has ${thinkorswimComment(symbols.join(', '))})", CreateColor(145, 164, 187));`);
  return lines;
}

function thinkorswimChartDef(symbol) {
  return `on${String(symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'Chart'}`;
}

function thinkorswimChartCondition(symbol) {
  const family = String(symbol || '').toUpperCase();
  const roots = { ES: ['/ES', '/MES'], NQ: ['/NQ', '/MNQ'] }[family];
  if (roots) {
    const auto = roots.map((root) => `GetSymbol() == "${root}:XCME"`).join(' or ');
    return `if chartFamily == chartFamily.Auto then (${auto}) else chartFamily == chartFamily.${family}`;
  }
  const ticker = family.replace(/[^A-Z0-9./]/g, '');
  return `chartFamily == chartFamily.Auto and GetSymbol() == "${ticker}"`;
}

function thinkorswimVarisLines(sections) {
  // VARIS Zones concept credited to IAmTheLiquidity2. VWAP resets on the
  // trading-day roll (18:00 ET for futures); RI is frozen at copy time per
  // symbol, with manualRI as the ES/NQ fallback. Each fill runs from its band
  // to the nearest visible inner band (or VWAP), so fills never stack.
  let pastedRi = 'Double.NaN';
  const supported = [];
  sections.slice().reverse().forEach((section) => {
    const on = thinkorswimChartDef(section.symbol);
    const ri = Number(section.stats && section.stats.riskInterval);
    const hasRi = Number.isFinite(ri) && ri > 0;
    if (hasRi) pastedRi = `if ${on} then ${thinkorswimNumber(ri)} else ${pastedRi}`;
    if (hasRi || /^(ES|NQ)$/.test(String(section.symbol || '').toUpperCase())) supported.unshift(on);
  });
  const lines = [
    '# VARIS Zones (concept credited to IAmTheLiquidity2)',
    'DefineGlobalColor("VARIS Fill 1", CreateColor(255, 255, 255));',
    'DefineGlobalColor("VARIS Fill 2", CreateColor(255, 255, 255));',
    'DefineGlobalColor("VARIS Fill 3", CreateColor(255, 255, 255));',
    `def varisPastedRI = ${pastedRi};`,
    `def varisSupported = ${supported.length ? supported.join(' or ') : 'no'};`,
    'def varisRI = if usePastedRI and !IsNaN(varisPastedRI) then varisPastedRI else manualRI;',
    'def varisOn = showVaris and varisSupported and varisRI > 0;',
    'def varisNewSession = CompoundValue(1, GetYYYYMMDD() != GetYYYYMMDD()[1], yes);',
    'def varisCumVolume = if varisNewSession then volume else varisCumVolume[1] + volume;',
    'def varisCumTpv = if varisNewSession then hlc3 * volume else varisCumTpv[1] + hlc3 * volume;',
    'def varisMid = if varisOn and varisCumVolume > 0 then varisCumTpv / varisCumVolume else Double.NaN;',
    'def varisBand1 = varisRI * level1Multiplier;',
    'def varisBand2 = varisRI * level2Multiplier;',
    'def varisBand3 = varisRI * level3Multiplier;',
    ''
  ];
  [
    ['VarisVWAP', 'showVwap', 'varisMid', '255, 0, 0'],
    ['VarisUpper1', 'showLevel1', 'varisMid + varisBand1', '220, 220, 220'],
    ['VarisLower1', 'showLevel1', 'varisMid - varisBand1', '220, 220, 220'],
    ['VarisUpper2', 'showLevel2', 'varisMid + varisBand2', '200, 200, 200'],
    ['VarisLower2', 'showLevel2', 'varisMid - varisBand2', '200, 200, 200'],
    ['VarisUpper3', 'showLevel3', 'varisMid + varisBand3', '120, 120, 120'],
    ['VarisLower3', 'showLevel3', 'varisMid - varisBand3', '120, 120, 120']
  ].forEach(([name, toggle, value, rgb]) => {
    lines.push(`plot ${name} = if ${toggle} then ${value} else Double.NaN;`);
    lines.push(`${name}.SetDefaultColor(CreateColor(${rgb}));`);
    lines.push(`${name}.SetLineWeight(varisLineWeight);`);
    lines.push(`${name}.HideTitle();`);
  });
  lines.push(
    '',
    'def varisInnerUpper2 = if showLevel1 then varisMid + varisBand1 else varisMid;',
    'def varisInnerLower2 = if showLevel1 then varisMid - varisBand1 else varisMid;',
    'def varisInnerUpper3 = if showLevel2 then varisMid + varisBand2 else varisInnerUpper2;',
    'def varisInnerLower3 = if showLevel2 then varisMid - varisBand2 else varisInnerLower2;',
    'def varisFill1On = showFill1 and showLevel1;',
    'def varisFill2On = showFill2 and showLevel2;',
    'def varisFill3On = showFill3 and showLevel3;'
  );
  [
    ['1', 'VarisUpper1', 'varisMid', 'VarisLower1', 'varisMid'],
    ['2', 'VarisUpper2', 'varisInnerUpper2', 'VarisLower2', 'varisInnerLower2'],
    ['3', 'VarisUpper3', 'varisInnerUpper3', 'VarisLower3', 'varisInnerLower3']
  ].forEach(([level, upper, innerUpper, lower, innerLower]) => {
    const on = `varisFill${level}On`;
    const color = `GlobalColor("VARIS Fill ${level}")`;
    lines.push(`AddCloud(if ${on} then ${upper} else Double.NaN, if ${on} then ${innerUpper} else Double.NaN, ${color}, ${color});`);
    lines.push(`AddCloud(if ${on} then ${innerLower} else Double.NaN, if ${on} then ${lower} else Double.NaN, ${color}, ${color});`);
  });
  lines.push('');
  return lines;
}

function thinkorswimStatsText(stats = {}) {
  const parts = [];
  const riskInterval = finiteNumber(stats.riskInterval);
  if (riskInterval != null) parts.push(`RI ${thinkorswimNumber(riskInterval)}`);
  const mapCode = thinkorswimText(stats.mapCode, 24);
  if (mapCode) parts.push(`Map ${mapCode}`);
  return parts.join(' | ');
}

function thinkorswimNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  const normalized = Object.is(number, -0) ? 0 : number;
  return normalized.toFixed(8).replace(/\.?0+$/, '');
}

function thinkorswimText(value, maxLength = 160) {
  return String(value ?? '')
    .replace(/["\\\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function thinkorswimComment(value) {
  return thinkorswimText(value, 160).replace(/#/g, '');
}

function field(value) {
  return String(value ?? '')
    .replace(/[|;,"\[\]\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tradingViewPrice(value) {
  const number = Number(value);
  return Number.isFinite(number) ? String(number) : '';
}

function finiteNumber(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function colorRgb(value) {
  const raw = field(value);
  const hex = raw.match(/^#?([0-9a-f]{6})$/i);
  if (hex) {
    const clean = hex[1];
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16)
    };
  }
  return null;
}

function isYellow({ r, g, b }) {
  return r >= 220 && g >= 190 && b <= 140;
}

function isRed({ r, g, b }) {
  return r >= 200 && g <= 110 && b <= 130;
}

function isPurple({ r, g, b }) {
  return b >= 140 && r >= 80 && r > g && b > r;
}

function limitLevels(levels, maxLevels) {
  if (!Array.isArray(levels)) return [];
  const limit = optionalPositiveInteger(maxLevels);
  return limit == null ? levels : levels.slice(0, limit);
}

function optionalPositiveInteger(value) {
  if (value == null) return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) return null;
  return number;
}
