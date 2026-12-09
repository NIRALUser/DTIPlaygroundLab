// Minimal static server for the built SPA (dist/spa), started by Playwright's webServer in the mocked-API mode.
// Usage: node tests/e2e/serve.mjs [port] [dir]. /api/* is not served here (the tests intercept it with page.route);
// such a request reaching this server is answered 502 so that it shows up as an error.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';

const port = Number(process.argv[2] || process.env.E2E_PORT || 4173);
const root = resolve(process.argv[3] || 'dist/spa');
if (!existsSync(join(root, 'index.html'))) {
  console.error(`${root}/index.html not found: build the SPA first (npx quasar build)`);
  process.exit(1);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.map': 'application/json',
  '.wasm': 'application/wasm',
};

createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ msg: `not mocked: ${url.pathname}` }));
    return;
  }
  const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const file = normalize(join(root, rel));
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => {
  console.log(`serving ${root} at http://127.0.0.1:${port}`);
});
