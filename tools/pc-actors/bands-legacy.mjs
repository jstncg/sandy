// The same §13 width / height steps as bands-kit.mjs, measured on TODAY's Kit (legacy drawPlayer at art scale, ghosts
// and dust left out), so the native body's numbers have a fair baseline.   node tools/pc-actors/bands-legacy.mjs
import { drawPlayer } from '../../src/game/player.js';
import { makeKit, stepKit, KIT_TRACK_LEN } from './tracks.js';
const A = 3, W = 480, H = 270, FLOOR = 216 / A, strip = [10, W / A - 10];
const kit = makeKit(40, FLOOR), cur = { i: 0, t: 0, tick: 0 };
const per = {};
let prev = null;
for (let t = 0, n = Math.round(KIT_TRACK_LEN * 60); t < n; t++) {
  const seg = stepKit(kit, cur, FLOOR, strip);
  if (kit.slash) { prev = null; continue; }                         // the arc is drawn by drawPlayer too: skip
  const st = kit.roll > 0 ? 'roll' : !kit.grounded ? (kit.wallDir && kit.vy > 0 ? 'wall' : 'air') : Math.abs(kit.vx) > 6 ? 'run' : 'idle';
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const put = (X, Y, c) => { if (!c) return; X = Math.floor(X); Y = Math.floor(Y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); };
  const D = { s: A, w: W / A, h: H / A, hp: put, haux() {}, aux() {}, set() {}, rect() {}, line() {},
    px: (x, y, c) => { put(Math.floor(x) * A, Math.floor(y) * A, c); put(Math.floor(x) * A + A - 1, Math.floor(y) * A + A - 1, c); }, hgetA: () => 0, getA: () => 0 };
  drawPlayer(D, { ...kit, ghosts: [], fx: [], abilities: { dash: false } }, kit.x, kit.y, 0);
  const b = { w: x1 - x0, h: y1 - y0, st };
  const r = (per[st] ||= { ticks: 0, dw: 0, dh: 0 });
  r.ticks++;
  if (prev && prev.st === st) { r.dw = Math.max(r.dw, Math.abs(b.w - prev.w)); r.dh = Math.max(r.dh, Math.abs(b.h - prev.h)); }
  prev = b;
}
console.log('legacy Kit (art px), slash ticks skipped: state ticks Δw Δh');
for (const [k, r] of Object.entries(per)) console.log(`${k.padEnd(6)} ${String(r.ticks).padStart(4)} ${String(r.dw).padStart(3)} ${String(r.dh).padStart(3)}`);
