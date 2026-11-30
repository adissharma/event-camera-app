/**
 * Serves the disposable-camera intro.
 *
 *   /            this folder (index.html, main.js)
 *   /story/...   the landing page's art, photos and fonts, from public/story
 *   /brand/...   the logo, from assets/brand
 *   /ref/...     reference frames for the side-by-side check (REF_DIR, optional)
 *   POST /frame  one rendered PNG frame, written to OUT_DIR for the video export
 */
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const REF_DIR = process.env.REF_DIR;
const OUT_DIR = process.env.OUT_DIR ?? join(HERE, 'out', 'frames');
const PORT = Number(process.env.PORT ?? 8095);

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

function resolvePath(urlPath) {
  const path = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  if (path.startsWith('/story/')) return join(ROOT, 'public', path);
  if (path.startsWith('/brand/')) return join(ROOT, 'assets', path);
  if (path.startsWith('/ref/') && REF_DIR) return join(REF_DIR, path.slice(5));
  return join(HERE, path === '/' ? 'index.html' : path);
}

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && url.pathname === '/frame') {
    const index = Number(url.searchParams.get('i'));
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      mkdirSync(OUT_DIR, { recursive: true });
      writeFileSync(join(OUT_DIR, `${String(index).padStart(5, '0')}.png`), Buffer.concat(chunks));
      res.writeHead(204).end();
    });
    return;
  }
  const file = resolvePath(url.pathname);
  if (!existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404).end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
  createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`camera intro on http://localhost:${PORT}`));
