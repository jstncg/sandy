// No-pop bands and detail table for Kit's native pixelcore body (characters.md §1, §12, §13), in Node, no browser:
// the scripted track (tracks.js) drives the body on the 1/60 tick and every number is read off the display list
// (what is drawn), not the pose code.   node tools/pc-actors/bands-kit.mjs [--loops 2] [--json out.json]
// Exit 1 when a band fails outside the states where the skill allows a snap (slash, dash, roll: "urgent actions snap").
import fs from 'node:fs';
import { createKitBody } from '../../src/game/pcbody/kit.js';
import { makeKit, stepKit, KIT_TRACK_LEN } from './tracks.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const loops = Number(arg('--loops', 2)), A = 3, FLOOR = 216 / A, strip = [10, 480 / A - 10];
const kit = makeKit(40, FLOOR), cur = { i: 0, t: 0, tick: 0 }, body = createKitBody(), fig = body.fig, L = fig.G.list, s = body.s;
const VERBOSE = process.argv.includes('-v');
const SNAP = new Set(['slash', 'dash', 'roll']);
const per = {};                                                       // state -> worst values
const row = (st) => (per[st] ||= { ticks: 0, dw: 0, dh: 0, eye: 0, still: 0, slide: 0, h: [1e9, 0], w: [1e9, 0], colours: [1e9, 0], parts: [1e9, 0] });
let prev = null, still = 0, ex = 0, ey = 0, prevGround = null, prevRoot = 0;
const n = Math.round(KIT_TRACK_LEN * 60 * loops);
const t0 = performance.now();
for (let t = 0; t < n; t++) {
  const seg = stepKit(kit, cur, FLOOR, strip);
  body.step(kit, 1 / 60);
  const st = s.state, r = row(st);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, key = `${s.eyeOn && !s.blink ? s.eyeX + ',' + s.eyeY : '-'}`;
  for (let i = 0; i < L.n; i++) key += `|${L.rx[i]},${L.ry[i]},${L.rw[i]},${L.rh[i]},${L.key[i]}`;
  const ground = [];                                                  // world-x runs of silhouette px on the ground row
  const root = Math.round(kit.x * A);
  for (let i = 0; i < L.nSil; i++) {
    x0 = Math.min(x0, L.rx[i]); y0 = Math.min(y0, L.ry[i]); x1 = Math.max(x1, L.rx[i] + L.rw[i]); y1 = Math.max(y1, L.ry[i] + L.rh[i]);
    if (L.ry[i] + L.rh[i] >= 0 && L.ry[i] <= -1) ground.push([root + L.rx[i], root + L.rx[i] + L.rw[i]]);
  }
  const b = { w: x1 - x0, h: y1 - y0, key, st };
  const stats = fig.stats(), nParts = Object.keys(fig.part).length;
  r.ticks++;
  r.h[0] = Math.min(r.h[0], b.h); r.h[1] = Math.max(r.h[1], b.h); r.w[0] = Math.min(r.w[0], b.w); r.w[1] = Math.max(r.w[1], b.w);
  r.colours[0] = Math.min(r.colours[0], stats.colors); r.colours[1] = Math.max(r.colours[1], stats.colors);
  r.parts[0] = Math.min(r.parts[0], nParts); r.parts[1] = Math.max(r.parts[1], nParts);
  if (prev && prev.st === st) {                                       // a state change is a cut the skill allows
    const dw = Math.abs(b.w - prev.w), dh = Math.abs(b.h - prev.h), de = s.eyeOn && prev.eye ? Math.abs(s.eyeX - ex) + Math.abs(s.eyeY - ey) : 0;
    if (VERBOSE && (dw > 4 || dh > 3 || de > 4)) console.log(`  tick ${t} ${seg}/${st}: Δw ${dw} Δh ${dh} eye ${de} facing ${kit.facing} turn ${body.s.f}`);
    r.dw = Math.max(r.dw, dw); r.dh = Math.max(r.dh, dh); r.eye = Math.max(r.eye, de);
    still = b.key === prev.key ? still + 1 : 0; r.still = Math.max(r.still, still);
    // planted foot: a ground run that overlaps last tick's ground run must not have moved in the world
    if (kit.grounded && prevGround && st !== 'roll') for (const g of ground) for (const q of prevGround) {
      if (g[0] < q[1] && q[0] < g[1] && Math.abs(kit.vx) < 1) r.slide = Math.max(r.slide, Math.abs(g[0] - q[0]), Math.abs(g[1] - q[1]));
    }
  } else still = 0;
  prev = { ...b, eye: s.eyeOn }; ex = s.eyeX; ey = s.eyeY; prevGround = kit.grounded ? ground : null; prevRoot = root;
}
const ms = (performance.now() - t0) / n;
const all = fig.stats();
console.log(`Kit, ${n} ticks (${loops} loops of the track), ${ms.toFixed(2)} ms per tick (pose + build + ghost silhouettes)`);
console.log('state     ticks  height     width      colours  parts  Δw  Δh  eye  still  slide');
let fail = 0;
for (const [k, r] of Object.entries(per)) {
  const snap = SNAP.has(k);
  const bad = !snap && (r.dw > 4 || r.dh > 3 || r.eye > 4 || (k === 'idle' && r.still > 20) || r.slide > 0);
  if (bad) fail++;
  console.log(`${k.padEnd(9)} ${String(r.ticks).padStart(5)}  ${r.h[0]}-${r.h[1]}`.padEnd(27) + `${r.w[0]}-${r.w[1]}`.padEnd(11)
    + `${r.colours[0]}-${r.colours[1]}`.padEnd(9) + `${r.parts[0]}-${r.parts[1]}`.padEnd(7)
    + `${String(r.dw).padStart(2)}  ${String(r.dh).padStart(2)}  ${String(r.eye).padStart(3)}  ${String(r.still).padStart(5)}  ${String(r.slide).padStart(5)}${snap ? '  (snap state)' : ''}${bad ? '  FAIL' : ''}`);
}
console.log(`bands: Δw ≤ 4, Δh ≤ 3, eye ≤ 4, idle still ≤ 20, planted slide 0 (§13); colours 14-36, parts 12-25 (§1). last stats: ${JSON.stringify(all)}`);
const out = arg('--json', null);
if (out) fs.writeFileSync(out, JSON.stringify({ ticks: n, msPerTick: ms, per }, null, 1));
process.exitCode = fail ? 1 : 0;
