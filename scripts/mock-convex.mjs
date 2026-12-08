/* Minimal stand-in for a Convex deployment's HTTP API, for testing sync offline. */
import http from 'node:http';
let store = {};
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'POST,OPTIONS',
  'Content-Type': 'application/json',
};
http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.method === 'GET' && req.url === '/__state') {
    res.writeHead(200, cors); return res.end(JSON.stringify(store));
  }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    let payload = {};
    try { payload = JSON.parse(body || '{}'); } catch { /* ignore */ }
    /* The browser bundle posts {format:'convex_encoded_json', args:[...]}. */
    let args = payload.args ?? {};
    if (Array.isArray(args)) args = args[0] ?? {};
    if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
    console.log('CALL', payload.path, args.key);
    let value = null;
    if (payload.path === 'db:get') value = store[args.key] ?? null;
    else if (payload.path === 'db:set') store[args.key] = args.value;
    else if (payload.path === 'db:clear') store = {};
    res.writeHead(200, cors);
    res.end(JSON.stringify({ status: 'success', value }));
  });
}).listen(3999, '127.0.0.1', () => console.log('mock convex on 3999'));
