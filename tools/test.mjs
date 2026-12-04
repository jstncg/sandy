// One entry point for every check, so no doc has to list which tests to run.
//   node tools/test.mjs            lint + build + the core suites (CORE below), ~5-10 min on software GL
//   node tools/test.mjs --all      every tools/e2e-*.mjs and tools/check-*.mjs
//   node tools/test.mjs e2e-pits   only the named suites (lint and build always run first)
//   node tools/test.mjs --list     list suites without running
// Suites are found by file name, so a new tools/e2e-<name>.mjs is picked up with no edit here. Exit 1 if anything fails.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tools = path.join(root, 'tools');
const CORE = ['check-floors', 'check-pits', 'e2e-zones', 'e2e-combat', 'e2e-stages']; // static level checks, then the flow every change can break: zone restarts, combat, stage ends
const args = process.argv.slice(2);
// Dec 2-3 room-mode playthroughs of rooms no floor uses any more (m1-m3, k1-k3, s1-s4, t1-t4): kept to run by name,
// left out of --all (they had been passing vacuously; run directly they fail or time out on the retired rooms).
const LEGACY = ['e2e-k', 'e2e-m', 'e2e-s', 'e2e-t'];
const all = fs.readdirSync(tools).filter((f) => /^(e2e|check)-.*\.mjs$/.test(f)).map((f) => f.replace('.mjs', '')).sort();
if (args.includes('--list')) { console.log(all.map((s) => (CORE.includes(s) ? `${s} (core)` : s)).join('\n')); process.exit(0); }
const named = args.filter((a) => !a.startsWith('--'));
for (const n of named) if (!all.includes(n)) { console.log(`no such suite: ${n} (node tools/test.mjs --list)`); process.exit(2); }
const suites = named.length ? named : args.includes('--all') ? all.filter((s) => !LEGACY.includes(s)) : CORE.filter((s) => all.includes(s));

const env = { ...process.env };
if (!env.PW && fs.existsSync('/opt/node-tools/node_modules/playwright/index.js')) env.PW = '/opt/node-tools/node_modules/playwright/index.js';
const rows = [];
const run = (name, file, extra = []) => {
  const t0 = Date.now();
  const r = spawnSync('node', [file, ...extra], { cwd: root, env, encoding: 'utf8', maxBuffer: 64e6 });
  const text = (r.stdout || '') + (r.stderr || '');
  const fails = text.split('\n').filter((l) => /^FAIL/.test(l));
  const vacuous = name.startsWith('e2e') && !text.split('\n').some((l) => /^PASS/.test(l)); // an e2e that checked nothing fails
  const ok = r.status === 0 && !vacuous;
  rows.push({ name, ok, secs: ((Date.now() - t0) / 1000).toFixed(0), fails });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (${rows.at(-1).secs} s)`);
  if (!ok) for (const l of (fails.length ? fails : text.trim().split('\n').slice(-8)).slice(0, 12)) console.log(`      ${l}`);
  return ok;
};
if (!run('lint', path.join(tools, 'lint.mjs')) && !args.includes('--keep-going')) process.exit(1);
if (!run('build', path.join(tools, 'build.mjs'))) process.exit(1);
// No arguments: every e2e suite already defaults its own output dir, and some read argv[2] as a filter (e2e-ai's floor,
// e2e-k/m/s/t's room), so passing a path made them check nothing and exit 0.
for (const s of suites) run(s, path.join(tools, `${s}.mjs`));
const bad = rows.filter((r) => !r.ok);
console.log(`\n${rows.length - bad.length}/${rows.length} passed${bad.length ? `; failed: ${bad.map((r) => r.name).join(', ')}` : ''}`);
process.exit(bad.length ? 1 : 0);
