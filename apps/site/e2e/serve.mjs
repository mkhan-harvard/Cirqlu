// Serves the exported site (out/) the way a static host does: /terms/ -> terms/index.html,
// unknown paths -> 404.html with status 404. For the end-to-end tests only.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'out');
const port = Number(process.env.PORT ?? 3200);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function resolve(urlPath) {
  const clean = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  let file = path.join(root, clean);
  if (!file.startsWith(root)) return null;
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
  return existsSync(file) ? file : null;
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  // Like most static hosts with trailing slashes on: /terms redirects to /terms/.
  if (!path.extname(url.pathname) && !url.pathname.endsWith('/')) {
    res.writeHead(308, { Location: `${url.pathname}/${url.search}` });
    res.end();
    return;
  }
  const file = resolve(url.pathname);
  const status = file ? 200 : 404;
  const served = file ?? path.join(root, '404.html');
  res.writeHead(status, {
    'Content-Type': types[path.extname(served)] ?? 'application/octet-stream',
  });
  createReadStream(served).pipe(res);
}).listen(port, '127.0.0.1', () => {
  console.log(`Serving ${root} at http://127.0.0.1:${port}`);
});
