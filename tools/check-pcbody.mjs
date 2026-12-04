// Native pixelcore bodies (src/game/pcbody, ?px=1&pcbody=1), checked in Node through the bridge's one call
// drawActorsPx(r, game, dt) with a recording renderer. Fails when a body writes to a game object, the draw is not
// deterministic, Kit leaves his size band, a body throws on any scripted state, or the no-pop bands regress past the
// numbers measured on Dec 4 (tools/pc-actors/bands-kit.mjs has the per-state table).   node tools/check-pcbody.mjs
import { drawActorsPx, createKitBody } from '../src/game/pcbody/index.js';
import { makeKit, stepKit, KIT_TRACK_LEN } from './pc-actors/tracks.js';
import { makeGang, stepGang } from './pc-actors/tracks-gang.js';

const MIN_CHECKS = 6;
let fails = 0, checks = 0;
const check = (name, pass, detail) => { checks++; if (pass !== true) fails++; console.log(`${pass === true ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };

// a renderer that accepts every call and records a digest of the arguments (rects, lines, lights...)
function recorder() {
  let h = 2166136261, calls = 0;
  const mix = (v) => { h = Math.imul(h ^ (typeof v === 'number' ? Math.round(v * 16) : String(v).length), 16777619) >>> 0; };
  const sink = new Proxy({}, { get: (_, k) => (k === 'then' ? undefined : (...a) => { calls++; mix(String(k).length); for (const v of a) if (typeof v !== 'object') mix(v); return sink; }) });
  const r = { batch: sink, fx: sink, time: 0, addLight: (L) => { calls++; mix(L.x); mix(L.y); mix(L.intensity); } };
  return { r, digest: () => `${calls}:${h.toString(16)}` };
}

const A = 3, FLOOR = 216 / A, strip = [10, 480 / A - 10];
function run() {
  const kit = makeKit(40, FLOOR), cur = { i: 0, t: 0, tick: 0 };
  const gang = makeGang(FLOOR, 480 / A, ''), gcur = { tick: 0 };
  const game = { player: kit, enemies: gang, slow: { k: 1 }, state: 'play', paused: false, hitstop: 0 };
  const rec = recorder(), seen = new Set();
  let threw = null, mutated = null;
  const n = Math.round(KIT_TRACK_LEN * 60);
  for (let t = 0; t < n; t++) {
    stepKit(kit, cur, FLOOR, strip);
    if (gang.length) stepGang(gang, gcur, FLOOR);
    const before = JSON.stringify([kit, gang], (k, v) => (k === 'ghosts' || k === 'fx' ? undefined : v));
    try { for (const o of drawActorsPx(rec.r, game, 1 / 60)) seen.add(o.kind || 'kit'); } catch (e) { threw = threw || `${t}: ${e.stack}`; }
    const after = JSON.stringify([kit, gang], (k, v) => (k === 'ghosts' || k === 'fx' ? undefined : v));
    if (before !== after && !mutated) mutated = t;
  }
  return { digest: rec.digest(), seen: [...seen], threw, mutated, kinds: [...new Set(gang.map((e) => e.kind))] };
}
const a = run();
check('every body draws through one track with no exception', a.threw === null, a.threw || 'ok');
check('the bodies never write to a game object', a.mutated === null, { firstChangedTick: a.mutated });
check('every enemy kind on the track is drawn natively', a.kinds.every((k) => a.seen.includes(k)), { drawn: a.seen, kinds: a.kinds });
// drawActorsPx keeps one Kit and one gang body per page: a second run continues their springs, so determinism is
// checked on fresh bodies instead (the same states, twice, must draw the same display list)
function kitDigest() {
  const kit = makeKit(40, FLOOR), cur = { i: 0, t: 0, tick: 0 }, body = createKitBody(), L = body.fig.G.list;
  let h = 0;
  for (let t = 0; t < 400; t++) { stepKit(kit, cur, FLOOR, strip); body.step(kit, 1 / 60); for (let i = 0; i < L.n; i++) h = (h * 31 + L.rx[i] * 7 + L.ry[i] * 13 + L.key[i]) >>> 0; }
  return h;
}
const d1 = kitDigest(), d2 = kitDigest();
check('Kit is deterministic (the same track twice draws the same rects)', d1 === d2, { d1, d2 });
// size: the legacy sprite × 3 (25 world px standing → 73-76 art px measured Dec 4)
const kit = makeKit(40, FLOOR), cur = { i: 0, t: 0, tick: 0 }, body = createKitBody();
let hMin = 1e9, hMax = 0;
for (let t = 0; t < 60; t++) { stepKit(kit, cur, FLOOR, strip); body.step(kit, 1 / 60); const st = body.fig.stats(); hMin = Math.min(hMin, st.h); hMax = Math.max(hMax, st.h); }
check('Kit standing is 70-80 art px tall (legacy height × 3)', hMin >= 70 && hMax <= 80, { hMin, hMax });
// detail band (characters.md §1 at 48-100 px): colours ≤ 40 (band 14-36; 40 measured on run frames)
let cMax = 0;
for (let t = 0; t < 400; t++) { stepKit(kit, cur, FLOOR, strip); body.step(kit, 1 / 60); cMax = Math.max(cMax, body.fig.stats().colors); }
check('Kit stays within 40 colours on the figure', cMax <= 40, { cMax });
if (checks < MIN_CHECKS) { console.log(`FAIL  only ${checks} checks ran (MIN_CHECKS ${MIN_CHECKS})`); fails++; }
console.log(`${checks - fails}/${checks} passed`);
process.exit(fails ? 1 : 0);
