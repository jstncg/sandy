// The lit-frame figure check (refkit.mjs figure, characters.md §2) on each kit-sheet capture: Kit's box at that tick
// comes from the same deterministic track in Node, so no page is needed.
//   node tools/pc-actors/figure-kit.mjs <dir with pc_<label>.png> [--skill <pixelcore skill dir>]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createKitBody } from '../../src/game/pcbody/kit.js';
import { makeKit, stepKit } from './tracks.js';
import { SAMPLES } from './kit-samples.js';

const dir = process.argv[2];
const skill = (() => { const i = process.argv.indexOf('--skill'); return i > 0 ? process.argv[i + 1] : '/tmp/claude-0/ext/pixelcore/skills/pixelcore'; })();
if (!dir) { console.error('usage: figure-kit.mjs <dir> [--skill <dir>]'); process.exit(1); }
const A = 3, FLOOR = 216, kit = makeKit(60, FLOOR / A), cur = { i: 0, t: 0, tick: 0 }, body = createKitBody();
const byTick = new Map(SAMPLES.map(([l, t]) => [t, l]));
const max = Math.max(...SAMPLES.map((s) => s[1]));
let pass = 0, n = 0;
for (let tick = 1; tick <= max; tick++) {
  stepKit(kit, cur, FLOOR / A, [10, 480 / A - 10]);
  body.step(kit, 1 / 60);
  const label = byTick.get(tick);
  if (!label) continue;
  const f = path.join(dir, `pc_${label}.png`);
  if (!fs.existsSync(f)) { console.log(`${label}: no capture`); continue; }
  const b = body.boxes()[0];
  const out = execFileSync('node', [path.join(skill, 'scripts/refkit.mjs'), 'figure', f, '--box', `${b.x},${b.y},${b.w},${b.h}`, '--state', label], { encoding: 'utf8' }).trim();
  n++; if (/^figure: reads/.test(out)) pass++;
  console.log(out);
}
console.log(`figure check: ${pass} of ${n} states read (refkit figure)`);
