// @ts-check
// Kit as a native pixelcore body (characters.md §3.1 "by hand": createFigure parts, springs for what lags, the game's
// own pose design driving it). Behind ?px=1&pcbody=1; the legacy rig in player.js stays the default.
//
// One source for the animation: the joints come from player.js's own pose code (kitPoseFor: run, slash octants and
// lunge stretch, roll, wall slide, rise / fall, landing squash, caught), so the two renderers can never disagree on
// what Kit is doing. What this file adds is pixelcore's figure on top of those joints:
//   * every mass a createFigure part with a ramp (form tones, one outline for the union, seams, occlusion; the
//     scene's lamps light it on top), far limbs a step darker, a selective outline on the lit side (≥ 32 px)
//   * soft motion in HELD steps: everything the pose code drives from the clock (breath, coat flutter) reads a clock
//     held at 12 Hz, and the springs (coat tail, coin pouch) are shown as held whole px (motion.md §8)
//   * one rounded root per figure, sub-px x through the pose frame (dx), a turn through a narrowed view except for
//     urgent actions (§12), blink from a seeded hash, no Math.random, nothing allocated per tick in the body
//   * one accent that is a real light: the blade's edge in a slash and in slow time (createLightFollower, §11)
//   * the effects drawPlayer owned (afterimages, the slash crescent, dust, the lunge pip, the refill spark) on r.fx
//
// API (src/px/bridge.js calls it): const kit = createKitBody();  kit.step(p, dt) on the game tick (world dt);
// kit.draw(r, x, y) inside render, x, y = Kit's feet in ART world px (p.x * 3, p.y * 3); kit.boxes() for the checks.
import {
  Z, createFigure, createSpring, springStep, springKick, contactShadow, actorBoxFrom, createLightFollower, hash01,
  createTurn, turnFacing, hexToLinear,
} from '../../px/engine/pixelcore.js';
import { kitPoseFor, kitSweep, kitDrawFacing } from '../player.js';
import { T } from '../tuning.js';
import { A, INK, ramp, hx, st, S_HERO, createHeld, copySilhouette, wrapA } from './common.js';

// ---- materials: the legacy PALS anchors (player.js) folded to 7 materials + 2 accents (§1 at 48–100 px: 2–8
// materials, 5–7 steps, 14–36 colours). Shirt, trousers and hair are one near-black cloth; lining, belt, pouch and grip
// one leather; buckle, toggle, guard, blade and the eye white one steel. Odd boots (red left, blue right) stay: they are
// Kit's design, not detail.
const R = (/** @type {string[]} */ a, /** @type {number} */ n, /** @type {any} */ o) => ramp(a.map(hx), n, o);
const COAT = R(['#3e2608', '#5e3c10', '#94661a', '#c8901f', '#efc24c'], 6, { key: 'kit' });
const LEATHER = R(['#1c1008', '#2e1c0c', '#43290f', '#5c3a16', '#7a5222'], 5);
const CLOTH = R(['#07060a', '#100e16', '#1a1822', '#262330', '#3c384a'], 5, { key: 'kit' });
const STEEL = R(['#2e3240', '#4e5466', '#7c8498', '#bcc4d6', '#eef4ff'], 6);
export const KIT = {
  COAT, LINING: LEATHER, SHIRT: CLOTH, PANTS: CLOTH, HAIR: CLOTH, BELT: LEATHER, POUCH: LEATHER, GRIP: LEATHER,
  METAL: STEEL, STEEL, EYE: STEEL.slice(2),
  BOOTL: R(['#2c0a0e', '#4a1218', '#7a1e26', '#a8323a', '#d85c62'], 5),
  BOOTR: R(['#0a1228', '#121e3e', '#1e3466', '#2e5a9a', '#5488cc'], 5),
  SKIN: R(['#4a2c22', '#6a4234', '#9a6650', '#c08a6c', '#e2b494'], 5, { key: 'kit' }),
  COIN: R(['#a07a20', '#e0b850', '#fff0b0'], 3),                       // accent: the coin
  EDGE: R(['#2a64a8', '#7cd0ff', '#d8f6ff'], 3),                       // accent: the glowing edge (a real light, §11)
  GHOST: ramp([0x96ff7d, 0x3cf0e8, 0xff46dc, 0x7d28cd], 6, { lit: false }),           // fx: Sandevistan trail, green → cyan → pink → violet
  ARC: ramp([0x2876ff, 0x6edcff, 0xf0fcff], 3, { lit: false }),                       // fx: the slash crescent, blue edge, cyan, white core
};

const S_EYE = st(Z.HERO - 0.004, { emis: 30 });                      // the eye catching the light: a 1 px bloom ring only
const S_EDGE = st(Z.HERO - 0.004, { emis: 40 });                      // under the unlit edge: feeds a thin bloom ring
const FX_UNLIT = { blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1.18, z: Z.HERO - 0.006, on: null, absorb: 1 };
const FX_ADD = { blend: /** @type {'add'} */ ('add'), lit: false, gain: 1, z: 0, on: null, absorb: 1 };
const FX_GHOST = { blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1.1, z: Z.HERO + 0.006, on: null, absorb: 1 };
const BLADE_LIGHT = { x: 0, y: 0, color: hexToLinear(0x7cd0ff), intensity: 0, radius: 96, kind: 'spark', name: 'kit-blade' };

const TICK = 1 / 60, HOLD_HZ = 12;

export function createKitBody() {
  const fig = createFigure({
    size: [176, 168], root: [88, 120], outline: INK, light: [-0.6, -0.8],
    parts: {                                                           // BACK → FRONT (the order is the layering)
      armFar: { ramp: KIT.COAT, dim: 1 }, handFar: { ramp: KIT.SKIN, dim: 1 }, held: { ramp: KIT.METAL },
      legFar: { ramp: KIT.PANTS, dim: 1 }, bootFar: { ramp: KIT.BOOTL },
      shirt: { ramp: KIT.SHIRT },
      coat: { ramp: KIT.COAT, pattern: (_u, v) => (v < hemBand ? -1 : 0) },   // the wet hem a step darker
      lining: { ramp: KIT.LINING }, crease: { ramp: KIT.COAT, flat: true, dim: 1, seam: false },
      legNear: { ramp: KIT.PANTS }, bootNear: { ramp: KIT.BOOTR },
      belt: { ramp: KIT.BELT }, string: { ramp: KIT.BELT, flat: true, seam: false }, pouch: { ramp: KIT.POUCH },
      coin: { ramp: KIT.COIN, flat: true }, buckle: { ramp: KIT.METAL, flat: true },
      hood: { ramp: KIT.COAT }, hair: { ramp: KIT.HAIR }, face: { ramp: KIT.SKIN },
      hoodRim: { ramp: KIT.LINING }, toggle: { ramp: KIT.METAL, flat: true, seam: false },
      armNear: { ramp: KIT.COAT }, handNear: { ramp: KIT.SKIN },
      grip: { ramp: KIT.GRIP }, guard: { ramp: KIT.METAL, finish: 'metal', base: 3 },
      blade: { ramp: KIT.STEEL, finish: 'metal', base: 3 }, edge: { ramp: KIT.EDGE, flat: true, seam: false },
    },
  });
  const P = fig.part;
  let hemBand = -1e9;                                                  // rest v of the hem band (pattern reads it)
  const turn = createTurn(1), tail = createSpring(0), pouch = createSpring(0), hood = createSpring(0);
  const heldTail = createHeld(HOLD_HZ, 3), heldPouchX = createHeld(HOLD_HZ, 3), heldPouchY = createHeld(HOLD_HZ, 3), heldHood = createHeld(HOLD_HZ, 3);
  const light = createLightFollower({ rise: 0.12, fall: 0.05 });
  const POSE = { turn: 1, dx: 0, dy: 0, sy: 1, sx: 1, shear: 0, rot: 0 };
  const OUT = new Float64Array(2), BB = new Float64Array(4);
  const s = {
    tick: 0, clock: 0, blink: 0, blinkAt: 150, wasGrounded: true, x: 0, y: 0, f: 1,
    eyeX: 0, eyeY: 0, eyeOn: false, edgeN: 0, glow: 0, grounded: true, state: 'idle',
  };
  const EDGE = new Float32Array(64);                                  // the blade edge as up to 16 root-relative segments
  /** @type {any} */ let last = null;
  /** @type {WeakMap<object, { sil: Int16Array }>} */
  const ghostSil = new WeakMap();

  // ---- the pose, in the legacy rig's own coordinates (world px, x forward, y DOWN), then into rest space ×A
  const U = (/** @type {number[]} */ p) => p[0] * A, V = (/** @type {number[]} */ p) => -p[1] * A;
  const add = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[0] + b[0], a[1] + b[1]];
  const lerpP = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const THIGH = 5.2, SHIN = 5.0, UPPER = 3.6, FORE = 3.4;
  function reach(/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ len) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
    return d <= len ? b : [a[0] + dx / d * len, a[1] + dy / d * len];
  }
  function ik(/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ l1, /** @type {number} */ l2, /** @type {number} */ bend) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    let d = Math.hypot(dx, dy) || 1e-6;
    const ux = dx / d, uy = dy / d;
    d = Math.min(d, l1 + l2 - 0.05);
    const al = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - al * al));
    return [a[0] + ux * al + uy * h * bend, a[1] + uy * al - ux * h * bend];
  }
  function transformPt(/** @type {number[]} */ pt, /** @type {any} */ X) {
    if (!X) return pt;
    const dx = pt[0] - X.c[0], dy = pt[1] - X.c[1];
    if (X.rot !== undefined) { const c = Math.cos(X.rot), sn = Math.sin(X.rot); return [X.c[0] + dx * c - dy * sn, X.c[1] + dx * sn + dy * c]; }
    if (X.scale) return [X.c[0] + dx * X.scale[0], X.c[1] + dy * X.scale[1]];
    const [ux, uy] = X.dir, a = dx * ux + dy * uy, b = -dx * uy + dy * ux;
    const AA = a * X.k[0], B = b * X.k[1];
    return [X.c[0] + AA * ux - B * uy, X.c[1] + AA * uy + B * ux];
  }
  // shape helpers in legacy coords (world px): every call lands in rest space at art resolution
  const cap = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ r0, /** @type {number} */ r1, /** @type {number} */ part) =>
    fig.capsule(U(a), V(a), U(b), V(b), r0 * A, r1 * A, part);
  const disc = (/** @type {number[]} */ c, /** @type {number} */ r, /** @type {number} */ part) => fig.ellipse(U(c), V(c), r * A, r * A, part);
  const line = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ part) => fig.line(U(a), V(a), U(b), V(b), part);
  const US = new Float64Array(16), VS = new Float64Array(16);
  function poly(/** @type {number[][]} */ pts, /** @type {number} */ part) {
    for (let i = 0; i < pts.length; i++) { US[i] = U(pts[i]); VS[i] = V(pts[i]); }
    fig.poly(US, VS, pts.length, part);
  }

  /**
   * Build the figure for state `g` (Kit or one of his ghost snapshots) at the clock `time`.
   * @param {any} g @param {number} f facing @param {number} time held clock (s) @param {boolean} glow
   * @param {boolean} main the live figure (springs, eye, blade edge are recorded) or a ghost
   */
  function build(g, f, time, glow, main) {
    const { P: Q, X, dropped, roll, edgeSide } = kitPoseFor(g, f, time);
    const tp = (/** @type {number[]} */ p) => transformPt(p, X);
    const hip = Q.hip, chest = Q.chest;
    const shB = add(chest, [-0.7, 0.3]), shF = add(chest, [0.5, 0.6]);
    const head0 = roll ? add(chest, [1.8, 0.4]) : add(chest, [0.6 + (chest[0] - hip[0]) * 0.15, -3.4]);
    const aB = reach(hip, Q.aB, THIGH + SHIN - 0.05), aF = reach(hip, Q.aF, THIGH + SHIN - 0.05);
    const hB = reach(shB, Q.hB, UPPER + FORE - 0.05), hF = reach(shF, Q.hF, UPPER + FORE - 0.05);
    const kB = ik(hip, aB, THIGH, SHIN, 1), kF = ik(hip, aF, THIGH, SHIN, 1);
    const eB = ik(shB, hB, UPPER, FORE, -1), eF = ik(shF, hF, UPPER, FORE, -1);
    // secondary motion (held whole px, art → world for the legacy coords): the coat tail trails, the hood tip lags
    const tailPx = main ? heldTail.v / A : 0, hoodPx = main ? heldHood.v / A : 0;
    const hemB0 = add(Q.hemB, [-tailPx, -Math.abs(tailPx) * 0.35]);
    const J = {
      hip: tp(hip), chest: tp(chest), shB: tp(shB), shF: tp(shF), head: tp(head0), aB: tp(aB), aF: tp(aF), hB: tp(hB),
      hF: tp(hF), kB: tp(kB), kF: tp(kF), eB: tp(eB), eF: tp(eF), hemB: tp(hemB0), hemF: tp(Q.hemF),
    };
    const rot = X && X.rot !== undefined ? X.rot : 0, cr = Math.cos(rot), sr = Math.sin(rot);
    const R = (/** @type {number[]} */ v) => [v[0] * cr - v[1] * sr, v[0] * sr + v[1] * cr];
    const at = (/** @type {number[]} */ p, /** @type {number[]} */ v) => add(p, R(v));
    hemBand = V(lerpP(J.hemF, J.hemB, 0.5)) + 4;

    POSE.turn = main ? turn.faceS : f; POSE.dx = main ? s.x - Math.round(s.x) : 0;
    fig.begin(POSE);
    // back arm, and anything Kit carries in it
    cap(J.shB, J.eB, 1.3, 1.15, P.armFar); cap(J.eB, J.hB, 1.1, 1.0, P.armFar);
    if (g.held) disc(add(J.hB, [0.9, -0.6]), 1.1, P.held);
    disc(J.hB, 0.9, P.handFar);
    // back leg, red boot
    cap(J.hip, J.kB, 1.25, 1.1, P.legFar); cap(J.kB, J.aB, 1.05, 0.95, P.legFar); boot(J.aB, rot, P.bootFar);
    // dark clothes under the open coat
    cap(J.hip, J.chest, 1.7, 1.7, P.shirt);
    // the oversized raincoat, worn open: yellow over the back and side, the dark shirt down the front
    const hemMid = add(lerpP(J.hemF, J.hemB, 0.5), R([0, 0.9 + Math.sin(time * 11) * 0.3]));
    poly([
      at(J.chest, [-1.7, -1.1]), at(J.chest, [0.8, -1.5]), at(J.chest, [-0.1, 1.4]), at(J.hip, [-0.3, -0.2]),
      J.hemF, hemMid, add(lerpP(J.hemF, J.hemB, 0.8), R([0, -0.5])), J.hemB, at(J.hip, [-2.8, -0.4]), at(J.chest, [-2.3, 0.8]),
    ], P.coat);
    cap(J.hemF, hemMid, 0.45, 0.45, P.lining);                         // the lining shows at the hem
    line(at(J.chest, [-0.9, 1.2]), add(lerpP(J.hemB, J.hemF, 0.35), R([0, -1.2])), P.crease);   // folds: 1 px creases
    line(at(J.hip, [-1.9, 0.4]), add(lerpP(J.hemB, J.hemF, 0.12), R([0.4, -1.0])), P.crease);
    line(at(J.chest, [-1.6, 0.2]), add(lerpP(J.hemB, J.hemF, 0.62), R([0, -1.6])), P.crease);
    line(at(J.chest, [0.2, -0.9]), at(J.hip, [0.4, -0.6]), P.lining); // the coat's open front edge
    // front leg, blue boot
    cap(J.hip, J.kF, 1.25, 1.1, P.legNear); cap(J.kF, J.aF, 1.05, 0.95, P.legNear); boot(J.aF, rot, P.bootNear);
    // belt, buckle, the coin pouch on its string (a pendulum, held)
    cap(at(J.hip, [-1.4, -0.7]), at(J.hip, [1.7, -0.7]), 0.55, 0.55, P.belt);
    const knot = at(J.hip, [0.9, -0.2]);
    const pd = main ? [heldPouchX.v / A, heldPouchY.v / A] : R([0.6, 2.8]);
    const pc = add(knot, pd);
    line(knot, pc, P.string);
    disc(pc, 1.05, P.pouch);
    disc(add(pc, [0.35, -0.35]), 0.35, P.coin);
    disc(at(J.hip, [1.4, -0.7]), 0.4, P.buckle);
    // head: the hood (a pointed tip that lags), hair in its shadow, a sliver of face
    disc(at(J.head, [-0.5, -0.1]), 3.25, P.hood);
    poly([at(J.head, [0.6, -3.4]), at(J.head, [-4.1 - hoodPx * 0.6, -3.7 + hoodPx]), at(J.head, [-3.4, -0.6]), at(J.head, [-0.5, -1.0])], P.hood);
    fig.ellipse(U(at(J.head, [1.8, 0.7])), V(at(J.head, [1.8, 0.7])), 1.7 * A, 2.1 * A, P.hair, -rot);
    // the face is a sliver inside the dark hood opening (legacy: three skin px), so the opening reads black
    fig.ellipse(U(at(J.head, [2.25, 1.75])), V(at(J.head, [2.25, 1.75])), 0.6 * A, 0.85 * A, P.face, -rot);
    cap(at(J.head, [2.9, -0.8]), at(J.head, [3.3, -0.2]), 0.5, 0.45, P.hair);   // the fringe over the brow
    cap(at(J.head, [-2.6, 2.6]), at(J.head, [1.0, 3.0]), 0.5, 0.5, P.hoodRim);  // hood rim under the chin
    for (const t of [0.25, 0.55, 0.85]) disc(lerpP(at(J.chest, [0.0, -0.6]), at(J.hip, [0.2, -0.5]), t), 0.4, P.toggle);
    // sword arm: oversized sleeve, cuff, hand
    cap(J.shF, J.eF, 1.35, 1.2, P.armNear); cap(J.eF, J.hF, 1.15, 1.05, P.armNear);
    const fd = [J.hF[0] - J.eF[0], J.hF[1] - J.eF[1]], fl = Math.hypot(fd[0], fd[1]) || 1;
    disc(add(J.hF, [-fd[0] / fl * 0.7, -fd[1] / fl * 0.7]), 1.05, P.armNear);
    disc(J.hF, 0.9, P.handNear);
    let edgeN = 0;
    if (!roll && !dropped) edgeN = blade(J.hF, Q.blade + rot, edgeSide || 1, main);
    else if (dropped) { // knocked out of his hand, lying ahead
      cap([4, -1], [5.2, -1], 0.5, 0.5, P.grip); disc([6, -1.5], 0.6, P.guard);
      cap([7, -1.2], [15, -1.4], 0.5, 0.35, P.blade); line([8, -2], [15, -2], P.edge);
    }
    fig.finish();
    if (main) {
      s.edgeN = edgeN; s.glow = glow ? 1 : 0;
      fig.at(U(at(J.head, [2.5, 0.2])), V(at(J.head, [2.5, 0.2])), OUT); s.eyeX = Math.floor(OUT[0]); s.eyeY = Math.floor(OUT[1]);
      s.eyeOn = !g.caught && !roll;
    }
  }

  function boot(/** @type {number[]} */ a, /** @type {number} */ rot, /** @type {number} */ part) {
    const c = Math.cos(rot), sn = Math.sin(rot), Rb = (/** @type {number[]} */ v) => [a[0] + v[0] * c - v[1] * sn, a[1] + v[0] * sn + v[1] * c];
    cap(Rb([-0.2, -1.1]), Rb([0.1, -0.2]), 1.1, 1.1, part);
    cap(Rb([0.2, 0.25]), Rb([1.9, 0.35]), 0.75, 0.7, part);
  }

  /** the katana from the hand along `ang`; records the edge for the glow. @returns {number} edge segments */
  function blade(/** @type {number[]} */ h, /** @type {number} */ ang, /** @type {number} */ side, /** @type {boolean} */ main) {
    const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy * side, ny = ux * side;
    cap([h[0] - ux * 1.2, h[1] - uy * 1.2], [h[0] + ux * 1.3, h[1] + uy * 1.3], 0.5, 0.5, P.grip);
    cap([h[0] + ux * 1.9 + nx, h[1] + uy * 1.9 + ny], [h[0] + ux * 1.9 - nx, h[1] + uy * 1.9 - ny], 0.45, 0.45, P.guard);
    const L0 = 2.6, LEN = 9.0, b0 = [h[0] + ux * L0, h[1] + uy * L0], b1 = [h[0] + ux * (L0 + LEN * 0.86), h[1] + uy * (L0 + LEN * 0.86)];
    const tip = [h[0] + ux * (L0 + LEN), h[1] + uy * (L0 + LEN)];
    cap(b0, b1, 0.4, 0.4, P.blade); cap(b1, tip, 0.4, 0.17, P.blade);
    const e0 = [b0[0] + nx * 0.5 / A + ux * 0.4, b0[1] + ny * 0.5 / A + uy * 0.4], e1 = [tip[0] + nx * 0.5 / A - ux * 0.3, tip[1] + ny * 0.5 / A - uy * 0.3];
    line(e0, e1, P.edge);
    if (!main) return 0;
    fig.at(U(e0), V(e0), OUT); EDGE[0] = OUT[0]; EDGE[1] = OUT[1];
    fig.at(U(e1), V(e1), OUT); EDGE[2] = OUT[0]; EDGE[3] = OUT[1];
    return 1;
  }

  /**
   * One game tick. p = the player object (read only). dt = world dt (time slow slows the springs too).
   * @param {any} p @param {number} dt
   */
  function step(p, dt) {
    if (!(dt > 0)) dt = 0;
    last = p; s.tick++; s.clock += dt; s.x = p.x * A; s.y = p.y * A;
    const urgent = !!(p.slash || p.roll > 0 || p.dashT > 0 || p.freeze > 0 || p.caught);
    turnFacing(turn, kitDrawFacing(p), 0.34, 0.34, urgent);           // ~3 ticks (§12 says 7: measured, 0.22 cut the wall-turn pop 9 → 7 px but lags a 0.04 s game turn)
    const f = turn.f;
    // springs: the coat tail trails speed and whips on landings; the pouch swings on its string; the hood tip lags
    const run = Math.min(1, Math.abs(p.vx) / T.RUN);
    if (p.grounded && !s.wasGrounded) { springKick(tail, 40); springKick(pouch, 3.5); springKick(hood, -14); }
    if (!p.grounded && s.wasGrounded && p.vy < 0) { springKick(pouch, -2.5); springKick(hood, 10); }
    s.wasGrounded = !!p.grounded; s.grounded = !!p.grounded;
    if (dt > 0) {
      springStep(tail, run * 5 + (p.grounded ? 0 : 2), 4.5, 0.45, dt);
      springStep(pouch, -p.vx * f * 0.004 + (p.grounded ? 0 : p.vy * 0.003), 3, 0.3, dt);
      springStep(hood, (p.grounded ? 0 : Math.max(-6, Math.min(6, -p.vy * 0.03))) + run * 2, 5, 0.5, dt);
    }
    const pa = Math.max(-1.3, Math.min(1.3, pouch.x));
    heldTail.step(tail.x, dt); heldHood.step(hood.x, dt);
    heldPouchX.step((0.6 * Math.cos(pa) + 2.8 * Math.sin(pa)) * A, dt); heldPouchY.step((2.8 * Math.cos(pa) - 0.6 * Math.sin(pa)) * A, dt);
    // blink: 6 ticks every 3–6 s from a seeded hash (§12)
    if (s.tick >= s.blinkAt) { s.blink = 6; s.blinkAt = s.tick + 180 + Math.floor(hash01(s.tick + 77) * 180); }
    if (s.blink > 0) s.blink--;
    const held = Math.floor(s.clock * HOLD_HZ) / HOLD_HZ;            // the pose code's clock, held (soft motion)
    // afterimages: each new snapshot gets its silhouette once (built before the live pose: fig ends on Kit)
    if (p.ghosts) for (const g of p.ghosts) {
      if (ghostSil.has(g)) continue;
      const gf = kitDrawFacing(g);
      build(g, gf, held, false, false);
      ghostSil.set(g, { sil: copySilhouette(fig) });
    }
    build(p, f, held, !!p.slash || !!p.slowmo, true);
    s.state = p.caught ? 'caught' : p.roll > 0 ? 'roll' : p.slash ? ((p.dashT > 0 || p.freeze > 0) ? 'dash' : 'slash')
      : !p.grounded ? (p.wallDir && p.vy > 0 ? 'wall' : 'air') : Math.abs(p.vx) > 6 ? 'run' : 'idle';
    // the accent's real light: strength rate-limited, never the blink
    const want = p.caught ? 0 : p.slash ? 0.9 : p.slowmo ? 0.45 : 0;
    light.update(want, s.edgeN ? (EDGE[0] + EDGE[2]) / 2 : 0, s.edgeN ? (EDGE[1] + EDGE[3]) / 2 : -40);
  }

  /**
   * Draw inside render. x, y = Kit's feet in ART world px; p = the player object (default: the one step() read).
   * @param {any} r @param {number} x @param {number} y @param {any} [p]
   */
  function draw(r, x, y, p = last) {
    if (!p) return;
    const rx = Math.round(x), ry = Math.round(y), b = r.batch, fx = r.fx;
    // afterimages: oldest first, so newer ones sit in front; colour by place in the line in slow time, by age after
    if (p.ghosts && p.ghosts.length && !p.caught) {
      fx.style(FX_GHOST);
      const n = p.ghosts.length;
      for (let i = 0; i < n; i++) {
        const g = p.ghosts[i], c = ghostSil.get(g);
        if (!c) continue;
        const life = Math.max(0, Math.min(1, 1 - g.life / g.max));
        const age = g.trail ? Math.max(life, 0.85 * (1 - (i + 1) / n)) : life;
        const lvl = age < 0.45 ? 0 : age < 0.75 ? 1 : 2;               // three held alpha steps, not a fade per tick
        const col = KIT.GHOST[Math.min(KIT.GHOST.length - 1, Math.floor(age * KIT.GHOST.length))];
        const a = lvl === 0 ? 0.8 : lvl === 1 ? 0.5 : 0.28;
        const gx = Math.round(rx + (g.x - p.x) * A), gy = Math.round(ry + (g.y - p.y) * A), sil = c.sil;
        for (let k = 0; k < sil.length; k += 4) fx.rect(gx + sil[k], gy + sil[k + 1], sil[k + 2], sil[k + 3], col, a);
      }
    }
    // dust puffs (p.fx, world px): soft grey discs that thin out as they age
    if (p.fx && p.fx.length) {
      fx.style(FX_UNLIT);
      for (const d of p.fx) {
        const a = 1 - d.life / d.max, rr = Math.max(1, Math.round(d.r * A * (0.6 + a)));
        fx.circle(Math.round(rx + (d.x - p.x) * A), Math.round(ry + (d.y - p.y) * A), rr, 0x9a96a4, 0.55 * (1 - a));
      }
    }
    // the figure: ONE rounded root
    b.style(S_HERO); fig.draw(b, rx, ry);
    if (s.eyeOn && !s.blink) {
      b.style(S_EYE);
      b.rect(rx + s.eyeX, ry + s.eyeY, 2, 2, KIT.EYE[3]); b.rect(rx + s.eyeX + (turn.f > 0 ? 1 : 0), ry + s.eyeY + 2, 1, 1, KIT.EYE[1]);
    }
    if (s.glow && s.edgeN) {                                          // the hot edge: unlit, opaque, over a low-emis line
      b.style(S_EDGE);
      fx.style(FX_UNLIT);
      fx.line(rx + EDGE[0], ry + EDGE[1], rx + EDGE[2], ry + EDGE[3], 1, p.slash ? KIT.EDGE[2] : KIT.EDGE[1], 1);
    }
    if (light.g > 0.01 && s.edgeN) {
      BLADE_LIGHT.x = rx + light.x; BLADE_LIGHT.y = ry + light.y; BLADE_LIGHT.intensity = light.g; r.addLight(BLADE_LIGHT);
    }
    if (s.grounded && !p.caught) contactShadow(fx, rx, ry, 11 * A, Z.HERO + 0.004, 0, 0.45);
    if (p.slash && !p.caught) slashArc(fx, p.slash, rx, ry - 9 * A);
    if (p.caught) { actorBoxFrom('kit', fig, rx, ry, r.time); return; }
    if (!p.grounded && p.abilities && p.abilities.dash !== false) {   // lunge cue: a pip over the hood while the lunge is ready
      fx.style(FX_UNLIT);
      fx.rect(rx - 1, ry - 30 * A, 2 * A, 2 * A, p.dashes > 0 ? 0x78d2ff : 0x3c3e50, 1);
    }
    if (p.refillT > 0) {                                               // refill: a four-point spark that pops outward
      const k = 1 - p.refillT / 0.25, rr = (4 + Math.round(k * 8)) * A;
      fx.style(FX_ADD);
      fx.star(rx, ry - 11 * A, rr, k < 0.5 ? 0xf0fcff : 0x5abeff, 1 - k, 2);
    }
    actorBoxFrom('kit', fig, rx, ry, r.time);
  }

  // The slash crescent at art resolution (the legacy math, scaled by A): white core, cyan, blue edge; the newest
  // sliver a white leading edge; cools and dithers as it dies. Drawn as horizontal runs on r.fx (add, unlit).
  function slashArc(/** @type {any} */ fx, /** @type {any} */ sl, /** @type {number} */ cx, /** @type {number} */ cy) {
    const act = T.SLASH_ACTIVE, tl = T.SLASH_SMEAR, frame = 1 / 60;
    const { start, dir, half, lead, te } = kitSweep(sl);
    if (te > act + tl) return;
    fx.style(FX_ADD);
    const Rr = (T.SLASH_RANGE - 3) * A, span = 2 * half, TAU = Math.PI * 2;
    if (te <= frame * 1.5) fx.line(cx + sl.dx * 4 * A, cy + sl.dy * 4 * A, cx + sl.dx * (Rr + 3 * A), cy + sl.dy * (Rr + 3 * A), 2, KIT.ARC[2], 1);
    const lim = Rr + 2 * A;
    for (let y = -lim; y <= lim; y++) {
      let runX = 0, runC = -1;
      for (let x = -lim; x <= lim + 1; x++) {
        let c = -1;
        if (x <= lim) {
          const depth = (Rr + 0.5 * A - Math.hypot(x, y)) / A;       // world px from the outer edge
          if (depth >= -1.2 && depth <= 6) {
            let a = (Math.atan2(y, x) - start) * dir;
            a = ((a % TAU) + TAU) % TAU;
            const v = a / span;
            if (v <= lead) {
              const age = Math.max(0, te - act * (1 - Math.cbrt(1 - v)));
              if (age <= tl) {
                const fade = 1 - age / tl, leading = age < frame * 0.4 && te <= act + frame;
                const th = (0.9 + 3.8 * Math.pow(Math.sin(Math.PI * v), 0.8)) * (0.4 + 0.6 * fade) + (leading ? 0.6 : 0);
                if (!(depth > th || (depth < 0 && !leading))) {
                  if (leading) c = 2;
                  else {
                    const rel = depth / th;
                    let band = rel < 0.3 ? 0 : rel < 0.6 ? 1 : 2;
                    if (fade < 0.55) band = Math.max(0, band - 1);
                    if (!(fade < 0.3 && (((x + y) >> 1) & 1))) c = band;   // dithered in 2 px cells as it dies
                  }
                }
              }
            }
          }
        }
        if (c !== runC) {
          if (runC >= 0) fx.rect(cx + runX, cy + y, x - runX, 1, KIT.ARC[runC], 1);
          runC = c; runX = x;
        }
      }
    }
  }

  /** a row for round.mjs / checkActorsLit (ART world px) */
  function boxes() {
    fig.bounds(Math.round(s.x), Math.round(s.y), BB);
    return [{ name: 'kit', role: 'hero', state: s.state, x: BB[0], y: BB[1], w: BB[2], h: BB[3] }];
  }
  return { fig, s, step, draw, boxes };
}
