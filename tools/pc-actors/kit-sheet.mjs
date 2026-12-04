// Side-by-side sheet: today's Kit (the legacy rig in player.js, drawn by its own drawPlayer at art scale) against the
// native pixelcore body, at the same ticks of the same scripted track (tracks.js).
//   1. for each sample: node $S/scripts/shot.mjs tools/pc-actors/index.html --params "demo=kit&t=<tick/60>" \
//        --out <dir>/pc_<label>.png   (capture-kit.sh does all 12; the scene replays the track to t, deterministic)
//   2. node tools/pc-actors/kit-sheet.mjs <dir> [--skill <pixelcore skill dir>]
// writes <dir>/NN-<label>-a-legacy.png and NN-<label>-b-pixelcore.png crops (same box round the feet, 1x) and a
// contact sheet <dir>/kit-sheet.png through refkit (2 columns: legacy | pixelcore, scale 3).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { drawPlayer } from '../../src/game/player.js';
import { makeKit, stepKit } from './tracks.js';

export const SAMPLES = [
  ['idle', 40], ['run', 115], ['slash', 151], ['slash-up', 173], ['rise', 200], ['fall', 226], ['dash-wind', 236],
  ['lunge', 242], ['roll', 275], ['run-back', 320], ['wall', 360], ['slow-trail', 455],
];
const A = 3, W = 480, H = 270, FLOOR = 216, BOX = { w: 150, h: 120, up: 102 };
const dir = process.argv[2];
const skill = (() => { const i = process.argv.indexOf('--skill'); return i > 0 ? process.argv[i + 1] : '/tmp/claude-0/ext/pixelcore/skills/pixelcore'; })();
if (!dir) { console.error('usage: kit-sheet.mjs <dir> [--skill <dir>]'); process.exit(1); }
const { saveImage, loadImage, crop, createImage } = await import(path.join(skill, 'scripts/lib/image.mjs'));

// the legacy renderer's layer interface at art scale (blitKit's hi path), onto a flat wall-tone image
function legacyFrame(p) {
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
  drawPlayer(D, p, p.x, p.y, 0);
  return img;
}

const kit = makeKit(60, FLOOR / A), cur = { i: 0, t: 0, tick: 0 }, strip = [10, W / A - 10];
const byTick = new Map(SAMPLES.map(([l, t], i) => [t, { label: l, n: i + 1 }]));
const max = Math.max(...SAMPLES.map((s) => s[1]));
const files = [];
for (let tick = 1; tick <= max; tick++) {
  const state = stepKit(kit, cur, FLOOR / A, strip);
  const s = byTick.get(tick);
  if (!s) continue;
  const fx = Math.round(kit.x * A), fy = Math.round(kit.y * A);
  const x0 = Math.max(0, Math.min(W - BOX.w, fx - BOX.w / 2)), y0 = Math.max(0, Math.min(H - BOX.h, fy - BOX.up));
  const tag = `${String(s.n).padStart(2, '0')}-${s.label}`;
  const leg = crop(legacyFrame(kit), x0, y0, BOX.w, BOX.h);
  saveImage(path.join(dir, `${tag}-a-legacy.png`), leg);
  const pcFile = path.join(dir, `pc_${s.label}.png`);
  if (fs.existsSync(pcFile)) saveImage(path.join(dir, `${tag}-b-pixelcore.png`), crop(loadImage(pcFile), x0, y0, BOX.w, BOX.h));
  else console.warn(`no ${pcFile} (run shot.mjs --at ${s.label}=${tick} first)`);
  files.push(path.join(dir, `${tag}-a-legacy.png`), path.join(dir, `${tag}-b-pixelcore.png`));
  console.log(`${tag}: track state ${state}, feet ${fx},${fy}, ghosts ${kit.ghosts.length}`);
}
const have = files.filter((f) => fs.existsSync(f));
execFileSync('node', [path.join(skill, 'scripts/refkit.mjs'), 'sheet', path.join(dir, 'kit-sheet.png'), ...have, '--cols', '4', '--scale', '2', '--labels'], { stdio: 'inherit' });
