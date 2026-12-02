#!/usr/bin/env node
/**
 * Serves dist/<lang> under the site's base path the way S3 + CloudFront will:
 * the help root redirects to getting-started, /x and /x/ answer from /x/index.html,
 * file names are case-sensitive, and anything else is the 404 page.
 *
 *   node scripts/preview.mjs en|jp [port]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = '/products/indigo-design/help';
const lang = process.argv[2] ?? 'en';
const port = Number(process.argv[3] ?? 4321);
const dist = path.join(ROOT, 'dist', lang);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.pf_meta': 'application/octet-stream' };

// Exact-case lookup, because S3 keys are case-sensitive and Windows disks are not.
function existsExact(file) {
  const rel = path.relative(dist, file);
  if (rel.startsWith('..')) return false;
  let dir = dist;
  for (const part of rel.split(path.sep).filter(Boolean)) {
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory() || !fs.readdirSync(dir).includes(part)) return false;
    dir = path.join(dir, part);
  }
  return fs.statSync(dir).isFile();
}

http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent((req.url ?? '/').split('?')[0]); } catch { res.writeHead(400); return res.end('Bad request'); }
  // As the CloudFront rule will: the help root (and anything outside it) goes to getting-started.
  if (!url.startsWith(`${BASE}/`) || url === `${BASE}/`) { res.writeHead(301, { Location: `${BASE}/getting-started` }); return res.end(); }
  const rel = url.slice(BASE.length).replace(/^\/+/, '');
  const candidates = [path.join(dist, rel), path.join(dist, rel, 'index.html')];
  const file = candidates.find(existsExact);
  const target = file ?? path.join(dist, '404.html');
  res.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[path.extname(target).toLowerCase()] ?? 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`dist/${lang} at http://127.0.0.1:${port}${BASE}/getting-started`));
