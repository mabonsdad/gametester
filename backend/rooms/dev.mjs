// Local development server for online rooms (server.py starts it and passes
// /api/rooms/* through to it). Uses the same data folder as server.py.
//   node backend/rooms/dev.mjs [port]      (default 8001; GAMETESTER_DATA for the data folder)
import http from 'node:http';
import { handle } from './http.mjs';
import { storeFromEnv } from './store.mjs';

const port = Number(process.argv[2] || process.env.ROOMS_PORT || 8001);
const store = storeFromEnv();

http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 2e6) req.destroy(); });
  req.on('end', async () => {
    const url = new URL(req.url, 'http://localhost');
    const out = await handle({ store, now: Date.now, botGapMs: 2500 }, {
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), String(v)])),
      body,
    });
    res.writeHead(out.status, out.headers);
    res.end(out.body);
  });
}).listen(port, '127.0.0.1', () => console.log(`Rooms service on http://127.0.0.1:${port}`));
