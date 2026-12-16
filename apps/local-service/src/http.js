import http from 'node:http';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import {
  createThinkorswimBundleStudyExport,
  createThinkorswimStudyExport,
  createTradingViewBundlePayloadExport,
  createTradingViewPayloadExport
} from '../../../packages/exporters/src/index.js';
import { displaySymbolFor, normalizeSymbol } from '../../../packages/schemas/src/index.js';
import { SERVICE_BUILD } from './build-info.js';
import { networkStatus } from './config.js';
import { levelsToDisplayRowsText } from './display-rows.js';
import { SERIES_KEEPALIVE_MS } from './series-live.js';

const MAX_BODY_BYTES = 1024 * 1024;
const OPENAPI_YAML = readFileSync(new URL('../../../docs/openapi.yaml', import.meta.url), 'utf8');
const PLUGIN_MANIFEST = JSON.parse(readFileSync(new URL('../../../plugins/manifest.json', import.meta.url), 'utf8'));
const PACKAGE_JSON = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
const SERVICE_VERSION = String(PACKAGE_JSON.version || '0.0.0');

export function createHttpApp({ store, config, history, live, onCapture }) {
  const clients = new Set();

  const server = http.createServer(async (req, res) => {
    try {
      setCommonHeaders(req, res, config);
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      const pathname = url.pathname.replace(/\/+$/, '') || '/';

      if (req.method === 'GET' && pathname === '/') return sendJson(res, 200, rootInfo(config));
      if (req.method === 'GET' && pathname === '/docs') return sendText(res, 200, docsHtml(), 'text/html; charset=utf-8');
      if (req.method === 'GET' && (pathname === '/openapi.yaml' || pathname === '/swagger.yaml')) return sendText(res, 200, OPENAPI_YAML, 'application/yaml; charset=utf-8');
      if (req.method === 'GET' && pathname === '/diagnostics') return sendJson(res, 200, diagnostics(store, config));
      if (req.method === 'GET' && pathname === '/health') return sendJson(res, 200, health(store, config));
      if (req.method === 'GET' && pathname === '/status') return sendJson(res, 200, status(store, config, history));
      if (req.method === 'GET' && pathname === '/plugins') return sendJson(res, 200, pluginManifest());
      if (req.method === 'GET' && pathname === '/snapshot') return sendJson(res, 200, store.getSnapshot());
      if (req.method === 'GET' && pathname === '/levels') return sendJson(res, 200, { levels: store.flatLevels() });
      if (req.method === 'GET' && pathname === '/stats') return sendJson(res, 200, { symbols: publicStatsSnapshot(store.getSnapshot()) });
      if (req.method === 'GET' && pathname === '/ddbands') return sendJson(res, 200, { levels: store.flatLevels().filter((level) => level.kind === 'dd-band') });
      if (req.method === 'GET' && pathname === '/zones') return sendJson(res, 200, { levels: store.flatLevels().filter((level) => ['zone', 'zone-bull', 'zone-bear'].includes(level.kind)) });
      if (req.method === 'GET' && pathname === '/references') return sendJson(res, 200, { levels: store.flatLevels().filter((level) => ['reference', 'open-close', 'hp', 'mhp', 'yellow-line', 'red-line', 'cat'].includes(level.kind)) });
      if (req.method === 'GET' && pathname === '/stream') return streamSnapshots(req, res, clients, store);

      const sierraMatch = pathname.match(/^\/sierra\/([^/]+)$/);
      if (req.method === 'GET' && sierraMatch) {
        const symbol = normalizeSymbol(sierraMatch[1]);
        const snapshot = store.getSnapshot();
        const row = snapshot.symbols[symbol] || null;
        return sendText(res, 200, sierraFeedText(snapshot.source, row), 'text/plain; charset=utf-8');
      }

      if (req.method === 'GET' && pathname === '/tradingview') {
        const snapshot = store.getSnapshot();
        const payload = createTradingViewBundlePayloadExport(snapshot);
        if (!hasTradingViewSections(payload)) return sendJson(res, 404, { ok: false, error: 'no futures symbols found' });
        return sendText(res, 200, payload, 'text/plain; charset=utf-8');
      }

      const tradingViewMatch = pathname.match(/^\/tradingview\/([^/]+)$/);
      if (req.method === 'GET' && tradingViewMatch) {
        const symbol = normalizeSymbol(tradingViewMatch[1]);
        const row = store.getSnapshot().symbols[symbol] || null;
        if (!row) return sendJson(res, 404, { ok: false, error: 'symbol not found' });
        const payload = createTradingViewPayloadExport(row);
        if (!hasTradingViewSections(payload)) return sendJson(res, 404, { ok: false, error: 'no levels found' });
        return sendText(res, 200, payload, 'text/plain; charset=utf-8');
      }

      if (req.method === 'GET' && pathname === '/thinkorswim') {
        const snapshot = store.getSnapshot();
        const study = createThinkorswimBundleStudyExport(snapshot);
        if (!study) return sendJson(res, 404, { ok: false, error: 'no levels found' });
        return sendText(res, 200, study, 'text/plain; charset=utf-8');
      }

      const thinkorswimMatch = pathname.match(/^\/thinkorswim\/([^/]+)$/);
      if (req.method === 'GET' && thinkorswimMatch) {
        const symbol = normalizeSymbol(thinkorswimMatch[1]);
        const snapshot = store.getSnapshot();
        const row = snapshot.symbols[symbol] || null;
        if (!row) return sendJson(res, 404, { ok: false, error: 'symbol not found' });
        const study = createThinkorswimStudyExport(row, { generatedAt: snapshot.generatedAt });
        if (!study) return sendJson(res, 404, { ok: false, error: 'no levels found' });
        return sendText(res, 200, study, 'text/plain; charset=utf-8');
      }

      const symbolRowsMatch = pathname.match(/^\/levels\/([^/]+)\/rows$/);
      if (req.method === 'GET' && symbolRowsMatch) {
        const symbol = normalizeSymbol(symbolRowsMatch[1]);
        const row = store.getSnapshot().symbols[symbol] || null;
        return sendText(res, 200, levelsToDisplayRowsText(row ? row.levels : []), 'text/plain; charset=utf-8');
      }

      const symbolMatch = pathname.match(/^\/levels\/([^/]+)$/);
      if (req.method === 'GET' && symbolMatch) {
        const symbol = normalizeSymbol(symbolMatch[1]);
        const row = store.getSnapshot().symbols[symbol] || null;
        if (isDisplayRowsFormat(url.searchParams.get('format'))) {
          return sendText(res, 200, levelsToDisplayRowsText(row ? row.levels : []), 'text/plain; charset=utf-8');
        }
        return sendJson(res, row ? 200 : 404, row ? publicSymbolSnapshot(row) : { ok: false, error: 'symbol not found' });
      }

      const statsRowsMatch = pathname.match(/^\/stats\/([^/]+)\/rows$/);
      if (req.method === 'GET' && statsRowsMatch) {
        const symbol = normalizeSymbol(statsRowsMatch[1]);
        const row = store.getSnapshot().symbols[symbol] || null;
        return sendText(res, 200, statsToRowsText(row ? row.stats : {}, row ? row.levels : []), 'text/plain; charset=utf-8');
      }

      const statsMatch = pathname.match(/^\/stats\/([^/]+)$/);
      if (req.method === 'GET' && statsMatch) {
        const symbol = normalizeSymbol(statsMatch[1]);
        const row = store.getSnapshot().symbols[symbol] || null;
        if (isDisplayRowsFormat(url.searchParams.get('format'))) {
          return sendText(res, 200, statsToRowsText(row ? row.stats : {}, row ? row.levels : []), 'text/plain; charset=utf-8');
        }
        return sendJson(res, row ? 200 : 404, row ? publicStatsRow(row) : { ok: false, error: 'symbol not found' });
      }

      const liveMatch = pathname.match(/^\/series\/([^/]+)\/stream$/);
      if (req.method === 'GET' && liveMatch) {
        if (!live) return sendJson(res, 404, { ok: false, error: 'not found' });
        return streamSeries(req, res, live, liveMatch[1], url.searchParams);
      }

      const historyMatch = pathname.match(/^\/history\/([^/]+)$/);
      if (req.method === 'GET' && historyMatch) {
        const range = historyRange(url.searchParams);
        if (range.error) return sendJson(res, 400, { ok: false, error: range.error });
        // Ended bars the live view still holds are history's first.
        live?.settleAll();
        const body = history ? await history.query(historyMatch[1], range) : { ok: true, enabled: false };
        return sendJson(res, body.ok === false ? 503 : 200, body);
      }

      if (req.method === 'POST' && pathname === '/capture/api') {
        const payload = await readJson(req);
        // Study series (a minute read, or the fast path up to twice a second) change no levels:
        // no snapshot broadcast, no capture report, a short answer.
        if (isSeriesCapture(payload)) {
          store.applyCapture(payload);
          return sendJson(res, 200, { ok: true });
        }
        const snapshot = store.applyCapture(payload);
        broadcast(clients, 'snapshot', snapshot);
        notifyCapture(onCapture, snapshot);
        return sendJson(res, 200, { ok: true, snapshot });
      }

      sendJson(res, 404, { ok: false, error: 'not found' });
    } catch (err) {
      sendJson(res, err.statusCode || 500, { ok: false, error: err.message || 'server error' });
    }
  });

  return { server, clients };
}

/** from and to as ISO times, and a comma-separated field list. A bad time is refused, never guessed. */
function historyRange(params) {
  const fromMs = historyTime(params.get('from'));
  const toMs = historyTime(params.get('to'));
  if (Number.isNaN(fromMs)) return { error: 'from must be an ISO 8601 time' };
  if (Number.isNaN(toMs)) return { error: 'to must be an ISO 8601 time' };
  if (fromMs != null && toMs != null && fromMs > toMs) return { error: 'from must not be after to' };
  const fields = String(params.get('fields') || '').split(',').map((field) => field.trim()).filter(Boolean);
  return { fromMs: fromMs ?? undefined, toMs: toMs ?? undefined, fields };
}

// From 1970 through 9999: a time a day either side of these can still be written as ISO 8601.
const HISTORY_LATEST_MS = Date.parse('9999-12-30T00:00:00.000Z');

// A date, or a date and time with `Z` or an offset: never a local time this machine would guess.
const ISO_TIME = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2}))?$/;

function historyTime(value) {
  if (value == null || value === '') return null;
  if (!ISO_TIME.test(value)) return Number.NaN;
  const ms = Date.parse(value);
  return ms >= 0 && ms <= HISTORY_LATEST_MS ? ms : Number.NaN;
}

function notifyCapture(onCapture, snapshot) {
  if (typeof onCapture !== 'function') return;
  try {
    onCapture(snapshot);
  } catch (_error) {
    // Reporting must never turn an accepted capture into a failed request.
  }
}

export function rootInfo(config) {
  return {
    ok: true,
    name: 'RS Levels local service',
    version: SERVICE_VERSION,
    build: serviceBuildInfo(),
    endpoints: ['/docs', '/openapi.yaml', '/diagnostics', '/health', '/status', '/plugins', '/snapshot', '/levels', '/levels/:symbol/rows', '/stats', '/stats/:symbol', '/stats/:symbol/rows', '/history/:symbol', '/series/:symbol/stream', '/sierra/:symbol', '/zones', '/tradingview', '/tradingview/:symbol', '/thinkorswim', '/thinkorswim/:symbol', '/stream'],
    network: networkStatus(config)
  };
}

export function pluginManifest() {
  return {
    ...PLUGIN_MANIFEST,
    generatedAt: new Date().toISOString()
  };
}

export function health(store, config) {
  const snapshot = store.getSnapshot();
  return {
    ok: true,
    service: 'rs-levels',
    version: SERVICE_VERSION,
    build: serviceBuildInfo(),
    schemaVersion: snapshot.schemaVersion,
    generatedAt: new Date().toISOString(),
    network: networkStatus(config),
    source: snapshot.source,
    symbolCount: Object.keys(snapshot.symbols).length,
    levelCount: store.flatLevels().length
  };
}

export function status(store, config, history) {
  const snapshot = store.getSnapshot();
  const summaries = symbolSummaries(snapshot);
  return {
    ok: true,
    version: SERVICE_VERSION,
    build: serviceBuildInfo(),
    network: networkStatus(config),
    source: snapshot.source,
    symbolCount: summaries.length,
    levelCount: summaries.reduce((sum, summary) => sum + summary.levelCount, 0),
    symbols: summaries.map((summary) => summary.symbol),
    symbolSummaries: summaries,
    history: history ? history.status() : { enabled: false }
  };
}

export function diagnostics(store, config) {
  const snapshot = store.getSnapshot();
  const levels = store.flatLevels();
  const summaries = symbolSummaries(snapshot);
  const symbols = summaries.map((summary) => summary.symbol);
  const network = networkStatus(config);
  const source = sourceDiagnostics(snapshot.source);
  return {
    ok: true,
    service: 'rs-levels',
    version: SERVICE_VERSION,
    build: serviceBuildInfo(),
    schemaVersion: snapshot.schemaVersion,
    generatedAt: new Date().toISOString(),
    docs: {
      local: '/docs',
      openApi: '/openapi.yaml',
      swagger: '/swagger.yaml'
    },
    network,
    source,
    symbols,
    symbolSummaries: summaries,
    levelCount: levels.length,
    checks: diagnosticChecks({ source, levels, symbols, network }),
    hints: diagnosticHints({ source, levels, network })
  };
}

function serviceBuildInfo() {
  return {
    revision: String(SERVICE_BUILD.revision || ''),
    generatedAt: String(SERVICE_BUILD.generatedAt || ''),
    source: String(SERVICE_BUILD.source || 'source')
  };
}

function sourceDiagnostics(source = {}) {
  const endpoints = Array.isArray(source.endpoints) ? source.endpoints : [];
  return {
    state: typeof source.state === 'string' ? source.state : 'waiting',
    connected: Boolean(source.connected),
    lastCaptureAt: typeof source.lastCaptureAt === 'string' ? source.lastCaptureAt : '',
    ageMs: Number.isFinite(Number(source.ageMs)) ? Number(source.ageMs) : null,
    endpointCount: endpoints.length,
    endpoints: endpoints.map((endpoint) => ({
      key: String(endpoint.key || ''),
      status: Number.isInteger(endpoint.status) ? endpoint.status : null,
      capturedAt: String(endpoint.capturedAt || ''),
      parser: String(endpoint.parser || ''),
      ok: endpoint.ok !== false
    })),
    warnings: Array.isArray(source.warnings) ? source.warnings.map((warning) => String(warning)).filter(Boolean) : []
  };
}

function symbolSummaries(snapshot = {}) {
  const rows = Object.values(snapshot.symbols || {});
  return rows.map((row) => ({
    symbol: displaySymbolFor(row.symbol || row.displaySymbol || ''),
    displaySymbol: displaySymbolFor(row.displaySymbol || row.symbol || ''),
    levelCount: Array.isArray(row.levels) ? row.levels.length : 0,
    stats: publicStats(row.stats, row.levels),
    capturedAt: String(row.capturedAt || ''),
    warnings: Array.isArray(row.warnings) ? row.warnings.map((warning) => String(warning)).filter(Boolean) : []
  })).sort((a, b) => a.symbol.localeCompare(b.symbol));
}

function publicSymbolSnapshot(row = {}) {
  const canonical = normalizeSymbol(row.symbol || row.displaySymbol || '');
  const display = displaySymbolFor(canonical);
  return {
    ...row,
    symbol: display,
    displaySymbol: display,
    stats: publicStats(row.stats, row.levels),
    levels: Array.isArray(row.levels) ? row.levels.map((level) => publicLevel(level, canonical, display)) : []
  };
}

function publicStatsSnapshot(snapshot = {}) {
  return Object.values(snapshot.symbols || {})
    .map(publicStatsRow)
    .filter((row) => hasPublicStats(row.stats))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}

function publicStatsRow(row = {}) {
  const display = displaySymbolFor(row.symbol || row.displaySymbol || '');
  return {
    symbol: display,
    displaySymbol: display,
    capturedAt: String(row.capturedAt || ''),
    stats: publicStats(row.stats, row.levels)
  };
}

function publicStats(stats = {}, levels = []) {
  const explicitRiskInterval = finiteNumberOrNull(stats.riskInterval);
  return {
    dd: finiteNumberOrNull(stats.dd),
    riskInterval: explicitRiskInterval == null ? riskIntervalFromDdBands(levels) : explicitRiskInterval,
    yellowLineDistance: finiteNumberOrNull(stats.yellowLineDistance),
    ddBandUpper: finiteNumberOrNull(stats.ddBandUpper),
    ddBandLower: finiteNumberOrNull(stats.ddBandLower),
    prevSessionClose: finiteNumberOrNull(stats.prevSessionClose),
    dynHp: finiteNumberOrNull(stats.dynHp),
    resilience: finiteNumberOrNull(stats.resilience),
    weeklyResilience: finiteNumberOrNull(stats.weeklyResilience),
    monthlyResilience: finiteNumberOrNull(stats.monthlyResilience),
    mapCode: String(stats.mapCode || '')
  };
}

function statsToRowsText(stats = {}, levels = []) {
  const clean = publicStats(stats, levels);
  const rows = [];
  if (clean.dd != null) rows.push(`DD,${formatMetric(clean.dd)}`);
  if (clean.riskInterval != null) rows.push(`RI,${formatMetric(clean.riskInterval)}`);
  if (clean.yellowLineDistance != null) rows.push(`YL,${formatMetric(clean.yellowLineDistance)}`);
  if (clean.resilience != null) rows.push(`Res,${formatMetric(clean.resilience)}`);
  if (clean.monthlyResilience != null) rows.push(`MRes,${formatMetric(clean.monthlyResilience)}`);
  if (clean.weeklyResilience != null) rows.push(`WRes,${formatMetric(clean.weeklyResilience)}`);
  if (clean.mapCode) rows.push(`Map,${clean.mapCode}`);
  return rows.length ? `${rows.join('\n')}\n` : '\n';
}

function sierraFeedText(source = {}, row = null) {
  const rows = [`STATE,${rowCell(source.state || 'waiting')}`];
  const levelRows = levelsToDisplayRowsText(row ? row.levels : []).trim();
  if (levelRows) rows.push(...levelRows.split(/\r?\n/));
  const statRows = statsToRowsText(row ? row.stats : {}, row ? row.levels : []).trim();
  if (statRows) rows.push(...statRows.split(/\r?\n/));
  return `${rows.join('\n')}\n`;
}

function rowCell(value) {
  return String(value || '').replace(/,/g, ' ');
}

function hasPublicStats(stats = {}) {
  return Boolean(stats.mapCode) ||
    [stats.dd, stats.riskInterval, stats.yellowLineDistance, stats.ddBandUpper, stats.ddBandLower, stats.prevSessionClose, stats.dynHp, stats.resilience, stats.weeklyResilience, stats.monthlyResilience].some((value) => value != null);
}

function riskIntervalFromDdBands(levels = []) {
  if (!Array.isArray(levels)) return null;
  const prices = Array.from(new Set(levels
    .filter((level) => level?.kind === 'dd-band' || /\bDD\b/i.test(String(level?.name || '')))
    .map((level) => finiteNumberOrNull(level?.price))
    .filter((price) => price != null)
    .map((price) => Number(price.toFixed(6)))))
    .sort((a, b) => a - b);
  if (prices.length < 2) return null;
  const derived = (prices[prices.length - 1] - prices[0]) / 2;
  return derived > 0 ? Number(derived.toFixed(6)) : null;
}

function publicLevel(level = {}, canonical, display) {
  const id = String(level.id || '');
  return {
    ...level,
    id: id.startsWith(`${canonical}:`) ? `${display}:${id.slice(canonical.length + 1)}` : id,
    symbol: display
  };
}

function isDisplayRowsFormat(format) {
  const value = String(format || '').toLowerCase();
  return value === 'rows';
}

function hasTradingViewSections(payload) {
  return String(payload || '').split('|').length >= 6;
}

function finiteNumberOrNull(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function formatMetric(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(2).replace(/\.?0+$/, '') : '';
}

function diagnosticChecks({ source, levels, symbols, network }) {
  return [
    {
      id: 'service',
      label: 'Local API',
      status: 'ok',
      detail: 'HTTP API is responding.'
    },
    {
      id: 'network',
      label: 'Network',
      status: network.warnings.length || network.remoteAccess ? 'warning' : 'ok',
      detail: network.remoteAccess ? `Remote access is enabled on ${network.host}:${network.port}.` : `Loopback access on ${network.host}:${network.port}.`
    },
    {
      id: 'source',
      label: 'Capture source',
      status: sourceStatus(source),
      detail: sourceDetail(source)
    },
    {
      id: 'levels',
      label: 'Level snapshot',
      status: levels.length ? 'ok' : 'waiting',
      detail: levels.length ? `${levels.length} levels across ${symbols.length} symbol(s).` : 'No levels are available yet.'
    }
  ];
}

function diagnosticHints({ source, levels, network }) {
  const hints = [];
  if (source.state === 'stale') hints.push('The last capture is stale. Refresh Rocket Scooter or copy a fresh TradingView payload after a new capture.');
  if (!source.connected) hints.push('Open Rocket Scooter with the browser extension enabled, then refresh this status.');
  if (!levels.length) hints.push('Use the demo capture command to verify the API before connecting a browser session.');
  if (network.warnings.length) hints.push(...network.warnings);
  if (network.remoteAccess) hints.push('Remote binding is enabled; use it only on a trusted private network.');
  return hints;
}

function sourceStatus(source) {
  if (source.connected) return 'ok';
  if (source.state === 'error') return 'error';
  if (source.state === 'stale') return 'warning';
  return 'waiting';
}

function sourceDetail(source) {
  if (source.connected) return `Last capture ${source.lastCaptureAt || 'recently'}.`;
  if (source.state === 'stale') return `Last capture is stale${source.ageMs == null ? '' : ` (${Math.round(source.ageMs)} ms old)`}.`;
  if (source.state === 'error') return 'Capture source reported an error.';
  return 'Waiting for captured level responses.';
}

function streamSnapshots(req, res, clients, store) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive'
  });
  const client = { res };
  clients.add(client);
  sendSse(res, 'snapshot', store.getSnapshot());
  req.on('close', () => clients.delete(client));
}

/**
 * A symbol's study series as they change (Server-Sent Events): first a `bar` event per bar the
 * service holds (the forming minute and the last closed ones), then one per bar as values change,
 * carrying only those values; a comment every 15 s when quiet. `fields` narrows the fields.
 */
function streamSeries(req, res, live, symbol, params) {
  const fields = new Set(String(params.get('fields') || '').split(',').map((field) => field.trim()).filter(Boolean));
  const pick = (event) => {
    if (!fields.size) return event;
    const values = Object.fromEntries(Object.entries(event.values).filter(([field]) => fields.has(field)));
    return Object.keys(values).length ? { ...event, values } : null;
  };
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive'
  });
  // Headers and a first line at once, so a client sees the stream open before any bar.
  res.write(': connected\n\n');
  for (const bar of live.current(symbol)) {
    const event = pick(bar);
    if (event) sendSse(res, 'bar', event);
  }
  const unsubscribe = live.subscribe(symbol, (bar) => {
    const event = pick(bar);
    if (event) sendSse(res, 'bar', event);
  });
  const keepalive = setInterval(() => res.write(': keepalive\n\n'), SERIES_KEEPALIVE_MS);
  keepalive.unref?.();
  res.on('close', () => {
    clearInterval(keepalive);
    unsubscribe();
  });
}

/** An `rs_series` or `rs_series_live` capture (the page reader's study series). */
function isSeriesCapture(payload = {}) {
  let body = payload && payload.body;
  if (typeof body === 'string') {
    if (!body.includes('"rs_series')) return false;
    try {
      body = JSON.parse(body);
    } catch (_error) {
      return false;
    }
  }
  return Boolean(body) && (body.type === 'rs_series' || body.type === 'rs_series_live');
}

function broadcast(clients, event, data) {
  clients.forEach((client) => sendSse(client.res, event, data));
}

function sendSse(res, event, data) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function setCommonHeaders(req, res, config) {
  const allowedOrigin = corsAllowedOrigin(req.headers.origin, config.corsOrigins || []);
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function corsAllowedOrigin(origin, allowedOrigins) {
  const value = String(origin || '').trim();
  if (!value) return '';
  if (allowedOrigins.includes(value)) return value;
  if (allowedOrigins.includes('http://127.0.0.1:*') && loopbackOriginWithPort(value, '127.0.0.1')) return value;
  if (allowedOrigins.includes('http://localhost:*') && loopbackOriginWithPort(value, 'localhost')) return value;
  if (allowedOrigins.includes('http://[::1]:*') && loopbackOriginWithPort(value, '[::1]')) return value;
  if (value.startsWith('chrome-extension://') && allowedOrigins.includes('chrome-extension://*')) return value;
  if (value.startsWith('moz-extension://') && allowedOrigins.includes('moz-extension://*')) return value;
  return '';
}

function loopbackOriginWithPort(origin, host) {
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && url.host === `${host}:${url.port}` && Boolean(url.port);
  } catch (_err) {
    return false;
  }
}

function sendJson(res, statusCode, value) {
  const body = JSON.stringify(value, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function sendText(res, statusCode, value, contentType) {
  const body = String(value || '');
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function docsHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>RS Levels API Docs</title>
  <style>
    :root { color-scheme: light dark; font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; padding: 32px; line-height: 1.5; background: Canvas; color: CanvasText; }
    main { max-width: 780px; margin: 0 auto; }
    h1 { margin: 0 0 8px; font-size: 2rem; }
    p { margin: 0 0 16px; }
    code, pre { font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace; }
    pre { padding: 16px; overflow: auto; border: 1px solid color-mix(in srgb, CanvasText 18%, transparent); border-radius: 8px; }
    a { color: LinkText; }
  </style>
</head>
<body>
  <main>
    <h1>RS Levels API Docs</h1>
    <p>Local-first Rocket Scooter display-level capture API. This service is display-only.</p>
    <p><a href="/openapi.yaml">Open the OpenAPI YAML spec</a>, or point Swagger UI, Redoc, Postman, Insomnia, or another OpenAPI-compatible tool at this URL:</p>
    <pre id="spec-url">/openapi.yaml</pre>
    <p>Common read endpoints:</p>
    <pre>GET /health
GET /status
GET /plugins
GET /snapshot
GET /diagnostics
GET /levels
GET /levels/:symbol
GET /levels/:symbol/rows
GET /stats
GET /stats/:symbol
GET /stats/:symbol/rows
GET /history/:symbol
GET /series/:symbol/stream
GET /sierra/:symbol
GET /zones
GET /tradingview
GET /tradingview/:symbol
GET /thinkorswim
GET /thinkorswim/:symbol
GET /stream</pre>
  </main>
  <script>document.getElementById("spec-url").textContent = new URL("/openapi.yaml", window.location.href).href;</script>
</body>
</html>`;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        const err = new Error('request body too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', reject);
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        err.statusCode = 400;
        reject(err);
      }
    });
  });
}
