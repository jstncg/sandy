// @ts-check
// Scripted state tracks for the actor harness: objects with the SAME fields the game's player.js / enemies.js write,
// advanced on a fixed 1/60 tick, so the bodies see exactly what they see in the game. Deterministic (no clock, no
// Math.random). Node-importable: tools/pc-actors/legacy-sheet.mjs draws the same states with the legacy rigs.
import { T } from '../../src/game/tuning.js';

const DT = 1 / 60;

/** A Kit state object with every field the pose and draw code read. @param {number} x @param {number} y */
export function makeKit(x, y) {
  return {
    x, y, vx: 0, vy: 0, facing: 1, grounded: true, anim: 0, landT: 0, hem: 0, slash: null, roll: 0, rollDir: 1, rollA0: 0,
    dashT: 0, dashDir: null, freeze: 0, wallDir: 0, caught: false, caughtT: 0, fastFall: false, held: null, slowmo: false,
    ghosts: /** @type {any[]} */ ([]), ghostT: 0, fx: /** @type {any[]} */ ([]), abilities: { dash: true }, dashes: 1, refillT: 0, h: T.HIT_H,
    walking: false, invuln: 0,
  };
}

// The Kit track, one segment after another (seconds). Each segment's fn(p, k, t) sets the state for that tick;
// k = 0..1 through the segment, t = seconds into it. The floor is y0; the strip is wrapped by the page.
/** @typedef {{ name: string, dur: number, fn: (p: any, k: number, t: number, y0: number) => void, start?: (p: any, y0: number) => void }} Seg */
/** @type {Seg[]} */
export const KIT_TRACK = [
  { name: 'idle', dur: 1.2, fn: (p) => { p.vx = 0; } },
  { name: 'run', dur: 1.0, start: (p) => { p.facing = 1; }, fn: (p) => { p.vx = Math.min(T.RUN, p.vx + T.ACCEL * DT); } },   // the game's own acceleration
  { name: 'stop', dur: 0.25, fn: (p) => { p.vx = 0; } },
  { name: 'slash', dur: 0.36, start: (p) => { p.slash = { t: 0, dur: T.SLASH_TIME, dx: 1, dy: 0, flip: false }; }, fn: (p) => { p.vx = 0; } },
  { name: 'slash-up', dur: 0.36, start: (p) => { p.slash = { t: 0, dur: T.SLASH_TIME, dx: 0.5, dy: -0.87, flip: true }; }, fn: (p) => { p.vx = 0; } },
  { name: 'jump', dur: 0.75, start: (p) => { p.vy = -T.JUMP; p.grounded = false; p.vx = 60; }, fn: () => {} },
  { name: 'dash', dur: 0.5, start: (p) => {
    p.slash = { t: 0, dur: T.SLASH_TIME, dx: 0.8, dy: 0.6, flip: false }; p.freeze = T.LUNGE_FREEZE;
    p.dashDir = { x: 0.8, y: 0.6 }; p.slowmo = true; p.grounded = false; p.vy = 0; p.vx = 0;
  }, fn: (p) => {
    if (p.freeze > 0) { p.freeze -= DT; if (p.freeze <= 0) { p.dashT = T.LUNGE_TIME; p.vx = 0.8 * T.SLASH_BOOST; p.vy = 0.6 * T.SLASH_BOOST; } }
    else if (p.dashT > 0) { p.dashT -= DT; if (p.dashT <= 0) { p.vx *= 0.3; p.vy = 40; } }
  } },
  { name: 'land-roll', dur: 0.45, start: (p) => { p.slowmo = false; p.facing = -1; p.rollA0 = p.anim; p.roll = T.ROLL_TIME; p.rollDir = -1; p.vx = -T.ROLL_SPEED; p.h = T.SLIDE_H; },
    fn: (p) => { if (p.roll > 0) { p.roll -= DT; p.vx = -(T.ROLL_END_SPEED + (T.ROLL_SPEED - T.ROLL_END_SPEED) * (p.roll / T.ROLL_TIME)); if (p.roll <= 0) { p.roll = 0; p.h = T.HIT_H; } } else p.vx = 0; } },
  { name: 'run-back', dur: 0.8, start: (p) => { p.facing = -1; }, fn: (p) => { p.vx = Math.max(-T.RUN, p.vx - T.ACCEL * DT); } },
  { name: 'wall', dur: 0.6, start: (p) => { p.grounded = false; p.wallDir = -1; p.vx = 0; p.vy = 30; p.y -= 30; }, fn: (p) => { p.vy = T.WALL_SLIDE_MAX; } },
  { name: 'fall', dur: 0.5, start: (p) => { p.wallDir = 0; p.facing = 1; p.vx = 80; p.vy = 0; }, fn: () => {} },
  { name: 'slow-run', dur: 1.0, start: (p) => { p.slowmo = true; p.facing = 1; }, fn: (p) => { p.vx = Math.min(T.RUN, p.vx + T.ACCEL * DT); } },
  { name: 'idle-out', dur: 0.8, start: (p) => { p.slowmo = false; }, fn: (p) => { p.vx = 0; } },
];
export const KIT_TRACK_LEN = KIT_TRACK.reduce((a, s) => a + s.dur, 0);

/**
 * Advance a Kit state one tick along the track. The physics is the game's in miniature: gravity, a floor at y0,
 * run phase from distance (animate() in player.js), landing squash, slash timers, afterimages (trackGhosts).
 * @param {any} p @param {{ i: number, t: number, tick: number }} cur @param {number} y0 floor (world px)
 * @param {[number, number]} strip x range the track wraps in (world px)
 */
export function stepKit(p, cur, y0, strip) {
  let seg = KIT_TRACK[cur.i];
  if (cur.t >= seg.dur) { cur.i = (cur.i + 1) % KIT_TRACK.length; cur.t = 0; seg = KIT_TRACK[cur.i]; if (seg.start) seg.start(p, y0); }
  if (cur.t === 0 && cur.tick === 0 && seg.start) seg.start(p, y0);
  seg.fn(p, cur.t / seg.dur, cur.t, y0);
  cur.t += DT; cur.tick++;
  // the slash timer
  if (p.slash) { p.slash.t += DT; if (p.slash.t >= T.SLASH_TIME) { p.slash = null; p.dashDir = p.dashT > 0 ? p.dashDir : null; } }
  // gravity unless lunging or frozen
  if (!p.grounded && !(p.dashT > 0) && !(p.freeze > 0)) p.vy = Math.min(p.vy + T.GRAVITY * DT, p.wallDir ? T.WALL_SLIDE_MAX : T.MAX_FALL);
  p.x += p.vx * DT; p.y += p.vy * DT;
  if (p.x > strip[1]) p.x = strip[0] + (p.x - strip[1]);
  if (p.x < strip[0]) p.x = strip[1] - (strip[0] - p.x);
  if (p.y >= y0 && (!p.grounded || p.vy > 0)) { if (!p.grounded) p.landT = 0.12; p.y = y0; p.vy = 0; p.grounded = true; p.wallDir = 0; p.dashT = 0; }
  if (p.vx !== 0 && Math.sign(p.vx) !== p.facing && !p.roll && !p.slash) p.facing = Math.sign(p.vx);
  // animate() (player.js)
  p.anim += Math.abs(p.vx) * DT * 0.12;
  p.landT = Math.max(0, p.landT - DT);
  // trackGhosts (player.js), the slow-time trail and lunge ghosts
  if (p.ghosts.length) p.ghosts = p.slowmo ? p.ghosts : p.ghosts.filter((/** @type {any} */ g) => (g.life -= DT) > 0);
  if (p.slowmo || p.dashT > 0 || p.freeze > 0) {
    p.ghostT -= DT;
    if (p.ghostT <= 0) {
      p.ghostT = p.slowmo ? 0.012 : T.GHOST_EVERY;
      const last = p.ghosts[p.ghosts.length - 1];
      if (!(last && !p.slash && last.facing === p.facing && Math.abs(last.x - p.x) + Math.abs(last.y - p.y) < (p.slowmo ? 11 : 1))) {
        p.ghosts.push({
          x: p.x, y: p.y, facing: p.facing, anim: p.anim, vx: p.vx, vy: p.vy, grounded: p.grounded, landT: p.landT, hem: p.hem,
          roll: p.roll, rollDir: p.rollDir, h: p.h, wallDir: p.wallDir, walking: p.walking, held: p.held, fastFall: p.fastFall,
          caught: false, dashT: p.dashT, dashDir: p.dashDir, freeze: p.freeze, rollA0: p.rollA0,
          slash: p.slash ? { t: p.slash.t, dur: p.slash.dur, dx: p.slash.dx, dy: p.slash.dy, flip: p.slash.flip } : null,
          life: T.GHOST_LIFE, max: T.GHOST_LIFE, trail: !!p.slowmo,
        });
        if (p.ghosts.length > 260) p.ghosts.shift();
      }
    }
  } else p.ghostT = 0;
  return seg.name;
}
