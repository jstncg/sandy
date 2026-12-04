// The street gang's no-pop bands in Node, no browser (pixelcore characters.md §13), per kind and per state:
//   node tools/pc-actors/bands-gang.mjs [kind]
// Runs each kind's harness track (tracks-gang.js) through two loops (a KO death and a cut death) with the native
// bodies (src/game/pcbody/enemies.js) at dt 1/60 and measures on the display list what is drawn:
//   · silhouette box step (the outline rects, weapon included, as bands-kit.mjs measures Kit): width ≤ 4 and
//     height ≤ 3 px per tick within a state, alive states only. The strike states snap by design (SNAP, as Kit's
//     slash / dash / roll): reported, not failed. A turn's ticks (the facing narrowing through ±0.34) are reported in
//     their own column and not banded: a ~3-tick turn of a 50 px wide figure moves the width ~17 px a tick.
//   · body box step: the non-weapon parts' visible px (informational: the weapon hides and shows the near knee)
//   · longest still run: ticks without a changed px (display list, eye, blink), ≤ 20 while alive
//   · fig.stats() (colours, tones, rects), figureCheck(fig, { role: 'actor' }) problems, drawn height vs the legacy
//     sprite × 3, ms per step per enemy
// Exits 1 when an alive band fails.
import { performance } from 'node:perf_hooks';
import { figureCheck } from '../../src/px/engine/pixelcore.js';
import { createEnemyBodies } from '../../src/game/pcbody/index.js';
import { LEGACY_H } from '../../src/game/pcbody/enemies.js';
import { makeGang, stepGang, GANG_KINDS, GANG_LOOP_TICKS } from './tracks-gang.js';

const DT = 1 / 60, Y0 = 100, WORLD_W = 240;
const BAND = { w: 4, h: 3, still: 20 };
const WEAPON = new Set(['handle', 'blade', 'hole', 'grip', 'slide', 'wrapGrip', 'tape', 'pipe', 'flange', 'rust', 'sling', 'stock', 'barrel', 'pump', 'batGrip', 'bat', 'batBand']);
const DEAD = new Set(['ko', 'ko-rest', 'cut', 'cut-rest']);
const SNAP = new Set(['swing', 'recoil', 'stagger']);
const nop = () => {};
const FX = { style: nop, rect: nop, line: nop, star: nop, quad: nop, tri: nop, circle: nop, ellipse: nop };
const BATCH = { style: nop, rect: nop };
let lights = 0;
const R = { batch: BATCH, fx: FX, addLight: () => { lights++; }, time: 0 };

const only = process.argv[2];
let fail = false;
const rows = [];
for (const kind of only ? [only] : GANG_KINDS) {
  const gang = makeGang(Y0, WORLD_W, kind), e = gang[0], body = createEnemyBodies(), cur = { tick: 0 };
  const per = new Map();
  let prev = null, still = 0, ms = 0, n = 0, idleH = 0, segs = new Set();
  const total = GANG_LOOP_TICKS[kind] * 2;
  for (let t = 0; t < total; t++) {
    const seg = stepGang(gang, cur, Y0)[0];
    segs.add(seg);
    const t0 = performance.now();
    body.step(gang, DT);
    ms += performance.now() - t0; n++;
    if (!body.draw(R, e, e.x * 3, e.y * 3)) throw new Error(`${kind}: draw returned false`);
    const b = body.bodyOf(e), fig = b.fig, L = fig.G.list, st = b.state;
    // part key ranges: key 1 the outline, then each part's ramp in declaration order
    if (!b.weaponKeys) {
      b.weaponKeys = new Uint8Array(256); let k = 2;
      for (const [name, p] of Object.entries(b.opts.parts)) { for (let i = 0; i < p.ramp.length; i++) b.weaponKeys[k + i] = WEAPON.has(name) ? 1 : 0; k += p.ramp.length; }
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, X0 = 1e9, Y0b = 1e9, X1 = -1e9, Y1 = -1e9;
    let key = `${Math.round(e.x * 3)},${b.eyeX},${b.eyeY},${b.blink > 0},${b.cutDrawn}`;
    for (let i = 0; i < L.n; i++) {
      key += `|${L.rx[i]},${L.ry[i]},${L.rw[i]},${L.rh[i]},${L.key[i]}`;
      if (i < L.nSil) { X0 = Math.min(X0, L.rx[i]); Y0b = Math.min(Y0b, L.ry[i]); X1 = Math.max(X1, L.rx[i] + L.rw[i]); Y1 = Math.max(Y1, L.ry[i] + L.rh[i]); }
      else if (!b.weaponKeys[L.key[i]]) { x0 = Math.min(x0, L.rx[i]); y0 = Math.min(y0, L.ry[i]); x1 = Math.max(x1, L.rx[i] + L.rw[i]); y1 = Math.max(y1, L.ry[i] + L.rh[i]); }
    }
    const turning = Math.abs(b.turn.faceS) < 0.999;
    const cur2 = { w: x1 - x0, h: y1 - y0, W: X1 - X0, H: Y1 - Y0b, key, st, turning };
    let s = per.get(st);
    if (!s) { s = { ticks: 0, dw: 0, dh: 0, dW: 0, dH: 0, tW: 0, tH: 0, still: 0, colors: [99, 0], tones: [99, 0], rects: [1e9, 0], h: [1e9, 0], problems: new Set() }; per.set(st, s); }
    s.ticks++;
    if (prev && prev.st === st) {                                   // within a state; a change of state is a cut (as Kit's check)
      if (turning || prev.turning) { s.tW = Math.max(s.tW, Math.abs(cur2.W - prev.W)); s.tH = Math.max(s.tH, Math.abs(cur2.H - prev.H)); }
      else {
        s.dw = Math.max(s.dw, Math.abs(cur2.w - prev.w)); s.dh = Math.max(s.dh, Math.abs(cur2.h - prev.h));
        s.dW = Math.max(s.dW, Math.abs(cur2.W - prev.W)); s.dH = Math.max(s.dH, Math.abs(cur2.H - prev.H));
      }
    }
    still = prev && prev.key === key ? still + 1 : 0;
    s.still = Math.max(s.still, still);
    const S = fig.stats();
    s.colors[0] = Math.min(s.colors[0], S.colors); s.colors[1] = Math.max(s.colors[1], S.colors);
    s.tones[0] = Math.min(s.tones[0], S.tones); s.tones[1] = Math.max(s.tones[1], S.tones);
    s.rects[0] = Math.min(s.rects[0], S.rects); s.rects[1] = Math.max(s.rects[1], S.rects);
    s.h[0] = Math.min(s.h[0], S.h); s.h[1] = Math.max(s.h[1], S.h);
    if (st === 'idle' && !idleH) idleH = S.h;
    if (!DEAD.has(st)) for (const p of figureCheck(fig, { role: 'actor', head: ['hood', 'face', 'hair', 'hat', 'head', 'jaw', 'faceBand', 'shades'] }).problems) s.problems.add(p);
    prev = cur2;
  }
  const msPer = ms / n;
  console.log(`\n${kind}: ${n} ticks (${[...segs].join(' → ')}), ${msPer.toFixed(3)} ms per step, idle height ${idleH} px (legacy ${LEGACY_H[kind]} + 2 outline = ${LEGACY_H[kind] + 2})`);
  console.log('  state       ticks  sil dW/dH  turn dW/dH  body dw/dh  still  colours  tones  rects      h        figureCheck');
  for (const [st, s] of per) {
    const alive = !DEAD.has(st);
    const snap = SNAP.has(st);
    const bad = alive && ((!snap && (s.dW > BAND.w || s.dH > BAND.h)) || s.still > BAND.still);
    if (bad) fail = true;
    console.log(`  ${(bad ? '!' : ' ') + st.padEnd(10)} ${String(s.ticks).padStart(5)}  ${String(s.dW).padStart(4)}/${String(s.dH).padEnd(4)}  ${String(s.tW).padStart(5)}/${String(s.tH).padEnd(4)}  ${String(s.dw).padStart(4)}/${String(s.dh).padEnd(4)}  ${String(s.still).padStart(5)}  ${s.colors[0]}–${s.colors[1]}`.padEnd(80) +
      `${s.tones[0]}–${s.tones[1]}`.padEnd(7) + `${s.rects[0]}–${s.rects[1]}`.padEnd(11) + `${s.h[0]}–${s.h[1]}`.padEnd(9) + (alive ? (snap ? '(snap) ' : '') + (s.problems.size ? [...s.problems].join(' / ') : 'ok') : '(dead: not banded)'));
  }
  rows.push({ kind, msPer, idleH });
}
console.log(`\nbands (art px): silhouette width ≤ ${BAND.w} px/tick, height ≤ ${BAND.h} px/tick within a state, still ≤ ${BAND.still} ticks, alive states; snap states (${[...SNAP].join(', ')}) and turn ticks reported, not failed. lights added: ${lights}`);
process.exitCode = fail ? 1 : 0;
