// The only port the hosting platform routes to. It answers GET /health with a bare
// status derived from the loopback API and returns 404 for everything else, so no
// level data is ever reachable outside the tailnet.
import { createServer } from 'node:http';

const port = Number(process.env.HEALTH_PORT || 8080);
const apiPort = Number(process.env.RS_LEVELS_PORT || 8765);

createServer(async (req, res) => {
  const path = (req.url || '').split('?')[0];
  if (req.method !== 'GET' || path !== '/health') {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
    return;
  }
  let ok = false;
  try {
    const upstream = await fetch(`http://127.0.0.1:${apiPort}/health`, { signal: AbortSignal.timeout(2000) });
    ok = upstream.ok;
    await upstream.arrayBuffer();
  } catch {
    ok = false;
  }
  res.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ ok }));
}).listen(port, '0.0.0.0');
