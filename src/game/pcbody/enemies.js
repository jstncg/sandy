// @ts-check
// The street gang as native pixelcore bodies (characters.md §3 "by hand", the pattern of kit.js). Behind
// ?px=1&pcbody=1; drawEnemy in src/game/enemies.js stays the default and still draws the turret.
//
// One source for the animation: the joints come from enemies.js's own computePose (enemyPose), read on a copy of the
// enemy whose clocks are held at 12 Hz, so the two renderers never disagree on what a man is doing. What this file
// adds is pixelcore's figure on top of those joints:
//   * every mass a createFigure part with a ramp (the legacy PAL anchors spread to 5–8 Oklab steps, the per-seed
//     outfit from enemyPalette(e) picked onto a shared ramp and a mid step), far limbs a step darker, one outline
//   * the heads (the ASCII stamps of HEAD in enemies.js) rebuilt as shapes in stamp coordinates, an eye on top that
//     blinks 6 ticks every 3–6 s from hash01(tick + seed)
//   * a walk and run whose feet are planted: the phase is the distance the man moved (e.anim), the cycle no-slide
//   * 1–2 things that lag per kind on springs, shown as held whole px (bandana tails and drawstrings; the tie; the
//     wrist wraps and the gold chain; the shotgun sling; the open flannel's front)
//   * a turn through a narrowed view (~3 ticks) except for urgent actions (snap), one rounded root per figure
//   * one accent that is a real light: the weapon's telegraph (wind-up, pump, aim), rate-limited (createLightFollower);
//     the glowing pixels (weapon edge, red outline, tip star) are unlit on r.fx and may blink, the light does not
//   * deaths: the whole figure rotated with lift and pivot as blit() does it (KO), or two figures (cut: the legs at
//     e, the upper half at e.upper) with a red stump band; the dropped weapon a small figure of its own
//   * effects on r.fx, unlit: the "!" notice mark, the swing smear, the laser and its muzzle glint, the muzzle flash,
//     stagger stars, dizzy stars, the telegraph outline
//
// API (src/px/bridge.js): const gang = createEnemyBodies();  gang.step(enemies, dt) on the game tick (world dt);
// gang.draw(r, e, x, y) inside render, x, y = the enemy's feet in ART world px (e.x * 3, e.y * 3) → true when drawn
// (false: leave it to drawEnemy, e.g. the turret); gang.boxes() → rows for the checks (ART world px).
// Nothing here writes to an enemy. Deterministic: no Math.random, no wall clock.
import {
  Z, createFigure, createSpring, springStep, springKick, springSet, contactShadow, actorBoxFrom, createLightFollower,
  hash01, createTurn, turnFacing, hexToLinear,
} from '../../px/engine/pixelcore.js';
import { enemyPose, ENEMY_RIG, enemyPalette, ENEMY_KINDS, ENEMY_TUNE, muzzle } from '../enemies.js';
import { A, INK, ramp, hx, st, S_ACTOR, createHeld } from './common.js';
import { KIT } from './kit.js';

// ---- materials. Ramps Kit already registered are reused as they are (same colours, no palette cost): near-black
// cloth, red, blue, steel, gold, cyan. The rest are the legacy PAL anchors spread in Oklab. Each kind's ONE key
// material (the colour that reads at gameplay distance) is tagged { key: <e.kind> } for the room palettes; a key
// that is a Kit colour is registered again under the kind's name (same colours: the palette count does not grow).
// fx-only ramps (telegraph and laser, muzzle flash and stars) are { lit: false }.
const R = (/** @type {string[]} */ a, /** @type {number} */ n, /** @type {any} */ o) => ramp(a.map(hx), n, o);
export const GANG = {
  SKIN: R(['#3c2216', '#5e3826', '#87573c', '#a9714f', '#c98d66', '#dba67f', '#f2c8a2'], 8),   // PAL.skins on one ramp
  WOOD: R(['#2e1a0e', '#5a3418', '#8a5a30', '#c08850', '#f0b050'], 5),                         // handle, bat, stock, orange bandana
  CREAM: R(['#4e4a52', '#7c7a84', '#a09c90', '#d4d2cc', '#f4f2ea'], 5),                        // sneakers, shirt, tee, tank, tape
  MAROON: R(['#1c0810', '#3b1019', '#5c1d2b', '#80303f', '#a8505c'], 5, { key: 'thug' }),      // hoodie 0 (key: thug), vest 1
  TEAL: R(['#0a1816', '#123026', '#1f4a3a', '#3a7460', '#5aa080'], 5, { key: 'brute' }),       // vest 0 (key: brute), hoodie 1, tattoos
  PLUM: R(['#0e0a14', '#1c1826', '#2f2a3d', '#46405a', '#6a6284'], 5),                         // hoodie 2
  OLIVE: R(['#141610', '#262a1f', '#3c4231', '#5a6443', '#7e8a60'], 5, { key: 'shotgunner' }), // bomber
  SUIT: R(['#07060a', '#100e16', '#1a1822', '#262330', '#3c384a'], 5, { key: 'gunman' }),      // = Kit's CLOTH: the black suit
  FLANNEL: R(['#0a1228', '#121e3e', '#1e3466', '#2e5a9a', '#5488cc'], 5, { key: 'parry' }),    // = Kit's BOOTR: flannel, jeans
  TELE: R(['#8c1020', '#ff283c', '#ff4646', '#ff9696', '#ffecec'], 5, { lit: false }),         // fx: telegraph, laser
  FLASH: R(['#ffc85a', '#ffe45a', '#fff6d0', '#ffffff'], 4, { lit: false }),                   // fx: muzzle flash, glint, stars
  DARK: KIT.PANTS, BLACK: KIT.SHIRT, RED: KIT.BOOTL, BLUE: KIT.BOOTR, STEEL: KIT.STEEL, GUN: KIT.METAL,
  GOLD: KIT.COIN, CYAN: KIT.EDGE, PALE: KIT.EYE,
};
const G = GANG;

const TICK = 1 / 60, HOLD_HZ = 12;
const GUN = /** @type {Record<string, boolean>} */ ({ gunman: true, shotgunner: true });
/** rows / columns of HEAD[kind] in enemies.js, and the stamp's x offset from the shoulder (paintBody) */
const HEAD = /** @type {Record<string, { rows: number, ox: number, eye: number[] | null }>} */ ({
  thug: { rows: 9, ox: 4, eye: [5, 4] }, gunman: { rows: 8, ox: 4, eye: null }, brute: { rows: 10, ox: 5, eye: [6, 5] },
  shotgunner: { rows: 8, ox: 4, eye: [5, 4] }, parry: { rows: 7, ox: 4, eye: [4, 3] },
});
const WEAPON_LEN = /** @type {Record<string, number>} */ ({ thug: 10, gunman: 7, brute: 18, shotgunner: 13, parry: 11 });
/** grid cells per kind (≥ the box + 8 every way, a raised weapon and a lying body included) */
const SIZE = /** @type {Record<string, [number, number]>} */ ({
  thug: [168, 150], gunman: [176, 150], brute: [200, 184], shotgunner: [184, 150], parry: [168, 150],
});
/** the legacy sprite's height in ART px: head stamp top to the sole row (paintBody), × A */
export const LEGACY_H = /** @type {Record<string, number>} */ ({});
for (const k of Object.keys(HEAD)) LEGACY_H[k] = (HEAD[k].rows - ENEMY_RIG[k].sh) * A;

const S_EYE = st(Z.ACTOR - 0.004);
const FX_UNLIT = { blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1.18, z: Z.ACTOR - 0.006, on: null, absorb: 1 };
const FX_HALO = { blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1.1, z: Z.ACTOR + 0.003, on: null, absorb: 1 };
const FX_ADD = { blend: /** @type {'add'} */ ('add'), lit: false, gain: 1.2, z: Z.ACTOR - 0.006, on: null, absorb: 1 };
const TELE_LIN = hexToLinear(G.TELE[2]), FLASH_LIN = hexToLinear(G.FLASH[0]);

// ---------------------------------------------------------------------------------------------------------------
// Materials per enemy: enemyPalette(e) (the per-seed outfit) picked onto the shared ramps, as a ramp and a mid step.
const rgbHex = (/** @type {number[]} */ c) => ((Math.round(c[0]) & 255) << 16) | ((Math.round(c[1]) & 255) << 8) | (Math.round(c[2]) & 255);
const d2 = (/** @type {number} */ a, /** @type {number} */ b) => {
  const dr = ((a >> 16) & 255) - ((b >> 16) & 255), dg = ((a >> 8) & 255) - ((b >> 8) & 255), db = (a & 255) - (b & 255);
  return dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
};
/** @param {number} c @param {number[][]} ramps @returns {{ ramp: number[], base: number }} */
function pick(c, ramps) {
  let best = 1e18, rb = ramps[0], sb = 1;
  for (const r of ramps) for (let i = 0; i < r.length; i++) { const d = d2(c, r[i]); if (d < best) { best = d; rb = r; sb = i; } }
  return { ramp: rb, base: Math.max(1, Math.min(rb.length - 2, sb)) };
}
/** @param {any} e */
function matsFor(e) {
  const pal = enemyPalette(e);
  return {
    skin: pick(rgbHex(pal.skin), [G.SKIN]).base,
    hood: pick(rgbHex(pal.hood[0]), [G.MAROON, G.TEAL, G.PLUM, G.BLUE]),
    band: pick(rgbHex(pal.band[0]), [G.RED, G.BLACK, G.WOOD]),
    vest: pick(rgbHex(pal.vest[0]), [G.TEAL, G.MAROON, G.BLUE]),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The pen: shapes in the legacy rig's coordinates (world px, x forward, y DOWN, feet at 0), through a rigid transform
// (a death's rotation about a pivot, lifted) into rest space × A. Module state: one figure is built at a time.
/** @type {any} */ let F = null;
let TC = 1, TS = 0, TX = 0, TY = 0, PX = 0, PY = 0, TROT = 0;
/** p → (TX, TY) + R(rot)·(p − (PX, PY)) @param {number} rot @param {number} tx @param {number} ty @param {number} px @param {number} py */
function setX(rot, tx, ty, px, py) { TROT = rot; TC = Math.cos(rot); TS = Math.sin(rot); TX = tx; TY = ty; PX = px; PY = py; }
const mx = (/** @type {number} */ x, /** @type {number} */ y) => TX + (x - PX) * TC - (y - PY) * TS;
const my = (/** @type {number} */ x, /** @type {number} */ y) => TY + (x - PX) * TS + (y - PY) * TC;
/** rest (u, v) → the legacy local point (into LOC) — patterns read the material in the body's own frame */
const LOC = new Float64Array(2);
function local(/** @type {number} */ u, /** @type {number} */ v) {
  const dx = u / A - TX, dy = -v / A - TY;
  LOC[0] = PX + dx * TC + dy * TS; LOC[1] = PY - dx * TS + dy * TC;
  return LOC;
}
function cap(/** @type {number} */ ax, /** @type {number} */ ay, /** @type {number} */ bx, /** @type {number} */ by, /** @type {number} */ r0, /** @type {number} */ r1, /** @type {number} */ p) {
  F.capsule(mx(ax, ay) * A, -my(ax, ay) * A, mx(bx, by) * A, -my(bx, by) * A, r0 * A, r1 * A, p);
}
function ell(/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ rx, /** @type {number} */ ry, /** @type {number} */ p, tilt = 0) {
  F.ellipse(mx(cx, cy) * A, -my(cx, cy) * A, rx * A, ry * A, p, -(tilt + TROT));
}
const US = new Float64Array(32), VS = new Float64Array(32);
let NP = 0;
const pt = (/** @type {number} */ x, /** @type {number} */ y) => { US[NP] = mx(x, y) * A; VS[NP] = -my(x, y) * A; NP++; };
function polyEnd(/** @type {number} */ p) { if (NP >= 3) F.poly(US, VS, NP, p); NP = 0; }
/** rest → root-relative px of the current frame, into OUT */
const OUT = new Float64Array(2);
function at(/** @type {number} */ x, /** @type {number} */ y) { F.at(mx(x, y) * A, -my(x, y) * A, OUT); return OUT; }

// Two-bone IK, as enemies.js's ik(): the joint whose x · prefer is larger.
const IKR = { jx: 0, jy: 0, ex: 0, ey: 0 };
function ik(/** @type {number} */ ax, /** @type {number} */ ay, /** @type {number} */ bx, /** @type {number} */ by, /** @type {number} */ l1, /** @type {number} */ l2, /** @type {number} */ prefer) {
  let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 0.001;
  const max = l1 + l2 - 0.01;
  if (d > max) { bx = ax + dx / d * max; by = ay + dy / d * max; dx = bx - ax; dy = by - ay; d = max; }
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const mx0 = ax + dx * a / d, my0 = ay + dy * a / d, px = -dy / d, py = dx / d;
  const j1x = mx0 + px * h, j1y = my0 + py * h, j2x = mx0 - px * h, j2y = my0 - py * h;
  if ((j1x - j2x) * prefer >= 0) { IKR.jx = j1x; IKR.jy = j1y; } else { IKR.jx = j2x; IKR.jy = j2y; }
  IKR.ex = bx; IKR.ey = by;
  return IKR;
}

// ---------------------------------------------------------------------------------------------------------------
// Patterns (rest space → the body's local frame): they read CUR, the numbers of the build being finished.
const CUR = { hipY: 0, shY: 0, cut: 0, kind: 'thug' };
const P_SOLE = (/** @type {number} */ u, /** @type {number} */ v) => (local(u, v)[1] > -0.2 ? 1 : 0);   // the light sole row
const P_HEM = (/** @type {number} */ u, /** @type {number} */ v) => (local(u, v)[1] >= CUR.hipY - 1 ? -1 : 0);   // ribbed hem
const P_BOMBER = (/** @type {number} */ u, /** @type {number} */ v) => {   // collar and waistband a step darker
  const y = local(u, v)[1];
  return y < CUR.shY + 1.2 || y >= CUR.hipY - 1 ? -1 : 0;
};
const P_CHECK = (/** @type {number} */ u, /** @type {number} */ v) => {   // the flannel's check, in world px of the body
  const L = local(u, v);
  return (((Math.floor(L[0]) + Math.floor(L[1])) % 4) + 4) % 4 === 0 ? 2 : 0;
};
const P_STUMP = (/** @type {number} */ u, /** @type {number} */ v) => {
  const L = local(u, v), h = hash01((Math.floor(L[0] * A) * 7919) ^ (Math.floor(L[1] * A) * 104729));
  return h < 0.3 ? 2 : h < 0.65 ? 0 : 1;
};
const P_SHELLS = (/** @type {number} */ u, /** @type {number} */ v) => ((Math.floor(local(u, v)[1]) & 1) ? 1 : -1);
// a wrap, tape or stitch: diagonal bands two art px wide (grips, tape, slings, ties, tails)
const P_WRAP = (/** @type {number} */ u, /** @type {number} */ v) => {
  const L = local(u, v);
  return ((Math.floor(L[0] * A) + Math.floor(L[1] * A)) & 3) < 2 ? -1 : 0;
};
const P_SPECK = (/** @type {number} */ u, /** @type {number} */ v) => {   // rust flecks, brow stubble: a seeded speck
  const L = local(u, v);
  return hash01((Math.floor(L[0] * A) * 7919) ^ (Math.floor(L[1] * A) * 104729) ^ 0x5bd1) < 0.3 ? -1 : 0;
};
// a far limb's root in the body's shadow: the shoulder seam (arms), the crotch (legs), the collar (a shirt front)
const P_SHOULDER = (/** @type {number} */ u, /** @type {number} */ v) => (local(u, v)[1] < CUR.shY + 2 ? -1 : 0);
const P_CROTCH = (/** @type {number} */ u, /** @type {number} */ v) => (local(u, v)[1] < CUR.hipY + 2 ? -1 : 0);
const P_COLLAR = (/** @type {number} */ u, /** @type {number} */ v) => (local(u, v)[1] < CUR.shY + 1.5 ? -1 : 0);

// ---------------------------------------------------------------------------------------------------------------
// Parts per kind, BACK → FRONT (the order is the layering of seams; the shapes are put in the same order).
const Pt = (/** @type {number[]} */ ramp, /** @type {any} */ o = {}) => {
  const p = { ramp, ...o };
  if (p.dim && !p.flat) p.base = Math.min(ramp.length - 2, Math.max(p.base ?? (ramp.length <= 4 ? 1 : 2), 1 + p.dim));   // far parts keep a shadow band
  return p;
};
/** @param {string} kind */
function weaponParts(kind) {
  if (kind === 'thug') return {
    handle: Pt(G.WOOD, { base: 2 }), blade: Pt(G.STEEL, { finish: 'metal', base: 3 }), hole: Pt(G.BLACK, { flat: true, base: 0 }),
  };
  if (kind === 'gunman') return { grip: Pt(G.GUN, { base: 2, pattern: P_WRAP, seam: false }), slide: Pt(G.GUN, { finish: 'metal', base: 2 }) };
  if (kind === 'brute') return {
    wrapGrip: Pt(G.RED, { base: 2, pattern: P_WRAP, seam: false }), tape: Pt(G.BLACK, { base: 1, pattern: P_WRAP, seam: false }), pipe: Pt(G.STEEL, { finish: 'metal', base: 3 }),
    flange: Pt(G.STEEL, { finish: 'metal', base: 3 }), rust: Pt(G.WOOD, { base: 2, pattern: P_SPECK }),
  };
  if (kind === 'shotgunner') return {
    sling: Pt(G.DARK, { base: 2, pattern: P_WRAP, seam: false }), stock: Pt(G.WOOD, { base: 2 }), barrel: Pt(G.GUN, { finish: 'metal', base: 2 }),
    pump: Pt(G.WOOD, { base: 3 }),
  };
  return { batGrip: Pt(G.CREAM, { base: 3 }), tape: Pt(G.BLACK, { base: 1, pattern: P_WRAP, seam: false }), bat: Pt(G.WOOD, { finish: 'gloss', base: 2 }), batBand: Pt(G.STEEL, { base: 4 }) };
}
/** @param {string} kind @param {ReturnType<typeof matsFor>} m */
function partsFor(kind, m) {
  const skin = { base: m.skin }, sk = (/** @type {any} */ o = {}) => Pt(G.SKIN, { ...skin, ...o });
  const W = weaponParts(kind);
  if (kind === 'thug') {
    const c = m.hood, cl = (/** @type {any} */ o = {}) => Pt(c.ramp, { base: c.base, ...o });
    return {
      armFar: cl({ dim: 1, pattern: P_SHOULDER }), handFar: sk({ dim: 1 }), legFar: Pt(G.DARK, { dim: 1, pattern: P_CROTCH }), shoeFar: Pt(G.CREAM, { base: 3, dim: 1, pattern: P_SOLE }),
      bandTail: Pt(m.band.ramp, { base: m.band.base }),
      torso: cl({ pattern: P_HEM }), patch: Pt(G.TEAL, { base: 3 }), string: Pt(G.CREAM, { base: 3, seam: false }),
      stump: Pt(G.RED, { base: 2, pattern: P_STUMP }),
      legNear: Pt(G.DARK), legStripe: Pt(G.RED, { base: 3, join: 'legNear' }), shoeNear: Pt(G.CREAM, { base: 2 }),
      sole: Pt(G.CREAM, { base: 3 }), lace: Pt(G.RED, { flat: true, base: 3 }),
      hood: cl(), face: sk(), faceBand: Pt(m.band.ramp, { base: m.band.base }),
      ...W, armNear: cl(), cuff: cl({ base: c.base + 1 }), handNear: sk(),
    };
  }
  if (kind === 'gunman') return {
    armFar: Pt(G.SUIT, { dim: 1, pattern: P_SHOULDER }), handFar: sk({ dim: 1 }), legFar: Pt(G.SUIT, { dim: 1, pattern: P_CROTCH }), shoeFar: Pt(G.BLACK, { base: 2 }),
    torso: Pt(G.SUIT, { base: 2 }), shirt: Pt(G.CREAM, { base: 3, pattern: P_COLLAR, seam: false }), tie: Pt(G.RED, { base: 2, pattern: P_WRAP, seam: false }), lapel: Pt(G.SUIT, { base: 4, flat: true }),
    pocket: Pt(G.RED, { flat: true, base: 3 }), button: Pt(G.GOLD, { flat: true, base: 2 }), belt: Pt(G.BLACK, { base: 1 }),
    stump: Pt(G.RED, { base: 2, pattern: P_STUMP }),
    legNear: Pt(G.SUIT), shoeNear: Pt(G.BLACK, { base: 2 }),
    face: sk(), hair: Pt(G.BLACK, { base: 2 }), shades: Pt(G.BLACK, { base: 1, finish: 'gloss' }),
    ...W, armNear: Pt(G.SUIT), cuff: Pt(G.CREAM, { base: 3 }), handNear: sk(),
  };
  if (kind === 'brute') {
    const v = m.vest, vl = (/** @type {any} */ o = {}) => Pt(v.ramp, { base: v.base, ...o });
    return {
      armFar: sk({ dim: 1, pattern: P_SHOULDER }), wrapFar: Pt(G.RED, { base: 2, dim: 1 }), legFar: Pt(G.DARK, { dim: 1 }), bootFar: Pt(G.BLACK, { base: 2, pattern: P_SOLE }),
      wrapTail: Pt(G.RED, { base: 3, pattern: P_WRAP, seam: false }),
      torso: vl(), tank: Pt(G.CREAM, { base: 2 }), waist: Pt(G.DARK, { base: 1 }), belt: Pt(G.BLACK, { base: 1 }),
      chain: Pt(G.GOLD, { base: 1 }), emblem: Pt(G.TEAL, { base: 3 }),
      stump: Pt(G.RED, { base: 2, pattern: P_STUMP }),
      legNear: Pt(G.DARK), bootNear: Pt(G.BLACK, { base: 2 }),
      head: sk(), hair: Pt(G.BLACK, { base: 2 }), jaw: sk({ dim: 2, join: 'head' }), brow: Pt(G.BLACK, { base: 1, pattern: P_SPECK }),
      ...W, armNear: sk(), tattoo: Pt(G.TEAL, { base: 3, seam: false }), wrap: Pt(G.RED, { base: 2 }),
    };
  }
  if (kind === 'shotgunner') return {
    armFar: Pt(G.OLIVE, { dim: 1, pattern: P_SHOULDER }), handFar: sk({ dim: 1 }), legFar: Pt(G.DARK, { dim: 1, pattern: P_CROTCH }), bootFar: Pt(G.BLACK, { base: 2 }),
    torso: Pt(G.OLIVE, { pattern: P_BOMBER }), zip: Pt(G.STEEL, { base: 4, seam: false }), patch: Pt(G.RED, { base: 2 }),
    strap: Pt(G.WOOD, { base: 1, pattern: P_SHELLS }),
    stump: Pt(G.RED, { base: 2, pattern: P_STUMP }),
    legNear: Pt(G.DARK), pocket: Pt(G.OLIVE, { base: 3 }), bootNear: Pt(G.BLACK, { base: 2 }),
    face: sk(), jaw: sk({ dim: 2, join: 'face' }), hat: Pt(G.RED, { base: 2 }), hatCuff: Pt(G.RED, { base: 1 }),
    ...W, armNear: Pt(G.OLIVE), cuff: Pt(G.OLIVE, { base: 1 }), handNear: sk(),
  };
  return { // parry
    armFar: Pt(G.FLANNEL, { base: 1, dim: 1 }), handFar: sk({ dim: 1 }), legFar: Pt(G.FLANNEL, { base: 1, dim: 1 }), shoeFar: Pt(G.CREAM, { base: 2, dim: 1, pattern: P_SOLE }),
    torso: Pt(G.FLANNEL, { base: 1, pattern: P_CHECK }), tee: Pt(G.CREAM, { base: 3, pattern: P_COLLAR, seam: false }), shirtTail: Pt(G.FLANNEL, { base: 2, pattern: P_CHECK }),
    belt: Pt(G.BLACK, { base: 1 }),
    stump: Pt(G.RED, { base: 2, pattern: P_STUMP }),
    legNear: Pt(G.FLANNEL, { base: 1 }), shoeNear: Pt(G.CREAM, { base: 2 }), sole: Pt(G.CREAM, { base: 3 }), lace: Pt(G.RED, { flat: true, base: 3 }),
    face: sk(), hair: Pt(G.BLACK, { base: 2 }), hat: Pt(G.DARK, { base: 3 }),
    ...W, armNear: Pt(G.FLANNEL, { base: 2 }), wrist: sk(), handNear: sk(),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Weapons, in the legacy coordinates: t along the weapon from the hand, k across it (n = the direction rotated a
// quarter turn, y down). Pixel centres: the legacy put() fills [x, x + 1), so every point is offset by half a px.
// The glow pieces (edge, tip, muzzle) are recorded root-relative for r.fx (WG: up to 3 segments).
let WN = 0;
const WG = new Float32Array(12);
const TIP = new Float32Array(2), MZ = new Float32Array(4);
let wc = 1, ws = 0, whx = 0, why = 0;
const wx = (/** @type {number} */ t, /** @type {number} */ k) => whx + wc * t - ws * k;
const wy = (/** @type {number} */ t, /** @type {number} */ k) => why + ws * t + wc * k;
const wcap = (/** @type {number} */ t0, /** @type {number} */ k0, /** @type {number} */ t1, /** @type {number} */ k1, /** @type {number} */ r0, /** @type {number} */ r1, /** @type {number} */ p) => cap(wx(t0, k0), wy(t0, k0), wx(t1, k1), wy(t1, k1), r0, r1, p);
const wpt = (/** @type {number} */ t, /** @type {number} */ k) => pt(wx(t, k), wy(t, k));
function wseg(/** @type {number} */ t0, /** @type {number} */ k0, /** @type {number} */ t1, /** @type {number} */ k1) {
  if (WN >= 3) return;
  at(wx(t0, k0), wy(t0, k0)); WG[WN * 4] = OUT[0]; WG[WN * 4 + 1] = OUT[1];
  at(wx(t1, k1), wy(t1, k1)); WG[WN * 4 + 2] = OUT[0]; WG[WN * 4 + 3] = OUT[1];
  WN++;
}
/**
 * @param {string} kind @param {Record<string, number>} P part ids @param {number} hx0 @param {number} hy0 the hand
 * @param {number} ang @param {number} rack @param {number} sling sag of the shotgun's sling (world px)
 * @param {boolean} record the glow pieces are recorded (call after the figure is finished: they need its frame)
 */
function weapon(kind, P, hx0, hy0, ang, rack, sling, record) {
  wc = Math.cos(ang); ws = Math.sin(ang); whx = hx0 + 0.5; why = hy0 + 0.5;
  if (kind === 'brute') { whx -= wc * 2; why -= ws * 2; }
  if (record) {
    WN = 0;
    if (kind === 'thug') { wseg(3.2, 3.0, 10, 3.0); TIP[0] = 10; TIP[1] = 3; }
    else if (kind === 'brute') { wseg(0, -0.6, 15.5, -0.6); wseg(15.6, -1.7, 18, -1.7); TIP[0] = 18; TIP[1] = 0; }
    else if (kind === 'parry') { wseg(2, -0.9, 11, -1.2); TIP[0] = 11; TIP[1] = 0; }
    else if (kind === 'shotgunner') { wseg(0, -1.1, 13.4, -1.1); TIP[0] = 13.5; TIP[1] = 0; }
    else { TIP[0] = 6.5; TIP[1] = -0.3; }
    at(wx(TIP[0], TIP[1]), wy(TIP[0], TIP[1])); TIP[0] = OUT[0]; TIP[1] = OUT[1];
    if (GUN[kind]) {
      const m = kind === 'gunman' ? 6.5 : 13.5;
      at(wx(m, -0.3), wy(m, -0.3)); MZ[0] = OUT[0]; MZ[1] = OUT[1];
      at(wx(m + 4, -0.3), wy(m + 4, -0.3)); const l = Math.hypot(OUT[0] - MZ[0], OUT[1] - MZ[1]) || 1;
      MZ[2] = (OUT[0] - MZ[0]) / l; MZ[3] = (OUT[1] - MZ[1]) / l;
    }
    return;
  }
  if (kind === 'thug') {                                             // cleaver: wooden handle, a wide blade, the hole
    wcap(-1, 0, 3, 0, 0.6, 0.55, P.handle);
    wpt(2.8, -1.3); wpt(10.3, -1.3); wpt(10.4, 3.3); wpt(3.4, 3.6); wpt(2.8, 2.6); polyEnd(P.blade);
    ell(wx(8, 0.4), wy(8, 0.4), 0.48, 0.48, P.hole);
  } else if (kind === 'gunman') {                                    // pistol: a raked grip, the slide
    wcap(-0.6, 0.4, -1.8, 3.1, 0.75, 0.7, P.grip);
    wpt(-1.2, -1.3); wpt(6.6, -1.3); wpt(6.6, 0.8); wpt(-1.2, 0.8); polyEnd(P.slide);
  } else if (kind === 'brute') {                                     // steel pipe: taped grip, a flange at the end
    wcap(-4, 0.25, 0, 0.25, 1.0, 1.0, P.wrapGrip);
    for (let t = -3.4; t < 0; t += 1.4) wcap(t, -0.7, t, 1.2, 0.4, 0.4, P.tape);
    wcap(0, 0.25, 15.8, 0.25, 1.0, 1.0, P.pipe);
    wpt(15.4, -1.6); wpt(18.4, -1.6); wpt(18.4, 2.1); wpt(15.4, 2.1); polyEnd(P.flange);
    ell(wx(6.3, 0.9), wy(6.3, 0.9), 0.5, 0.5, P.rust); ell(wx(11, 0.9), wy(11, 0.9), 0.45, 0.45, P.rust);
  } else if (kind === 'shotgunner') {                                // pump gun: sling, stock, double tube, fore-grip
    const sg = 1.2 + sling;
    wcap(-4, 1.6, 1.5, sg, 0.35, 0.35, P.sling); wcap(1.5, sg, 7.5, 1.2, 0.35, 0.35, P.sling);
    wpt(-5.4, -0.9); wpt(0.2, -0.9); wpt(0.2, 1.4); wpt(-2.5, 1.4); wpt(-5.4, 2.0); polyEnd(P.stock);
    wpt(0, -1.3); wpt(13.7, -1.3); wpt(13.7, 0.8); wpt(0, 0.8); polyEnd(P.barrel);
    const g0 = 7 - rack;
    wpt(g0, 0.4); wpt(g0 + 3.2, 0.4); wpt(g0 + 3.2, 1.9); wpt(g0, 1.9); polyEnd(P.pump);
  } else {                                                           // short bat: taped grip, a thick end, a steel band
    wcap(-2, 0.25, 2, 0.25, 0.6, 0.6, P.batGrip);
    for (let t = -1.4; t < 2; t += 1.2) wcap(t, -0.5, t, 1.0, 0.36, 0.36, P.tape);
    wcap(1.8, 0.25, 10.8, 0.25, 0.85, 1.4, P.bat);
    wcap(8.25, -1.0, 8.25, 1.5, 0.4, 0.4, P.batBand);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The torso (torsoRows in enemies.js): rows from the shoulder to the hip, a half width that runs from top to bot with
// the belly, each row covering [cx − hw, cx + hw + 1]. A panel is the same rows between two offsets from the centre.
/**
 * @param {any} Rg rig @param {number} hipY @param {number} shX @param {number} shY @param {number} ya @param {number} yb
 * rows kept (local y, [ya, yb)) @param {number} p part
 * @param {null | ((t: number) => number)} [relL] @param {null | ((t: number) => number)} [relR] panel edges (offsets from cx)
 */
function torso(Rg, hipY, shX, shY, ya, yb, p, relL = null, relR = null) {
  const y0 = Math.max(shY, ya), y1 = Math.min(hipY + 1, yb);
  if (y1 - y0 < 0.05) return;
  const n = 6, span = Math.max(1, hipY - shY);
  for (let i = 0; i <= n; i++) {
    const y = y0 + (y1 - y0) * i / n, t = Math.max(0, Math.min(1, (y - shY - 0.5) / span));
    const cx = shX * (1 - t), hw = Rg.top + (Rg.bot - Rg.top) * t + Rg.belly * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.5;
    let l = cx - hw, r = cx + hw + 0.5;
    if (relL) l = Math.max(l, cx + relL(t));
    if (relR) r = Math.min(r, cx + relR(t));
    XL[i] = l; XR[i] = Math.max(l, r); YY[i] = y;
  }
  const ch = !relL && !relR && y0 <= shY + 0.01 ? 0.9 : 0;          // the shoulders rounded off
  pt(XL[0] + ch, YY[0]); pt(XR[0] - ch, YY[0]);
  if (ch) pt(XR[0], YY[0] + ch);
  for (let i = 1; i <= n; i++) pt(XR[i], YY[i]);
  for (let i = n; i >= 1; i--) pt(XL[i], YY[i]);
  if (ch) pt(XL[0], YY[0] + ch);
  polyEnd(p);
}
const XL = new Float64Array(7), XR = new Float64Array(7), YY = new Float64Array(7);
/** centre x of the torso at local row y */
const torsoCx = (/** @type {number} */ shX, /** @type {number} */ shY, /** @type {number} */ hipY, /** @type {number} */ y) => shX * (1 - Math.max(0, Math.min(1, (y - shY - 0.5) / Math.max(1, hipY - shY))));

// ---------------------------------------------------------------------------------------------------------------
// One body per enemy.
/** @param {any} e */
function createBody(e) {
  const kind = e.kind, m = matsFor(e), parts = partsFor(kind, m), size = SIZE[kind];
  const opts = { size, root: /** @type {[number, number]} */ ([size[0] >> 1, size[1] - 16]), outline: INK, light: /** @type {[number, number]} */ ([-0.6, -0.8]), parts };
  const fig = createFigure(opts);
  const b = {
    kind, e, fig, P: fig.part, opts, /** @type {any} */ up: null, /** @type {any} */ drop: null, dropW: '',
    turn: createTurn(e.facing || 1), js: Array.from({ length: 11 }, () => createSpring(0)), wasDead: !!e.dead, sa: createSpring(0), sb: createSpring(0), ha: createHeld(HOLD_HZ), hb: createHeld(HOLD_HZ),
    light: createLightFollower({ rise: 0.06, fall: 0.04 }), tick: 0, built: -1, drawn: -1e9, init: false,
    blink: 0, blinkAt: 60 + Math.floor(hash01(e.seed + 11) * 180), phase: hash01(e.seed + 3), anim: e.anim, wasAir: !!e.air,
    act: /** @type {any} */ (null), st: /** @type {any} */ (null), dead: false, restBuilt: false,
    state: 'idle', name: `gang-${kind}-${e.seed}`,
    // what the build recorded for draw (root-relative art px)
    eyeX: 0, eyeY: 0, eyeOn: false, closed: false, glow: 0, tele: false, star: false, wn: 0, wg: new Float32Array(12),
    tip: new Float32Array(2), mz: new Float32Array(4), smN: 0, sm: new Float32Array(25 * 5), hasGun: false,
    headX: 0, headY: 0, upHeadX: 0, upHeadY: 0, lightOn: 0, lightTX: 0, lightTY: 0, cutDrawn: false,
    pose: /** @type {any} */ (null),
    Q: /** @type {any} */ ({}), lightObj: { x: 0, y: 0, color: TELE_LIN, intensity: 0, radius: 90, kind: 'spark', name: '' },
    flashObj: { x: 0, y: 0, color: FLASH_LIN, intensity: 0, radius: 240, kind: 'spark', name: '' },
    POSE: { turn: 1, dx: 0, dy: 0, sy: 1, sx: 1, shear: 0, rot: 0 }, BB: new Float64Array(4),
  };
  b.lightObj.name = b.name + '-tell'; b.flashObj.name = b.name + '-flash';
  return b;
}

// the held view of the enemy that computePose reads: its clocks held at 12 Hz (breath, wobble, the tell's blink)
const POSE_FIELDS = ['kind', 'vx', 'anim', 'dead', 'koT', 'seed', 'rest', 'air', 'state', 'act', 'actT', 'parryT', 'staggerT', 'aimDir', 'facing', 'recoil', 'pump', 'clock', 'timer'];
/** @param {any} Q @param {any} e */
function heldView(Q, e) {
  for (let i = 0; i < POSE_FIELDS.length; i++) Q[POSE_FIELDS[i]] = e[POSE_FIELDS[i]];
  Q.clock = Math.floor((e.clock || 0) * HOLD_HZ) / HOLD_HZ;
  Q.koT = Math.floor((e.koT || 0) * HOLD_HZ) / HOLD_HZ;
  return Q;
}

// per-tick caps outside a strike, world px / rad: [wind-up, everything else]. A tip ~11 world px out moves ≤ ~4 art px
const MAX_HAND = [0.9, 0.7], MAX_ANG = [0.09, 0.07];

/** a triangle wave over one cycle of t, stepped to 0, 1, 2 (art px) @param {number} t */
const tri2 = (t) => Math.round(2 * (1 - Math.abs(2 * (t - Math.floor(t)) - 1)));

/** the state name the checks and boxes see @param {any} e */
function stateOf(e) {
  if (e.dead) return e.cut ? (e.rest && e.upper && e.upper.rest ? 'cut-rest' : 'cut') : (e.rest ? 'ko-rest' : 'ko');
  if (e.staggerT > 0) return 'stagger';
  if (e.act === 'guard' || e.parryT > 0) return 'guard';
  if (e.act === 'windup' || e.act === 'swing' || e.act === 'recover') return e.act;
  if (GUN[e.kind] && e.act === 'aim') return 'aim';
  if (GUN[e.kind] && e.recoil > 0) return 'recoil';
  if (e.state === 'notice') return 'notice';
  if (e.air) return 'air';
  const K = ENEMY_KINDS[e.kind], sp = Math.abs(e.vx);
  return sp > K.walk + 8 ? 'run' : sp > 4 ? 'walk' : 'idle';
}

const SM_T = new Float64Array(11);
const wrapA = (/** @type {number} */ a) => Math.atan2(Math.sin(a), Math.cos(a));
/** what the held values of springs a / b count: 1 = art px (or the sling's tenths of a world px), 40 = 1/40 rad */
const HELD_SCALE = /** @type {Record<string, number[]>} */ ({ thug: [1, 40], gunman: [40, 1], brute: [1, 40], shotgunner: [1, 1], parry: [1, 1] });

// ---------------------------------------------------------------------------------------------------------------
// Secondary motion: 1–2 springs per kind, targets from the motion, kicks on events, shown as held whole px.
/** @param {any} b @param {any} e @param {number} dt @param {string} st */
function secondary(b, e, dt, st) {
  const K = ENEMY_KINDS[e.kind], f = e.facing || 1, fwd = (e.vx || 0) * f;
  const run = Math.min(1, Math.abs(e.vx || 0) / K.run), hc = Math.floor((e.clock || 0) * HOLD_HZ) / HOLD_HZ;
  const sway = Math.sin(hc * 1.9 + e.seed * 0.37), sway2 = Math.sin(hc * 2.9 + e.seed * 0.11);
  const landed = b.wasAir && !e.air, lift = !b.wasAir && e.air;
  const ev = st !== b.st ? st : '';
  let ta = 0, tb = 0, fa = 3.5, za = 0.35, fb = 3, zb = 0.3;
  if (e.dead) { ta = 0; tb = 0; }
  else if (b.kind === 'thug') {                                   // a: bandana tails trail (art px); b: drawstrings swing (rad)
    ta = 2 + run * 9 + (e.air ? 4 : 0) + sway * 1.5; tb = Math.max(-0.7, Math.min(0.7, -fwd * 0.006)) + sway2 * 0.08;
    if (ev === 'swing' || ev === 'notice') { springKick(b.sa, 40); springKick(b.sb, -2.5); }
  } else if (b.kind === 'gunman') {                               // a: the tie swings (rad); b: jacket hem flare (art px)
    ta = Math.max(-0.6, Math.min(0.6, -fwd * 0.007)) + sway * 0.07; tb = run * 3 + sway2 * 0.8; fb = 4.5; zb = 0.45;
    if (ev === 'recoil' || ev === 'notice') springKick(b.sa, -3);
  } else if (b.kind === 'brute') {                                // a: wrist wrap tails (art px); b: the chain (rad)
    ta = 2 + run * 7 + sway * 1.2; tb = Math.max(-0.5, Math.min(0.5, -fwd * 0.008)) + sway2 * 0.06; fb = 2.6; zb = 0.32;
    if (ev === 'swing') { springKick(b.sa, 30); springKick(b.sb, 2.5); }
    if (ev === 'stagger') { springKick(b.sa, -30); springKick(b.sb, -3); }
  } else if (b.kind === 'shotgunner') {                           // a: the sling's sag (world px ×10); b: unused sway
    ta = 10 + run * 6 + sway * 3; fa = 3.2; za = 0.3; tb = 0;
    if (ev === 'recoil') springKick(b.sa, 60);
  } else {                                                        // parry: a: the open flannel's front trails (art px)
    ta = 1.5 + run * 6 + sway * 1.2; tb = 0;
    if (ev === 'swing' || ev === 'guard') springKick(b.sa, 30);
  }
  if (landed) { springKick(b.sa, 25); springKick(b.sb, 1.5); }
  if (lift) springKick(b.sa, -15);
  if (!b.init) { springSet(b.sa, ta); springSet(b.sb, tb); }
  else if (dt > 0) { springStep(b.sa, ta, fa, za, dt); springStep(b.sb, tb, fb, zb, dt); }
  const S = HELD_SCALE[b.kind];                                   // px springs as whole art px, angles in 1/40 rad steps
  b.ha.step(b.sa.x * S[0], dt);
  b.hb.step(b.sb.x * S[1], dt);
  b.wasAir = !!e.air;
}

// ---------------------------------------------------------------------------------------------------------------
// Building a figure. which: 0 the whole man (alive, or knocked out), 1 the legs of a cut man, 2 his upper half.
/**
 * @param {any} b @param {any} fig @param {any} e @param {any} pose @param {number} which
 */
function paint(b, fig, e, pose, which) {
  const kind = b.kind, Rg = ENEMY_RIG[kind], P = fig.part, dead = !!e.dead;
  const hipY = Rg.hip + pose.bob, shY = Rg.sh + pose.bob, hipX = 0, shX = pose.lean;
  const armL = Rg.up + Rg.fore, cutY = Rg.hip - 1;
  const lower = which !== 2, upper = which !== 1;
  CUR.hipY = hipY; CUR.shY = shY; CUR.cut = cutY; CUR.kind = kind;
  const brute = kind === 'brute';
  const sa = b.ha.v / A, sbRad = b.hb.v / 40;

  /** @param {number[]} foot @param {boolean} back */
  const leg = (foot, back) => {
    const hx0 = hipX + (back ? -1 : 1), j = ik(hx0, hipY, foot[0], foot[1] - 1, Rg.thigh, Rg.shin, 1);
    const jx = j.jx, jy = j.jy, ex = j.ex, ey = j.ey;
    const w0 = Rg.limb + (brute ? 1 : 0), w1 = Rg.limb, o0 = w0 % 2 ? 0.5 : 1, o1 = w1 % 2 ? 0.5 : 1;
    const part = back ? P.legFar : P.legNear;
    cap(hx0 + o0, hipY + o0, jx + o0, jy + o0, w0 / 2, w0 / 2 * 0.92, part);
    cap(jx + o1, jy + o1, ex + o1, ey + o1, w1 / 2 * 0.95, w1 / 2 * 0.85, part);
    if (kind === 'thug' && !back) { cap(hx0 + 1.5, hipY + 1.2, jx + 1.6, jy + 0.6, 0.32, 0.32, P.legStripe); cap(jx + 1.6, jy + 0.6, ex + 1.5, ey, 0.32, 0.32, P.legStripe); }
    if (kind === 'shotgunner' && !back) ell(jx + 1.5, jy + 1.8, 0.75, 0.9, P.pocket);
    shoe(ex, ey + 1, back);
  };
  /** @param {number} x @param {number} y @param {boolean} back */
  const shoe = (x, y, back) => {
    if (kind === 'thug' || kind === 'parry') {                     // sneaker: white upper, a light sole, a red lace
      const p = back ? P.shoeFar : P.shoeNear;
      cap(x - 0.4, y - 0.6, x + 1.6, y - 0.4, 0.95, 0.8, p);
      cap(x - 0.6, y + 0.45, x + 2.4, y + 0.45, 0.55, 0.5, P.sole);
      if (!back) ell(x + 0.5, y - 1.3, 0.45, 0.45, P.lace);
    } else if (kind === 'gunman') {                                // dress shoe
      cap(x - 0.5, y - 0.3, x + 2.2, y + 0.3, 0.85, 0.65, back ? P.shoeFar : P.shoeNear);
    } else {                                                       // boot: a block, a toe, a thick sole
      const p = back ? P.bootFar : P.bootNear;
      cap(x - 0.6, y - 2.2, x - 0.4, y - 0.4, 1.6, 1.6, p);
      cap(x - 1, y + 0.4, x + 3.2, y + 0.4, 0.65, 0.6, p);
    }
  };
  /** @param {number[]} hand @param {boolean} back */
  const arm = (hand, back) => {
    const sx = shX + (back ? -2 : 1), sy = shY + 1 + (brute ? 1 : 0);
    const j = ik(sx, sy, hand[0], hand[1], Rg.up, Rg.fore, -1);
    const jx = j.jx, jy = j.jy, ex = j.ex, ey = j.ey, w = Rg.limb, w0 = w + (brute ? 1 : 0);
    const o0 = w0 % 2 ? 0.5 : 1, o1 = w % 2 ? 0.5 : 1;
    const part = back ? P.armFar : P.armNear;
    cap(sx + o0, sy + o0, jx + o0, jy + o0, w0 / 2 * 1.02, w0 / 2 * 0.95, part);
    cap(jx + o1, jy + o1, ex + o1, ey + o1, w / 2 * 0.98, w / 2 * 0.9, part);
    const cx = ex - (ex - jx) * 0.18 + o1, cy = ey - (ey - jy) * 0.18 + o1;
    if (kind === 'brute') {                                        // jade tattoo down the forearm, a red wrist wrap
      const tx = (jx + ex) / 2 + o1, ty = (jy + ey) / 2 + o1;
      cap(jx + o1, jy + o1 + 0.4, tx + 0.6, ty - 0.6, 0.3, 0.3, P.tattoo);
      cap(tx + 0.6, ty - 0.6, tx - 0.2, ty + 0.8, 0.3, 0.3, P.tattoo);
      cap(cx, cy, ex - (ex - jx) * 0.05 + o1, ey - (ey - jy) * 0.05 + o1, 1.25, 1.25, back ? P.wrapFar : P.wrap);
      if (!back) {                                                 // the wrap's loose ends trail behind the wrist
        const tl = 1.5 + sa;
        cap(cx - 0.3, cy, cx - tl, cy + 1.6 + Math.max(0, 2 - sa * 0.5), 0.42, 0.3, P.wrapTail);
        cap(cx - 0.3, cy + 0.3, cx - tl * 0.7, cy + 2.6, 0.4, 0.28, P.wrapTail);
      }
    } else if (kind === 'gunman' || kind === 'thug' || kind === 'shotgunner') {
      if (!back) cap(cx - (ex - jx) * 0.06, cy - (ey - jy) * 0.06, cx + (ex - jx) * 0.06, cy + (ey - jy) * 0.06, w / 2 * 1.08, w / 2 * 1.08, P.cuff);
    } else if (kind === 'parry' && !back) {                        // rolled sleeve: a bare wrist
      cap(cx, cy, ex + o1, ey + o1, 0.85, 0.85, P.wrist);
    }
    const hs = brute ? 1.5 : 1.05;
    ell(ex + (brute ? 1 : 0.5), ey + (brute ? 1 : 0.5), hs, hs, back ? (brute ? P.armFar : P.handFar) : (brute ? P.armNear : P.handNear));
  };

  const handB = pose.handB || [-1, shY + armL - 2];
  const handF = pose.handF || [1, shY + armL - 2];
  // ---- back arm, back leg
  if (upper) arm(handB, true);
  if (lower) leg(pose.footB, true);
  // things that hang behind the body
  if (upper && kind === 'thug') {                                  // bandana tails from the knot at the back of the head
    const hx0 = Math.round(shX) - 4, hy0 = shY - 8, kx = hx0 + 0.9, ky = hy0 + 5.6, tl = sa;
    cap(kx, ky, kx - 1.6 - tl, ky + 1.3 + Math.max(0, 2.2 - tl * 0.35), 0.62, 0.42, P.bandTail);
    cap(kx, ky + 0.4, kx - 1.0 - tl * 0.7, ky + 2.6 + Math.max(0, 1.6 - tl * 0.3), 0.55, 0.38, P.bandTail);
  }
  // ---- torso
  const ya = which === 2 ? -1e9 : which === 1 ? cutY : -1e9, yb = which === 1 ? 1e9 : which === 2 ? cutY : 1e9;
  const tA = shY, tB = hipY + 1;
  torso(Rg, hipY, shX, shY, ya, yb, P.torso);
  if (upper && which === 0 || which === 2) {
    const cxs = torsoCx(shX, shY, hipY, shY + 1);
    if (kind === 'thug') {
      ell(shX - 1.3, shY + 3.9, 0.95, 0.95, P.patch);              // jade crew patch
      const lx = (sbRad) * 3.5;                                    // drawstrings, swinging
      cap(cxs + 2.3, shY + 1.2, cxs + 2.4 + lx, shY + 4.8, 0.36, 0.36, P.string);
      cap(cxs + 1.4, shY + 1.4, cxs + 1.3 + lx * 0.8, shY + 3.9, 0.34, 0.34, P.string);
    } else if (kind === 'gunman') {
      torso(Rg, hipY, shX, shY, ya, Math.min(yb, shY + (hipY - shY) * 0.55 + 0.5), P.shirt, () => 1, (t) => 3.2 + (0.55 - t) * 3);
      const tx0 = torsoCx(shX, shY, hipY, shY + 1) + 2.5, tx1 = torsoCx(shX, shY, hipY, shY + 0.75 * (hipY - shY)) + 2.5;
      const sw = b.ha.v / 40 * 4;                                   // the tie's end swings (held, 1/40 rad steps)
      const tyB = Math.min(yb, shY + 0.78 * (hipY - shY));
      cap(tx0, shY + 0.9, tx0, shY + 2, 0.65, 0.55, P.tie);
      cap(tx0, shY + 2, tx1 + sw, tyB, 0.5, 0.62, P.tie);
      cap(shX + 1.5, shY + 0.6, shX + 1.4, shY + 3.2, 0.3, 0.3, P.lapel);
      ell(shX - 0.5, shY + 3.5, 0.55, 0.5, P.pocket);
      if (shY + 7.5 < yb) ell(torsoCx(shX, shY, hipY, shY + 7) + 3.4, shY + 7.5, 0.5, 0.5, P.button);
      if (hipY + 0.5 < yb && hipY + 0.5 > ya) cap(torsoCx(shX, shY, hipY, hipY) - 2.5, hipY + 0.5, torsoCx(shX, shY, hipY, hipY) + 3.4, hipY + 0.5, 0.5, 0.5, P.belt);
    } else if (kind === 'brute') {
      torso(Rg, hipY, shX, shY, Math.max(ya, shY + 0.05 * (hipY - shY)), Math.min(yb, shY + 0.86 * (hipY - shY) + 1), P.tank, () => 0, (t) => 5 - t * 1.5);
      const sw = sbRad * 3;                                        // the gold chain, sagging, swinging
      cap(shX - 2 + 0.5, shY + 3.5, shX + 1 + 0.5 + sw, shY + 4.6, 0.45, 0.45, P.chain);
      cap(shX + 1 + 0.5 + sw, shY + 4.6, shX + 4 + 0.5, shY + 3.5, 0.45, 0.45, P.chain);
      ell(shX + 1.5 + sw * 1.4, shY + 6, 0.6, 0.85, P.chain);
      ell(shX - 3.4, shY + 5.8, 0.9, 1.0, P.emblem);
    } else if (kind === 'shotgunner') {
      cap(torsoCx(shX, shY, hipY, shY + 2) + 2.5, shY + 1.6, torsoCx(shX, shY, hipY, hipY - 1) + 2.5, Math.min(yb, hipY - 0.5), 0.3, 0.3, P.zip);
      ell(shX - 1.5, shY + 3.5, 0.9, 0.7, P.patch);
      cap(shX - 0.5, shY + 2.2, shX + 2.4, shY + 5.8, 0.65, 0.65, P.strap);
    } else {
      torso(Rg, hipY, shX, shY, ya, yb, P.tee, () => 0, () => 4);
      // the open flannel's front edge, trailing (held px)
      const tl = sa, fy0 = shY + 3, fy1 = Math.min(yb, hipY + 1.4);
      if (fy1 > fy0) { pt(torsoCx(shX, shY, hipY, fy0) + 3.6, fy0); pt(torsoCx(shX, shY, hipY, fy1) + 3.2 - tl * 0.4, fy1); pt(torsoCx(shX, shY, hipY, fy1) + 1.2 - tl, fy1 + 0.3); pt(torsoCx(shX, shY, hipY, fy0) + 2.2, fy0 + 1); polyEnd(P.shirtTail); }
    }
  }
  if (lower) {                                                     // waist and belt (the rows the legs keep when cut)
    if (kind === 'brute') {
      torso(Rg, hipY, shX, shY, Math.max(ya, shY + 0.86 * (hipY - shY) + 0.5), yb, P.waist);
      cap(torsoCx(shX, shY, hipY, hipY) - Rg.bot + 0.3, hipY + 0.5, torsoCx(shX, shY, hipY, hipY) + Rg.bot + 0.8, hipY + 0.5, 0.5, 0.5, P.belt);
    } else if (kind === 'parry') cap(-Rg.bot + 0.3, hipY + 0.5, Rg.bot + 0.8, hipY + 0.5, 0.5, 0.5, P.belt);
    else if (kind === 'gunman' && which === 1) cap(-2.5, hipY + 0.5, 3.4, hipY + 0.5, 0.5, 0.5, P.belt);
  }
  if (which !== 0) {                                               // the stump: one red row at the cut, both halves
    const sy0 = which === 1 ? cutY : cutY - 1;
    torso(Rg, hipY, shX, shY, sy0, sy0 + 1, P.stump);
  }
  // ---- front leg
  if (lower) leg(pose.footF, false);
  // ---- head
  if (upper) head(b, P, shX, shY, dead, sa);
  // ---- weapon (not while knocked out), then the near arm over its grip
  if (which === 0 && !pose.ko && pose.wAng !== null) {
    const sl = kind === 'shotgunner' ? b.ha.v / 10 : 0;               // the sling's sag, world px
    weapon(kind, P, handF[0], handF[1], pose.wAng, pose.rack || 0, Math.max(0.4, sl), false);
  }
  if (upper) arm(handF, false);
}

/** the head stamp, as shapes in stamp coordinates (i right, j down; pixel (i, j) covers [i, i + 1) × [j, j + 1)) */
function head(/** @type {any} */ b, /** @type {Record<string, number>} */ P, /** @type {number} */ shX, /** @type {number} */ shY, /** @type {boolean} */ dead, /** @type {number} */ sa) {
  const kind = b.kind, H = HEAD[kind], ox = Math.round(shX) - H.ox, oy = shY - H.rows + 1;
  const E = (/** @type {number} */ i, /** @type {number} */ j, /** @type {number} */ ri, /** @type {number} */ rj, /** @type {number} */ p, tilt = 0) => ell(ox + i, oy + j, ri, rj, p, tilt);
  const Q = (/** @type {number[]} */ pts, /** @type {number} */ p) => { for (let k = 0; k < pts.length; k += 2) pt(ox + pts[k], oy + pts[k + 1]); polyEnd(p); };
  if (kind === 'thug') {
    E(4, 4.6, 4.05, 4.5, P.hood);                                  // the hood, up
    E(6.15, 3.7, 1.9, 1.6, P.face);                                // the face in its opening
    Q([4, 5, 8.1, 4.9, 8.1, 6.4, 7.1, 7.9, 5, 8, 4, 7], P.faceBand);   // bandana over the mouth
  } else if (kind === 'gunman') {
    E(4.4, 4.6, 3.45, 3.5, P.face);
    Q([0, 1.6, 1.8, 0, 6.2, 0, 7.4, 1.5, 6.4, 2.9, 2.4, 3.0, 2.2, 5.6, 1.1, 5.8, 0.1, 4], P.hair);   // slick hair, sideburn
    Q([4, 3, 8.1, 2.95, 8, 4.4, 7, 5.05, 4, 5.05], P.shades);
  } else if (kind === 'shotgunner') {
    E(4.5, 4.9, 3.45, 3.2, P.face);
    Q([1.2, 5.3, 7.9, 5.3, 7.5, 7, 6.2, 8.05, 2.8, 8.05, 1.6, 7], P.jaw);   // stubble
    E(4, 2.2, 3.75, 2.25, P.hat);                                  // knit beanie, cuffed
    E(4, 2.6, 4.05, 0.75, P.hatCuff);
  } else if (kind === 'parry') {
    E(4.3, 4.0, 3.3, 3.1, P.face);
    E(1.9, 2.9, 1.15, 1.25, P.hair);
    E(3.4, 1.05, 3.0, 1.35, P.hat);                                // flat cap: crown and a forward brim
    E(4.6, 1.75, 3.6, 0.6, P.hat);
  } else {                                                         // brute: bald, a topknot, a heavy jaw
    E(4.9, 9.4, 1.9, 1.2, P.head);                                 // neck
    E(5.5, 4.8, 4.55, 4.2, P.head);
    Q([1.7, 6.3, 9.2, 6.4, 8.6, 8.2, 7.2, 9.1, 3.5, 9.1, 2.0, 7.8], P.jaw);
    E(4.1, 0.9, 1.2, 0.95, P.hair); E(3.6, 1.8, 0.8, 0.5, P.hair);
    cap(ox + 6.1, oy + 4.25, ox + 8.1, oy + 4.15, 0.3, 0.3, P.brow);
  }
  // remember the eye and the head's centre (local coords; mapped once the figure is finished)
  b._eye = H.eye ? [ox + H.eye[0] + 0.5, oy + H.eye[1] + 0.5] : null;
  b._head = [ox + H.ox, oy + H.rows / 2];
  b._closed = dead;
}

// ---------------------------------------------------------------------------------------------------------------
/**
 * @param {{ lights?: boolean }} [o] lights false: the game already adds the tell and muzzle-flash lights (enemyLights in
 * enemies.js, fed to pixelcore by the bridge), so the bodies add none and nothing is lit twice
 */
export function createEnemyBodies(o = {}) {
  const LIGHTS = o.lights !== false;
  /** @type {WeakMap<object, any>} */
  const bodies = new WeakMap();
  /** @type {any[]} */ let live = [];
  let tick = 0;

  /** @param {any} b @param {any} e */
  function buildAlive(b, e, pose) {
    const fig = b.fig, POSE = b.POSE;
    F = fig;
    const x = e.x * A;
    POSE.turn = b.turn.faceS; POSE.dx = x - Math.round(x); POSE.rot = 0;
    fig.begin(POSE);
    setX(0, 0, 0, 0, 0);
    paint(b, fig, e, pose, 0);
    fig.finish();
    record(b, e, pose);
  }

  /** after finish: what draw needs, root-relative */
  function record(/** @type {any} */ b, /** @type {any} */ e, /** @type {any} */ pose) {
    const kind = b.kind;
    if (b._eye) { at(b._eye[0], b._eye[1]); b.eyeX = Math.floor(OUT[0]) - 1; b.eyeY = Math.floor(OUT[1]) - 1; b.eyeOn = true; } else b.eyeOn = false;
    b.closed = !!b._closed;
    at(b._head[0], b._head[1]); b.headX = OUT[0]; b.headY = OUT[1];
    b.wn = 0; b.smN = 0; b.glow = 0; b.tele = false; b.star = false; b.hasGun = false;
    if (e.dead || pose.ko || pose.wAng === null) return;
    const handF = pose.handF;
    weapon(kind, b.P, handF[0], handF[1], pose.wAng, pose.rack || 0, 0, true);
    b.wn = WN; b.wg.set(WG); b.tip[0] = TIP[0]; b.tip[1] = TIP[1];
    if (GUN[kind]) { b.hasGun = true; b.mz.set(MZ); }
    // the tell, as drawEnemy has it
    let glow = kind === 'shotgunner' && e.act === 'aim' ? (e.pump > 0.6 ? (Math.floor(b.Q.clock * 30) % 2 ? 1 : 0.7) : 0.3 + e.pump * 0.6) : pose.glow;
    const tele = (pose.glow > 0 && e.act === 'windup') || (kind === 'shotgunner' && e.act === 'aim' && e.pump > 0.5);
    if (tele && kind === 'shotgunner') glow = e.pump > 0.8 ? 1 : 0.8;
    b.glow = glow; b.tele = tele; b.star = pose.glow >= 1 && e.act === 'windup';
    // the swing's smear: an arc round the hand, from where the swing began to the blade now
    if (pose.smear) {
      const L = WEAPON_LEN[kind], a0 = pose.smear.a0, a1 = pose.smear.a1, hx0 = handF[0] + 0.5, hy0 = handF[1] + 0.5;
      const n = Math.max(2, Math.min(24, Math.ceil((a1 - a0) / 0.12)));
      for (let i = 0; i <= n; i++) {
        const a = a0 + (a1 - a0) * i / n, c = Math.cos(a), s = Math.sin(a), o = i * 5;
        at(hx0 + c * (L - 2.5), hy0 + s * (L - 2.5)); b.sm[o] = OUT[0]; b.sm[o + 1] = OUT[1];
        at(hx0 + c * (L + 1.5), hy0 + s * (L + 1.5)); b.sm[o + 2] = OUT[0]; b.sm[o + 3] = OUT[1];
        b.sm[o + 4] = i / n;
      }
      b.smN = n + 1;
    }
  }

  /** a knocked-out man, rotated as blit() does: about (0, −h/2), lifted so he lies on the floor */
  function buildKO(/** @type {any} */ b, /** @type {any} */ e, /** @type {any} */ pose) {
    const fig = b.fig, POSE = b.POSE, K = ENEMY_KINDS[b.kind], Rg = ENEMY_RIG[b.kind], f = e.facing || 1;
    F = fig;
    const x = e.x * A, rot = e.rot || 0, a = Math.abs(Math.sin(rot)), c = Math.abs(Math.cos(rot));
    const lift = c * (K.h / 2) + a * (Rg.half + 1);
    POSE.turn = f; POSE.dx = x - Math.round(x);
    fig.begin(POSE);
    setX(rot * f, 0, -lift, 0, -K.h / 2);
    paint(b, fig, e, pose, 0);
    fig.finish();
    record(b, e, pose);
  }

  /** a cut man: the legs at e (rotated about R.hip / 2, lowerLift), the upper half at e.upper */
  function buildCut(/** @type {any} */ b, /** @type {any} */ e, /** @type {any} */ pose) {
    const kind = b.kind, Rg = ENEMY_RIG[kind], f = e.facing || 1, POSE = b.POSE;
    F = b.fig;
    const x = e.x * A, rot = e.rot || 0;
    const lift = Math.abs(Math.cos(rot)) * (-Rg.hip / 2) + Math.abs(Math.sin(rot)) * (Rg.half - 1);
    POSE.turn = f; POSE.dx = x - Math.round(x);
    b.fig.begin(POSE);
    setX(rot * f, 0, -lift, 0, Rg.hip / 2);
    paint(b, b.fig, e, pose, 1);
    b.fig.finish();
    b.eyeOn = false; b.wn = 0; b.smN = 0; b.glow = 0; b.tele = false; b.star = false; b.hasGun = false;
    if (!b.up) b.up = createFigure({ ...b.opts, size: [140, 140], root: [70, 70] });
    const u = e.upper, ux = u.x * A;
    F = b.up;
    POSE.dx = ux - Math.round(ux);
    b.up.begin(POSE);
    setX((u.rot || 0) * f, 0, 0, 0, (Rg.hip + Rg.sh) / 2 - 6);
    paint(b, b.up, e, pose, 2);
    b.up.finish();
    if (b._eye) { at(b._eye[0], b._eye[1]); b.eyeX = Math.floor(OUT[0]) - 1; b.eyeY = Math.floor(OUT[1]) - 1; }
    b.closed = true;
    at(b._head[0], b._head[1]); b.upHeadX = OUT[0]; b.upHeadY = OUT[1];
  }

  /** the dropped weapon: its own small figure, in screen space (no facing), rotated by d.rot about its middle */
  function buildDrop(/** @type {any} */ b, /** @type {any} */ e) {
    const kind = b.kind, d = e.drop, L = WEAPON_LEN[kind];
    if (!b.drop) {
      const parts = weaponParts(kind);
      b.drop = createFigure({ size: [100, 100], root: [50, 60], outline: INK, light: [-0.6, -0.8], parts });
    }
    F = b.drop;
    const x = d.x * A;
    b.POSE.turn = 1; b.POSE.dx = x - Math.round(x);
    b.drop.begin(b.POSE);
    setX(0, 0, 0, 0, 0);
    const ca = Math.cos(d.rot || 0), sa = Math.sin(d.rot || 0);
    let bx = -ca * L / 2, by = -1 - sa * L / 2;
    if (kind !== 'brute') by -= d.rest ? (kind === 'thug' ? 2 : 1) : 0;
    if (kind === 'brute') { bx += ca * 2; by += sa * 2; }               // drawPipe takes the hand itself
    weapon(kind, b.drop.part, bx - 0.5, by - 0.5, d.rot || 0, 0, 0.6, false);
    b.drop.finish();
  }

  /**
   * One game tick (world dt: time slow slows the springs, the clocks and the blink with the game).
   * @param {any[]} enemies @param {number} dt
   */
  function step(enemies, dt) {
    if (!(dt > 0)) dt = 0;
    tick++;
    live = enemies;
    for (const e of enemies) {
      if (!e || e.kind === 'turret' || !HEAD[e.kind]) continue;
      let b = bodies.get(e);
      if (!b) { b = createBody(e); bodies.set(e, b); }
      // only what is on screen (or was drawn a moment ago) is built; draw builds a body it has never seen
      if (e.offscreen === true && b.drawn < tick - 3 && b.built >= 0) { b.init = false; continue; }
      stepBody(b, e, dt);
    }
  }

  /** @param {any} b @param {any} e @param {number} dt */
  function stepBody(b, e, dt) {
    b.tick++;
    const st = stateOf(e);
    const urgent = !!(e.dead || st === 'windup' || st === 'swing' || st === 'aim' || st === 'recoil' || st === 'notice' || st === 'guard' || st === 'stagger' || st === 'recover');
    if (!b.init) { b.turn.faceS = (e.facing || 1) < 0 ? -1 : 1; b.turn.f = b.turn.faceS; }
    // a turn narrows through a three-quarter view in ~3 ticks, as Kit's does; every urgent action snaps
    turnFacing(b.turn, e.facing || 1, 0.34, 0.34, urgent);
    secondary(b, e, dt, st);
    // blink: 6 ticks every 3–6 s from a seeded hash (§12)
    if (b.tick >= b.blinkAt) { b.blink = 6; b.blinkAt = b.tick + 180 + Math.floor(hash01(b.tick + e.seed) * 180); }
    if (b.blink > 0) b.blink--;
    const Q = heldView(b.Q, e), pose = enemyPose(Q);
    let gait = false;
    if (!e.dead) gait = feet(b, e, pose);
    if (!e.dead) smooth(b, e, pose, dt, st, gait);
    b.wasDead = !!e.dead;
    b.pose = pose;
    b.state = st; b.st = st;
    if (e.dead) {
      const still = e.rest && (!e.upper || e.upper.rest);
      if (!(still && b.restBuilt)) {
        if (e.cut && e.upper) buildCut(b, e, pose); else buildKO(b, e, pose);
        b.restBuilt = still;
      }
      b.cutDrawn = !!(e.cut && e.upper);
    } else { buildAlive(b, e, pose); b.restBuilt = false; b.cutDrawn = false; }
    if (e.drop) buildDrop(b, e);
    b.built = b.tick; b.init = true;
    // the accent's real light: the telegraph's intended strength, rate-limited, never the sprite's blink
    let want = 0;
    const K = ENEMY_KINDS[b.kind];
    if (!e.dead) {
      if (e.act === 'windup') want = 0.45 + 0.75 * Math.max(0, Math.min(1, 1 - e.actT / K.windup));
      else if (e.act === 'swing') want = 0.7;
      else if (e.act === 'guard' || e.parryT > 0) want = 0.45;
      else if (b.kind === 'shotgunner' && e.act === 'aim') want = 0.35 + 0.85 * (e.pump || 0);
      else if (b.kind === 'gunman' && e.act === 'aim') want = 0.55;
    }
    b.lightOn = want;
    const lx = b.hasGun ? b.mz[0] : b.tip[0], ly = b.hasGun ? b.mz[1] : b.tip[1];
    b.light.update(want, b.wn || b.hasGun ? lx : 0, b.wn || b.hasGun ? ly : -K.h * A * 0.7);
  }

  /**
   * The pose bank (characters.md §7.1): lean, bob, feet, hands and the weapon angle follow computePose's targets on
   * springs, so a change of state eases over 2–4 ticks instead of popping; the strike, the aim and the recoil snap
   * (f 40), the wind-up is quick (f 22), everything else follows through (f 14, z 0.85). A gait's feet are already
   * continuous and planted: they are set, not sprung. A respawn or a first build snaps everything.
   * @param {any} b @param {any} e @param {any} pose @param {number} dt @param {string} st @param {boolean} gait
   */
  function smooth(b, e, pose, dt, st, gait) {
    const J = b.js, snap = !b.init || b.wasDead || !(dt > 0);
    const f = st === 'swing' || st === 'aim' || st === 'recoil' ? 40 : st === 'windup' ? 22 : 14, z = f >= 22 ? 1 : 0.85;
    const T = SM_T;
    T[0] = pose.lean; T[1] = pose.bob; T[2] = pose.footF[0]; T[3] = pose.footF[1]; T[4] = pose.footB[0]; T[5] = pose.footB[1];
    T[6] = pose.handF[0]; T[7] = pose.handF[1]; T[8] = pose.handB[0]; T[9] = pose.handB[1];
    const hasW = pose.wAng !== null && pose.wAng !== undefined;
    T[10] = hasW ? J[10].x + wrapA(pose.wAng - J[10].x) : J[10].x;
    // outside a strike the hands and the weapon move at most MAX_HAND world px / MAX_ANG rad a tick (the wind-up
    // raise, the startle, a guard and a stop from a run ease over a few ticks instead of jumping the silhouette)
    const lim = f !== 40 && st !== 'stagger' && !snap, k60 = dt * 60, wi = st === 'windup' ? 0 : 1;
    for (let i = 0; i < 11; i++) {
      if (snap || (gait && i >= 1 && i <= 5) || (i === 10 && !hasW)) { springSet(J[i], T[i]); continue; }
      const x0 = J[i].x;
      springStep(J[i], T[i], f, z, dt);
      if (!lim || i < 2) continue;                                    // feet (not in a gait), hands, weapon
      // a wind-up still lands its raise within 60% of the kind's wind-up time (thug 0.16 s, parry 0.24 s: those raise
      // faster than the cap, a real reason: the telegraph must read before the strike)
      let m = (i === 10 ? MAX_ANG[wi] : MAX_HAND[wi]) * k60;
      if (!wi && dt > 0) m = Math.max(m, Math.abs(T[i] - x0) / Math.max(1, 0.6 * (ENEMY_KINDS[b.kind].windup || 0.3) / dt));
      const d = J[i].x - x0;
      if (d > m) J[i].x = x0 + m; else if (d < -m) J[i].x = x0 - m;
    }
    pose.lean = J[0].x; pose.bob = Math.round(J[1].x * A) / A;    // the body moves in whole art px
    pose.footF = [J[2].x, J[3].x]; pose.footB = [J[4].x, J[5].x];
    pose.handF = [J[6].x, J[7].x]; pose.handB = [J[8].x, J[9].x];
    if (hasW) {
      pose.wAng = J[10].x;
      if (pose.smear) pose.smear = { a0: pose.smear.a0, a1: Math.max(pose.smear.a0, pose.wAng) };
      if (pose.gunAng !== null && pose.gunAng !== undefined) pose.gunAng = pose.wAng;
    }
  }

  /**
   * Planted feet: a no-slide walk / run cycle from the distance moved (e.anim) in place of the legacy sine feet. The
   * cycle is 2 · halfStride / stance of travel; a stance foot moves back exactly as fast as the body moves on, the
   * swing foot comes forward at an even speed (v / (1 − stance): the walk stays under 4 art px a tick). Blended from
   * the standing feet by speed. @returns {boolean} the gait drove the feet
   */
  function feet(/** @type {any} */ b, /** @type {any} */ e, /** @type {any} */ pose) {
    const K = ENEMY_KINDS[b.kind], sp = Math.abs(e.vx || 0), f = e.facing || 1;
    const dA = (e.anim || 0) - b.anim; b.anim = e.anim || 0;
    const override = e.act === 'windup' || e.act === 'swing' || e.act === 'recover' || e.act === 'guard' || e.parryT > 0 ||
      e.staggerT > 0 || (GUN[b.kind] && (e.act === 'aim' || e.recoil > 0)) || e.state === 'notice';
    if (e.air || sp <= 4 || override) {
      if (!e.air && sp <= 4 && !override) {
        // idle: breathe in art px, not whole world px. Three stepped channels (chest, front hand, back hand) a twelfth
        // of a 2.7 s cycle apart, each 0–2 art px: a px changes about every 13 ticks, so he never freezes (§13 still)
        const c = Math.floor((e.clock || 0) * HOLD_HZ) / HOLD_HZ, t = c / 2.7 + hash01(e.seed + 17);
        pose.bob = tri2(t) / A;
        if (pose.handF) pose.handF = [pose.handF[0], pose.handF[1] - tri2(t + 1 / 12) / A];
        if (pose.handB) pose.handB = [pose.handB[0] + tri2(t + 2 / 12) / A, pose.handB[1]];
      }
      return false;
    }
    const big = b.kind === 'brute', r = Math.max(0, Math.min(1, (sp - K.walk) / Math.max(1, K.run - K.walk)));
    const k = Math.max(0, Math.min(1, (sp - 4) / Math.max(1, K.walk - 4)));
    const hs = (big ? 4 : 3.6) + r * (big ? 2.5 : 3.6), stance = 0.5 - r * 0.1;
    const lift = (big ? 1.6 : 2) + r * 1.5, cycle = 2 * hs / stance;  // world px of travel per cycle, no slide
    const dist = dA / 0.16;                                           // e.anim += |vx| dt 0.16 (updateEnemy)
    const dir = Math.sign(e.vx) * f >= 0 ? 1 : -1;
    b.phase = ((b.phase + dir * dist / cycle) % 1 + 1) % 1;
    const legAt = (/** @type {number} */ q, /** @type {number} */ x0, /** @type {number[]} */ out) => {
      let u, v;
      if (q < stance) { u = hs - (q / stance) * 2 * hs; v = 0; }
      else { const s = (q - stance) / (1 - stance); u = -hs + 2 * hs * s; v = -Math.sin(Math.PI * s) * lift; }
      out[0] = x0 + (u - x0) * k; out[1] = v * k;
      return out;
    };
    pose.footF = legAt(b.phase, 2.5, [0, 0]);
    pose.footB = legAt((b.phase + 0.5) % 1, -2.5, [0, 0]);
    // the body is highest as a leg passes under it; arms swing against the legs (same phase)
    const pass = 0.5 + 0.5 * Math.cos(4 * Math.PI * (b.phase - stance / 2));
    pose.bob = -Math.round(pass * (0.8 + r * 0.6) * k * A) / A;
    const Rg = ENEMY_RIG[b.kind], run = sp > K.walk + 8, legacySw = Math.sin(e.anim) * (run ? 4 : 2);
    const lhx = 1 - legacySw + (run ? 2 : 0), lhy = Rg.sh + Rg.up + Rg.fore - 2 - (run ? 3 : 0);
    const sw = Math.cos(2 * Math.PI * b.phase) * (run ? 4 : 2) * k;
    if (pose.handF && Math.abs(pose.handF[0] - lhx) < 1e-6 && Math.abs(pose.handF[1] - lhy) < 1e-6) pose.handF = [1 - sw + (run ? 2 : 0), lhy];
    const lbx = -1 + legacySw;
    if (pose.handB && Math.abs(pose.handB[0] - lbx) < 1e-6 && Math.abs(pose.handB[1] - lhy) < 1e-6) pose.handB = [-1 + sw, lhy];
    return true;
  }

  /**
   * Draw inside render. x, y = the enemy's feet in ART world px. Returns false when the legacy path should draw it.
   * @param {any} r @param {any} e @param {number} x @param {number} y @returns {boolean}
   */
  function draw(r, e, x, y) {
    if (!e || e.kind === 'turret' || !HEAD[e.kind]) return false;
    let b = bodies.get(e);
    if (!b) { b = createBody(e); bodies.set(e, b); }
    if (b.built < 0) stepBody(b, e, 0);                              // first sight: build it complete
    b.drawn = tick;
    const rx = Math.round(x), ry = Math.round(y), ox = x - e.x * A, oy = y - e.y * A, bt = r.batch, fx = r.fx;
    const K = ENEMY_KINDS[b.kind];
    if (!e.dead && !e.air) contactShadow(fx, rx, ry, (b.kind === 'brute' ? 15 : 11) * A, Z.ACTOR + 0.004, 0, 0.42);
    // the telegraph outline behind the figure: a halo ring, then the outline itself in front (below)
    const hot = b.glow >= 1;
    // (a ring BEHIND the figure only: filling the silhouette in front turned a hot brute into a white blob, measured
    // on the gang sheet; drawEnemy's tell is an outline too)
    if (b.tele) {
      const L = b.fig.G.list, n = L.nSil || 0, c = hot ? G.TELE[4] : G.TELE[2], w = hot ? 2 : 1;
      fx.style(FX_HALO);
      for (let i = 0; i < n; i++) fx.rect(rx + L.rx[i] - w - 1, ry + L.ry[i] - w - 1, L.rw[i] + 2 * w + 2, L.rh[i] + 2 * w + 2, G.TELE[0], 0.7);
      for (let i = 0; i < n; i++) fx.rect(rx + L.rx[i] - w, ry + L.ry[i] - w, L.rw[i] + 2 * w, L.rh[i] + 2 * w, c, 1);
    }
    bt.style(S_ACTOR);
    if (b.cutDrawn) {
      b.fig.draw(bt, rx, ry);
      const u = e.upper;
      b.up.draw(bt, Math.round(u.x * A + ox), Math.round(u.y * A + oy));
    } else b.fig.draw(bt, rx, ry);
    // the eye: ink, 2 × 3 art px; shut (a line of dark skin) while blinking or knocked out
    if (b.eyeOn && !b.cutDrawn) {
      bt.style(S_EYE);
      if (b.closed || b.blink > 0) bt.rect(rx + b.eyeX, ry + b.eyeY + 2, 3, 1, G.SKIN[1]);
      else bt.rect(rx + b.eyeX, ry + b.eyeY, 2, 3, INK);
    }
    fx.style(FX_UNLIT);
    // the weapon's glowing edge (wind-up, swing, parry, pump), unlit
    if (b.glow > 0 && b.wn) {
      const c = b.glow > 0.8 ? G.TELE[4] : G.TELE[2], a = Math.min(1, b.glow + 0.2);
      for (let i = 0; i < b.wn; i++) fx.line(rx + b.wg[i * 4], ry + b.wg[i * 4 + 1], rx + b.wg[i * 4 + 2], ry + b.wg[i * 4 + 3], 2, c, a);
    }
    if (b.star) {                                                    // the "now dodge" star on the edge
      fx.star(rx + b.tip[0], ry + b.tip[1], 3 * A, G.TELE[4], 1, 2);
    }
    if (b.smN > 1) {                                                 // the swing smear: pale blue to white, fading in
      for (let i = 0; i + 1 < b.smN; i++) {
        const o = i * 5, q = o + 5, fall = b.sm[o + 4];
        fx.quad(rx + b.sm[o], ry + b.sm[o + 1], rx + b.sm[o + 2], ry + b.sm[o + 3], rx + b.sm[q + 2], ry + b.sm[q + 3], rx + b.sm[q], ry + b.sm[q + 1],
          fall > 0.66 ? G.PALE[3] : fall > 0.33 ? G.PALE[2] : G.PALE[1], 0.25 + 0.65 * fall);
      }
    }
    if (e.flashT > 0 && b.hasGun) {                                  // muzzle flash: a hot cone along the barrel
      const mxp = rx + b.mz[0], myp = ry + b.mz[1], dx = b.mz[2], dy = b.mz[3], nx = -dy, ny = dx, L = (b.kind === 'shotgunner' ? 7 : 5) * A, w = (b.kind === 'shotgunner' ? 3 : 1.6) * A;
      fx.style(FX_ADD);
      fx.tri(mxp, myp, mxp + dx * L + nx * w, myp + dy * L + ny * w, mxp + dx * L - nx * w, myp + dy * L - ny * w, G.FLASH[1], 1);
      fx.circle(mxp + dx * A, myp + dy * A, 1.5 * A, G.FLASH[3], 1);
      fx.style(FX_UNLIT);
    }
    drawLaser(fx, e, x, y);
    // notice: the "!" over his head, hopping down as the beat runs out
    if (e.state === 'notice' && !e.dead) {
      const hop = Math.round(Math.max(0, e.timer / ENEMY_TUNE.NOTICE) * 2);
      bang(fx, rx, ry - (K.h + 10 + hop) * A);
    }
    const hc = Math.floor((e.clock || 0) * HOLD_HZ) / HOLD_HZ;
    if (!e.dead && e.staggerT > 0) {                                 // reeling: two stars round the head
      for (let i = 0; i < 2; i++) {
        const an = hc * 6 + i * 3.14;
        fx.star(Math.round(rx + Math.cos(an) * 5 * A), Math.round(ry - (K.h + 4) * A + Math.sin(an) * 1.5 * A), 4, G.FLASH[1], 1, 2);
      }
    }
    if (e.dead && !e.cut && (e.rest || e.koT > 0.6)) {               // knocked out: dizzy stars over the head
      const top = Math.min(b.headY, -ENEMY_RIG[b.kind].half * A) - 5 * A;
      for (let i = 0; i < 3; i++) {
        const an = hc * 3.2 + i * 2.094, front = Math.sin(an) > 0;
        fx.star(Math.round(rx + b.headX + Math.cos(an) * 6 * A), Math.round(ry + top + Math.sin(an) * 2 * A), front ? 4 : 2, i === 1 ? G.CYAN[2] : G.FLASH[1], 1, 2);
      }
    }
    // the dropped weapon
    if (e.drop && b.drop) { bt.style(S_ACTOR); b.drop.draw(bt, Math.round(e.drop.x * A + ox), Math.round(e.drop.y * A + oy)); }
    // the lights: the tell (rate-limited, steady) and the muzzle flash (an event)
    if (LIGHTS && b.light.g > 0.01) {
      b.lightObj.x = rx + b.light.x; b.lightObj.y = ry + b.light.y; b.lightObj.intensity = b.light.g; r.addLight(b.lightObj);
    }
    if (LIGHTS && e.flashT > 0 && b.hasGun) {
      b.flashObj.x = rx + b.mz[0]; b.flashObj.y = ry + b.mz[1]; b.flashObj.intensity = 1.4; b.flashObj.radius = (b.kind === 'shotgunner' ? 110 : 90) * A;
      r.addLight(b.flashObj);
    }
    actorBoxFrom(b.name, b.fig, rx, ry, r.time);
    if (b.cutDrawn) actorBoxFrom(b.name + '-up', b.up, Math.round(e.upper.x * A + ox), Math.round(e.upper.y * A + oy), r.time);
    return true;
  }

  /** rows for round.mjs / checkActorsLit (ART world px) */
  function boxes() {
    const out = [];
    for (const e of live) {
      const b = e && bodies.get(e);
      if (!b || b.built < 0 || b.drawn < tick - 1) continue;
      b.fig.bounds(Math.round(e.x * A), Math.round(e.y * A), b.BB);
      out.push({ name: b.name, role: 'actor', state: b.state, x: b.BB[0], y: b.BB[1], w: b.BB[2], h: b.BB[3] });
      if (b.cutDrawn) {
        b.up.bounds(Math.round(e.upper.x * A), Math.round(e.upper.y * A), b.BB);
        out.push({ name: b.name + '-up', role: 'actor', state: b.state, x: b.BB[0], y: b.BB[1], w: b.BB[2], h: b.BB[3] });
      }
    }
    return out;
  }

  /** the body of an enemy, for checks (tools/pc-actors/bands-gang.mjs) @param {any} e */
  const bodyOf = (e) => bodies.get(e);
  return { step, draw, boxes, bodyOf };
}

// ---------------------------------------------------------------------------------------------------------------
// fx pieces at art resolution

/** the gunman's aim line: shimmering while it tracks, solid for the last `lock`; a hot dot where it lands; the glint */
function drawLaser(/** @type {any} */ fx, /** @type {any} */ e, /** @type {number} */ x, /** @type {number} */ y) {
  if (e.dead) return;
  const K = ENEMY_KINDS[e.kind];
  if (e.aim) {
    const m = muzzle(e), x0 = x + (m.x - e.x) * A, y0 = y + (m.y - e.y) * A, x1 = x + (e.aim.x - e.x) * A, y1 = y + (e.aim.y - e.y) * A;
    const locked = e.actT <= K.lock;
    if (locked) fx.line(x0, y0, x1, y1, 2, G.TELE[3], 1);
    else {                                                           // dashes that crawl along it, held at 12 Hz
      const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.floor(len / (6 * A))), sh = (Math.floor((e.clock || 0) * HOLD_HZ) % 3) / 3;
      for (let k = 0; k < n; k++) {
        const t0 = (k + sh) / n, t1 = Math.min(1, (k + sh + 0.78) / n);
        fx.line(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0, x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1, 2, G.TELE[1], 0.9);
      }
    }
    fx.rect(Math.round(x1) - A, Math.round(y1) - 1, 2 * A, 2, G.TELE[1], 1);
    fx.rect(Math.round(x1) - 1, Math.round(y1) - A, 2, 2 * A, G.TELE[1], 1);
    fx.rect(Math.round(x1) - 1, Math.round(y1) - 1, 2, 2, G.TELE[4], 1);
  }
  if (e.act === 'aim' && e.actT <= K.lock) {                         // the split-second glint before any gun fires
    const m = muzzle(e), gx = Math.round(x + (m.x - e.x) * A), gy = Math.round(y + (m.y - e.y) * A);
    const k = 1 - Math.max(0, e.actT) / K.lock, rr = (2 + Math.round(3 * k)) * A;
    fx.star(gx, gy, rr, G.FLASH[2], 1, 2);
  }
}

/** "!" with a dark outline, red with a hot top (unlit) */
function bang(/** @type {any} */ fx, /** @type {number} */ x, /** @type {number} */ y) {
  fx.rect(x - 2, y - 2, A + 4, 3 * A + 4, INK, 1);
  fx.rect(x - 2, y + 4 * A - 2, A + 4, A + 4, INK, 1);
  fx.rect(x, y, A, A, G.TELE[4], 1);
  fx.rect(x, y + A, A, 2 * A, G.TELE[1], 1);
  fx.rect(x, y + 4 * A, A, A, G.TELE[1], 1);
}
