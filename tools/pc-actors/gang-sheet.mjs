// Side-by-side for the street gang: today's enemies (drawEnemy in enemies.js at art scale) above the native pixelcore
// bodies, the whole 480×270 strip cropped round the floor, at the same ticks of the same gang track (tracks-gang.js).
//   1. for each moment: shot.mjs tools/pc-actors/index.html --params "demo=gang&t=<tick/60>" --out <dir>/g_<label>.png
//   2. node tools/pc-actors/gang-sheet.mjs <dir> [--skill <pixelcore skill dir>]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { drawEnemy } from '../../src/game/enemies.js';
import { makeGang, stepGang } from './tracks-gang.js';

import { GANG_SAMPLES } from './gang-sheet-samples.js';
const A = 3, W = 480, H = 270, FLOOR = 216, Y0 = 86, HH = 140;
const dir = process.argv[2];
const skill = (() => { const i = process.argv.indexOf('--skill'); return i > 0 ? process.argv[i + 1] : '/tmp/claude-0/ext/pixelcore/skills/pixelcore'; })();
if (!dir) { console.error('usage: gang-sheet.mjs <dir> [--skill <dir>]'); process.exit(1); }
const { saveImage, loadImage, crop, createImage } = await import(path.join(skill, 'scripts/lib/image.mjs'));

function legacyFrame(gang, time) {
  const img = createImage(W, H, [0x2e, 0x2c, 0x3c, 255]), d = img.data;
  const put = (X, Y, c, a = 255) => {
    X = Math.floor(X); Y = Math.floor(Y);
    if (X < 0 || Y < 0 || X >= W || Y >= H || !c) return;
    const i = (Y * W + X) * 4, k = a / 255;
    d[i] = d[i] * (1 - k) + c[0] * k; d[i + 1] = d[i + 1] * (1 - k) + c[1] * k; d[i + 2] = d[i + 2] * (1 - k) + c[2] * k;
  };
  const D = {
    s: A, w: W / A, h: H / A, hp: put, haux() {}, aux() {}, set() {}, rect() {}, line() {},
    px: (x, y, c, a) => { for (let j = 0; j < A; j++) for (let i = 0; i < A; i++) put(Math.floor(x) * A + i, Math.floor(y) * A + j, c, a); },
    hgetA: () => 0, getA: () => 0,
  };
  for (const e of gang) if (!e.hidden) drawEnemy(D, e, e.x, e.y, time);
  return img;
}
const gang = makeGang(FLOOR / A, W / A, ''), cur = { tick: 0 };
const byTick = new Map(GANG_SAMPLES.map(([l, t], i) => [t, { label: l, n: i + 1 }]));
const max = Math.max(...GANG_SAMPLES.map((s) => s[1])), files = [];
for (let tick = 1; tick <= max; tick++) {
  stepGang(gang, cur, FLOOR / A);
  const s = byTick.get(tick);
  if (!s) continue;
  const tag = `${String(s.n).padStart(2, '0')}-${s.label}`;
  saveImage(path.join(dir, `${tag}-a-legacy.png`), crop(legacyFrame(gang, tick / 60), 0, Y0, W, HH));
  const pc = path.join(dir, `g_${s.label}.png`);
  if (fs.existsSync(pc)) saveImage(path.join(dir, `${tag}-b-pixelcore.png`), crop(loadImage(pc), 0, Y0, W, HH));
  else console.warn(`no ${pc}`);
  files.push(path.join(dir, `${tag}-a-legacy.png`), path.join(dir, `${tag}-b-pixelcore.png`));
  console.log(`${tag}: ${gang.map((e) => `${e.kind}:${e.dead ? 'dead' : e.act || e.state}`).join(' ')}`);
}
execFileSync('node', [path.join(skill, 'scripts/refkit.mjs'), 'sheet', path.join(dir, 'gang-sheet.png'), ...files.filter((f) => fs.existsSync(f)), '--cols', '2', '--scale', '1', '--labels'], { stdio: 'inherit' });
