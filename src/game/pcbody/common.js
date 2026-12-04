// @ts-check
// Shared pieces of the native pixelcore actor bodies (Kit and the street gang), drawn behind ?px=1&pcbody=1.
// pixelcore: references/characters.md (createFigure, §3.1 game hero, §7 pose bank and springs, §12 timing, §13
// no-pop bands) and references/motion.md (§8 laws: whole px, held steps, one tick, deterministic).
//
// Units: ART px (art px = world px × A). Rest space: u forward, v UP, (0, 0) on the ground between the feet.
// Gameplay objects are READ, never written: Kit = the player object (or a ghost snapshot), an enemy = its object.
import { Z, makeStyle, rampFrom, mixRamps } from '../../px/engine/pixelcore.js';

/** art px per world px (ART in src/engine/core.js: the bridge draws at 1440 × 810 over the 480 × 270 world) */
export const A = 3;
/** the outline ink: the gang's legacy PAL.ink */
export const INK = 0x08070c;

/** every ramp the bodies use, in palette order: the bridge passes them to buildPalette({ ramps }) */
export const RAMPS = /** @type {number[][]} */ ([]);
/**
 * A material ramp, dark → light, through the legacy anchors (Oklab, rampFrom). Registered for the palette once.
 * @param {number[]} anchors 0xRRGGBB dark → light @param {number} n steps
 */
export function ramp(anchors, n, o = {}) {
  const r = rampFrom(anchors, n);
  RAMPS.push(r);
  if (o.lit !== false) LIT_SRC.push(r);
  if (o.key) KEY.push({ owner: o.key, ramp: r });
  return r;
}
/** the material ramps (not the unlit fx ones: ghosts, arcs) whose LIT tones a stage palette must hold */
export const LIT_SRC = /** @type {number[][]} */ ([]);
/**
 * The KEY materials: the few that read at gameplay distance and must survive the snap (Kit: coat, skin, cloth; each
 * gang kind: its main colour). Everything else (trim, buckles, pouches) may snap to the nearest stage tone.
 * @type {{ owner: string, ramp: number[] }[]}
 */
export const KEY = [];
const pick = (/** @type {number[]} */ r, /** @type {number} */ n) =>
  Array.from({ length: n }, (_, i) => r[Math.round(((i + 1) / (n + 1)) * (r.length - 1))]);
const keyRamps = (/** @type {string[] | undefined} */ owners) => KEY.filter((k) => !owners || owners.includes(k.owner)).map((k) => k.ramp);
/**
 * Compact albedo tones for a room palette: each key material of the actors in the room, resampled to `steps`
 * body tones (no extreme dark or light; those snap to the stage's own darks and highlights).
 * @param {{ owners?: string[], steps?: number }} [o] owners: 'kit' and the gang kinds present (default: all)
 */
export function actorKeyRamps(o = {}) { return keyRamps(o.owners).map((r) => pick(r, o.steps ?? 2)); }
/**
 * The bodies' tones under a stage's lamps, for the stage palette. A figure lit by a sodium lamp is not any colour of
 * its albedo ramp: without these the palette snap moves it to the nearest stage tone (measured in the actor harness:
 * Kit's yellow coat under sodium + neon snapped to salmon pink). Pass the lamps' linear colours at the strength
 * they reach the actors and env.ambient.near as fill.
 * Compact (default, for rooms): key materials only, 2 steps per lamp. { full: true }: every material, 3 steps.
 * Budget for a 2-lamp room with Kit + 2 gang kinds: (3 + 2) key × (2 albedo + 2 × 2 lit) = 30 colours.
 * @param {ArrayLike<number>[]} lights
 * @param {{ fill?: ArrayLike<number>, steps?: number, owners?: string[], full?: boolean }} [o]
 */
export function actorLitRamps(lights, o = {}) {
  const src = o.full ? LIT_SRC : keyRamps(o.owners);
  return mixRamps(src, lights, { fill: o.fill ?? [0.07, 0.075, 0.1], steps: o.steps ?? (o.full ? 3 : 2), from: 0.1, to: 0.9 });
}
/** '#rrggbb' → 0xrrggbb */
export const hx = (/** @type {string} */ s) => parseInt(s.slice(1), 16);

/**
 * A batch style with all six fields set (batch styles are sticky per field: characters.md §7).
 * occ 0: a figure never blocks the lamps for its neighbours (§4); its shadow is contactShadow.
 * @param {number} z @param {Record<string, any>} [o]
 */
export const st = (z, o = {}) => makeStyle({ z, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', ...o });

export const S_HERO = st(Z.HERO);
export const S_ACTOR = st(Z.ACTOR);
export const S_HERO_MARK = st(Z.HERO - 0.004);
export const S_ACTOR_MARK = st(Z.ACTOR - 0.004);

/**
 * Held steps (motion.md §8): a soft value (cloth flutter, breath, a dangling pouch) is shown as a whole px that
 * changes at most `hz` times a second, so it never boils at 60. The value is sampled from the sim, then held.
 * @param {number} [hz] @param {number} [maxStep] whole px per step (no-pop: a spring kick never jumps)
 */
export function createHeld(hz = 10, maxStep = Infinity) {
  const o = {
    v: 0, t: 0, init: false,
    /** @param {number} target @param {number} dt @returns {number} the held whole-px value (moves ≤ maxStep a step: §13) */
    step(target, dt) {
      o.t += dt;
      if (!o.init) { o.v = Math.round(target); o.init = true; o.t = 0; }
      else if (o.t >= 1 / hz) { o.t = 0; o.v += Math.max(-maxStep, Math.min(maxStep, Math.round(target) - o.v)); }
      return o.v;
    },
  };
  return o;
}

/** Wrap an angle to (−π, π]. @param {number} a */
export const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Afterimage silhouettes: the outline layer of a figure (its first nSil display-list rects, root-relative) copied
 * once when a ghost snapshot is first seen, then replayed every frame as flat unlit fx rects (no rebuild per ghost:
 * the Sandevistan trail can hold 260 snapshots).
 * @param {import('../../px/engine/anim/figure.js').Figure} fig
 */
export function copySilhouette(fig) {
  const L = fig.G.list, n = L.nSil || L.n, out = new Int16Array(n * 4);
  for (let i = 0; i < n; i++) { out[i * 4] = L.rx[i]; out[i * 4 + 1] = L.ry[i]; out[i * 4 + 2] = L.rw[i]; out[i * 4 + 3] = L.rh[i]; }
  return out;
}

/** linear 0..1 rgb triple → 0xRRGGBB (fx colours are hex) @param {ArrayLike<number>} c */
export const rgbHex = (c) => ((Math.round(c[0]) & 255) << 16) | ((Math.round(c[1]) & 255) << 8) | (Math.round(c[2]) & 255);
