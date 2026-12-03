#!/usr/bin/env node
/**
 * Serves dist/<lang> under the site's base path the way S3 + CloudFront will, with the rules of
 * web-infra's igniteui-content edge function: the help root (and /index) redirects to
 * getting-started; /x/ and doubled slashes redirect to /x; /x.html and /x/index redirect to /x;
 * /x answers from /x/index.html; a file with an extension answers as it is; file names are
 * case-sensitive; anything else is the 404 page.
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
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.pf_meta': 'application/octet-stream' };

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

// A page's address without .html or a final /index; the help's root is getting-started.
function withoutHtml(page) {
  const bare = page.replace(/\.html$/i, '').replace(/\/index$/i, '');
  return bare === '' ? '/getting-started' : bare;
}

http.createServer((req, res) => {
  const raw = req.url ?? '/';
  const q = raw.indexOf('?');
  const rawPath = q < 0 ? raw : raw.slice(0, q);
  const query = q < 0 ? '' : raw.slice(q);
  // Percent-encoded again, as CloudFront sends it: a raw non-Latin-1 character can't go in a header.
  const moved = (to) => { res.writeHead(301, { Location: `${BASE}${encodeURI(to)}${query}` }); res.end(); };
  let url;
  try { url = decodeURIComponent(rawPath); } catch { res.writeHead(400); return res.end('Bad request'); }
  // Outside the help (only here: on www other sites answer), go to getting-started.
  if (url !== BASE && !url.startsWith(`${BASE}/`)) return moved('/getting-started');
  const page = url.slice(BASE.length);
  if (page === '' || page === '/' || page === '/index') return moved('/getting-started');
  if (page.endsWith('/') || page.includes('//')) return moved(page.replace(/\/{2,}/g, '/').replace(/\/+$/, ''));
  if (/(\.html|\/index)$/i.test(page)) return moved(withoutHtml(page));
  const rel = page.replace(/^\/+/, '');
  // A file with an extension answers as it is; a page from its folder's index.html.
  const hasExtension = path.posix.basename(rel).indexOf('.') > 0;
  const file = [hasExtension ? path.join(dist, rel) : path.join(dist, rel, 'index.html')].find(existsExact);
  const target = file ?? path.join(dist, '404.html');
  res.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[path.extname(target).toLowerCase()] ?? 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`dist/${lang} at http://127.0.0.1:${port}${BASE}/getting-started`));
