/* Tiny zero-dependency static server for the Timecard web app.
   Prints the URLs you can actually open (http://0.0.0.0:3000 is a bind address,
   not a browsable host — that is the "site can't be reached" trap).
   Run: npm start  /  npm start -- 8080 */
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { networkInterfaces } from 'node:os';

const root = process.cwd();
// Accept a port anywhere on the command line, so both `npm start` (default 3000)
// and `npm start -- 8080` behave as expected.
const numericArgs = process.argv.slice(2).filter((a) => /^\d+$/.test(a));
const port = Number(numericArgs[numericArgs.length - 1]) || 3000;

/* A local stand-in for the hosted /api/workspace endpoint, so the offline and
   sync paths can be tried on one machine. The file is git-ignored. */
const STORE_DIR = join(root, '.data');
const STORE_FILE = join(STORE_DIR, 'workspace.json');
function readStore() {
  try { return JSON.parse(readFileSync(STORE_FILE, 'utf8')); } catch { return null; }
}
function writeStore(db) {
  mkdirSync(STORE_DIR, { recursive: true });
  writeFileSync(STORE_FILE, JSON.stringify(db));
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.csv': 'text/csv; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const server = createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (pathname === '/api/workspace') {
    const send = (code, body) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'GET') { send(200, { ok: true, db: readStore() }); return; }
    if (req.method === 'POST') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        try {
          const db = JSON.parse(body || '{}').db;
          if (!db || !Array.isArray(db.users)) return send(400, { ok: false, error: 'Not a workspace' });
          writeStore(db);
          send(200, { ok: true, updatedAt: db.meta?.updatedAt || null });
        } catch { send(400, { ok: false, error: 'Bad JSON' }); }
      });
      return;
    }
    send(405, { ok: false, error: 'Method not allowed' });
    return;
  }

  // Keep every request inside the project folder.
  const target = normalize(join(root, pathname));
  if (target !== root && !target.startsWith(root + sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  let file = target;
  try {
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    statSync(file);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404 Not found');
    return;
  }

  res.writeHead(200, {
    'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  createReadStream(file).pipe(res);
});

server.listen(port, '0.0.0.0', () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);

  console.log('\n  Timecard is running\n');
  console.log(`  Open this:      http://localhost:${port}`);
  console.log(`  Same thing:     http://127.0.0.1:${port}`);
  if (lan.length) {
    lan.forEach((ip) => console.log(`  From your phone: http://${ip}:${port}`));
  }
  console.log('\n  (http://0.0.0.0:3000 is the bind address only — it will not open in a browser.)');
  console.log('  Press Ctrl+C to stop.\n');
});
