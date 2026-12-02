#!/usr/bin/env node
/**
 * Checks a build the way S3 will serve it: every internal href, src and srcset
 * under the base path must resolve to a file, with the exact case.
 *
 *   node scripts/check-built.mjs [en] [jp]     (default: every dist/<lang> present)
 *
 * Exits 1 on a broken reference.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = '/products/indigo-design/help';
const langs = process.argv.slice(2).length ? process.argv.slice(2) : ['en', 'jp'].filter((l) => fs.existsSync(path.join(ROOT, 'dist', l)));

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p) : [p];
});

let broken = 0;
for (const lang of langs) {
  const dist = path.join(ROOT, 'dist', lang);
  const files = walk(dist);
  // Exact-case set of every file, as S3 keys.
  const keys = new Set(files.map((f) => path.relative(dist, f).split(path.sep).join('/')));
  const resolves = (url) => {
    const rel = url.slice(BASE.length).replace(/^\/+/, '').replace(/\/$/, '');
    return keys.has(rel) || keys.has(rel ? `${rel}/index.html` : 'index.html');
  };
  const problems = new Map();
  let checked = 0;
  for (const file of files.filter((f) => f.endsWith('.html'))) {
    const html = fs.readFileSync(file, 'utf-8');
    const urls = [
      ...[...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((m) => m[1]),
      ...[...html.matchAll(/\ssrcset="([^"]+)"/g)].flatMap((m) => m[1].split(',').map((c) => c.trim().split(/\s+/)[0])),
    ];
    for (const raw of urls) {
      const unescaped = raw.replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
      const url = decodeURIComponent(unescaped.split('#')[0].split('?')[0]);
      if (!url.startsWith(`${BASE}/`) && url !== BASE) continue;
      checked++;
      if (!resolves(url)) {
        const page = path.relative(dist, file).split(path.sep).join('/');
        if (!problems.has(url)) problems.set(url, new Set());
        problems.get(url).add(page);
      }
    }
  }
  console.log(`dist/${lang}: ${checked} internal references checked, ${problems.size} broken`);
  for (const [url, pages] of problems) {
    console.log(`  ${url}\n    on ${[...pages].slice(0, 3).join(', ')}${pages.size > 3 ? ` and ${pages.size - 3} more` : ''}`);
  }
  broken += problems.size;
}
process.exit(broken ? 1 : 0);
