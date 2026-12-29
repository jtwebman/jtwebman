// Serves site/ the way Netlify does (/about finds about.html). Run: node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../site', import.meta.url));
const port = Number(process.argv[2] || 4321);
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.txt': 'text/plain', '.xml': 'application/xml',
};

createServer(async (request, reply) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
  const name = join(root, /[\\/]$/.test(path) ? join(path, 'index.html') : extname(path) ? path : `${path}.html`);
  try {
    if (!name.startsWith(root)) throw new Error('outside site/');
    const body = await readFile(name);
    reply.writeHead(200, { 'content-type': types[extname(name)] || 'application/octet-stream', 'cache-control': 'no-store' });
    reply.end(body);
  } catch {
    reply.writeHead(404, { 'content-type': types['.html'] });
    reply.end(await readFile(join(root, '404.html')));
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
