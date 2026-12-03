// The street gang Kit fights (combat redesign): thugs with cleavers, gunmen with pistols, brutes with steel pipes.
// One hit kills anyone. Enemies patrol, notice Kit ("!"), then fight: melee wind up with a bright telegraph and swing,
// gunmen aim a red laser and fire one slow bullet Kit can slash back. Knocked-out enemies ragdoll and lie dizzy
// (no blood: the hero is a kid). All updates take WORLD dt, so time slow slows them down.
import { approach, clamp, sign, rng, hash2, TILE } from '../engine/core.js';
import { moveX, moveY, onGround, lineOfSight, overlapsSolid, solidAtPx, tileAt, SOLID, ONEWAY, EMPTY } from './world.js';
import { hex, mix, shade } from '../engine/painter.js';

// ---------------------------------------------------------------------------------------------------------------
// Tuning
export const ENEMY_KINDS = {
  thug: { w: 8, h: 30, walk: 34, run: 130, windup: 0.24, swing: 0.1, recover: 0.24, reach: 20, swingReach: 23, lunge: 70, hop: 250 },
  gunman: { w: 8, h: 30, walk: 30, run: 95, aim: 0.42, lock: 0.12, cool: 0.85, near: 90, far: 190, bullet: 300, hop: 250 },
  brute: { w: 12, h: 38, walk: 24, run: 80, windup: 0.42, swing: 0.14, recover: 0.42, reach: 20, swingReach: 24, lunge: 40, hop: 230 },
};
export const ENEMY_TUNE = {
  SEE_FRONT: 230, SEE_BACK: 110, SEE_DY: 100, NOTICE: 0.12, LOSE_DIST: 320, LOSE_TIME: 3,
  GRAVITY: 830, MAX_FALL: 330, ACCEL: 700,
  KO_SPEED: 260, KO_UP: 120, KO_GRAVITY: 700, BULLET_LIFE: 3, THROW_LIFE: 4, THROW_GRAVITY: 300, DEFLECT_MULT: 1.6,
};
const ET = ENEMY_TUNE;
const LEGACY = { enforcer: 'brute', lookout: 'gunman' };

// ---------------------------------------------------------------------------------------------------------------
// Lifecycle
export function createEnemy(def) {
  const kind = LEGACY[def.kind] || (ENEMY_KINDS[def.kind] ? def.kind : 'thug');
  const K = ENEMY_KINDS[kind];
  const seed = Math.floor(hash2(Math.round(def.x), Math.round(def.y) + kind.length * 977) * 1e6);
  const e = {
    ...def, kind, x0: def.x, y0: def.y, w: K.w, h: K.h, seed, face0: def.face || 1,
    patrol: def.patrol || null, turnEvery: def.turnEvery || (2.6 + (seed % 100) / 60),
    dead: false, rest: false, rot: 0, spin: 0, koT: 0, drop: null,
  };
  resetEnemy(e, true);
  return e;
}

export function resetEnemy(e, force) {
  if (e.dead && !force) return;
  const K = ENEMY_KINDS[e.kind];
  Object.assign(e, {
    x: e.x0, y: e.y0, w: K.w, h: K.h, vx: 0, vy: 0, facing: e.face0, state: 'patrol', act: null, actT: 0, timer: 0,
    turnT: e.turnEvery, farT: 0, cool: 0, aim: null, aimDir: null, flashT: 0, recoil: 0, hitDone: false,
    anim: 0, clock: (e.seed % 1000) / 100, alertT: 0, dead: false, rest: false, rot: 0, spin: 0, koT: 0, drop: null,
  });
}

export const isAlive = (e) => !e.dead;

// ---------------------------------------------------------------------------------------------------------------
// Senses and footing
const eye = (e) => ({ x: e.x + e.facing * 2, y: e.y - e.h + 5 });

export function sees(e, p, room) {
  if (p.caught || e.dead) return false;
  const o = eye(e), dx = p.x - o.x, dy = (p.y - 7) - o.y;
  if (Math.abs(dy) > ET.SEE_DY) return false;
  const front = dx * e.facing >= 0, d = Math.hypot(dx, dy);
  if (d > (front ? ET.SEE_FRONT : ET.SEE_BACK)) return false;
  return lineOfSight(room, o.x, o.y, p.x, p.y - 9);
}

function hazardAt(room, x, y, pad = 0) {
  for (const h of room.hazards || []) if (x >= h.x - pad && x <= h.x + h.w + pad && y >= h.y - pad && y <= h.y + h.h + pad) return true;
  return false;
}
const floorAt = (room, x, y) => { const t = tileAt(room, Math.floor(x / TILE), Math.floor(y / TILE)); return t === SOLID || t === ONEWAY; };

// Is a step in direction d safe? Never into hazards; off a ledge only if allowed and there is real floor below.
function safeAhead(room, e, d, allowDrop) {
  const fx = e.x + d * (e.w / 2 + 3);
  if (hazardAt(room, fx, e.y - 2, 2)) return false;
  if (floorAt(room, fx, e.y + 2)) return true;
  if (!allowDrop) return false;
  // a drop: the whole landing patch (a body width past the edge) must be real floor with no hazards on it
  for (let y = e.y + 2; y < room.h - 1; y += 4) {
    for (let ox = -2; ox <= e.w + 6; ox += 2) if (hazardAt(room, fx + d * ox, y, 3)) return false;
    if (floorAt(room, fx, y)) return true;
  }
  return false;
}

function tryHop(room, e, K) {
  if (e.vy !== 0 || !onGround(room, e)) return;
  const fx = e.x + e.facing * 3;
  if (overlapsSolid(room, fx, e.y - 1, e.w, 8) && !overlapsSolid(room, fx, e.y - 17, e.w, e.h)) { e.vy = -K.hop; e.hopping = true; }
}

// Gun hand and muzzle (world). Shared by update (bullets, laser) and draw, so they line up.
function shoulder(e) { return { x: e.x + e.facing * 1, y: e.y - 21 }; }
export function muzzle(e) {
  const s = shoulder(e), d = e.aimDir || { x: e.facing, y: 0 };
  return { x: s.x + d.x * 15, y: s.y + d.y * 15 };
}
function raycast(room, x, y, dx, dy, max = 420) {
  for (let t = 2; t < max; t += 2) { const px = x + dx * t, py = y + dy * t; if (solidAtPx(room, px, py)) return { x: px, y: py, hit: true }; }
  return { x: x + dx * max, y: y + dy * max, hit: false };
}

// ---------------------------------------------------------------------------------------------------------------
// Update (dt = WORLD dt)
export function updateEnemy(e, p, room, dt, events, time, bullets) {
  e.clock += dt;
  if (e.flashT > 0) e.flashT -= dt;
  if (e.recoil > 0) e.recoil -= dt;
  if (e.dead) { updateRagdoll(e, room, dt, events); return; }
  const K = ENEMY_KINDS[e.kind];
  const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy);
  let targetVx = 0;

  if (e.state === 'patrol') {
    e.aim = null;
    if (!(p.graceT > 0) && sees(e, p, room)) notice(e, p, events); // a fresh arrival or respawn gets 2 s of peace
    else if (e.patrol) {
      const [a, b] = e.patrol;
      if (e.x < a - 3) e.facing = 1; else if (e.x > b + 3) e.facing = -1;
      if (e.timer > 0) e.timer -= dt;
      else {
        const atEnd = (e.facing > 0 && e.x >= b) || (e.facing < 0 && e.x <= a);
        if (atEnd || !safeAhead(room, e, e.facing, false)) { e.facing = -e.facing; e.timer = 1.1 + (e.seed % 7) / 10; }
        else targetVx = e.facing * K.walk;
      }
    } else {
      e.turnT -= dt;
      if (e.turnT <= 0) { e.facing = -e.facing; e.turnT = e.turnEvery; }
    }
  } else if (e.state === 'notice') {
    e.timer -= dt;
    if (!p.caught) e.facing = sign(dx) || e.facing;
    if (e.timer <= 0) {
      e.state = 'fight'; e.farT = 0;
      e.act = e.kind === 'gunman' ? 'move' : 'chase'; e.actT = 0; e.cool = 0.15;
    }
  } else if (e.state === 'fight') {
    if (dist > ET.LOSE_DIST) e.farT += dt; else e.farT = 0;
    if (e.farT > ET.LOSE_TIME) { e.state = 'patrol'; e.act = null; e.aim = null; e.timer = 0.6; e.farT = 0; }
    else if (p.caught) { e.aim = null; if (e.act !== 'recover') e.act = e.kind === 'gunman' ? 'move' : 'chase'; }
    else if (e.kind === 'gunman') targetVx = fightGunman(e, p, room, dt, events, bullets, K, dx, dy, dist);
    else targetVx = fightMelee(e, p, room, dt, events, K, dx, dy);
  }

  const ground = onGround(room, e);
  e.vx = approach(e.vx, targetVx, ET.ACCEL * dt);
  e.vy = Math.min(e.vy + ET.GRAVITY * dt, ET.MAX_FALL);
  if (moveX(room, e, e.vx * dt)) {
    if (e.state === 'patrol' && e.patrol) { e.facing = -e.facing; e.timer = 0.8; }
    e.vx = 0;
  }
  if (moveY(room, e, e.vy * dt)) e.vy = 0;
  if (ground && e.vy >= 0) e.hopping = false;
  e.air = !ground;
  e.anim += Math.abs(e.vx) * dt * 0.16;
}

function notice(e, p, events) {
  e.state = 'notice'; e.timer = ET.NOTICE; e.alertT = 0;
  e.facing = sign(p.x - e.x) || e.facing;
  if (e.vy === 0) e.vy = -70; // a little startled hop
  events.push({ type: 'alert', e });
}

// Wake an idle enemy (gunshot, a friend going down, a thrown bottle shattering nearby).
export function hearNoise(e, x, y, radius) {
  if (e.dead || e.state !== 'patrol' || Math.hypot(e.x - x, e.y - y) > radius) return false;
  e.state = 'notice'; e.timer = ET.NOTICE + 0.1; e.facing = sign(x - e.x) || e.facing;
  return true;
}
// Optional helper: when one enemy calls 'alert', patrolling friends nearby who can see him join in.
export function alertNearby(enemies, src, room, events, radius = 220) {
  for (const o of enemies) {
    if (o === src || o.dead || o.state !== 'patrol') continue;
    if (Math.hypot(o.x - src.x, o.y - src.y) > radius) continue;
    if (!lineOfSight(room, o.x, o.y - o.h + 5, src.x, src.y - src.h + 5)) continue;
    o.state = 'notice'; o.timer = ET.NOTICE + 0.15; o.facing = sign(src.x - o.x) || o.facing;
    if (events) events.push({ type: 'alert', e: o });
  }
}

function fightMelee(e, p, room, dt, events, K, dx, dy) {
  let tv = 0;
  if (e.act === 'windup') {
    e.actT -= dt;
    if (Math.abs(dx) > 2) e.facing = sign(dx); // Katana Zero rule: they turn instantly, even mid wind-up
    if (e.actT <= 0) { e.act = 'swing'; e.actT = K.swing; e.hitDone = false; events.push({ type: 'swing', e }); }
  } else if (e.act === 'swing') {
    e.actT -= dt;
    if (safeAhead(room, e, e.facing, false)) tv = e.facing * K.lunge;
    if (!e.hitDone && !p.caught && !(p.invuln > 0)) {
      const a = e.x - e.facing * 4, b = e.x + e.facing * K.swingReach;
      const x0 = Math.min(a, b), x1 = Math.max(a, b), y0 = e.y - e.h - 6, y1 = e.y + 2;
      if (p.x + 3 > x0 && p.x - 3 < x1 && p.y > y0 && p.y - 14 < y1) { e.hitDone = true; events.push({ type: 'killPlayer', by: e }); }
    }
    if (e.actT <= 0) { e.act = 'recover'; e.actT = K.recover; }
  } else if (e.act === 'recover') {
    e.actT -= dt;
    if (Math.abs(dx) > 2) e.facing = sign(dx);
    if (e.actT <= 0) e.act = 'chase';
  } else {
    e.act = 'chase';
    if (Math.abs(dx) > 2) e.facing = sign(dx);
    const ground = onGround(room, e);
    if (Math.abs(dx) <= K.reach && Math.abs(dy) < 26 && ground) {
      e.act = 'windup'; e.actT = K.windup; events.push({ type: 'windup', e });
    } else if (Math.abs(dx) > K.reach - 6) {
      tryHop(room, e, K);
      if (ground ? safeAhead(room, e, e.facing, dy > 12) : e.hopping) tv = e.facing * K.run;
    }
  }
  return tv;
}

function fightGunman(e, p, room, dt, events, bullets, K, dx, dy, dist) {
  let tv = 0;
  const s = shoulder(e), tx = p.x, ty = p.y - 8;
  const los = lineOfSight(room, s.x, s.y, tx, ty);
  e.cool -= dt;
  if (e.act === 'aim') {
    e.actT -= dt;
    if (e.actT > K.lock) { // tracking; the last K.lock seconds the laser freezes so Kit can step out of it
      if (!los) { e.act = 'move'; e.aim = null; e.cool = 0.3; return 0; }
      e.facing = sign(dx) || e.facing;
      const ax = tx - s.x, ay = ty - s.y, n = Math.hypot(ax, ay) || 1;
      let ux = ax / n, uy = ay / n;
      // a pistol can't aim behind or straight down: keep the aim in the front half, at most ~70 degrees off level
      if (ux * e.facing < 0.34) { ux = e.facing * 0.34; uy = sign(uy) * Math.sqrt(1 - 0.34 * 0.34); }
      e.aimDir = { x: ux, y: uy };
    }
    const m = muzzle(e);
    e.aim = raycast(room, m.x, m.y, e.aimDir.x, e.aimDir.y);
    if (e.actT <= 0) {
      if (bullets) bullets.push({ x: m.x, y: m.y, vx: e.aimDir.x * K.bullet, vy: e.aimDir.y * K.bullet, owner: 'enemy', t: 0, kind: 'bullet', px: m.x, py: m.y });
      events.push({ type: 'shoot', x: m.x, y: m.y, e });
      e.act = 'move'; e.cool = K.cool; e.flashT = 0.09; e.recoil = 0.16; e.aim = null;
    }
    return 0;
  }
  e.act = 'move';
  e.aim = null;
  if (Math.abs(dx) > 2) e.facing = sign(dx);
  if (!e.aimDir || sign(e.aimDir.x) !== e.facing) e.aimDir = { x: e.facing, y: 0 };
  const ground = onGround(room, e);
  const adx = Math.abs(dx);
  if (adx < K.near && los) { // back off, still facing Kit
    if (safeAhead(room, e, -e.facing, false)) tv = -e.facing * K.walk * 1.8;
  } else if (adx > K.far || !los) {
    tryHop(room, e, K);
    if (ground ? safeAhead(room, e, e.facing, dy > 12) : e.hopping) tv = e.facing * K.run;
  }
  if (e.cool <= 0 && los && dist < 260 && ground && !e.offscreen) { // never fires from off screen
    e.act = 'aim'; e.actT = K.aim;
    const ax = tx - s.x, ay = ty - s.y, n = Math.hypot(ax, ay) || 1;
    e.aimDir = { x: ax / n, y: ay / n };
    events.push({ type: 'aim', e });
    tv = 0;
  }
  return tv;
}

// ---------------------------------------------------------------------------------------------------------------
// Knockout
export function killEnemy(e, dx, dy, events) {
  if (e.dead) return false;
  const n = Math.hypot(dx, dy) || 1, nx = n ? dx / n : 0, ny = n ? dy / n : 0;
  const cx = e.x, cy = e.y - e.h / 2;
  e.dead = true; e.state = 'dead'; e.act = null; e.aim = null; e.rest = false; e.koT = 0;
  e.vx = nx * ET.KO_SPEED; e.vy = ny * ET.KO_SPEED - ET.KO_UP;
  e.spin = (sign(nx) || (e.seed & 1 ? 1 : -1)) * (11 + (e.seed % 5));
  e.rot = 0;
  e.facing = -(sign(nx) || e.facing); // knocked back: falls away from the hit, facing it
  e.h = 10; // ragdoll body: short box at the feet, so the tumble never sticks in ceilings
  e.drop = { x: cx + e.facing * 4, y: cy - 4, vx: nx * 120 + (e.seed % 40) - 20, vy: -170, rot: 0, spin: 16 * (sign(nx) || 1), rest: false };
  if (events) events.push({ type: 'enemyDown', e, x: cx, y: cy, dx: nx, dy: ny });
  return true;
}

function updateRagdoll(e, room, dt, events) {
  e.koT += dt;
  const d = e.drop;
  if (d && !d.rest) {
    d.vy = Math.min(d.vy + ET.KO_GRAVITY * dt, 360);
    const nx = d.x + d.vx * dt;
    if (solidAtPx(room, nx, d.y - 1)) d.vx *= -0.4; else d.x = nx;
    const ny = d.y + d.vy * dt;
    if (d.vy > 0 && floorAt(room, d.x, ny)) {
      d.y = Math.floor(ny / TILE) * TILE;
      if (d.vy > 80) { d.vy *= -0.3; d.vx *= 0.6; d.spin *= 0.5; } else { d.vy = 0; d.vx = approach(d.vx, 0, 500 * dt); }
      if (Math.abs(d.vx) < 5 && d.vy === 0) { d.rest = true; d.rot = Math.round(d.rot / Math.PI) * Math.PI; }
    } else if (d.vy < 0 && solidAtPx(room, d.x, ny)) d.vy = 0;
    else d.y = ny;
    if (!d.rest) d.rot += d.spin * dt;
    if (d.y > room.h + 40) d.rest = true;
  }
  if (e.rest) return;
  e.vy = Math.min(e.vy + ET.KO_GRAVITY * dt, 360);
  if (moveX(room, e, e.vx * dt)) { e.vx *= -0.45; e.spin *= -0.6; if (events && Math.abs(e.vx) > 40) events.push({ type: 'thud', x: e.x, y: e.y - 5, e }); }
  let grounded = false;
  if (moveY(room, e, e.vy * dt)) {
    if (e.vy > 0) {
      grounded = true;
      if (e.vy > 90) { e.vy *= -0.32; e.spin *= 0.6; if (events) events.push({ type: 'thud', x: e.x, y: e.y, e }); } else e.vy = 0;
    } else e.vy = 0;
  } else grounded = onGround(room, e) && e.vy >= 0;
  const lie = lyingAngle(e.rot);
  if (grounded) {
    e.vx = approach(e.vx, 0, 380 * dt);
    e.rot = approach(e.rot, lie, 14 * dt);
    if (Math.abs(e.vx) < 4 && e.vy === 0 && Math.abs(e.rot - lie) < 0.01) { e.rest = true; e.vx = 0; e.rot = lie; }
  } else e.rot += e.spin * dt;
  e.anim += dt;
  if (e.y > room.h + 60) e.rest = true;
}
function lyingAngle(r) {
  const k = Math.round((r - Math.PI / 2) / Math.PI);
  return Math.PI / 2 + k * Math.PI;
}

// ---------------------------------------------------------------------------------------------------------------
// Bullets and thrown items. Bullet: {x,y,vx,vy,owner:'enemy'|'player',t, kind?:'bullet'|'throw', item?}
const ITEM_GRAVITY = { bottle: true, brick: true, knife: false };

function bodyHit(e, x, y, r) {
  return x + r > e.x - e.w / 2 && x - r < e.x + e.w / 2 && y + r > e.y - e.h && y - r < e.y;
}

export function updateBullets(bullets, enemies, room, p, dt, events) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.t = (b.t || 0) + dt;
    const thrown = b.kind === 'throw';
    if (thrown && ITEM_GRAVITY[b.item] !== false) b.vy += ET.THROW_GRAVITY * dt;
    if (thrown) b.rot = (b.rot || 0) + (b.spin ?? (b.item === 'knife' ? 22 : 14) * (sign(b.vx) || 1)) * dt;
    b.px = b.x; b.py = b.y;
    const speed = Math.hypot(b.vx, b.vy), steps = Math.max(1, Math.ceil(speed * dt / 2.5));
    const sx = b.vx * dt / steps, sy = b.vy * dt / steps;
    let gone = false;
    for (let k = 0; k < steps && !gone; k++) {
      b.x += sx; b.y += sy;
      if (solidAtPx(room, b.x, b.y)) {
        events.push(thrown ? { type: 'spark', x: b.x - sx, y: b.y - sy, item: b.item } : { type: 'spark', x: b.x - sx, y: b.y - sy });
        gone = true; break;
      }
      if (b.owner === 'enemy') {
        if (!p.caught && !(p.invuln > 0) && b.x + 1 > p.x - 3 && b.x - 1 < p.x + 3 && b.y + 1 > p.y - 14 && b.y - 1 < p.y) {
          events.push({ type: 'killPlayer', by: 'bullet' }); gone = true;
        }
      } else {
        const r = thrown ? 3 : 2;
        for (const e of enemies) {
          if (e.dead || !bodyHit(e, b.x, b.y, r)) continue;
          killEnemy(e, b.vx, b.vy, events);
          if (thrown) events.push({ type: 'spark', x: b.x, y: b.y, item: b.item });
          gone = true; break;
        }
      }
    }
    const life = thrown ? ET.THROW_LIFE : ET.BULLET_LIFE;
    if (!gone && (b.t > life || b.x < -24 || b.x > room.w + 24 || b.y < -80 || b.y > room.h + 24)) gone = true;
    if (gone) bullets.splice(i, 1);
  }
}

// hitFn(x, y, r) -> true if the point is inside Kit's slash. Returns how many bullets were sent back.
export function deflectBullets(bullets, hitFn, dx, dy, events) {
  const n = Math.hypot(dx, dy) || 1, nx = dx / n, ny = dy / n;
  let count = 0;
  for (const b of bullets) {
    if (b.owner !== 'enemy' || b.kind === 'throw') continue;
    if (!hitFn(b.x, b.y, 2)) continue;
    const sp = Math.hypot(b.vx, b.vy) * ET.DEFLECT_MULT;
    b.vx = nx * sp; b.vy = ny * sp; b.owner = 'player'; b.t = 0; b.deflected = true;
    events.push({ type: 'deflect', x: b.x, y: b.y });
    count++;
  }
  return count;
}

export function enemyHitBy(e, hitFn) {
  if (e.dead) return false;
  const hw = e.w / 2;
  for (const k of [0.12, 0.38, 0.62, 0.88]) {
    const y = e.y - e.h * k;
    if (hitFn(e.x, y, 3) || hitFn(e.x - hw, y, 1) || hitFn(e.x + hw, y, 1)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// Population: extra enemies and throwable items on open floors, deterministic per seed.
function seedNum(seed) {
  if (typeof seed === 'number') return (seed >>> 0) || 1;
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0) || 1;
}
function isHazTile(room, tx, ty) {
  if (room.rows && room.rows[ty] && room.rows[ty][tx] === '^') return true;
  const x = tx * TILE + TILE / 2, y = ty * TILE + TILE / 2;
  return hazardAt(room, x, y, 1);
}
// Runs of solid floor tiles with `clear` empty tiles above each, at least minW tiles wide.
export function floorRuns(room, clear = 5, minW = 6) {
  const runs = [];
  for (let ty = clear; ty < room.th; ty++) {
    let start = -1;
    for (let tx = 0; tx <= room.tw; tx++) {
      let ok = tx < room.tw && room.tiles[ty * room.tw + tx] === SOLID && !(room.rows && room.rows[ty] && room.rows[ty][tx] === 'D');
      for (let k = 1; ok && k <= clear; k++) if (room.tiles[(ty - k) * room.tw + tx] !== EMPTY || isHazTile(room, tx, ty - k)) ok = false;
      if (ok && start < 0) start = tx;
      if (!ok && start >= 0) {
        if (tx - start >= minW) runs.push({ tx0: start, tx1: tx - 1, y: ty * TILE, x0: start * TILE, x1: tx * TILE, w: (tx - start) * TILE });
        start = -1;
      }
    }
  }
  return runs;
}
function rectDist(x, y, x0, y0, x1, y1) {
  const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1);
  return Math.hypot(dx, dy);
}
function nearKeyPoint(room, x, y, r) {
  const pts = [room.start, ...Object.values(room.entries || {}), ...(room.checkpoints || [])].filter(Boolean);
  for (const q of pts) if (Math.hypot(q.x - x, (q.y - 8) - y) < r) return true;
  for (const ex of room.exits || []) if (rectDist(x, y, ex.x0, ex.y0, ex.x1, ex.y1) < r) return true;
  // hazards count only when they are in the open from here (spikes sealed under a solid floor don't matter)
  for (const h of room.hazards || []) if (rectDist(x, y, h.x, h.y, h.x + h.w, h.y + h.h) < r && lineOfSight(room, x, y, h.x + h.w / 2, h.y + 1)) return true;
  return false;
}

export function populate(room, seed) {
  const r = rng(seedNum(seed));
  const runs = floorRuns(room, 5, 6);
  const taken = (room.enemies || []).map((e) => ({ x: e.x, y: e.y }));
  // candidate spots every 6 px on qualifying floor, minus the safe zones (start, entries, checkpoints, exits, hazards)
  const cands = [];
  runs.forEach((run, ri) => {
    for (let x = run.x0 + 10; x <= run.x1 - 10; x += 6) if (!nearKeyPoint(room, x, run.y - 15, 140)) cands.push({ x, ri, k: r() });
  });
  const want = Math.min(12, Math.round(cands.length * 6 / 150));
  cands.sort((a, b) => a.k - b.k);
  const out = [];
  for (const c of cands) {
    if (out.length >= want) break;
    const run = runs[c.ri], y = run.y;
    if (taken.some((t) => Math.hypot(t.x - c.x, t.y - y) < 110)) continue;
    const roll = r();
    const kind = roll < 0.5 ? 'thug' : roll < 0.85 ? 'gunman' : 'brute';
    const a = Math.max(run.x0 + 10, c.x - 40 - r() * 30), b = Math.min(run.x1 - 10, c.x + 40 + r() * 30);
    out.push({ kind, x: c.x, y, patrol: b - a > 24 ? [a, b] : null, face: r() < 0.5 ? -1 : 1, extra: true });
    taken.push({ x: c.x, y });
  }
  return out;
}

export const ITEM_KINDS = ['bottle', 'knife', 'brick'];
export function populateItems(room, seed) {
  const r = rng(seedNum(seed) ^ 0x5bd1e995);
  const runs = floorRuns(room, 3, 3);
  const total = runs.reduce((s, run) => s + run.w, 0);
  const want = Math.min(6, Math.round(total / 300));
  const cands = [];
  for (const run of runs) for (let x = run.x0 + 6; x <= run.x1 - 6; x += 5) cands.push({ x, y: run.y, k: r() });
  cands.sort((a, b) => a.k - b.k);
  const out = [];
  for (const c of cands) {
    if (out.length >= want) break;
    if (hazardAt(room, c.x, c.y - 3, 14)) continue;
    if (room.start && Math.hypot(room.start.x - c.x, room.start.y - c.y) < 24) continue;
    if (out.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < 90)) continue;
    const roll = r();
    out.push({ kind: roll < 0.45 ? 'bottle' : roll < 0.7 ? 'knife' : 'brick', x: c.x, y: c.y });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Lights (world space). Keep it to one small rim light per live enemy plus brief action lights.
export function enemyLights(e, time) {
  const out = [];
  if (e.dead) return out;
  const big = e.kind === 'brute';
  out.push({ x: e.x - e.facing * 3, y: e.y - e.h * 0.6, radius: big ? 30 : 24, r: 0.55, g: 0.5, b: 0.95, haze: 0.35, shadow: false, flash: true });
  if (e.act === 'windup') {
    const K = ENEMY_KINDS[e.kind], k = 1 - e.actT / K.windup;
    const g = 0.6 + 1.6 * k;
    out.push({ x: e.x - e.facing * 3, y: e.y - e.h - 4, radius: 22 + 14 * k, r: 2.0 * g, g: 0.55 * g, b: 0.6 * g, haze: 0.8, shadow: false, flash: true });
  }
  if (e.aim) {
    const m = muzzle(e);
    out.push({ x: m.x, y: m.y, radius: 18, r: 2.0, g: 0.1, b: 0.18, haze: 0.9, shadow: false, flash: true });
    out.push({ x: e.aim.x, y: e.aim.y, radius: 16, r: 2.2, g: 0.12, b: 0.2, haze: 0.6, shadow: false, flash: true });
  }
  if (e.flashT > 0) {
    const m = muzzle(e);
    out.push({ x: m.x + (e.aimDir ? e.aimDir.x * 4 : 0), y: m.y, radius: 90, r: 2.8, g: 2.0, b: 1.0, haze: 1.5, shadow: false, flash: true });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Art. Each enemy is posed on a small rig (hips, shoulders, two-bone arms and legs) and painted into a local sprite
// buffer, outlined with a neon rim, then flipped and rotated onto the layer. Original designs: a street gang in a
// rainy neon city. Thug: hood up, red bandana, track pants, cleaver. Gunman: black suit, red tie, shades, pistol.
// Brute: bald with a topknot, jade vest and tattoos, gold chain, taped steel pipe.
const BW = 80, BH = 80, OX = 40, OY = 64;
const bufC = new Array(BW * BH).fill(null), bufE = new Uint8Array(BW * BH), bufA = new Uint8Array(BW * BH);
let touched = [];
function put(x, y, c, em = 0, a = 255) {
  x = Math.round(x); y = Math.round(y);
  const bx = x + OX, by = y + OY;
  if (bx < 0 || by < 0 || bx >= BW || by >= BH) return;
  const i = by * BW + bx;
  if (!bufC[i]) touched.push(i);
  bufC[i] = c; bufE[i] = em; bufA[i] = a;
}
const has = (x, y) => { const bx = x + OX, by = y + OY; return bx >= 0 && by >= 0 && bx < BW && by < BH && bufC[by * BW + bx] && bufA[by * BW + bx] > 200; };

const PAL = {
  ink: hex('#08070c'), rim: hex('#7a3a8c'), rimTop: hex('#4c66a8'), tele: [255, 70, 70], teleHot: [255, 236, 236],
  skins: ['#c98d66', '#a9714f', '#87573c', '#dba67f'].map(hex),
  hoodies: [['#5c1d2b', '#3b1019', '#80303f'], ['#1d3a3b', '#112425', '#2f5a5a'], ['#2f2a3d', '#1c1826', '#46405a']].map((a) => a.map(hex)),
  bandanas: [['#b81f30', '#e8606c'], ['#1a1a20', '#d8d8d8'], ['#c8701e', '#f0b050']].map((a) => a.map(hex)),
  pants: hex('#24242c'), pantsS: hex('#17171d'), stripe: hex('#c02a3c'),
  sneaker: hex('#d4d2cc'), sneakerS: hex('#7c7a84'), sole: hex('#f4f2ea'), lace: hex('#c02a3c'),
  steel: hex('#a0a7b6'), steelS: hex('#5c6170'), edge: hex('#e8eef8'), handle: hex('#4c2c1c'), handleL: hex('#7a4a30'),
  suit: hex('#18171e'), suitS: hex('#0c0b10'), suitL: hex('#2e2d3a'), shirt: hex('#dedad0'), tie: hex('#b8182c'), tieL: hex('#e0384a'),
  glass: hex('#040406'), glint: [150, 240, 255], hair: hex('#0d0c11'), hairL: hex('#3a3852'), shoe: hex('#0b0a0e'), shoeL: hex('#56566a'),
  gold: hex('#e0b04c'), goldS: hex('#9a7428'),
  gun: hex('#2a2c34'), gunL: hex('#5c606e'), gunH: hex('#aab0c0'),
  vests: [['#1f4a3a', '#123026', '#3a7460'], ['#4a1a26', '#2e0f17', '#6e2a3a'], ['#22304a', '#141d30', '#3a4c70']].map((a) => a.map(hex)),
  tank: hex('#c0b9a8'), tankS: hex('#8e887a'), tattoo: hex('#2a8a5c'), trousers: hex('#2a2329'), trousersS: hex('#1a1519'),
  boot: hex('#17131b'), bootL: hex('#3e3746'), wrap: hex('#c02a30'),
  pipe: hex('#7e8698'), pipeS: hex('#4a5060'), pipeL: hex('#cdd5e4'), rust: hex('#8a5030'),
  star: [255, 228, 90], star2: [140, 240, 255], bang: [255, 60, 60],
};

// Stamp an ASCII sprite. ox, oy: local position of the stamp's top-left.
function stamp(rows, ox, oy, map) {
  for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) {
    const ch = rows[j][i];
    if (ch === '.') continue;
    const m = map[ch];
    if (!m) continue;
    if (Array.isArray(m[0])) put(ox + i, oy + j, m[0], m[1] || 0); else put(ox + i, oy + j, m);
  }
}

// Thick segment.
function seg(x0, y0, x1, y1, w, c, em = 0) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  const o = Math.floor((w - 1) / 2);
  for (let k = 0; k <= n; k++) {
    const t = k / n, x = Math.round(x0 + (x1 - x0) * t) - o, y = Math.round(y0 + (y1 - y0) * t) - o;
    for (let i = 0; i < w; i++) for (let j = 0; j < w; j++) put(x + i, y + j, c, em);
  }
}
// Two-bone IK: joint between a and b with bone lengths l1, l2; pick the solution whose x*prefer is larger.
function ik(ax, ay, bx, by, l1, l2, prefer) {
  let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 0.001;
  const max = l1 + l2 - 0.01;
  if (d > max) { bx = ax + dx / d * max; by = ay + dy / d * max; dx = bx - ax; dy = by - ay; d = max; }
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const mx = ax + dx * a / d, my = ay + dy * a / d, px = -dy / d, py = dx / d;
  const j1 = [mx + px * h, my + py * h], j2 = [mx - px * h, my - py * h];
  const pick = (j1[0] - j2[0]) * prefer >= 0 ? j1 : j2;
  return { jx: pick[0], jy: pick[1], ex: bx, ey: by };
}

// Rig sizes per kind (local coords: x forward, y up negative, feet at 0).
const RIG = {
  thug: { hip: -12, sh: -22, thigh: 6.5, shin: 6.5, up: 5, fore: 5, limb: 2, top: 3.4, bot: 3, belly: 0, half: 4 },
  gunman: { hip: -13, sh: -22, thigh: 7, shin: 6.5, up: 5, fore: 5, limb: 2, top: 3.4, bot: 2.8, belly: 0, half: 4 },
  brute: { hip: -15, sh: -29, thigh: 8, shin: 7.5, up: 7, fore: 7, limb: 3, top: 6.4, bot: 5.4, belly: 1.6, half: 7 },
};

// Compute the pose: hip, shoulder, feet, hands, weapon angle, telegraph glow and smear.
function computePose(e) {
  const K = ENEMY_KINDS[e.kind], R = RIG[e.kind];
  const pose = { lean: 0, bob: 0, footF: [2, 0], footB: [-2, 0], handF: null, handB: null, wAng: Math.PI * 0.42, glow: 0, smear: null, gunAng: null, ko: false, bang: 0 };
  const speed = Math.abs(e.vx);
  const run = speed > K.walk + 8;
  const ph = e.anim;
  const shX = () => pose.lean;
  if (e.dead) {
    pose.ko = true;
    const w = Math.sin(e.koT * 9 + e.seed) * (e.rest ? 0 : 1.2);
    pose.footF = [4 + w, -3]; pose.footB = [-3 - w, -1];
    pose.handF = [4 + w, R.sh - 6]; pose.handB = [-4 - w, R.sh - 5];
    pose.wAng = null;
    return pose;
  }
  // legs
  if (e.air) {
    pose.footF = [3, -4]; pose.footB = [-2, -2]; pose.lean = 1;
  } else if (speed > 4) {
    const stride = run ? (e.kind === 'brute' ? 4 : 5) : 3, lift = run ? 3 : 2;
    pose.footF = [Math.sin(ph) * stride, -Math.max(0, Math.cos(ph)) * lift];
    pose.footB = [Math.sin(ph + Math.PI) * stride, -Math.max(0, Math.cos(ph + Math.PI)) * lift];
    pose.bob = -Math.round(Math.abs(Math.sin(ph)));
    pose.lean = run ? 2 : 0;
    if (e.state === 'fight' && e.kind === 'gunman' && sign(e.vx) !== e.facing) pose.lean = -1; // backpedal
  } else {
    pose.bob = Math.sin(e.clock * 2.4 + e.seed) > 0.55 ? 1 : 0; // breathing
    pose.footF = [2.5, 0]; pose.footB = [-2.5, 0];
  }
  // arms: default swing
  const sw = speed > 4 && !e.air ? Math.sin(ph) * (run ? 4 : 2) : 0;
  pose.handF = [1 - sw + (run ? 2 : 0), R.sh + R.up + R.fore - 2 - (run ? 3 : 0)];
  pose.handB = [-1 + sw, R.sh + R.up + R.fore - 2 - (run ? 3 : 0)];
  pose.wAng = e.kind === 'gunman' ? Math.PI * 0.45 : e.kind === 'brute' ? Math.PI * 0.4 : Math.PI * 0.3;
  if (run && e.kind !== 'gunman') { pose.wAng = -Math.PI * 0.15; pose.handF = [4, R.sh + 6]; }
  if (e.state === 'notice') {
    pose.lean = -1; pose.handF = [3, R.sh + 2]; pose.handB = [-3, R.sh + 3]; pose.wAng = -Math.PI * 0.3;
    pose.bang = 1;
  }
  if (e.state === 'fight' && e.act === 'move' && e.kind === 'gunman') {
    // gun held ready at chest height
    pose.handF = [5, R.sh + 6]; pose.wAng = Math.PI * 0.12;
  }
  if (e.act === 'windup') {
    const k = clamp(1 - e.actT / K.windup, 0, 1), ease = 1 - (1 - k) * (1 - k);
    const up = e.kind === 'brute' ? -Math.PI * 0.95 : -Math.PI * 0.9;
    pose.lean = -1 - Math.round(ease * (e.kind === 'brute' ? 2 : 1));
    pose.footF = [4, 0]; pose.footB = [-4, 0];
    pose.handF = [-1 - ease * 2, R.sh - 2 - ease * (e.kind === 'brute' ? 6 : 4)];
    pose.handB = e.kind === 'brute' ? [-2 - ease * 2, R.sh - 1 - ease * 5] : [3, R.sh + 5];
    pose.wAng = Math.PI * 0.2 + (up - Math.PI * 0.2) * ease;
    // telegraph: steady glow, then a hard blink in the last part
    pose.glow = k < 0.45 ? 0.35 + k : (Math.floor(e.clock * 30) % 2 ? 1 : 0.7);
  } else if (e.act === 'swing') {
    const k = clamp(1 - e.actT / K.swing, 0, 1);
    const a0 = e.kind === 'brute' ? -Math.PI * 0.95 : -Math.PI * 0.9, a1 = e.kind === 'brute' ? Math.PI * 0.32 : Math.PI * 0.38;
    pose.lean = 2 + (e.kind === 'brute' ? 1 : 0);
    pose.footF = [6, 0]; pose.footB = [-4, 0];
    pose.handF = [2 + k * 5, R.sh + k * 9];
    pose.handB = e.kind === 'brute' ? [1 + k * 4, R.sh + 1 + k * 8] : [-4, R.sh + 6];
    pose.wAng = a0 + (a1 - a0) * Math.min(1, k * 1.25);
    pose.smear = { a0, a1: pose.wAng };
    pose.glow = 0.5;
  } else if (e.act === 'recover') {
    pose.lean = 1; pose.footF = [5, 0]; pose.footB = [-4, 0];
    pose.handF = [7, R.sh + 9]; pose.handB = e.kind === 'brute' ? [5, R.sh + 9] : [-3, R.sh + 6];
    pose.wAng = Math.PI * 0.38;
  }
  if (e.kind === 'gunman' && (e.act === 'aim' || e.recoil > 0)) {
    const d = e.aimDir || { x: e.facing, y: 0 };
    let a = Math.atan2(d.y, d.x * e.facing);
    if (e.recoil > 0) a -= 0.5 * (e.recoil / 0.16);
    pose.gunAng = a;
    const L = 9.5;
    pose.handF = [1 + Math.cos(a) * L, R.sh + 1 + Math.sin(a) * L];
    pose.handB = [1 + Math.cos(a) * (L - 2), R.sh + 2 + Math.sin(a) * (L - 2)]; // two-handed grip while aiming
    pose.wAng = a;
    pose.lean = -1;
    pose.footF = [4, 0]; pose.footB = [-4, 0];
  }
  return pose;
}

// --- weapons (drawn with a put function so the same art works in the rig and as a dropped item) ---
function drawCleaver(P, hx, hy, ang, glow) {
  const c = Math.cos(ang), s = Math.sin(ang), nx = -s, ny = c;
  for (let t = -1; t <= 3; t += 0.5) P(hx + c * t, hy + s * t, t > 1.5 ? PAL.handleL : PAL.handle);
  const hot = glow > 0.8;
  for (let t = 3; t <= 10; t += 0.5) for (let k = -1; k <= 3.2; k += 0.5) {
    let col = k < -0.5 ? PAL.steelS : k > 2.4 ? PAL.edge : (t > 4 && t < 6 && k < 1 ? PAL.edge : PAL.steel);
    if (t >= 7.5 && t <= 8.5 && k >= 0 && k <= 1) col = PAL.ink; // the cleaver's hanging hole
    let em = 0;
    if (glow > 0) {
      const edge = k > 2.4;
      col = mix(col, hot ? PAL.teleHot : PAL.tele, edge ? Math.min(1, glow + 0.2) : glow * 0.55);
      em = edge ? Math.round(255 * Math.min(1, glow + 0.2)) : Math.round(120 * glow);
    }
    P(hx + c * t + nx * k, hy + s * t + ny * k, col, em);
  }
  return { x: hx + c * 10 + nx * 3, y: hy + s * 10 + ny * 3 };
}
function drawPistol(P, hx, hy, ang, flash) {
  const c = Math.cos(ang), s = Math.sin(ang), nx = -s, ny = c;
  for (let k = 0; k <= 3; k += 0.5) P(hx - c * 0.5 + nx * k - c * k * 0.4, hy - s * 0.5 + ny * k - s * k * 0.4, k > 2.5 ? PAL.gunL : PAL.gun); // grip
  for (let t = -1; t <= 6; t += 0.5) for (let k = -1; k <= 0.6; k += 0.5) {
    const col = k < -0.5 ? (t > 0 && t < 4 ? PAL.gunH : PAL.gunL) : PAL.gun;
    P(hx + c * t + nx * k, hy + s * t + ny * k, col);
  }
  const mx = hx + c * 6.5, my = hy + s * 6.5 - ny * 0.3;
  if (flash > 0) {
    for (let t = 1; t <= 5; t += 0.5) {
      const w = t < 3 ? 1.5 : 0.5;
      for (let k = -w; k <= w; k += 0.5) P(mx + c * t + nx * k, my + s * t + ny * k, t < 2.5 ? [255, 255, 230] : [255, 200, 90], 255);
    }
    for (const q of [-1, 1]) for (let t = 1; t <= 2.5; t += 0.5) P(mx + c * 1.5 + nx * q * t * 1.3, my + s * 1.5 + ny * q * t * 1.3, [255, 210, 120], 230);
  }
  return { x: mx, y: my };
}
function drawPipe(P, hx, hy, ang, glow) {
  const c = Math.cos(ang), s = Math.sin(ang), nx = -s, ny = c;
  for (let t = -4; t <= 18; t += 0.5) {
    const flange = t >= 15.5;
    for (let k = flange ? -1.5 : -0.5; k <= (flange ? 2 : 1); k += 0.5) {
      let col = t < 0 ? (Math.floor(t * 2) % 3 === 0 ? PAL.ink : PAL.wrap) : k < 0 ? PAL.pipeL : k > 0.5 ? PAL.pipeS : PAL.pipe;
      if (flange) col = k < -0.6 ? PAL.pipeL : k > 1.2 ? PAL.pipeS : PAL.pipe;
      if (!flange && t > 0 && (t === 6 || t === 6.5 || t === 11) && k > 0) col = PAL.rust;
      let em = 0;
      if (glow > 0 && t >= 0) { col = mix(col, glow > 0.8 ? PAL.teleHot : PAL.tele, (k < 0 || flange ? 1 : 0.5) * glow); em = Math.round((k < 0 || flange ? 255 : 110) * glow); }
      P(hx + c * t + nx * k, hy + s * t + ny * k, col, em);
    }
  }
  return { x: hx + c * 18, y: hy + s * 18 };
}
const weaponLen = { thug: 10, gunman: 7, brute: 18 };

// --- heads (facing right; stamp grids, '.' = empty) ---
const HEAD = {
  thug: [
    '..hhhh..',
    '.hHHHHh.',
    'hHHHhsss',
    'hHHhsBss',
    'hHHhsEsn',
    'hHHhrrrr',
    'hHHhrRrr',
    '.hHHhrr.',
    '..hHhh..',
  ],
  gunman: [
    '..kkkk..',
    '.kKKKKk.',
    'kkkKkkss',
    'kkssGGGg',
    '.essGGGs',
    '.ksssssn',
    '..sssMs.',
    '..ssss..',
  ],
  brute: [
    '...nn.....',
    '...kSSss..',
    '..sSSsssS.',
    '.sssssssss',
    '.sssscBBss',
    '.essssEssn',
    '.sstssssss',
    '..ttttMMt.',
    '...ttttt..',
    '...ssss...',
  ],
};

function paletteFor(e) {
  const s = e.seed;
  const skin = PAL.skins[s % PAL.skins.length];
  return {
    skin, skinS: shade(skin, 0.72), skinL: mix(skin, [255, 230, 210], 0.25),
    hood: PAL.hoodies[(s >> 3) % PAL.hoodies.length], band: PAL.bandanas[(s >> 5) % PAL.bandanas.length],
    vest: PAL.vests[(s >> 4) % PAL.vests.length],
  };
}

function headMap(e, pal) {
  const eyeC = e.dead ? pal.skinS : PAL.ink;
  if (e.kind === 'thug') return {
    h: pal.hood[1], H: pal.hood[0], s: pal.skin, n: pal.skinL, B: pal.skinS, E: eyeC, r: pal.band[0], R: pal.band[1],
  };
  if (e.kind === 'gunman') return {
    k: PAL.hair, K: PAL.hairL, s: pal.skin, e: pal.skinS, n: pal.skinL, M: pal.skinS, G: PAL.glass,
    g: e.dead ? PAL.glass : [PAL.glint, 160],
  };
  return {
    s: pal.skin, S: pal.skinL, e: pal.skinS, t: shade(pal.skin, 0.62), E: eyeC, B: PAL.ink, c: mix(pal.skin, [255, 255, 255], 0.35),
    M: shade(pal.skin, 0.45), k: PAL.hair, n: PAL.hair,
  };
}

function torsoRows(R, hipX, hipY, shX, shY, fn) {
  for (let y = shY; y <= hipY; y++) {
    const t = (y - shY) / Math.max(1, hipY - shY);
    const cx = shX + (hipX - shX) * t;
    const hw = R.top + (R.bot - R.top) * t + R.belly * Math.sin(Math.PI * Math.min(1, t * 1.15));
    for (let x = Math.round(cx - hw); x <= Math.round(cx + hw); x++) fn(x, y, (x - cx) / hw, t, cx);
  }
}

function shoe(kind, x, y, back) {
  x = Math.round(x); y = Math.round(y);
  const k = back ? 0.7 : 1;
  if (kind === 'thug') {
    put(x - 1, y - 1, shade(PAL.sneakerS, k)); put(x, y - 1, shade(PAL.sneaker, k)); put(x + 1, y - 1, shade(PAL.sneaker, k));
    put(x, y - 2, shade(PAL.lace, k));
    for (let i = -1; i <= 2; i++) put(x + i, y, shade(PAL.sole, k));
  } else if (kind === 'gunman') {
    put(x - 1, y - 1, PAL.shoe); put(x, y - 1, PAL.shoe); put(x + 1, y - 1, shade(PAL.shoeL, k));
    for (let i = -1; i <= 2; i++) put(x + i, y, i === 2 ? shade(PAL.shoeL, k) : PAL.shoe);
  } else {
    for (let j = -3; j <= -1; j++) for (let i = -2; i <= 1; i++) put(x + i, y + j, shade(j === -3 ? PAL.bootL : PAL.boot, k));
    for (let i = -2; i <= 3; i++) put(x + i, y, shade(i === 3 ? PAL.bootL : PAL.boot, k));
    put(x + 2, y - 1, shade(PAL.bootL, k));
  }
}

function paintBody(e, pose) {
  const R = RIG[e.kind], pal = paletteFor(e);
  const hipY = R.hip + pose.bob, shY = R.sh + pose.bob, hipX = 0, shX = pose.lean;
  const legLen = R.thigh + R.shin, armL = R.up + R.fore;
  const kind = e.kind;
  // colours per kind
  const legC = kind === 'thug' ? PAL.pants : kind === 'gunman' ? PAL.suit : PAL.trousers;
  const legS = kind === 'thug' ? PAL.pantsS : kind === 'gunman' ? PAL.suitS : PAL.trousersS;
  const armC = kind === 'thug' ? pal.hood[0] : kind === 'gunman' ? PAL.suit : pal.skin;
  const armS = kind === 'thug' ? pal.hood[1] : kind === 'gunman' ? PAL.suitS : pal.skinS;

  const leg = (foot, back) => {
    const hx = hipX + (back ? -1 : 1), j = ik(hx, hipY, foot[0], foot[1] - 1, R.thigh, R.shin, 1);
    const c = back ? legS : legC;
    seg(hx, hipY, j.jx, j.jy, R.limb + (kind === 'brute' ? 1 : 0), c);
    seg(j.jx, j.jy, j.ex, j.ey, R.limb, c);
    if (kind === 'thug' && !back) { seg(hx + 1, hipY + 1, j.jx + 1, j.jy, 1, PAL.stripe); seg(j.jx + 1, j.jy, j.ex + 1, j.ey - 1, 1, PAL.stripe); }
    if (kind === 'gunman' && !back) seg(j.jx + 1, j.jy, j.ex + 1, j.ey - 1, 1, PAL.suitL); // trouser crease catching light
    shoe(kind, j.ex, j.ey + 1, back);
  };
  const arm = (hand, back) => {
    const sx = shX + (back ? -2 : 1), sy = shY + 1 + (kind === 'brute' ? 1 : 0);
    const j = ik(sx, sy, hand[0], hand[1], R.up, R.fore, -1);
    const c = back ? armS : armC, w = R.limb;
    seg(sx, sy, j.jx, j.jy, w + (kind === 'brute' ? 1 : 0), c);
    seg(j.jx, j.jy, j.ex, j.ey, w, c);
    if (kind === 'brute') {
      // jade tattoo: a coiling line down the forearm, and a red wrist wrap
      const tx = (j.jx + j.ex) / 2, ty = (j.jy + j.ey) / 2;
      put(tx, ty, back ? shade(PAL.tattoo, 0.7) : PAL.tattoo); put(tx + 1, ty - 1, back ? shade(PAL.tattoo, 0.7) : PAL.tattoo);
      put(j.jx, j.jy + 1, back ? shade(PAL.tattoo, 0.7) : PAL.tattoo);
      put(j.ex - (j.ex - j.jx) * 0.2, j.ey - (j.ey - j.jy) * 0.2, PAL.wrap);
      if (!back) put(sx + 1, sy, pal.skinL);
    }
    if (kind === 'gunman') put(j.ex - (j.ex - j.jx) * 0.15, j.ey - (j.ey - j.jy) * 0.15, PAL.shirt); // cuff
    if (kind === 'thug') put(j.ex - (j.ex - j.jx) * 0.15, j.ey - (j.ey - j.jy) * 0.15, pal.hood[2]);
    const hs = kind === 'brute' ? 2 : 1;
    for (let i = 0; i <= hs; i++) for (let k = 0; k <= hs - 1 + (kind === 'brute' ? 1 : 0); k++) put(j.ex + i - 0.5, j.ey + k - 0.5, back ? pal.skinS : pal.skin);
    return j;
  };

  // back limbs
  const handB = pose.handB || [-1, shY + armL - 2];
  arm(handB, true);
  leg(pose.footB, true);
  // torso
  if (kind === 'thug') {
    torsoRows(R, hipX, hipY, shX, shY, (x, y, u, t, cx) => {
      let c = u < -0.45 ? pal.hood[1] : u > 0.6 ? pal.hood[2] : pal.hood[0];
      if (y === hipY || y === hipY - 1) c = shade(pal.hood[1], 0.9); // ribbed hem
      if (t > 0.5 && t < 0.85 && u > -0.1 && u < 0.9 && (y === Math.round(shY + (hipY - shY) * 0.5))) c = pal.hood[1]; // pouch seam
      put(x, y, c);
    });
    const cx = shX + 0.3;
    put(cx + 2, shY + 1, PAL.sneaker); put(cx + 2, shY + 2, PAL.sneaker); put(cx + 1, shY + 3, PAL.sneakerS); put(cx + 2, shY + 4, PAL.sneaker); // drawstrings
    put(cx - 2, shY + 3, PAL.tattoo); put(cx - 1, shY + 3, PAL.tattoo); put(cx - 2, shY + 4, shade(PAL.tattoo, 0.7)); // jade crew patch
  } else if (kind === 'gunman') {
    torsoRows(R, hipX, hipY, shX, shY, (x, y, u, t, cx) => {
      let c = u < -0.4 ? PAL.suitS : u > 0.65 ? PAL.suitL : PAL.suit;
      const rel = x - Math.round(cx);
      if (t < 0.55 && rel >= 1 && rel <= 2 + Math.round((0.55 - t) * 3)) c = PAL.shirt; // open collar V
      if (t < 0.75 && rel === 2 && t > 0.08) c = t < 0.2 ? PAL.tieL : PAL.tie;
      if (y === hipY) c = rel === 2 ? PAL.gunH : PAL.suitS; // belt + buckle
      put(x, y, c);
    });
    put(shX - 1, shY + 3, PAL.tie); // pocket square
    put(shX + 1, shY + 1, PAL.suitL); put(shX + 1, shY + 2, PAL.suitL); // lapel edge
    put(shX + 3, shY + 7, PAL.gold); // button
  } else {
    torsoRows(R, hipX, hipY, shX, shY, (x, y, u, t, cx) => {
      const rel = x - cx;
      let c = u < -0.3 ? pal.vest[1] : u > 0.75 ? pal.vest[2] : pal.vest[0];
      if (rel > -0.5 && rel < 4.5 - t * 1.5 && t > 0.05) c = u > 0.55 ? PAL.tankS : PAL.tank; // vest open: tank top
      if (t > 0.86) c = y === hipY ? PAL.ink : PAL.trousersS; // waist
      put(x, y, c);
    });
    // gold chain sagging over the chest
    for (let i = -2; i <= 4; i++) put(shX + i, shY + 2 + Math.round(Math.abs(i - 1) < 2 ? 2 : 1), (i & 1) ? PAL.gold : PAL.goldS);
    put(shX + 1, shY + 5, PAL.gold); put(shX + 1, shY + 6, PAL.goldS); // pendant
    // vest stitching and a crew emblem on the back
    put(shX - 4, shY + 5, PAL.tattoo); put(shX - 3, shY + 5, PAL.tattoo); put(shX - 4, shY + 6, PAL.tattoo);
    put(shX - 4, shY + 4, PAL.tie);
  }
  leg(pose.footF, false);
  // head
  const rows = HEAD[kind];
  const hx0 = Math.round(shX) - (kind === 'brute' ? 5 : 4), hy0 = shY - rows.length + (kind === 'brute' ? 1 : 1);
  stamp(rows, hx0, hy0, headMap(e, pal));
  const headY = hy0 + rows.length / 2;
  // weapon (not while knocked out)
  let tip = null;
  const handF = pose.handF || [1, shY + armL - 2];
  if (!pose.ko && pose.wAng !== null) {
    const hx = handF[0], hy = handF[1];
    if (pose.smear) {
      const L = weaponLen[kind];
      for (let a = pose.smear.a0; a < pose.smear.a1 - 0.05; a += 0.06) {
        const fall = (a - pose.smear.a0) / Math.max(0.01, pose.smear.a1 - pose.smear.a0);
        for (let r = L - 2; r <= L + 1; r++) put(hx + Math.cos(a) * r, hy + Math.sin(a) * r, mix([200, 210, 255], [255, 255, 255], fall), Math.round(90 + 140 * fall), Math.round(60 + 170 * fall));
      }
    }
    if (kind === 'thug') tip = drawCleaver(put, hx, hy, pose.wAng, pose.glow);
    else if (kind === 'brute') tip = drawPipe(put, hx - Math.cos(pose.wAng) * 2, hy - Math.sin(pose.wAng) * 2, pose.wAng, pose.glow);
    else tip = drawPistol(put, hx, hy, pose.wAng, e.flashT > 0 ? 1 : 0);
    if (pose.glow >= 1 && tip) { // the blink star on the edge: the "now dodge" tell
      for (let i = -3; i <= 3; i++) { put(tip.x + i, tip.y, PAL.teleHot, 255); put(tip.x, tip.y + i, PAL.teleHot, 255); }
      put(tip.x + 1, tip.y + 1, PAL.tele, 200); put(tip.x - 1, tip.y - 1, PAL.tele, 200); put(tip.x + 1, tip.y - 1, PAL.tele, 200); put(tip.x - 1, tip.y + 1, PAL.tele, 200);
    }
  }
  arm(handF, false);
  return { headY, shY };
}

// Outline: dark ink all round, neon rim on the back and top edges (reads against dark walls), red while winding up.
function outline(e, pose) {
  const list = touched.slice();
  const add = [];
  const tele = pose.glow > 0 && e.act === 'windup';
  for (const i of list) {
    if (bufA[i] < 200) continue;
    const x = (i % BW) - OX, y = ((i / BW) | 0) - OY;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (has(x + dx, y + dy)) continue;
      let c = PAL.ink, em = 0;
      if (tele) { c = pose.glow >= 1 ? PAL.teleHot : PAL.tele; em = Math.round(150 + 105 * Math.min(1, pose.glow)); }
      else if (dx < 0 || dy < 0) { c = dy < 0 ? PAL.rimTop : PAL.rim; em = 40; }
      add.push([x + dx, y + dy, c, em]);
    }
  }
  for (const [x, y, c, em] of add) if (!has(x, y)) put(x, y, c, em);
}

// in time slow enemies glow a little so the green grade keeps them readable (main sets it)
let ENEMY_GLOW = 0;
export function setEnemyGlow(v) { ENEMY_GLOW = v; }
function blit(D, sx, sy, f, rot, lift, pivotY) {
  if (!rot) {
    for (const i of touched) {
      const lx = (i % BW) - OX, ly = ((i / BW) | 0) - OY, x = sx + lx * f, y = sy + ly;
      D.px(x, y, bufC[i], bufA[i]);
      if (bufE[i] || ENEMY_GLOW) D.aux(x, y, 0, Math.max(bufE[i] || 0, ENEMY_GLOW));
    }
  } else {
    let R = 0;
    for (const i of touched) { const lx = (i % BW) - OX, ly = ((i / BW) | 0) - OY; R = Math.max(R, Math.hypot(lx, ly - pivotY)); }
    R = Math.ceil(R) + 1;
    const c = Math.cos(rot), s = Math.sin(rot), cx = sx, cy = Math.round(sy - lift);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const ux = dx * c + dy * s, uy = -dx * s + dy * c;
      const bx = Math.round(ux * f) + OX, by = Math.round(uy + pivotY) + OY;
      if (bx < 0 || by < 0 || bx >= BW || by >= BH) continue;
      const i = by * BW + bx;
      if (!bufC[i]) continue;
      D.px(cx + dx, cy + dy, bufC[i], bufA[i]);
      if (bufE[i]) D.aux(cx + dx, cy + dy, 0, bufE[i]);
    }
  }
  for (const i of touched) { bufC[i] = null; bufE[i] = 0; bufA[i] = 0; }
  touched = [];
}

function bang(D, x, y, time) {
  // "!" with a dark outline, emissive red
  const pts = [[0, 0], [0, 1], [0, 2], [0, 4]];
  for (const [px, py] of pts) for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) D.px(x + px + ox, y + py + oy, PAL.ink);
  for (const [px, py] of pts) { D.px(x + px, y + py, py === 0 ? PAL.teleHot : PAL.bang); D.aux(x + px, y + py, 0, 255); }
}

export function drawEnemy(D, e, sx, sy, time) {
  sx = Math.round(sx); sy = Math.round(sy);
  const pose = computePose(e);
  const R = RIG[e.kind], K = ENEMY_KINDS[e.kind];
  const info = paintBody(e, pose);
  outline(e, pose);
  const f = e.facing || 1;
  if (!e.dead) {
    blit(D, sx, sy, f, 0, 0, 0);
  } else {
    const pivotY = -K.h / 2;
    const a = Math.abs(Math.sin(e.rot)), b = Math.abs(Math.cos(e.rot));
    const lift = b * (K.h / 2) + a * (R.half + 1);
    blit(D, sx, sy, f, e.rot, lift, pivotY);
    // dizzy stars circling over the head once he lies still (knocked out, not hurt)
    if (e.rest || e.koT > 0.6) {
      const v = info.headY - pivotY, s = Math.sin(e.rot), c = Math.cos(e.rot);
      const hx = sx - v * s * 1, hy = Math.round(sy - lift) + v * c;
      const top = Math.min(hy, Math.round(sy - lift)) - 5;
      for (let i = 0; i < 3; i++) {
        const an = e.clock * 3.2 + i * 2.094, x = Math.round(hx + Math.cos(an) * 6), y = Math.round(top + Math.sin(an) * 2);
        const col = i === 1 ? PAL.star2 : PAL.star, front = Math.sin(an) > 0;
        D.px(x, y, col); D.aux(x, y, 0, 220);
        if (front) for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { D.px(x + ox, y + oy, col, 170); D.aux(x + ox, y + oy, 0, 120); }
      }
    }
  }
  // dropped weapon
  if (e.drop) {
    const d = e.drop, ox = sx - e.x, oy = sy - e.y;
    const P = (x, y, c, em = 0) => { D.px(Math.round(x), Math.round(y), c); if (em) D.aux(Math.round(x), Math.round(y), 0, em); };
    const wx = d.x + ox, wy = d.y + oy - 1;
    const L = weaponLen[e.kind], ca = Math.cos(d.rot), sa = Math.sin(d.rot);
    const bx = wx - ca * L / 2, by = wy - sa * L / 2;
    if (e.kind === 'thug') drawCleaver(P, bx, by - (d.rest ? 2 : 0), d.rot, 0);
    else if (e.kind === 'brute') drawPipe(P, bx, by, d.rot, 0);
    else drawPistol(P, bx, by - (d.rest ? 1 : 0), d.rot, 0);
  }
  // notice "!" and the gunman's laser (screen space)
  if (e.state === 'notice') {
    const hop = Math.round(Math.max(0, e.timer / ET.NOTICE) * 2);
    bang(D, sx, sy - K.h - 10 - hop, time);
  }
  if (e.aim) {
    const m = muzzle(e), ox = sx - e.x, oy = sy - e.y;
    const x0 = Math.round(m.x + ox), y0 = Math.round(m.y + oy), x1 = Math.round(e.aim.x + ox), y1 = Math.round(e.aim.y + oy);
    const K2 = ENEMY_KINDS.gunman, locked = e.actT <= K2.lock;
    const n = Math.max(1, Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));
    const shimmer = Math.floor(e.clock * 40);
    for (let k = 0; k <= n; k++) {
      const x = Math.round(x0 + (x1 - x0) * k / n), y = Math.round(y0 + (y1 - y0) * k / n);
      const on = locked || ((k + shimmer) % 6 !== 0);
      if (!on) continue;
      D.px(x, y, locked ? [255, 150, 150] : [255, 40, 60], locked ? 255 : 220);
      D.aux(x, y, 0, locked ? 255 : 200);
    }
    // hot dot where it lands
    for (const [ox2, oy2] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { D.px(x1 + ox2, y1 + oy2, ox2 || oy2 ? [255, 60, 70] : [255, 230, 230]); D.aux(x1 + ox2, y1 + oy2, 0, 255); }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Bullets and thrown items
const ITEM_ART = {
  bottle: { rows: ['.ggggg...', 'gGWGLLgnk', '.ggggg...'], map: { g: hex('#1f5a36'), G: hex('#3c9a5c'), W: hex('#c8f0d0'), L: hex('#c0303a'), n: hex('#2c7a48'), k: hex('#a87a48') } },
  knife: { rows: ['....SSSS.', 'hhrhgSSSE'], map: { h: hex('#4c2c1c'), r: hex('#c8c8d0'), g: hex('#8a8e9c'), S: hex('#b0b6c6'), E: hex('#eef2fa') } },
  brick: { rows: ['rRRrRRr', 'RRmRRmR', 'rrrrrrr'], map: { r: hex('#7a3424'), R: hex('#a04a32'), m: hex('#8a7a6c') } },
  gun: { rows: ['.LLLLLLLE', 'gggggggg.', 'hhg.t....', 'hh.......'], map: { L: hex('#646878'), E: hex('#c8ccd8'), g: hex('#2a2c34'), h: hex('#5a3a2a'), t: hex('#1a1a20') } }, // the Collector's revolver (boss finisher)
};

function drawItemArt(D, kind, cx, cy, rot, glintX) {
  const art = ITEM_ART[kind] || ITEM_ART.brick;
  const h = art.rows.length, w = art.rows[0].length;
  const hw = (w - 1) / 2, hh = (h - 1) / 2;
  if (!rot) {
    const x0 = Math.round(cx - hw), y0 = Math.round(cy - hh);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const ch = art.rows[j][i]; if (ch === '.') continue;
      D.px(x0 + i, y0 + j, art.map[ch]);
      if (glintX !== undefined && i === glintX) { D.px(x0 + i, y0 + j, [255, 255, 240]); D.aux(x0 + i, y0 + j, 0, 200); }
    }
    return;
  }
  const c = Math.cos(rot), s = Math.sin(rot), R = Math.ceil(Math.hypot(hw, hh)) + 1;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const u = dx * c + dy * s + hw, v = -dx * s + dy * c + hh;
    const i = Math.round(u), j = Math.round(v);
    if (i < 0 || j < 0 || i >= w || j >= h) continue;
    const ch = art.rows[j][i]; if (ch === '.') continue;
    D.px(Math.round(cx) + dx, Math.round(cy) + dy, art.map[ch]);
  }
}

export function drawBullets(D, bullets, cam) {
  for (const b of bullets) {
    const x = b.x - cam.x, y = b.y - cam.y;
    if (b.kind === 'throw') {
      drawItemArt(D, b.item, x, y, b.rot || 0.001);
      // a faint speed trail
      const sp = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / sp, uy = b.vy / sp;
      for (let k = 4; k <= 9; k += 2) D.px(Math.round(x - ux * k), Math.round(y - uy * k), [200, 220, 255], 90 - k * 6);
      continue;
    }
    const sp = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / sp, uy = b.vy / sp;
    const mine = b.owner === 'player';
    const head = mine ? [210, 255, 255] : [255, 250, 210], tail = mine ? [60, 200, 255] : [255, 110, 40];
    const len = mine ? 11 : 8;
    for (let k = len; k >= 0; k--) {
      const t = k / len, px = Math.round(x - ux * k), py = Math.round(y - uy * k);
      D.px(px, py, mix(head, tail, t), Math.round(255 - 150 * t));
      D.aux(px, py, 0, Math.round(255 - 170 * t));
    }
    const hx = Math.round(x), hy = Math.round(y);
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { D.px(hx + ox, hy + oy, tail, 150); D.aux(hx + ox, hy + oy, 0, 140); }
    D.px(hx, hy, [255, 255, 255]); D.aux(hx, hy, 0, 255);
  }
}

// An item lying on the ground (feet at sx, sy), with a faint travelling glint so it reads as something to grab.
export function drawItem(D, item, sx, sy, time) {
  const art = ITEM_ART[item.kind] || ITEM_ART.brick;
  const h = art.rows.length, w = art.rows[0].length;
  const cx = Math.round(sx), cy = Math.round(sy) - Math.ceil(h / 2);
  const cyc = (time * 0.6 + (item.x || 0) * 0.013) % 1;
  const gx = cyc < 0.35 ? Math.floor(cyc / 0.35 * w) : undefined;
  // soft dark contact shadow
  for (let i = -Math.ceil(w / 2); i <= Math.ceil(w / 2); i++) D.px(cx + i, Math.round(sy), [8, 7, 12], 120);
  drawItemArt(D, item.kind, cx, cy, 0, gx);
  // faint emissive dot so it never vanishes in the dark
  D.aux(cx, cy - Math.floor(h / 2), 0, 70 + Math.round(40 * Math.sin(time * 3 + (item.x || 0))));
}
