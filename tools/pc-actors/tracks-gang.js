// @ts-check
// Scripted state tracks for the street gang (the actor harness and tools/pc-actors/bands-gang.mjs): real enemy
// objects (createEnemy / resetEnemy / killEnemy from src/game/enemies.js) driven one 1/60 tick at a time through a
// loop per kind, every field set the way updateEnemy, fightMelee, fightGunman, fire, killEnemy, updateRagdoll and
// updateUpper set it, on a flat floor at y0 with walls at the strip's ends. Deterministic (no clock, no Math.random).
//
// The loop: idle → patrol walk (out, turn, back) → notice ("!", a startled hop) → run (back, then at Kit) → attack
// (melee wind-up / swing with the lunge / recover; guns aim with e.aim, e.aimDir, e.pump, then fire: flash, recoil)
// → guard and a second attack (parry thug) or a block and a stagger (brute) or a backpedal (guns) → death (a KO
// ragdoll on even loops, cut in two on odd ones) → lie still with dizzy stars → respawn (resetEnemy).
import { createEnemy, resetEnemy, killEnemy, ENEMY_KINDS, ENEMY_TUNE } from '../../src/game/enemies.js';

const DT = 1 / 60, ET = ENEMY_TUNE;
export const GANG_KINDS = ['thug', 'gunman', 'brute', 'shotgunner', 'parry'];
const GUN = /** @type {Record<string, boolean>} */ ({ gunman: true, shotgunner: true });
const approach = (/** @type {number} */ v, /** @type {number} */ t, /** @type {number} */ d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, v));

/** @typedef {{ seg: number, t: number, loop: number, home: number, y0: number, x0: number, x1: number, sub: number, done: boolean, prev: number, deadT: number }} Track */
/** @type {WeakMap<object, Track>} */
const TRACK = new WeakMap();

/**
 * One enemy of each kind (or only `only`), spaced across the strip, standing on y0, facing right.
 * @param {number} y0 floor (world px) @param {number} worldW strip width (world px) @param {string} [only]
 * @returns {any[]}
 */
export function makeGang(y0, worldW, only) {
  const kinds = only && GANG_KINDS.includes(only) ? [only] : GANG_KINDS;
  const out = [];
  for (let i = 0; i < kinds.length; i++) {
    const x = Math.round(worldW * (i + 1) / (kinds.length + 1));
    const e = createEnemy({ kind: kinds[i], x, y: y0, face: 1, turnEvery: 0 });
    TRACK.set(e, { seg: 0, t: 0, loop: 0, home: x, y0, x0: 6, x1: worldW - 6, sub: 0, done: false, prev: -1, deadT: 0 });
    out.push(e);
  }
  return out;
}

// ---- the segments. tick(e, tr, K, dt) returns the target vx for the tick and sets tr.done when the segment ends.
/** @typedef {{ name: string, dur: number, start?: (e: any, tr: Track, K: any) => void, tick: (e: any, tr: Track, K: any, dt: number) => number }} Seg */
/** @type {Record<string, Seg>} */
const SEG = {
  idle: { name: 'idle', dur: 1.4, start: (e) => { e.state = 'patrol'; e.facing = 1; }, tick: () => 0 },
  walk: {                                                    // patrol: out to home + 16, a pause and a turn, back
    name: 'walk', dur: 4.2, start: (e, tr) => { e.state = 'patrol'; e.facing = 1; tr.sub = 0; e.timer = 0; },
    tick(e, tr, K, dt) {
      if (e.timer > 0) { e.timer -= dt; return 0; }
      if (e.facing > 0 && e.x >= tr.home + 16) { e.facing = -1; e.timer = 0.45; return 0; }
      if (e.facing < 0 && e.x <= tr.home - 16) { e.facing = 1; e.timer = 0.45; tr.sub++; }
      if (tr.sub >= 1 && e.facing > 0 && e.x >= tr.home) tr.done = true;
      return e.facing * K.walk;
    },
  },
  notice: {                                                  // notice(): "!", the startled hop, then fight
    name: 'notice', dur: 0.5,
    start: (e) => { e.state = 'notice'; e.timer = ET.NOTICE; e.alertT = 0; if (e.kind !== 'brute') e.facing = 1; if (e.vy === 0) e.vy = -70; },
    tick(e, tr) {
      if (e.state === 'notice') {
        e.timer -= DT;
        if (e.timer <= 0) { e.state = 'fight'; e.farT = 0; e.act = GUN[e.kind] ? 'move' : 'chase'; e.actT = 0; e.cool = 0; }
      } else if (!e.air) tr.done = true;
      return 0;
    },
  },
  run: {                                                     // chase: back a little, then at Kit (faceKit turns at once)
    name: 'run', dur: 0.75, start: (e, tr) => { e.act = GUN[e.kind] ? 'move' : 'chase'; e.facing = -1; tr.sub = 0; },
    tick(e, tr, K) {
      if (tr.t >= 0.3 && e.facing < 0) e.facing = 1;
      if (GUN[e.kind] && (!e.aimDir || Math.sign(e.aimDir.x) !== e.facing)) e.aimDir = { x: e.facing, y: 0 };
      if (tr.t > 0.62) return 0;
      return e.facing * K.run;
    },
  },
  melee: {                                                   // fightMelee: wind-up → swing (lunge) → recover → chase
    name: 'melee', dur: 2.0, start: (e, tr) => { e.act = 'windup'; e.actT = ENEMY_KINDS[e.kind].windup; e.facing = 1; tr.sub = 0; },
    tick(e, tr, K, dt) {
      let tv = 0;
      if (e.act === 'guard') { e.actT -= dt; if (e.actT <= 0) { e.act = 'windup'; e.actT = K.windup; } }
      else if (e.act === 'windup') { e.actT -= dt; if (e.actT <= 0) { e.act = 'swing'; e.actT = K.swing; e.hitDone = false; } }
      else if (e.act === 'swing') { e.actT -= dt; tv = e.facing * K.lunge; if (e.actT <= 0) { e.act = 'recover'; e.actT = K.recover; } }
      else if (e.act === 'recover') { e.actT -= dt; if (e.actT <= 0) { e.act = 'chase'; tr.sub = 1; } }
      else if (tr.sub === 1 && !e.air && Math.abs(e.vx) < 1) tr.done = true;
      return tv;
    },
  },
  guard: {                                                   // parry thug: slashEnemies' parry, the guard beat, then he swings
    name: 'guard', dur: 2.2, start: (e, tr) => { e.act = 'guard'; e.actT = ENEMY_KINDS.parry.guard; e.parryT = 0.2; e.facing = 1; tr.sub = 0; },
    tick: (e, tr, K, dt) => SEG.melee.tick(e, tr, K, dt),
  },
  block: {                                                   // brute: a frontal slash bounces (parryT), then a thrown bottle staggers him
    name: 'block', dur: 1.6, start: (e, tr) => { e.parryT = 0.2; e.act = 'chase'; e.state = 'fight'; tr.sub = 0; },
    tick(e, tr, K, dt) {
      if (tr.t >= 0.45 && tr.sub === 0) { tr.sub = 1; e.staggerT = K.stagger; e.act = null; e.aim = null; e.facing = 1; }
      if (tr.sub === 1 && e.staggerT > 0) { e.staggerT -= dt; e.act = null; e.aim = null; if (e.staggerT <= 0) { e.state = 'fight'; e.act = 'chase'; e.farT = 0; tr.sub = 2; } }
      return 0;
    },
  },
  aim: {                                                     // fightGunman: aim (tracks, then locks), fire, recoil
    name: 'aim', dur: 1.6, start: (e, tr, K) => {
      const k = ENEMY_KINDS[e.kind];
      e.facing = 1; e.act = 'aim'; e.actT = k.aim; e.pump = 0; tr.sub = 0;
      aimAt(e, tr, 0);
    },
    tick(e, tr, K) {
      if (e.act === 'aim') {
        e.actT -= DT;
        e.pump = clamp(1 - e.actT / K.aim, 0, 1);
        if (e.actT > K.lock) aimAt(e, tr, tr.t);
        e.aim = e.kind === 'gunman' ? laser(e, tr) : null;
        if (e.actT <= 0) {                                   // fire(): the flash and the recoil (bullets are gameplay's)
          e.flashT = K.pellets ? 0.12 : 0.09; e.recoil = K.pellets ? 0.24 : 0.16;
          e.act = 'move'; e.cool = K.cool; e.aim = null; e.pump = 0;
        }
        return 0;
      }
      e.act = 'move'; e.aim = null;
      if (e.recoil <= 0 && tr.t > 0.9) tr.done = true;
      return 0;
    },
  },
  backpedal: {                                               // too close: back off, still facing Kit (lean −1)
    name: 'backpedal', dur: 0.7, start: (e) => { e.act = 'move'; e.facing = 1; },
    tick: (e, tr, K) => (tr.t < 0.5 ? -e.facing * K.walk * 1.8 : 0),
  },
  die: {                                                     // killEnemy (cut on odd loops), then the ragdoll until he rests
    name: 'die', dur: 4.0,
    start: (e, tr) => { killEnemy(e, -1, -0.35, null, { cut: tr.loop % 2 === 1 }); tr.deadT = 0; },
    tick(e, tr, K, dt) {
      ragdoll(e, tr, dt);
      if (e.rest && (!e.upper || e.upper.rest) && (!e.drop || e.drop.rest)) { tr.deadT += dt; if (tr.deadT > 1.6) tr.done = true; }
      return 0;
    },
  },
};
const LOOP = /** @type {Record<string, string[]>} */ ({
  thug: ['idle', 'walk', 'notice', 'run', 'melee', 'die'],
  gunman: ['idle', 'walk', 'notice', 'run', 'aim', 'backpedal', 'die'],
  brute: ['idle', 'walk', 'notice', 'run', 'block', 'melee', 'die'],
  shotgunner: ['idle', 'walk', 'notice', 'run', 'aim', 'backpedal', 'die'],
  parry: ['idle', 'walk', 'notice', 'run', 'melee', 'guard', 'die'],
});
/** the longest one loop can take per kind, ticks (two loops cover the KO and the cut) */
export const GANG_LOOP_TICKS = /** @type {Record<string, number>} */ ({});
for (const k of GANG_KINDS) GANG_LOOP_TICKS[k] = Math.ceil(LOOP[k].reduce((a, n) => a + SEG[n].dur, 0) * 60) + 2;

// the virtual Kit the guns aim at: ahead and a little above, bobbing (a jump), so the laser tracks
function aimAt(/** @type {any} */ e, /** @type {Track} */ tr, /** @type {number} */ t) {
  const sx = e.x + e.facing, sy = e.y - 21, tx = e.x + 80 * e.facing, ty = tr.y0 - 8 - 22 * Math.max(0, Math.sin(t * 4));
  const ax = tx - sx, ay = ty - sy, n = Math.hypot(ax, ay) || 1;
  let ux = ax / n, uy = ay / n;
  if (ux * e.facing < 0.34) { ux = e.facing * 0.34; uy = Math.sign(uy) * Math.sqrt(1 - 0.34 * 0.34); }
  e.aimDir = { x: ux, y: uy };
}
// raycast() on the strip: the floor or the walls, 420 px at most
function laser(/** @type {any} */ e, /** @type {Track} */ tr) {
  const L = e.kind === 'shotgunner' ? 18 : 15, d = e.aimDir, mx = e.x + e.facing + d.x * L, my = e.y - 21 + d.y * L;
  for (let t = 2; t < 420; t += 2) {
    const px = mx + d.x * t, py = my + d.y * t;
    if (py >= tr.y0 || px <= tr.x0 || px >= tr.x1) return { x: px, y: py, hit: true };
  }
  return { x: mx + d.x * 420, y: my + d.y * 420, hit: false };
}

const lyingAngle = (/** @type {number} */ r) => Math.PI / 2 + Math.round((r - Math.PI / 2) / Math.PI) * Math.PI;
/** updateRagdoll + updateUpper on a flat floor at tr.y0 with walls at tr.x0 / tr.x1 (bleed events are gameplay's) */
function ragdoll(/** @type {any} */ e, /** @type {Track} */ tr, /** @type {number} */ dt) {
  const y0 = tr.y0;
  e.koT += dt;
  const u = e.upper;
  if (u) {
    if (!u.rest) {
      u.vy = Math.min(u.vy + ET.KO_GRAVITY * dt, 380);
      const nx = u.x + u.vx * dt;
      if (nx + Math.sign(u.vx) * 4 <= tr.x0 || nx + Math.sign(u.vx) * 4 >= tr.x1) { u.vx *= -0.35; u.spin *= -0.6; } else u.x = nx;
      const ny = u.y + u.vy * dt;
      if (u.vy > 0 && ny + 4 >= y0) {
        u.y = y0 - 4;
        if (u.vy > 90) { u.vy *= -0.3; u.vx *= 0.55; u.spin *= 0.5; } else { u.vy = 0; u.vx = approach(u.vx, 0, 520 * dt); }
        const lie = lyingAngle(u.rot);
        u.rot = approach(u.rot, lie, 12 * dt);
        if (Math.abs(u.vx) < 5 && u.vy === 0 && Math.abs(u.rot - lie) < 0.02) { u.rest = true; u.rot = lie; }
      } else { u.y = ny; u.rot += u.spin * dt; }
    } else u.restT += dt;
    if (e.rest) e.restT += dt;
  }
  const d = e.drop;
  if (d && !d.rest) {
    d.vy = Math.min(d.vy + ET.KO_GRAVITY * dt, 360);
    const nx = d.x + d.vx * dt;
    if (nx <= tr.x0 || nx >= tr.x1) d.vx *= -0.4; else d.x = nx;
    const ny = d.y + d.vy * dt;
    if (d.vy > 0 && ny >= y0) {
      d.y = y0;
      if (d.vy > 80) { d.vy *= -0.3; d.vx *= 0.6; d.spin *= 0.5; } else { d.vy = 0; d.vx = approach(d.vx, 0, 500 * dt); }
      if (Math.abs(d.vx) < 5 && d.vy === 0) { d.rest = true; d.rot = Math.round(d.rot / Math.PI) * Math.PI; }
    } else d.y = ny;
    if (!d.rest) d.rot += d.spin * dt;
  }
  if (e.rest) return;
  e.vy = Math.min(e.vy + ET.KO_GRAVITY * dt, 360);
  const nx = e.x + e.vx * dt;
  if (nx - e.w / 2 <= tr.x0 || nx + e.w / 2 >= tr.x1) { e.vx *= -0.45; e.spin *= -0.6; } else e.x = nx;
  let grounded = false;
  const ny = e.y + e.vy * dt;
  if (e.vy > 0 && ny >= y0) {
    e.y = y0; grounded = true;
    if (e.vy > 90) { e.vy *= -0.32; e.spin *= 0.6; } else e.vy = 0;
  } else { e.y = ny; grounded = e.y >= y0 && e.vy >= 0; }
  const lie = lyingAngle(e.rot);
  if (grounded) {
    e.vx = approach(e.vx, 0, 380 * dt);
    e.rot = approach(e.rot, lie, 14 * dt);
    if (Math.abs(e.vx) < 4 && e.vy === 0 && Math.abs(e.rot - lie) < 0.01) { e.rest = true; e.vx = 0; e.rot = lie; }
  } else e.rot += e.spin * dt;
  e.anim += dt;
}

/**
 * Advance every enemy one 1/60 tick along its loop.
 * @param {any[]} gang @param {{ tick: number }} cur @param {number} _y0 floor (world px; each enemy keeps its own)
 * @returns {string[]} the segment each enemy is in
 */
export function stepGang(gang, cur, _y0) {
  cur.tick++;
  const names = [];
  for (const e of gang) {
    const tr = TRACK.get(e);
    if (!tr) { names.push(''); continue; }
    const K = ENEMY_KINDS[e.kind], loop = LOOP[e.kind];
    let seg = SEG[loop[tr.seg]];
    if (tr.done || tr.t >= seg.dur) {
      tr.seg++; tr.t = 0; tr.done = false;
      if (tr.seg >= loop.length) { tr.seg = 0; tr.loop++; resetEnemy(e, true); e.facing = 1; }
      seg = SEG[loop[tr.seg]];
      tr.prev = -1;
    }
    if (tr.prev !== tr.seg) { tr.prev = tr.seg; if (seg.start) seg.start(e, tr, K); }
    // updateEnemy's head: the clocks
    e.clock += DT;
    if (e.flashT > 0) e.flashT -= DT;
    if (e.recoil > 0) e.recoil -= DT;
    if (e.dead) { seg.tick(e, tr, K, DT); tr.t += DT; names.push(seg.name); continue; }
    if (e.parryT > 0) e.parryT -= DT;
    const tv = seg.tick(e, tr, K, DT);
    // updateEnemy's tail: accel, gravity, the floor, the walls, the run phase
    e.vx = approach(e.vx, tv, ET.ACCEL * DT);
    e.vy = Math.min(e.vy + ET.GRAVITY * DT, ET.MAX_FALL);
    const nx = e.x + e.vx * DT;
    if (nx - e.w / 2 <= tr.x0 || nx + e.w / 2 >= tr.x1) e.vx = 0; else e.x = nx;
    const ny = e.y + e.vy * DT;
    if (ny >= tr.y0) { e.y = tr.y0; e.vy = 0; } else e.y = ny;
    e.air = e.y < tr.y0 - 0.01;
    e.anim += Math.abs(e.vx) * DT * 0.16;
    tr.t += DT;
    names.push(seg.name);
  }
  return names;
}
