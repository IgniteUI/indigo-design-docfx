#!/usr/bin/env node
/**
 * Checks a build the way S3 will serve it: every internal href, src and srcset
 * under the base path, and every relative one (resolved against its page's URL, both
 * with and without the trailing slash), must resolve to a file, with the exact case. A link to a .md file is reported too:
 * those are the text copies for llms, never a page.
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

const ORIGIN = 'https://site.invalid';
const unescape = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&amp;/g, '&');
// The URL a page is served at: dist/<lang>/a/b/index.html → BASE/a/b (no trailing slash).
const pageUrl = (rel) => `${BASE}/${rel.replace(/(^|\/)index\.html$/, '').replace(/\.html$/, '')}`.replace(/\/$/, '');

// The URLs in a srcset, as the HTML spec splits it: a URL runs to the next whitespace, so a
// data: URI keeps its comma, and commas at the end of a URL separate candidates.
function srcsetUrls(value) {
  const urls = [];
  let i = 0;
  while (i < value.length) {
    while (i < value.length && /[\s,]/.test(value[i])) i++;
    let j = i;
    while (j < value.length && !/\s/.test(value[j])) j++;
    const url = value.slice(i, j).replace(/,+$/, '');
    if (url) urls.push(url);
    i = j;
    if (!value.slice(i - 1, i).match(/,/)) while (i < value.length && value[i] !== ',') i++; // descriptors
  }
  return urls;
}

// The path a reference points to on this site, or null when it is external or not a path.
// topDirs: the build's top-level folders; a root-relative path into one of them is a page or
// asset link that lost the base path (it would point at www's root).
function target(raw, page, topDirs) {
  const value = unescape(raw).trim();
  if (!value || /^(#|mailto:|tel:|javascript:|data:)/i.test(value)) return null;
  let url;
  try { url = new URL(value, ORIGIN + page); } catch { return { path: value, bad: true }; }
  if (url.origin !== ORIGIN) return null;
  const relative = !/^([a-z]+:|\/)/i.test(value);
  if (!url.pathname.startsWith(`${BASE}/`) && url.pathname !== BASE) {
    // A relative reference that leaves the site is broken; so is a root-relative one into
    // this site's folders. Any other root-relative path is another www page.
    return relative || topDirs.has(url.pathname.split('/')[1]) ? { path: url.pathname, bad: true } : null;
  }
  try {
    return { path: url.pathname.split('/').map(decodeURIComponent).join('/'), bad: false };
  } catch {
    return { path: url.pathname, bad: true };
  }
}

let broken = 0;
for (const lang of langs) {
  const dist = path.join(ROOT, 'dist', lang);
  const files = walk(dist);
  // Exact-case set of every file, as S3 keys.
  const keys = new Set(files.map((f) => path.relative(dist, f).split(path.sep).join('/')));
  const topDirs = new Set([...keys].filter((k) => k.includes('/')).map((k) => k.split('/')[0]));
  const resolves = (url) => {
    const rel = url.slice(BASE.length).replace(/^\/+/, '').replace(/\/$/, '');
    return keys.has(rel) || keys.has(rel ? `${rel}/index.html` : 'index.html');
  };
  const problems = new Map();
  let checked = 0;
  for (const file of files.filter((f) => f.endsWith('.html'))) {
    const html = fs.readFileSync(file, 'utf-8');
    const page = path.relative(dist, file).split(path.sep).join('/');
    const refs = [
      ...[...html.matchAll(/\shref="([^"]+)"/g)].map((m) => ({ raw: m[1], link: true })),
      ...[...html.matchAll(/\ssrc="([^"]+)"/g)].map((m) => ({ raw: m[1], link: false })),
      ...[...html.matchAll(/\ssrcset="([^"]+)"/g)].flatMap((m) => srcsetUrls(m[1]).map((raw) => ({ raw, link: false }))),
    ];
    // A page answers at /a/b and /a/b/, and a relative reference resolves differently on each.
    const bases = [pageUrl(page), `${pageUrl(page)}/`];
    for (const { raw, link } of refs) {
      const relative = !/^([a-z]+:|\/|#)/i.test(unescape(raw).trim());
      const targets = (relative ? bases : bases.slice(0, 1)).map((b) => target(raw, b, topDirs)).filter(Boolean);
      if (!targets.length) continue;
      checked++;
      for (const t of targets) {
        if (t.bad || !resolves(t.path) || (link && /\.md$/i.test(t.path))) {
          if (!problems.has(t.path)) problems.set(t.path, new Set());
          problems.get(t.path).add(page);
        }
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
