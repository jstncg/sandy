// Repo rules as code. Each check replaces a line of prose that agents used to have to read and remember; the prose is
// gone, this file is the rule. Fast (no browser, ~1 s). Usage: node tools/lint.mjs [--json]. Exit 1 on any failure.
// Add a check here instead of writing a new rule into a .md file.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const rel = (p) => path.relative(root, p);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const walk = (dir, ext) => {
  const out = [];
  const go = (d) => { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) go(p); else if (!ext || p.endsWith(ext)) out.push(p); } };
  if (fs.existsSync(path.join(root, dir))) go(dir);
  return out;
};
const tracked = (() => { try { return execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean); } catch { return []; } })();
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

const results = [];
const rule = (id, why, fn) => { let bad = []; try { bad = fn() || []; } catch (e) { bad = [`check crashed: ${e.message}`]; } results.push({ id, why, bad }); };

// 1. No runtime libraries: the game is plain ES modules we wrote, bundled by tools/build.mjs into one file.
rule('no-runtime-libs', 'every import in src/ is a relative path to our own code; nothing is loaded from the network', () => {
  const bad = [];
  for (const f of [...walk('src', '.js'), 'index.html'].filter((f) => fs.existsSync(path.join(root, f)))) {
    const s = stripComments(read(f));
    for (const m of s.matchAll(/(?:^|\s)import\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/gm)) {
      const spec = m[1] || m[2];
      if (!spec.startsWith('./') && !spec.startsWith('../')) bad.push(`${f}: imports "${spec}"`);
    }
    for (const m of s.matchAll(/<script[^>]*\ssrc=['"]?(https?:)?\/\//g)) bad.push(`${f}: external <script src> ${m[0]}`);
    for (const m of s.matchAll(/(?:fetch|importScripts)\(\s*['"`]https?:\/\//g)) bad.push(`${f}: network load ${m[0]}`);
  }
  if (fs.existsSync(path.join(root, 'dist/index.html'))) {
    const d = read('dist/index.html');
    if (/<script[^>]*\ssrc=['"]?(https?:)?\/\//.test(d)) bad.push('dist/index.html: external <script src>');
  }
  return bad;
});

// 2. Deterministic simulation: a zone restart must replay identically, so nothing that runs a zone may roll dice.
const SIM = ['src/game/enemies.js', 'src/game/props.js', 'src/game/boss.js', 'src/game/zones.js', 'src/game/nav.js', ...walk('src/game/floors', '.js')];
rule('deterministic-sim', `no Math.random() in ${SIM.length} simulation files (enemies, props, boss, zones, nav, floors)`, () =>
  SIM.filter((f) => fs.existsSync(path.join(root, f)) && /Math\.random\s*\(/.test(stripComments(read(f)))).map((f) => `${f}: calls Math.random()`));

// 3. Floor data contract. Loads the real data, so it can't drift from the code.
const log = console.log; console.log = () => {};
let ROOMS = {}, KINDS = {}, floors = [];
try {
  ({ ROOMS } = await import(path.join(root, 'src/game/rooms/index.js')));
  ({ ENEMY_KINDS: KINDS } = await import(path.join(root, 'src/game/enemies.js')));
  for (const f of walk('src/game/floors', '.js').filter((f) => /floor\d+\.js$/.test(f) && !f.includes('/test/')).sort()) {
    const m = await import(path.join(root, f)); if (m.FLOOR) floors.push({ file: f, F: m.FLOOR });
  }
} catch (e) { floors = null; console.log = log; results.push({ id: 'floor-contract', why: 'floor data loads', bad: [`could not load floors/rooms: ${e.message}`] }); }
console.log = log;
if (floors) rule('floor-contract', `${floors.reduce((n, { F }) => n + F.zones.length, 0)} zones in ${floors.length} floors: ids unique, rooms exist, feet on tile tops, known enemy kinds, prompts <= 40 chars, a gate only where something holds it`, () => {
  const bad = []; const ids = new Set();
  const kinds = new Set([...Object.keys(KINDS), 'turret']);
  for (const { file, F } of floors) for (const z of F.zones) {
    const at = `${file} zone ${z.id}`;
    if (ids.has(z.id)) bad.push(`${at}: duplicate zone id`); ids.add(z.id);
    if (z.room !== 'boss' && !ROOMS[z.room]) bad.push(`${at}: room "${z.room}" is not in src/game/rooms/index.js`);
    if (z.entry && z.entry.y % 8 !== 0) bad.push(`${at}: entry.y ${z.entry.y} is not on a tile top (multiple of 8)`);
    for (const e of z.enemies || []) {
      if (!kinds.has(e.kind)) bad.push(`${at}: unknown enemy kind "${e.kind}" (ENEMY_KINDS in src/game/enemies.js)`);
      if (e.kind !== 'turret' && !e.air && e.y % 8 !== 0) bad.push(`${at}: ${e.kind} at y ${e.y} is not on a tile top`);
    }
    if (z.prompt && z.prompt.length > 40) bad.push(`${at}: prompt is ${z.prompt.length} chars (max 40)`);
    const holds = (z.enemies || []).some((e) => e.kind !== 'turret' || e.mustKill);
    if (z.gate && !holds && !z.boss && z.room !== 'boss') bad.push(`${at}: has a gate but no enemy that counts for clear (it would never open)`);
  }
  return bad;
});

// 4. Every browser test fails when it checks nothing (a vacuous green). New tests must have the guard; the listed old
// ones are a ratchet: add the guard and delete the name, never add one.
const NO_GUARD_YET = new Set(['e2e-ai', 'e2e-k', 'e2e-m', 'e2e-music', 'e2e-ready', 'e2e-s', 'e2e-stages', 'e2e-t']);
rule('test-guard', 'every tools/e2e-*.mjs defines MIN_CHECKS and exits 1 when fewer checks ran', () =>
  fs.readdirSync(path.join(root, 'tools')).filter((f) => /^e2e-.*\.mjs$/.test(f)).filter((f) => !/MIN_CHECKS/.test(read(`tools/${f}`)) && !NO_GUARD_YET.has(f.replace('.mjs', ''))).map((f) => `tools/${f}: no MIN_CHECKS guard`));

// 5. Agent-facing docs only point at files that exist (stale docs were the biggest source of wrong instructions).
const DOCS = ['CLAUDE.md', 'README.md', ...walk('docs', '.md').filter((f) => !f.startsWith('docs/status/') && !f.startsWith('docs/archive/'))];
rule('doc-links', 'every `path/with/a/slash.ext` named in an agent-facing doc exists in the repo', () => {
  const bad = [];
  for (const f of DOCS.filter((f) => fs.existsSync(path.join(root, f)))) {
    for (const m of read(f).matchAll(/`([A-Za-z0-9_.-]+\/[A-Za-z0-9_./<>*-]+\.(?:js|mjs|md|png|txt|py|sh|json|toml))`/g)) {
      const p = m[1];
      if (/[<>*]/.test(p) || p.startsWith('/')) continue; // templates, globs, paths outside the repo
      if (!fs.existsSync(path.join(root, p)) && !fs.existsSync(path.join(root, path.dirname(f), p))) bad.push(`${f}: names \`${p}\`, which doesn't exist`);
    }
  }
  return bad;
});

// 6. No secrets in the repo.
rule('no-secrets', 'no API keys, tokens or private keys in tracked text files', () => {
  const bad = [];
  const RX = /(sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|xox[abp]-[A-Za-z0-9-]{10,})/;
  for (const f of tracked.filter((f) => /\.(js|mjs|md|json|toml|sh|py|html|txt|yml|yaml|env)$/.test(f))) {
    if (!fs.existsSync(path.join(root, f)) || fs.statSync(path.join(root, f)).size > 2e6) continue;
    const m = read(f).match(RX); if (m) bad.push(`${f}: looks like a secret (${m[0].slice(0, 8)}...)`);
  }
  return bad;
});

// 7. Comments, test names and docs say what the code does, not who asked for it or when. No people's names and no
// dated notes ("Dec 4: ..."): the reason goes in the sentence, the history is in git.
const NAMES = ['Justin'];
rule('plain-notes', 'no people\'s names or month-day notes in tracked code, tests and docs', () => {
  const bad = [];
  const DATE = new RegExp('\\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \\d{1,2}\\b');
  const NAME = new RegExp(`\\b(?:${NAMES.join('|')})\\b`);
  for (const f of tracked.filter((f) => /\.(js|mjs|md|py|html|txt|sh|toml)$/.test(f) && f !== 'tools/lint.mjs')) {
    if (!fs.existsSync(path.join(root, f)) || fs.statSync(path.join(root, f)).size > 2e6) continue;
    read(f).split('\n').forEach((line, i) => { const m = line.match(DATE) || line.match(NAME); if (m) bad.push(`${f}:${i + 1}: "${m[0]}"`); });
  }
  return bad;
});

if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 1));
else for (const r of results) {
  console.log(`${r.bad.length ? 'FAIL' : 'PASS'}  ${r.id}: ${r.why}`);
  for (const b of r.bad.slice(0, 20)) console.log(`      ${b}`);
  if (r.bad.length > 20) console.log(`      ... ${r.bad.length - 20} more`);
}
process.exit(results.some((r) => r.bad.length) ? 1 : 0);
