(() => {
  const defaults = {
    settingsVersion: 6,
    serviceUrl: 'http://127.0.0.1:8765',
    endpointPatterns: [
      'level',
      'levels',
      'line',
      'lines',
      'chart',
      'charts',
      'ddband',
      'ddbands',
      'dd-band',
      'band',
      'bands',
      'zone',
      'zones',
      'pivot',
      'pivots',
      'reference',
      'references',
      'indicator',
      'indicators',
      'hpa',
      'tview/settings',
      'tview/indicators',
      'liq-map',
      'liquidity',
      'dyn-hp',
      'db/sp',
      'db/nq'
    ],
    symbols: ['ES', 'NQ'],
    maxCaptureBytes: 1024 * 1024,
    // The study series' fast path (Resilience, Arb): how often the newest bars are read.
    seriesLiveMs: 1000
  };

  function cleanServiceUrl(value) {
    const raw = String(value || defaults.serviceUrl).trim();
    const parsed = new URL(raw || defaults.serviceUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Service URL must use http or https');
    }
    parsed.hash = '';
    parsed.search = '';
    return parsed.href.replace(/\/+$/, '');
  }

  function cleanPatterns(value) {
    const rows = Array.isArray(value) ? value : String(value || '').split(/\r?\n|,/);
    const clean = uniquePatterns(rows.map((row) => String(row).trim()).filter(Boolean)).slice(0, 50);
    return clean.length ? clean : defaults.endpointPatterns.slice();
  }

  function mergeEndpointPatterns(current, additions) {
    return uniquePatterns([
      ...cleanPatterns(current),
      ...(Array.isArray(additions) ? additions : cleanPatterns(additions))
    ]).slice(0, 50);
  }

  function cleanMaxBytes(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return defaults.maxCaptureBytes;
    return Math.min(5 * 1024 * 1024, Math.max(1024, Math.trunc(number)));
  }

  /** At least half a second (the page's cost), at most a minute (the slow read's own pace). */
  function cleanSeriesLiveMs(value) {
    // An emptied field is the default, not the minimum.
    if (value == null || String(value).trim() === '') return defaults.seriesLiveMs;
    const number = Number(value);
    if (!Number.isFinite(number)) return defaults.seriesLiveMs;
    return Math.min(60000, Math.max(500, Math.trunc(number)));
  }

  function nonNegativeInteger(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.max(0, Math.trunc(number));
  }

  function normalizeDisplaySymbol(value) {
    const text = String(value || '').trim().toUpperCase();
    const parts = text.split(/[^A-Z0-9]+/).filter(Boolean);
    if (parts.some((part) => part === 'MNQ' || part === 'NQ' || part === 'ENQ' || /^M?NQ[FGHJKMNQUVXZ](?:\d{1,2})?$/.test(part) || /^ENQ[FGHJKMNQUVXZ](?:\d{1,2})?$/.test(part))) return 'MNQ';
    if (parts.some((part) => part === 'MES' || part === 'ES' || part === 'EP' || /^M?ES[FGHJKMNQUVXZ](?:\d{1,2})?$/.test(part) || /^EP[FGHJKMNQUVXZ](?:\d{1,2})?$/.test(part))) return 'MES';
    if ((/\bNASDAQ\b/.test(text) && !/[:/]/.test(text)) || /\bNQ[-\s]?100\b/.test(text)) return 'MNQ';
    if (/\bS\s*&\s*P\s*500\b/.test(text) || /\bS\s+AND\s+P\s+500\b/.test(text) || /\bSPX?\s*500\b/.test(text)) return 'MES';
    return stockDisplaySymbol(text);
  }

  function stockDisplaySymbol(value) {
    const text = String(value || '').trim().toUpperCase();
    const candidate = text.split(/[:/]/).filter(Boolean).pop() || '';
    return /^[A-Z][A-Z0-9.-]{0,14}$/.test(candidate) && candidate !== 'ALL' ? candidate : '';
  }

  function validPayloadSymbol(value) {
    const text = String(value || '').trim().toUpperCase();
    return /^[A-Z][A-Z0-9.-]{0,14}$/.test(text) && text !== 'ALL';
  }

  function publicDisplaySymbol(value) {
    const normalized = normalizeDisplaySymbol(value);
    if (normalized === 'MES') return 'ES';
    if (normalized === 'MNQ') return 'NQ';
    return normalized;
  }

  function cleanSettings(input = {}) {
    return {
      settingsVersion: defaults.settingsVersion,
      serviceUrl: cleanServiceUrl(input.serviceUrl),
      endpointPatterns: cleanPatterns(input.endpointPatterns),
      maxCaptureBytes: cleanMaxBytes(input.maxCaptureBytes),
      seriesLiveMs: cleanSeriesLiveMs(input.seriesLiveMs)
    };
  }

  function migrateSettings(input = {}) {
    const settings = cleanSettings(input);
    const version = Number(input.settingsVersion);
    if (!Number.isInteger(version) || version < defaults.settingsVersion) {
      settings.endpointPatterns = mergeEndpointPatterns(input.endpointPatterns, defaults.endpointPatterns);
    }
    return settings;
  }

  function uniquePatterns(rows) {
    const out = [];
    const seen = new Set();
    rows.forEach((row) => {
      const clean = String(row || '').trim();
      const key = clean.toLowerCase();
      if (!clean || seen.has(key)) return;
      seen.add(key);
      out.push(clean);
    });
    return out;
  }

  function symbolLevelCount(status = {}, symbol = '') {
    const summaries = Array.isArray(status.symbolSummaries) ? status.symbolSummaries : [];
    if (!summaries.length) return null;
    const target = normalizeDisplaySymbol(symbol);
    const match = summaries.find((summary) => normalizeDisplaySymbol(summary.symbol) === target);
    return match ? nonNegativeInteger(match.levelCount) : 0;
  }

  function summaryHasStats(summary = {}) {
    const stats = summary.stats || {};
    return Boolean(stats.mapCode) ||
      [stats.dd, stats.riskInterval, stats.yellowLineDistance, stats.ddBandUpper, stats.ddBandLower, stats.prevSessionClose, stats.dynHp, stats.resilience, stats.monthlyResilience, stats.weeklyResilience]
        .some((value) => value != null && value !== '' && Number.isFinite(Number(value)));
  }

  function summaryHasDisplayData(summary = {}) {
    return nonNegativeInteger(summary.levelCount) > 0 || summaryHasStats(summary);
  }

  function hasAnyDisplayData(status = {}) {
    if (nonNegativeInteger(status.levelCount) > 0) return true;
    const summaries = Array.isArray(status.symbolSummaries) ? status.symbolSummaries : [];
    return summaries.some(summaryHasStats);
  }

  function selectedSymbolIssue(status = {}, symbol = '') {
    if (!hasAnyDisplayData(status)) return 'No captured display data is available yet.';
    const summaries = Array.isArray(status.symbolSummaries) ? status.symbolSummaries : [];
    if (summaries.length) {
      const target = normalizeDisplaySymbol(symbol);
      const match = summaries.find((summary) => normalizeDisplaySymbol(summary.symbol) === target);
      if (!match || !summaryHasDisplayData(match)) {
        return `No captured display data is available for ${publicDisplaySymbol(symbol)}.`;
      }
    }
    return '';
  }

  function tradingViewCopyIssue(status = {}, symbol = '') {
    const source = status.source || {};
    const symbolIssue = selectedSymbolIssue(status, symbol);
    if (symbolIssue) return symbolIssue;
    if (source.state === 'stale') return 'Captured levels are stale. Refresh Rocket Scooter before sending or copying TradingView data.';
    if (source.connected === false) return 'Captured levels are not live. Refresh Rocket Scooter before sending or copying TradingView data.';
    return '';
  }

  function preferredTradingViewTabId(tabs = [], selectedId = 0) {
    const candidates = (Array.isArray(tabs) ? tabs : [])
      .filter((tab) => tab && Number.isInteger(tab.id) && tab.id > 0);
    const wanted = nonNegativeInteger(selectedId);
    const selected = candidates.find((tab) => tab.id === wanted);
    if (selected) return selected.id;

    const current = candidates.find((tab) => tab.current === true);
    if (current) return current.id;

    return candidates.length === 1 ? candidates[0].id : 0;
  }

  function tradingViewBundleCopyIssue(status = {}) {
    const source = status.source || {};
    if (!hasAnyDisplayData(status)) return 'No captured display data is available yet.';
    if (source.state === 'stale') return 'Captured levels are stale. Refresh Rocket Scooter before copying TradingView.';
    if (source.connected === false) return 'Captured levels are not live. Refresh Rocket Scooter before copying TradingView.';
    return '';
  }

  function cleanTradingViewPayload(text) {
    const payload = String(text || '').trim();
    const parts = payload.split('|');
    if (parts.length < 6 || parts[0] !== 'RSLEVELS' || parts[1] !== '2' || (parts.length - 3) % 3 !== 0) {
      throw new Error('The captured chart data uses an unsupported export format. Reload the extension and refresh Rocket Scooter.');
    }
    for (let index = 3; index < parts.length; index += 3) {
      if (!validPayloadSymbol(parts[index])) {
        throw new Error('The captured chart data contains an unsupported symbol.');
      }
      if (!validTradingViewLevelRows(parts[index + 2])) {
        throw new Error('The captured chart data contains invalid level rows.');
      }
    }
    return payload;
  }

  function cleanThinkorswimStudy(text) {
    const study = String(text || '').trim();
    const blockedTerms = [
      'Add' + 'Ord' + 'er',
      'Entry' + 'Price',
      'Get' + 'AveragePrice',
      'Get' + 'OpenPL',
      'Get' + 'Quantity',
      'Get' + 'NetLiq'
    ];
    if (!study || study.length > 250000) {
      throw new Error('The generated output is an invalid Thinkorswim study. Reload the extension and try again.');
    }
    if (study.includes('\0') ||
      !study.startsWith('# RS Levels for Thinkorswim') ||
      !/(?:^|\n)declare upper;(?:\n|$)/.test(study) ||
      blockedTerms.some((term) => new RegExp(`\\b${term}\\b`, 'i').test(study))) {
      throw new Error('The generated output is an unsupported Thinkorswim study. Reload the extension and try again.');
    }
    return `${study}\n`;
  }

  function createThinkorswimStudy(payload, scope, options = {}) {
    const all = String(scope || '').trim().toUpperCase() === 'ALL';
    const selected = all ? 'ALL' : publicDisplaySymbol(scope);
    const sections = thinkorswimPayloadSections(cleanTradingViewPayload(payload))
      .filter((section) => all || section.symbol === selected);
    if (!selected || !sections.length) {
      const label = all ? 'chart' : selected || 'chart';
      throw new Error(`No current ${label} levels are available for Thinkorswim.`);
    }
    const generatedAt = thinkorswimText(options.generatedAt || new Date().toISOString(), 64);
    const lines = thinkorswimStudyLines(
      sections,
      generatedAt,
      (level) => thinkorswimColor(level.kind),
      (levels, topIndex, bottomIndex, kind) => thinkorswimColor(kind)
    );
    return cleanThinkorswimStudy(lines.join('\n'));
  }

  function thinkorswimPayloadSections(payload) {
    const parts = String(payload || '').split('|');
    const sections = [];
    for (let index = 3; index + 2 < parts.length; index += 3) {
      const symbol = publicDisplaySymbol(parts[index]);
      if (!symbol || sections.some((section) => section.symbol === symbol)) continue;
      const levels = [];
      const stats = {};
      String(parts[index + 2] || '').split(';').forEach((row) => {
        const fields = row.split(',');
        if (fields.length !== 3) return;
        const name = tradingViewField(fields[0]);
        const price = Number(fields[1]);
        const kind = canonicalTradingViewKind(fields[2]);
        if (!name || !Number.isFinite(price) || !kind) return;
        if (kind === 'stat') {
          if (name === 'RI') stats.riskInterval = price;
          else if (/^Map\s+/i.test(name)) stats.mapCode = name.replace(/^Map\s+/i, '');
          return;
        }
        levels.push({ name, price, kind });
      });
      if (!levels.length) continue;
      sections.push({
        symbol: thinkorswimText(symbol, 32),
        capturedAt: thinkorswimText(parts[index + 1], 64) || 'unknown',
        levels,
        stats
      });
    }
    return sections;
  }

  function thinkorswimVisibilityInput(kind) {
    switch (canonicalTradingViewKind(kind)) {
      case 'dd-band': return 'showDDBands';
      case 'hp': return 'showHP';
      case 'mhp': return 'showMHP';
      case 'open-close': return 'showOpenClose';
      case 'reference': return 'showReferences';
      case 'yellow-line': return 'showYellowLines';
      case 'red-line': return 'showRedLines';
      case 'cat': return 'showCAT';
      case 'zone-bull': return 'showBullZones';
      case 'zone-bear': return 'showBearZones';
      default: return 'showOtherLevels';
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
    const kind = canonicalTradingViewKind(level && level.kind);
    if (kind !== 'zone-bull' && kind !== 'zone-bear') return null;
    const compact = thinkorswimText(level && level.name, 120).toUpperCase().replace(/[^A-Z0-9]+/g, '');
    const topPattern = kind === 'zone-bear' ? /^(?:BRZT|BEARZONETOP)(\d*)$/ : /^(?:BZT|BULLZONETOP)(\d*)$/;
    const bottomPattern = kind === 'zone-bear' ? /^(?:BRZB|BEARZONEBOTTOM)(\d*)$/ : /^(?:BZB|BULLZONEBOTTOM)(\d*)$/;
    const top = compact.match(topPattern);
    if (top) return { kind, edge: 'top', ordinal: top[1] || '1' };
    const bottom = compact.match(bottomPattern);
    if (bottom) return { kind, edge: 'bottom', ordinal: bottom[1] || '1' };
    return null;
  }

  function thinkorswimLabelName(level) {
    const kind = canonicalTradingViewKind(level && level.kind);
    if (kind === 'zone-bull' || kind === 'zone-bear') {
      const boundary = thinkorswimZoneBoundary(level);
      if (boundary && boundary.edge !== (kind === 'zone-bull' ? 'bottom' : 'top')) return '';
      return kind === 'zone-bull' ? 'Bull Zone' : 'Bear Zone';
    }
    return thinkorswimText(level.name || 'Level', 120);
  }

  function thinkorswimColor(kind) {
    const rgb = {
      'dd-band': [0, 188, 212],
      hp: [41, 98, 255],
      mhp: [255, 152, 0],
      'open-close': [255, 255, 255],
      reference: [255, 235, 59],
      'yellow-line': [255, 235, 59],
      'red-line': [242, 54, 69],
      cat: [126, 87, 194],
      'zone-bull': [76, 175, 80],
      'zone-bear': [240, 98, 146]
    }[canonicalTradingViewKind(kind)] || [158, 158, 158];
    return `CreateColor(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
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
    const riskInterval = Number(stats.riskInterval);
    if (Number.isFinite(riskInterval)) parts.push(`RI ${thinkorswimNumber(riskInterval)}`);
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
    return String(value == null ? '' : value)
      .replace(/["\\\r\n\t]+/g, ' ')
      .replace(/[^\x20-\x7E]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLength);
  }

  function thinkorswimComment(value) {
    return thinkorswimText(value, 160).replace(/#/g, '');
  }

  function validTradingViewLevelRows(text) {
    const rows = String(text || '').split(';').filter(Boolean);
    if (!rows.length) return false;
    return rows.every((row) => {
      const fields = row.split(',');
      return fields.length >= 3
        && fields[0].trim()
        && Number.isFinite(Number(fields[1]))
        && fields[2].trim();
    });
  }

  function captureToTradingViewSnapshot(capture = {}) {
    const body = captureBody(capture.body);
    const defaultSymbol = body.symbol || body.displaySymbol || '';
    const symbols = new Map();
    const ensureSymbol = (symbolInput, capturedAtInput) => {
      const symbol = publicDisplaySymbol(symbolInput);
      if (!symbol) return null;
      if (!symbols.has(symbol)) {
        symbols.set(symbol, {
          symbol,
          capturedAt: String(capturedAtInput || body.capturedAt || capture.capturedAt || new Date().toISOString()),
          levels: [],
          pendingLevels: [],
          ddBandPrices: [],
          seen: new Set()
        });
      }
      return symbols.get(symbol);
    };
    const addPayloadRow = (symbolInput, capturedAtInput, row) => {
      const group = ensureSymbol(symbolInput, capturedAtInput);
      if (!group || !row || group.seen.has(row)) return;
      group.seen.add(row);
      group.levels.push(row);
    };
    captureDisplayLevels(body, defaultSymbol).forEach((level) => {
      const symbol = publicDisplaySymbol(level && (level.symbol || level.displaySymbol) || defaultSymbol);
      if (!symbol) return;
      const price = Number(level.price);
      const kind = tradingViewField(tradingViewLevelKind(level, level && level.name));
      const name = tradingViewField(tradingViewLevelName({ ...level, kind }));
      if (!name || !Number.isFinite(price) || !kind) return;
      const group = ensureSymbol(symbol, level.capturedAt);
      if (group && kind === 'dd-band' && !group.ddBandPrices.includes(price)) group.ddBandPrices.push(price);
      if (group) {
        group.pendingLevels.push({
          name,
          price,
          kind,
          capturedAt: level.capturedAt
        });
      }
    });
    for (const group of symbols.values()) {
      normalizeTradingViewPayloadRows(group.pendingLevels).forEach((level) => {
        addPayloadRow(group.symbol, level.capturedAt || group.capturedAt, `${tradingViewField(level.name)},${tradingViewPrice(level.price)},${tradingViewField(level.kind)}`);
      });
    }
    const statsGroups = captureStatsGroups(body);
    const statSymbols = new Set([...statsGroups.keys(), ...symbols.keys()]);
    for (const symbol of statSymbols) {
      const group = symbols.get(symbol);
      const stats = statsWithDerivedRiskInterval(statsGroups.get(symbol), group && group.ddBandPrices);
      for (const row of tradingViewStatsRows(stats)) {
        addPayloadRow(symbol, body.capturedAt || capture.capturedAt, row);
      }
    }
    const rows = Array.from(symbols.values())
      .filter((row) => row.levels.length)
      .sort((a, b) => a.symbol.localeCompare(b.symbol))
      .map((row) => ({
        symbol: row.symbol,
        capturedAt: row.capturedAt,
        levels: row.levels
      }));
    return rows.length ? {
      generatedAt: String(body.capturedAt || capture.capturedAt || new Date().toISOString()),
      symbols: rows
    } : null;
  }

  function captureDisplayLevels(body = {}, defaultSymbol = '') {
    const out = [];
    const add = (level) => {
      if (!level || typeof level !== 'object' || Array.isArray(level)) return;
      out.push(level);
    };

    if (Array.isArray(body.levels)) {
      body.levels.forEach(add);
    }

    if (Array.isArray(body.chartLines)) {
      body.chartLines.forEach((line) => {
        const name = displayLineName(line);
        if (!name) return;
        add({
          symbol: line.symbol || line.displaySymbol || line.index || line.chart || defaultSymbol,
          name,
          price: line.price,
          kind: line.kind || manualLineKindFromColor(levelColor(line)),
          color: levelColor(line),
          capturedAt: line.capturedAt || body.capturedAt
        });
      });
    }

    if (Array.isArray(body.referenceLines)) {
      body.referenceLines.forEach((line) => {
        const name = displayLineName(line);
        if (!name) return;
        add({
          symbol: line.symbol || line.displaySymbol || line.index || line.chart || defaultSymbol,
          name,
          price: line.price,
          kind: line.kind || manualLineKindFromColor(levelColor(line)),
          color: levelColor(line),
          capturedAt: line.capturedAt || body.capturedAt
        });
      });
    }

    return withExactZoneRectangles(out, body.zoneRectangles, defaultSymbol, body.capturedAt);
  }

  function withExactZoneRectangles(levels = [], rectangles = [], defaultSymbol = '', capturedAt = '') {
    if (!Array.isArray(rectangles) || !rectangles.length) return levels;
    const consumedLabels = new Set();
    const emitted = new Set(levels.map(zoneBoundaryDedupeKey).filter(Boolean));
    const ordinals = {};
    const exact = [];

    rectangles.forEach((rectangle) => {
      if (!rectangle || typeof rectangle !== 'object' || Array.isArray(rectangle)) return;
      const top = firstFinite(rectangle.top, rectangle.upper, rectangle.high, rectangle.zoneTop);
      const bottom = firstFinite(rectangle.bottom, rectangle.lower, rectangle.low, rectangle.zoneBottom);
      if (top == null || bottom == null || top <= bottom) return;
      const symbol = publicDisplaySymbol(rectangle.symbol || rectangle.displaySymbol || rectangle.index || rectangle.chart || defaultSymbol);
      if (!symbol) return;
      const directSide = zoneSideFromText([
        rectangle.side,
        rectangle.kind,
        rectangle.type,
        rectangle.group,
        rectangle.name,
        rectangle.text,
        rectangle.label,
        rectangle.title
      ].join(' ')) || zoneSideFromFillColor(levelColor(rectangle));
      const match = directSide ? null : matchedZoneLabel(levels, consumedLabels, symbol, top, bottom);
      const side = directSide || (match && match.side) || '';
      if (side !== 'bull' && side !== 'bear') return;

      if (match && match.level) consumedLabels.add(match.level);
      if (!ordinals[symbol]) {
        const symbolLevels = levels.filter((level) => publicDisplaySymbol(level.symbol || level.displaySymbol || symbol) === symbol);
        ordinals[symbol] = {
          bull: highestZoneOrdinal(symbolLevels, 'zone-bull'),
          bear: highestZoneOrdinal(symbolLevels, 'zone-bear')
        };
      }
      ordinals[symbol][side] += 1;
      const ordinal = ordinals[symbol][side];
      const kind = side === 'bear' ? 'zone-bear' : 'zone-bull';
      const prefix = side === 'bear' ? 'BrZ' : 'BZ';
      const base = {
        symbol,
        kind,
        color: levelColor(rectangle) || (match && levelColor(match.level)) || '',
        capturedAt: rectangle.capturedAt || capturedAt
      };
      [
        { name: `${prefix}T${ordinal}`, price: top, edge: 'top' },
        { name: `${prefix}B${ordinal}`, price: bottom, edge: 'bottom' }
      ].forEach((level) => {
        const candidate = { ...base, ...level };
        const key = zoneBoundaryDedupeKey(candidate);
        if (!key || emitted.has(key)) return;
        emitted.add(key);
        exact.push(candidate);
      });
    });

    if (!exact.length) return levels;
    return levels.filter((level) => !consumedLabels.has(level)).concat(exact);
  }

  function matchedZoneLabel(levels, consumedLabels, symbol, top, bottom) {
    let best = null;
    levels.forEach((level) => {
      if (!level || consumedLabels.has(level)) return;
      if (publicDisplaySymbol(level.symbol || level.displaySymbol || symbol) !== symbol) return;
      const kind = tradingViewLevelKind(level, level.name);
      if (!isGenericZonePayloadRow(level, kind)) return;
      const price = firstFinite(level.price);
      if (price == null || !priceWithinRange(price, top, bottom)) return;
      const side = kind === 'zone-bear' ? 'bear' : 'bull';
      const score = Math.min(Math.abs(top - price), Math.abs(bottom - price), Math.abs(((top + bottom) / 2) - price));
      if (!best || score < best.score) best = { level, side, score };
    });
    return best;
  }

  function priceWithinRange(price, top, bottom) {
    const tolerance = Math.max(0.01, Math.abs(top - bottom) * 0.0025);
    return price <= top + tolerance && price >= bottom - tolerance;
  }

  function zoneBoundaryDedupeKey(level = {}) {
    const kind = tradingViewLevelKind(level, level.name);
    if (!isZoneSideKind(kind)) return '';
    const price = firstFinite(level.price);
    if (price == null) return '';
    const boundary = zoneBoundaryEdge(level.name, kind);
    if (!boundary) return '';
    const symbol = publicDisplaySymbol(level.symbol || level.displaySymbol || '');
    return [symbol, kind, boundary, Number(price).toFixed(6)].join('|');
  }

  function zoneBoundaryEdge(name, kind) {
    const compact = tradingViewField(name).toUpperCase().replace(/[^A-Z0-9]+/g, '');
    if (/^(?:BRZ|BZ)T\d*$/.test(compact) || (isZoneSideKind(kind) && (compact.includes('TOP') || compact.includes('UPPER')))) return 'top';
    if (/^(?:BRZ|BZ)B\d*$/.test(compact) || (isZoneSideKind(kind) && (compact.includes('BOTTOM') || compact.includes('LOWER')))) return 'bottom';
    return '';
  }

  function zoneSideFromText(value) {
    const text = tradingViewField(value).toUpperCase();
    const compact = text.replace(/[^A-Z0-9]+/g, '');
    if (text.includes('BEAR') || text.includes('BEA ZONE') || compact.includes('BEAZONE') || text.includes('SUPPLY') || text.includes('SELL') || text.includes('RESISTANCE') || text.includes('BRZ')) return 'bear';
    if (text.includes('BULL') || text.includes('DEMAND') || text.includes('BUY') || text.includes('SUPPORT') || /\bBZ/.test(text)) return 'bull';
    return '';
  }

  function zoneSideFromFillColor(color) {
    const rgb = colorRgb(color);
    if (!rgb) return '';
    if (rgb.r >= 190 && rgb.g <= 130 && rgb.b <= 170) return 'bear';
    if (rgb.g >= 140 && rgb.r <= 140 && rgb.b <= 140) return 'bull';
    return '';
  }

  function captureStatsGroups(body = {}) {
    const groups = new Map();
    const merge = (symbolInput, statsInput) => {
      const symbol = publicDisplaySymbol(symbolInput);
      if (!symbol) return;
      const stats = normalizeStatsAliases(statsInput);
      if (!hasStats(stats)) return;
      groups.set(symbol, mergeStats(groups.get(symbol), stats));
    };

    if (body.stats && typeof body.stats === 'object' && !Array.isArray(body.stats)) {
      Object.entries(body.stats).forEach(([key, value]) => merge(key, value));
    }
    const headerBar = body.headerBar && typeof body.headerBar === 'object' && !Array.isArray(body.headerBar) ? body.headerBar : {};
    const sp = headerBar.sp500 || headerBar.SP500 || headerBar.es || headerBar.ES;
    const nq = headerBar.nq100 || headerBar.NQ100 || headerBar.nq || headerBar.NQ;
    const spStats = normalizeStatsAliases(sp || {});
    if (hasStats(spStats)) merge('ES', spStats);
    if (nq && typeof nq === 'object') merge('NQ', { ...(spStats.dd == null ? {} : { dd: spStats.dd }), ...nq });

    const mapCodes = body.mapCodes && typeof body.mapCodes === 'object' && !Array.isArray(body.mapCodes) ? body.mapCodes : {};
    Object.entries(mapCodes).forEach(([key, value]) => {
      const mapCode = mapCodeFromNode(value);
      if (mapCode && /^(SPY|SPX|SP500|ES|MES)$/i.test(key)) merge('ES', { mapCode });
      if (mapCode && /^(QQQ|NDX|NQ100|NQ|MNQ)$/i.test(key)) merge('NQ', { mapCode });
    });
    return groups;
  }

  function normalizeStatsAliases(stats = {}) {
    return {
      dd: firstFinite(stats.dd, stats.ddRatio),
      riskInterval: firstFinite(stats.riskInterval, stats.ri, stats.RI, stats.risk, stats.riskInt, stats['Risk Interval']),
      yellowLineDistance: firstFinite(stats.yellowLineDistance),
      ddBandUpper: firstFinite(stats.ddBandUpper),
      ddBandLower: firstFinite(stats.ddBandLower),
      prevSessionClose: firstFinite(stats.prevSessionClose),
      dynHp: firstFinite(stats.dynHp),
      resilience: firstFinite(stats.resilience, stats.res, stats.dailyResilience),
      monthlyResilience: firstFinite(stats.monthlyResilience, stats.mres, stats.resilience2),
      weeklyResilience: firstFinite(stats.weeklyResilience, stats.wres, stats.resilience3),
      mapCode: mapCodeFromNode(stats)
    };
  }

  function mergeStats(existing = {}, next = {}) {
    return {
      dd: next.dd == null ? existing.dd : next.dd,
      riskInterval: next.riskInterval == null ? existing.riskInterval : next.riskInterval,
      yellowLineDistance: next.yellowLineDistance == null ? existing.yellowLineDistance : next.yellowLineDistance,
      ddBandUpper: next.ddBandUpper == null ? existing.ddBandUpper : next.ddBandUpper,
      ddBandLower: next.ddBandLower == null ? existing.ddBandLower : next.ddBandLower,
      prevSessionClose: next.prevSessionClose == null ? existing.prevSessionClose : next.prevSessionClose,
      dynHp: next.dynHp == null ? existing.dynHp : next.dynHp,
      resilience: next.resilience == null ? existing.resilience : next.resilience,
      monthlyResilience: next.monthlyResilience == null ? existing.monthlyResilience : next.monthlyResilience,
      weeklyResilience: next.weeklyResilience == null ? existing.weeklyResilience : next.weeklyResilience,
      mapCode: next.mapCode || existing.mapCode || ''
    };
  }

  function statsWithDerivedRiskInterval(stats = {}, ddBandPrices = []) {
    const clean = stats && typeof stats === 'object' && !Array.isArray(stats) ? stats : {};
    if (clean.riskInterval != null) return clean;
    const derived = riskIntervalFromDdBandPrices(ddBandPrices);
    return derived == null ? clean : { ...clean, riskInterval: derived };
  }

  function riskIntervalFromDdBandPrices(prices = []) {
    const unique = Array.from(new Set((Array.isArray(prices) ? prices : [])
      .map((price) => firstFinite(price))
      .filter((price) => price != null)
      .map((price) => Number(price.toFixed(6)))))
      .sort((a, b) => a - b);
    if (unique.length < 2) return null;
    const derived = (unique[unique.length - 1] - unique[0]) / 2;
    return derived > 0 ? Number(derived.toFixed(6)) : null;
  }

  function tradingViewStatsRows(stats = {}) {
    const rows = [];
    if (stats.dd != null) rows.push(`DD,${tradingViewPrice(stats.dd)},stat`);
    if (stats.riskInterval != null) rows.push(`RI,${tradingViewPrice(stats.riskInterval)},stat`);
    // The yellow line's distance in points (a stat: the indicators never draw it as a price).
    if (stats.yellowLineDistance != null) rows.push(`YL,${tradingViewPrice(stats.yellowLineDistance)},stat`);
    if (stats.resilience != null) rows.push(`Res,${tradingViewPrice(stats.resilience)},stat`);
    if (stats.monthlyResilience != null) rows.push(`MRes,${tradingViewPrice(stats.monthlyResilience)},stat`);
    if (stats.weeklyResilience != null) rows.push(`WRes,${tradingViewPrice(stats.weeklyResilience)},stat`);
    if (stats.mapCode) rows.push(`${tradingViewField(`Map ${stats.mapCode}`)},0,stat`);
    return rows;
  }

  function hasStats(stats = {}) {
    return Boolean(stats.mapCode) ||
      [stats.dd, stats.riskInterval, stats.yellowLineDistance, stats.ddBandUpper, stats.ddBandLower, stats.prevSessionClose, stats.dynHp, stats.resilience, stats.monthlyResilience, stats.weeklyResilience].some((value) => value != null);
  }

  function firstFinite(...values) {
    for (const value of values) {
      if (value == null || value === '') continue;
      const number = Number(value);
      if (Number.isFinite(number)) return number;
    }
    return null;
  }

  function mapCodeFromNode(node = {}) {
    if (!node || typeof node !== 'object') return '';
    const direct = tradingViewField(node.mapCode || node.map || node.liquidityMap || node.code).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 12);
    if (direct) return direct;
    return [node.BBrMr, node.zone, node.LS, node.hedging, node.UD, node.timePressure]
      .map((part) => tradingViewField(part).toUpperCase().replace(/[^A-Z]/g, ''))
      .filter(Boolean)
      .join('')
      .slice(0, 12);
  }

  function tradingViewPayloadFromSnapshot(snapshot, scope = 'ALL') {
    if (!snapshot || !Array.isArray(snapshot.symbols)) return '';
    const selected = String(scope || '').toUpperCase() === 'ALL' ? 'ALL' : publicDisplaySymbol(scope);
    const rows = snapshot.symbols
      .filter((row) => selected === 'ALL' || selected === row.symbol)
      .filter((row) => row && row.symbol && Array.isArray(row.levels) && row.levels.length)
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
    if (!rows.length) return '';
    return cleanTradingViewPayload([
      'RSLEVELS',
      '2',
      tradingViewField(snapshot.generatedAt || new Date().toISOString()),
      ...rows.flatMap((row) => [
        tradingViewField(row.symbol),
        tradingViewField(row.capturedAt),
        row.levels.join(';')
      ])
    ].join('|'));
  }

  function captureBody(body) {
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
    if (typeof body !== 'string') return {};
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_err) {
      return {};
    }
  }

  function tradingViewLevelName(level = {}) {
    const colorName = manualLineNameFromColor(levelColor(level));
    const raw = tradingViewField(level.name || level.label || level.text || level.title || colorName || 'Level');
    const cleanedName = cleanTradingViewLevelName(raw);
    const explicitKind = canonicalTradingViewKind(level.kind);
    const zoneName = zoneBoundaryDisplayName(raw, explicitKind);
    if (zoneName) return zoneName;
    if (explicitKind === 'red-line') return 'Red Line';
    if (explicitKind === 'yellow-line') return 'Yellow Line';
    if (explicitKind === 'cat') return 'CAT';
    if (isDrawingObjectName(raw) && colorName) return colorName;
    const upper = raw.toUpperCase();
    const compactUpper = upper.replace(/[^A-Z0-9]+/g, '');
    if (upper.includes('PREVDAYCLOSE') || upper.includes('PREV DAY CLOSE')) return 'Prev Close';
    if (isHalfGapName(raw)) return 'Half Gap';
    if (upper.includes('LASTOPEN') || (upper.includes('OPEN') && !upper.includes('CLOSE'))) return 'Open';
    if (upper.includes('CLOSE')) return 'Close';
    if (upper.includes('OVNMHP')) return 'OVNMHP';
    if (upper.includes('OVNHP')) return 'OVNHP';
    if (/\b(?:DYN|DYNAMIC)\s+MHP\b/.test(upper)) return 'Dyn MHP';
    if (/\b(?:DYN|DYNAMIC)\s+HP\b/.test(upper)) return 'Dyn HP';
    if (upper.includes('CAT')) return 'CAT';
    if (/\bYL\d*\b/.test(upper) || upper.includes('YELLOW LINE') || compactUpper.includes('YELLOWLINE')) return 'Yellow Line';
    if (/\bRL\d*\b/.test(upper) || upper.includes('RED LINE') || compactUpper.includes('REDLINE')) return 'Red Line';
    if (upper.includes('MHP')) return 'MHP';
    if (upper.includes('HP')) return 'HP';
    if (upper.includes('DD')) return 'DD';
    return cleanedName || colorName || 'Level';
  }

  function normalizeTradingViewPayloadRows(levels = []) {
    const prepared = (Array.isArray(levels) ? levels : []).map((level) => ({ ...level }));
    const consumedIndexes = new Set();
    const derivedZones = deriveDdBoundedZones(prepared, consumedIndexes);
    return prepared.filter((_level, index) => !consumedIndexes.has(index)).concat(derivedZones);
  }

  function deriveDdBoundedZones(levels, consumedIndexes) {
    const genericIndexes = levels
      .map((level, index) => [level, index])
      .filter(([level]) => isGenericZonePayloadRow(level, canonicalTradingViewKind(level.kind)))
      .map(([_level, index]) => index);
    const ddPrices = uniqueSortedPrices(levels
      .filter((level) => canonicalTradingViewKind(level.kind) === 'dd-band' || /\bDD\b/i.test(tradingViewField(level.name)))
      .map((level) => firstFinite(level.price))
      .filter((price) => price != null));
    if (!ddPrices.length) {
      genericIndexes.forEach((index) => consumedIndexes.add(index));
      return [];
    }

    const zones = [];
    let bullOrdinal = highestZoneOrdinal(levels, 'zone-bull') + 1;
    let bearOrdinal = highestZoneOrdinal(levels, 'zone-bear') + 1;
    levels.forEach((level, index) => {
      const kind = tradingViewLevelKind(level, level.name);
      if (!isGenericZonePayloadRow(level, kind)) return;
      consumedIndexes.add(index);
      const price = firstFinite(level.price);
      if (price == null) return;
      if (kind === 'zone-bull') {
        const top = lowestAbove(ddPrices, price);
        if (top == null || top <= price) return;
        zones.push(zoneBoundaryPayloadRow(level, `BZT${bullOrdinal}`, top, kind));
        zones.push(zoneBoundaryPayloadRow(level, `BZB${bullOrdinal}`, price, kind));
        bullOrdinal += 1;
      } else if (kind === 'zone-bear') {
        const bottom = highestBelow(ddPrices, price);
        if (bottom == null || price <= bottom) return;
        zones.push(zoneBoundaryPayloadRow(level, `BrZT${bearOrdinal}`, price, kind));
        zones.push(zoneBoundaryPayloadRow(level, `BrZB${bearOrdinal}`, bottom, kind));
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

  function zoneBoundaryPayloadRow(level, name, price, kind) {
    return { ...level, name: zoneBoundaryDisplayName(name, kind) || name, price, kind };
  }

  function highestZoneOrdinal(levels, kind) {
    let highest = 0;
    for (const level of levels) {
      if (tradingViewLevelKind(level, level.name) !== kind) continue;
      highest = Math.max(highest, zoneOrdinal(level.name, kind));
    }
    return highest;
  }

  function zoneOrdinal(name, kind) {
    const compact = tradingViewField(name).toUpperCase().replace(/[^A-Z0-9]+/g, '');
    const prefix = kind === 'zone-bear' ? 'BRZ' : 'BZ';
    const match = compact.match(new RegExp(`^${prefix}[TB](\\d*)$`));
    if (match) return match[1] ? Number(match[1]) : 1;
    const friendlyPrefix = kind === 'zone-bear' ? '(?:BEARZONE|BEAZONE)' : 'BULLZONE';
    const friendlyMatch = compact.match(new RegExp(`^${friendlyPrefix}(?:TOP|BOTTOM)(\\d*)$`));
    if (friendlyMatch) return friendlyMatch[1] ? Number(friendlyMatch[1]) : 1;
    return 0;
  }

  function isGenericZonePayloadRow(level = {}, kind = canonicalTradingViewKind(level.kind)) {
    if (kind !== 'zone-bull' && kind !== 'zone-bear') return false;
    const compact = tradingViewField(level.name).toUpperCase().replace(/[^A-Z0-9]+/g, '');
    return compact === 'BULLZONE' || compact === 'BEARZONE' || compact === 'BEAZONE';
  }

  function isHalfGapName(value) {
    const compact = tradingViewField(value).toUpperCase().replace(/[^A-Z0-9]+/g, '');
    return compact === 'MIDGAP' || compact === 'HALFGAP' || compact === 'HG';
  }

  function tradingViewLevelKind(level = {}, name = '') {
    const explicit = canonicalTradingViewKind(level.kind);
    const byColor = manualLineKindFromColor(levelColor(level));
    const inferred = inferTradingViewKind(name);
    if (isZoneSideKind(inferred) && (explicit === '' || explicit === 'reference' || explicit === 'unknown' || explicit === 'zone' || isZoneSideKind(explicit))) return inferred;
    if (['yellow-line', 'red-line', 'cat'].includes(inferred) && ['', 'reference', 'unknown', 'open-close'].includes(explicit)) return inferred;
    if (['yellow-line', 'red-line', 'cat'].includes(byColor) && ['', 'reference', 'unknown', 'open-close'].includes(explicit)) return byColor;
    if (validTradingViewKind(explicit) && explicit !== 'unknown') return explicit;
    if (byColor && inferred === 'reference') return byColor;
    return inferred || byColor || explicit || 'reference';
  }

  function displayLineName(line = {}) {
    const rawName = tradingViewField(line.name);
    const explicitText = tradingViewField(line.label || line.text || line.title);
    const colorName = manualLineNameFromColor(levelColor(line));
    if (isDrawingObjectName(rawName)) return colorName || cleanTradingViewLevelName(explicitText || rawName);
    return cleanTradingViewLevelName(rawName || explicitText || colorName);
  }

  function cleanTradingViewLevelName(name) {
    return tradingViewField(String(name || '')
      .replace(/horizontal(?:[_\s-]*(?:line|ray)|line|ray)?/ig, ' ')
      .replace(/\btext\b/ig, ' ')
      .replace(/\bLiquidity\s*Map\b/ig, ' ')
      .replace(/\bliq-map-history\b/ig, ' ')
      .replace(/\s*:\s*/g, ' '));
  }

  function isDrawingObjectName(name) {
    return /^horizontal(?:[_\s-]*(?:line|ray)|line|ray)?$/i.test(tradingViewField(name));
  }

  function inferTradingViewKind(name) {
    const upper = String(name || '').toUpperCase();
    const compact = upper.replace(/[^A-Z0-9]+/g, '');
    if (upper.includes('BRZ') || upper.includes('BEAR') || upper.includes('BEA ZONE') || compact.includes('BEAZONE')) return 'zone-bear';
    if (upper.includes('BZ') || upper.includes('BULL')) return 'zone-bull';
    if (upper.includes('CAT') || compact.includes('CAT')) return 'cat';
    if (/\bYL\d*\b/.test(upper) || upper.includes('YELLOW LINE') || compact.includes('YELLOWLINE')) return 'yellow-line';
    if (/\bRL\d*\b/.test(upper) || upper.includes('RED LINE') || compact.includes('REDLINE')) return 'red-line';
    if (upper.includes('MHP')) return 'mhp';
    if (upper.includes('HP')) return 'hp';
    if (upper.includes('DD')) return 'dd-band';
    if (upper.includes('OPEN') || upper.includes('CLOSE') || upper.includes('GAP')) return 'open-close';
    return 'reference';
  }

  function canonicalTradingViewKind(value) {
    const raw = tradingViewField(value).toLowerCase();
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

  function validTradingViewKind(kind) {
    return [
      'dd-band',
      'hp',
      'mhp',
      'open-close',
      'reference',
      'yellow-line',
      'red-line',
      'cat',
      'zone-bull',
      'zone-bear',
      'stat',
      'unknown'
    ].includes(kind);
  }

  function isZoneSideKind(kind) {
    return kind === 'zone-bull' || kind === 'zone-bear';
  }

  function zoneBoundaryDisplayName(name, kind = '') {
    const compact = tradingViewField(name).toUpperCase().replace(/[^A-Z0-9]+/g, '');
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

  function levelColor(level = {}) {
    return level.color || level.linecolor || level.lineColor || level.textcolor || level.textColor || level.backgroundColor || '';
  }

  function manualLineNameFromColor(color) {
    const rgb = colorRgb(color);
    if (!rgb) return '';
    if (isPurple(rgb)) return 'CAT';
    if (isYellow(rgb)) return 'Yellow Line';
    if (isRed(rgb)) return 'Red Line';
    return '';
  }

  function manualLineKindFromColor(color) {
    const name = manualLineNameFromColor(color);
    return name ? inferTradingViewKind(name) : '';
  }

  function colorRgb(value) {
    const raw = String(value || '').trim();
    const hex = raw.match(/^#?([0-9a-f]{6})$/i);
    if (hex) {
      const clean = hex[1];
      return {
        r: parseInt(clean.slice(0, 2), 16),
        g: parseInt(clean.slice(2, 4), 16),
        b: parseInt(clean.slice(4, 6), 16)
      };
    }
    const rgb = raw.match(/rgba?\s*\(\s*([.\d]+)\s*,\s*([.\d]+)\s*,\s*([.\d]+)/i);
    if (rgb) {
      return {
        r: colorByte(rgb[1]),
        g: colorByte(rgb[2]),
        b: colorByte(rgb[3])
      };
    }
    const named = raw.toLowerCase();
    if (named === 'yellow') return { r: 255, g: 235, b: 59 };
    if (named === 'red') return { r: 242, g: 54, b: 69 };
    if (named === 'purple') return { r: 126, g: 87, b: 194 };
    return null;
  }

  function colorByte(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(255, Math.round(number))) : 0;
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

  function tradingViewField(value) {
    return String(value ?? '')
      .replace(/[|;,"\[\]\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function tradingViewPrice(value) {
    const number = Number(value);
    return Number.isFinite(number) ? String(number) : '';
  }

  /**
   * The page reader's per-chart clock diagnostics, bounded and plain: at most 4 charts, 8 columns
   * and 5 rows of numbers each. Local only (popup and copied diagnostics); never posted anywhere.
   */
  function cleanSeriesClockCharts(input) {
    if (!Array.isArray(input)) return [];
    const text = (value, max) => String(value ?? '').replace(/[^A-Za-z0-9 .:_\-!/^=]/g, '').slice(0, max);
    const int = (value) => {
      const number = Number(value);
      return Number.isFinite(number) ? Math.max(-1e10, Math.min(1e10, Math.trunc(number))) : 0;
    };
    const count = (value) => Math.max(0, int(value));
    const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 1e6) / 1e6 : null);
    const iso = (seconds) => (seconds > 0 ? new Date(seconds * 1000).toISOString() : '');
    return input.slice(0, 4).filter((row) => row && typeof row === 'object').map((row) => {
      const candleS = count(row.candleS);
      const studyS = count(row.studyS);
      return {
        index: count(row.index),
        chart: text(row.chart, 32),
        resolution: text(row.resolution, 8),
        active: row.active === true,
        source: text(row.source, 12),
        candleS,
        candleAt: iso(candleS),
        studyS,
        studyAt: iso(studyS),
        skewS: int(row.skewS),
        rows: count(row.rows),
        ahead: count(row.ahead),
        skipped: count(row.skipped),
        columns: (Array.isArray(row.columns) ? row.columns : []).slice(0, 8).map((column) => ({
          type: text(column && column.type, 12),
          id: text(column && column.id, 24),
          title: text(column && column.title, 24)
        })),
        tail: (Array.isArray(row.tail) ? row.tail : []).slice(-5).map((values) => (
          Array.isArray(values) ? values.slice(0, 8).map(num) : []
        ))
      };
    });
  }

  /** One line per chart for the popup: `NQ #0 active 1m: candles 17:24:00Z (+1503 s)`. */
  function seriesClockChartsText(charts) {
    return cleanSeriesClockCharts(charts).map((row) => {
      const at = row.source === 'candles' ? row.candleAt : row.studyAt;
      const time = at ? `${at.slice(11, 19)}Z` : 'none';
      const skew = at ? ` (${row.skewS >= 0 ? '+' : ''}${row.skewS} s)` : '';
      return `${row.chart || '?'} #${row.index}${row.active ? ' active' : ''} ${row.resolution}m: ${row.source} ${time}${skew}`;
    }).join('; ');
  }

  globalThis.RS_LEVELS = {
    defaults,
    cleanSeriesClockCharts,
    seriesClockChartsText,
    cleanServiceUrl,
    cleanPatterns,
    mergeEndpointPatterns,
    cleanSettings,
    migrateSettings,
    normalizeDisplaySymbol,
    publicDisplaySymbol,
    validPayloadSymbol,
    hasAnyDisplayData,
    selectedSymbolIssue,
    summaryHasDisplayData,
    symbolLevelCount,
    cleanTradingViewPayload,
    cleanThinkorswimStudy,
    createThinkorswimStudy,
    captureToTradingViewSnapshot,
    tradingViewPayloadFromSnapshot,
    preferredTradingViewTabId,
    tradingViewBundleCopyIssue,
    tradingViewCopyIssue
  };
})();
