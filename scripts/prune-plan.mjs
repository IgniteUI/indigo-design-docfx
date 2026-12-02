#!/usr/bin/env node
/**
 * Decides which fingerprinted files in the bucket a deploy may delete: those the
 * build has stopped using for at least --days days. The age counts from the first
 * deploy that found a file unused (kept in --state), not from its upload date, so
 * a file is never deleted by the same deploy that stops using it.
 *
 *   node scripts/prune-plan.mjs --dist dist/en --prefix products/indigo-design/help \
 *     --keys keys.txt --state state.json [--days 7] [--today 2026-12-02]
 *
 * keys.txt: the bucket's keys under the fingerprinted folders, one per line.
 * state.json: { "<key>": "<first date seen unused>" }; rewritten in place.
 * Prints the keys to delete, one per line.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, a, i, all) => (a.startsWith('--') ? [...pairs, [a.slice(2), all[i + 1]]] : pairs), []),
);
for (const required of ['dist', 'prefix', 'keys', 'state']) {
  if (!args[required]) {
    console.error(`Missing --${required}`);
    process.exit(2);
  }
}
const days = Number(args.days ?? 7);
const today = args.today ?? new Date().toISOString().slice(0, 10);
const cutoff = new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
const prefix = `${args.prefix.replace(/\/$/, '')}/`;

// A wrong --dist would make every file look unused: refuse anything that isn't a build.
if (!fs.existsSync(path.join(args.dist, 'index.html')) || !fs.existsSync(path.join(args.dist, '_astro'))) {
  console.error(`--dist ${args.dist} is not a build (no index.html or _astro/); nothing pruned.`);
  process.exit(2);
}

const keys = fs.readFileSync(args.keys, 'utf-8').split(/\r?\n/).map((k) => k.trim()).filter(Boolean);
// Read directly (no exists check first): a missing state file means no files are waiting yet.
let previous = {};
try {
  previous = JSON.parse(fs.readFileSync(args.state, 'utf-8') || '{}');
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
const next = {};
const remove = [];

let inUse = 0;
for (const key of keys) {
  if (!key.startsWith(prefix)) continue;
  if (fs.existsSync(path.join(args.dist, key.slice(prefix.length)))) { inUse++; continue; }
  const since = previous[key] ?? today;
  if (since <= cutoff) remove.push(key);
  else next[key] = since;
}

// The bucket holds the last deploy, so some of its files are always in this build.
if (keys.length && !inUse) {
  console.error(`None of the ${keys.length} files in the bucket are in ${args.dist}: wrong build or prefix; nothing pruned.`);
  process.exit(2);
}

fs.writeFileSync(args.state, `${JSON.stringify(next, null, 2)}\n`);
if (remove.length) console.log(remove.join('\n'));
