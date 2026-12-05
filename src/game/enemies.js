// The street gang Kit fights (combat redesign): thugs with cleavers, gunmen with pistols, brutes with steel pipes and
// a front guard, shotgunners (pellets can't be slashed back: roll through), parry thugs with a short bat (a frontal
// slash bounces off him), and lookout turrets (wall or ceiling camera-guns: laser, one shot, cooldown).
// One hit kills anyone, Kit included. Enemies patrol, notice Kit ("!") in 0.12 s, then fight. Every attack has a
// tell (study rec 16). Dec 4 (Justin: "attack just a bit faster so im forced to use the sandevistan"), every tell
// is 20% shorter: thug wind-up 0.16 s (was 0.2), parry 0.24 (0.3), brute 0.48 (0.6), gunman aim 0.18 (0.22), shotgunner
// pump 0.24 (0.3), turret laser 0.32 (0.4). Dec 4 late (Justin: "make enemies much more aware ... swing faster and
// shoot faster ... but dont speed it up too much"): about 18% quicker again: thug wind-up 0.13, parry 0.2, brute 0.4,
// gunman aim 0.15 and 0.34 between shots, shotgunner pump 0.2, turret 0.27; recoveries and cooldowns likewise; notice
// 0.06; a man feels Kit 48 px behind him (was 40). Bullet speeds are unchanged, so every deflect window is the same
// (tools/check-enemy-tune.mjs). A slash kill cuts the body in two (upper half flies, both bleed); other kills knock out whole.
// All updates take WORLD dt, so time slow slows them down. Deterministic: nothing here uses Math.random.
import { approach, clamp, sign, rng, hash2, TILE, ART, W, H } from '../engine/core.js';
import { moveX, moveY, onGround, lineOfSight, overlapsSolid, solidAtPx, tileAt, SOLID, ONEWAY, EMPTY } from './world.js';
import { scale3x, hex, mix, shade } from '../engine/painter.js';
import { NAV, plan, runAt, runBelow } from './nav.js';

// ---------------------------------------------------------------------------------------------------------------
// Tuning
export const ENEMY_KINDS = {
  thug: { w: 8, h: 30, walk: 34, run: 150, windup: 0.13, swing: 0.1, recover: 0.13, reach: 28, swingReach: 26, lunge: 150, hop: 250 },
  gunman: { w: 8, h: 30, walk: 30, run: 95, aim: 0.15, lock: 0.08, cool: 0.34, near: 90, far: 190, range: 260, bullet: 500, hop: 250 },
  brute: { w: 12, h: 38, walk: 24, run: 80, windup: 0.4, swing: 0.14, recover: 0.35, reach: 20, swingReach: 24, lunge: 40, hop: 230, block: true, stagger: 0.6, seeBack: 24 }, // slow and heavy: feels Kit only at his shoulder, so sneaking up behind him works
  // pump 0.3 s (aim tracks, the last `lock` it holds still), then 5 pellets in a fan. Short range.
  shotgunner: { w: 8, h: 30, walk: 28, run: 92, aim: 0.2, lock: 0.1, cool: 0.56, near: 36, far: 110, range: 150, bullet: 330, pellets: 5, spread: 0.13, pelletLife: 0.45, hop: 250 },
  // swings like a thug; parries a frontal slash; `guard` = the beat after a parry before he winds up
  parry: { w: 8, h: 30, walk: 34, run: 125, windup: 0.2, swing: 0.1, recover: 0.37, reach: 20, swingReach: 23, lunge: 60, hop: 250, guard: 0.3 },
  // fixed mount: laser `aim` 0.4 s (tracks, then locks for `lock`), one shot, `cool` 1.3 s
  turret: { w: 10, h: 8, walk: 0, run: 0, aim: 0.27, lock: 0.1, cool: 1.1, range: 250, bullet: 380, hop: 0 },
};
export const ENEMY_TUNE = {
  SEE_FRONT: 320, SEE_BACK: 48, SEE_BACK_SNEAK: 24, SEE_DY: 130, // Dec 4 slow-time pass: blind backs (was 190), so a man on his own can be walked up on; Ctrl-walk gets closer
  NOTICE: 0.06, // sharper eyes (0.07 until Dec 4 late) (Justin, Dec 3: 'completely clueless' up close)
  LOSE_DIST: 320, LOSE_TIME: 3, // Dec 4 fix: these sat inside the comment above, so ET.LOSE_DIST was undefined and no man ever gave up a chase
  GRAVITY: 830, MAX_FALL: 330, ACCEL: 700,
  KO_SPEED: 260, KO_UP: 120, KO_GRAVITY: 700, BULLET_LIFE: 3, THROW_LIFE: 4, THROW_GRAVITY: 300, THROW_STRAIGHT: 0.5, DEFLECT_MULT: 1.6,
  PARRY_PUSH: 30, PARRY_STAGGER: 0.35, // Kit after a parried / blocked slash
  CUT_SPEED: 330, CUT_UP: 150, BLEED_EVERY: 0.05, BLEED_AFTER: 0.6, // slash kills: the upper half flies, both bleed
};
const ET = ENEMY_TUNE;
const LEGACY = { enforcer: 'brute', lookout: 'gunman' };
const GUN = { gunman: true, shotgunner: true };
const MELEE = { thug: true, brute: true, parry: true };

// ---------------------------------------------------------------------------------------------------------------
// Lifecycle
export function createEnemy(def) {
  const kind = LEGACY[def.kind] || (ENEMY_KINDS[def.kind] ? def.kind : 'thug');
  const K = ENEMY_KINDS[kind];
  const seed = Math.floor(hash2(Math.round(def.x), Math.round(def.y) + kind.length * 977) * 1e6);
  // patrol phase comes only from the def: turnEvery 0 = never turns; unset = a period from the position hash
  const turnEvery = def.turnEvery === 0 ? Infinity : def.turnEvery || (2.6 + (seed % 100) / 60);
  const e = {
    ...def, kind, x0: def.x, y0: def.y, w: K.w, h: K.h, seed, face0: def.face || 1,
    patrol: def.patrol || null, turnEvery,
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
    styleTag: null, anim: 0, clock: (e.seed % 1000) / 100, alertT: 0, dead: false, rest: false, rot: 0, spin: 0, koT: 0, drop: null, splatted: false,
    staggerT: 0, disabled: false, cut: false, upper: null, bleedT: 0, restT: 0, pump: 0, parryT: 0,
    goTo: null, navLink: null, navJump: false, navAir: false, navJumpT: 0, navT: 0, navWait: null, badLinks: null, hold: 0,
  });
  if (e.kind === 'turret') { placeTurret(e); e.cool = 0.7; } // its first shot waits: Kit gets to see the gun before it fires
}

export const isAlive = (e) => !e.dead;
// Turrets (and anything else mounted) don't hold the gate shut.
export const countsForClear = (e) => e.kind !== 'turret' || !!e.mustKill; // a mustKill turret holds the gate too (Justin, Dec 4)

// A turret's def x, y is its mount point. mount: 'ceiling' (hangs below) or 'wall' (sticks out toward `face`).
// Unset: decided on the first update from the room (solid just above the point = ceiling).
function placeTurret(e) {
  if (!e.mount) return;
  e.facing = e.face0;
  if (e.mount === 'ceiling') { e.x = e.x0; e.y = e.y0 + e.h; } else { e.x = e.x0 + e.facing * (e.w / 2); e.y = e.y0 + e.h / 2; }
}

// ---------------------------------------------------------------------------------------------------------------
// Senses and footing
const eye = (e) => ({ x: e.x + e.facing * 2, y: e.y - e.h + 5 });
// Line of sight through tiles and through props that block sight (steam). props.js installs room.propLos.
export function clearLine(room, x0, y0, x1, y1) {
  return lineOfSight(room, x0, y0, x1, y1) && !(room.propLos && room.propLos(x0, y0, x1, y1));
}

export function sees(e, p, room) {
  if (p.caught || e.dead) return false;
  const o = eye(e), dx = p.x - o.x, dy = (p.y - 7) - o.y;
  if (Math.abs(dy) > ET.SEE_DY) return false;
  const front = dx * e.facing >= 0, d = Math.hypot(dx, dy);
  if (d > (front ? ET.SEE_FRONT : (ENEMY_KINDS[e.kind] && ENEMY_KINDS[e.kind].seeBack) || (p.sneaking ? ET.SEE_BACK_SNEAK : ET.SEE_BACK))) return false;
  return clearLine(room, o.x, o.y, p.x, p.y - 9);
}

function hazardAt(room, x, y, pad = 0) {
  for (const h of room.hazards || []) if (!h.off && x >= h.x - pad && x <= h.x + h.w + pad && y >= h.y - pad && y <= h.y + h.h + pad) return true;
  return !!(room.propHazard && room.propHazard(x, y, pad)); // live zap strips from props.js
}
const floorAt = (room, x, y) => { const t = tileAt(room, Math.floor(x / TILE), Math.floor(y / TILE)); return t === SOLID || t === ONEWAY; };

// Is a step in direction d safe? Never into hazards; off a ledge only if allowed and there is real floor below.
function safeAhead(room, e, d, allowDrop) {
  const fx = e.x + d * (e.w / 2 + 3);
  if (bodyHazard(room, fx, e)) return false;
  if (floorAt(room, fx, e.y + 2)) return true;
  if (!allowDrop) return false;
  // a drop: the whole landing patch (a body width past the edge) must be real floor with no hazards on it
  for (let y = e.y + 2; y < room.h - 1; y += 4) {
    for (let ox = -2; ox <= e.w + 6; ox += 2) if (hazardAt(room, fx + d * ox, y, 3)) return false;
    if (floorAt(room, fx, y)) return true;
  }
  return false;
}

// Any hazard across the body's height at column x (feet, waist, head): an arc at chest height kills as surely as a
// live floor (Dec 4: "enemies should never kill themselves").
function bodyHazard(room, x, e, pad = 2) {
  for (let y = e.y - 2; y > e.y - e.h; y -= 6) if (hazardAt(room, x, y, pad)) return true;
  return hazardAt(room, x, e.y - e.h + 2, pad);
}
// Footing guard, run on every step a living enemy takes (Justin, Dec 4: "the enemies are literally jumping right off to
// chase me" and "enemies should never kill themselves"). A step is refused when it would put any of the body into a
// hazard, or carry the leading foot past a ledge. In the air (a step-up hop, a startled hop) the leading foot must stay
// over floor within 40 px below, so a hop can't carry him off an edge either. Men change storeys only by corridor.
function footingOK(room, e, nx, ground) {
  const d = sign(nx - e.x);
  if (!d) return true;
  const lead = nx + d * (e.w / 2);
  if (bodyHazard(room, lead + d, e, 1) || bodyHazard(room, nx, e, 1)) return false;
  if (e.navJump) return true; // a planned hop or drop (nav.js checked the landing)
  const fx = lead - d; // the leading foot's last pixel
  if (ground) return floorAt(room, fx, e.y + 2) || solidAtPx(room, fx + d * 2, e.y - 2); // floor under it, or a step up
  for (let y = e.y + 2; y < e.y + 42; y += 4) if (floorAt(room, fx, y)) return true;
  return false;
}

function tryHop(room, e, K) {
  if (e.vy !== 0 || !onGround(room, e)) return;
  const fx = e.x + e.facing * 3;
  if (overlapsSolid(room, fx, e.y - 1, e.w, 8) && !overlapsSolid(room, fx, e.y - 17, e.w, e.h)) { e.vy = -K.hop; e.hopping = true; }
}

// Gun hand and muzzle (world). Shared by update (bullets, laser) and draw, so they line up.
function shoulder(e) {
  if (e.kind === 'turret') return e.mount === 'ceiling' ? { x: e.x, y: e.y - 3 } : { x: e.x, y: e.y - e.h / 2 };
  return { x: e.x + e.facing * 1, y: e.y - 21 };
}
export function muzzle(e) {
  const s = shoulder(e), d = e.aimDir || { x: e.facing, y: 0 };
  const L = e.kind === 'turret' ? 7 : e.kind === 'shotgunner' ? 18 : 15;
  return { x: s.x + d.x * L, y: s.y + d.y * L };
}
function raycast(room, x, y, dx, dy, max = 420) {
  for (let t = 2; t < max; t += 2) {
    const px = x + dx * t, py = y + dy * t;
    if (solidAtPx(room, px, py)) return { x: px, y: py, hit: true };
    if (room.propLos && t % 8 === 0 && room.propLos(x, y, px, py)) return { x: px, y: py, hit: true }; // into steam
  }
  return { x: x + dx * max, y: y + dy * max, hit: false };
}

// ---------------------------------------------------------------------------------------------------------------
// Update (dt = WORLD dt)
export function updateEnemy(e, p, room, dt, events, time, bullets) {
  e.clock += dt;
  if (e.flashT > 0) e.flashT -= dt;
  if (e.recoil > 0) e.recoil -= dt;
  if (e.kind === 'turret') { updateTurret(e, p, room, dt, events, bullets); return; }
  if (e.dead) { updateRagdoll(e, room, dt, events); return; }
  // live floors and pits kill enemies too, and that counts as a kill (a thug who jumps into a zap pit can't hold a gate)
  if (hazardAt(room, e.x, e.y - 2, 0) || hazardAt(room, e.x, e.y - e.h / 2, 0) || e.y >= room.h - 1) { // the row below a room is solid to the engine: the bottom row is the pit (Dec 4)
    e.styleTag = 'ENVIRONMENT';
    killEnemy(e, -(e.facing || 1) * 0.3, -1, events, { cut: false });
    events.push({ type: 'enemyZapped', x: e.x, y: e.y - 6, e });
    return;
  }
  const K = ENEMY_KINDS[e.kind];
  const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy);
  let targetVx = 0;
  if (e.parryT > 0) e.parryT -= dt;

  if (e.staggerT > 0) { // a brute hit by a thrown item: reeling, guard down
    e.staggerT -= dt; e.act = null; e.aim = null;
    if (e.staggerT <= 0) { e.state = 'fight'; e.act = 'chase'; e.farT = 0; }
  } else if (e.state === 'patrol') {
    e.aim = null;
    if (!(p.graceT > 0) && sees(e, p, room)) notice(e, p, events); // a fresh arrival or restart gets a moment of peace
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
    if (!p.caught) faceKit(e, dx, dt);
    if (e.timer <= 0) {
      e.state = 'fight'; e.farT = 0;
      e.act = GUN[e.kind] ? 'move' : 'chase'; e.actT = 0; e.cool = 0;
    }
  } else if (e.state === 'fight') {
    if (dist > ET.LOSE_DIST) e.farT += dt; else e.farT = 0;
    if (e.farT > ET.LOSE_TIME && !e.hunt) { /* alarm men (e.hunt) never give up */ e.state = 'patrol'; e.act = null; e.aim = null; e.timer = 0.6; e.farT = 0; }
    else if (p.caught) { e.aim = null; e.pump = 0; if (e.act !== 'recover') e.act = GUN[e.kind] ? 'move' : 'chase'; }
    else if (e.goTo != null || e.navJump) { e.aim = null; e.pump = 0; if (e.act !== 'recover') e.act = 'chase'; targetVx = followNav(e, room, dt, K); } // a planned route (nav.js)
    else if (GUN[e.kind]) targetVx = fightGunman(e, p, room, dt, events, bullets, K, dx, dy, dist);
    else targetVx = fightMelee(e, p, room, dt, events, K, dx, dy);
  }

  const ground = onGround(room, e);
  e.vx = approach(e.vx, targetVx, ET.ACCEL * dt);
  e.vy = Math.min(e.vy + ET.GRAVITY * dt, ET.MAX_FALL);
  if (e.vx && !footingOK(room, e, e.x + e.vx * dt, ground)) { // stop dead at a ledge or a hazard, momentum and all
    if (e.state === 'patrol' && e.patrol) { e.facing = -e.facing; e.timer = 0.8; }
    e.vx = 0; e.edgeT = (e.edgeT || 0) + dt;
  } else if (moveX(room, e, e.vx * dt)) {
    if (e.state === 'patrol' && e.patrol) { e.facing = -e.facing; e.timer = 0.8; }
    e.vx = 0;
  }
  if (moveY(room, e, e.vy * dt)) e.vy = 0;
  if (ground && e.vy >= 0) e.hopping = false;
  if (e.navJump) { // a planned hop or drop ends when he lands after being in the air (or gives up after 1.5 s)
    e.navJumpT = (e.navJumpT || 0) + dt;
    if (!onGround(room, e)) e.navAir = true;
    else if ((e.navAir && e.vy >= 0) || e.navJumpT > 1.5) {
      const l = e.navLink; // missed the landing (a bonk, a short hop): don't try that link again for a while
      if (l && l.to && !(Math.abs(e.y - l.to.y) < 3 && e.x >= l.to.x0 - 4 && e.x <= l.to.x1 + 4)) (e.badLinks || (e.badLinks = new Set())).add(l);
      e.navJump = false; e.navAir = false; e.navJumpT = 0; e.navLink = null; e.navT = 0;
    }
  }
  e.air = !ground;
  e.anim += Math.abs(e.vx) * dt * 0.16;
}

function notice(e, p, events) {
  e.state = 'notice'; e.timer = ET.NOTICE; e.alertT = 0;
  if (e.kind !== 'brute') e.facing = sign(p.x - e.x) || e.facing; // a brute swings round slowly (faceKit)
  if (e.vy === 0) e.vy = -70; // a little startled hop
  events.push({ type: 'alert', e });
}

// Wake an idle enemy (gunshot, a friend going down, a thrown bottle shattering nearby). He turns toward the sound.
export function hearNoise(e, x, y, radius) {
  if (e.dead || e.kind === 'turret' || e.state !== 'patrol' || Math.hypot(e.x - x, e.y - y) > radius) return false;
  e.state = 'notice'; e.timer = ET.NOTICE + 0.1; e.facing = sign(x - e.x) || e.facing;
  return true;
}
// A body hits the floor: every man who SAW it (witnesses: forward view, clear line, no walls or floors between) is put
// on alert at once, "!" over each head, staggered a little, and hunts to the end. Dec 4: no more plain radius, which
// woke the floor below through the floor (Justin).
export function aggroAll(enemies, src, p, events, zoneId, room) {
  let i = 0;
  for (const o of enemies) {
    if (o === src || o.dead || o.kind === 'turret') continue;
    if (zoneId != null && o.zone !== zoneId) continue;
    // only men who saw it go down, or who can see Kit, wake up (Dec 4); the rest find the body later (spotBodies)
    if (!room || !(witnesses(o, src.x, src.y - (src.h || 30) / 2, room) || witnesses(o, p.x, p.y - 9, room))) continue;
    o.hunt = true;
    if (o.state !== 'patrol') continue;
    o.state = 'notice'; o.timer = ET.NOTICE + 0.06 * i++; o.facing = sign(p.x - o.x) || o.facing; o.alertT = 0;
    if (o.vy === 0) o.vy = -70;
    if (events) events.push({ type: 'alert', e: o, aggro: true, quiet: i > 1 });
  }
}
// When one enemy calls 'alert', patrolling friends who can see him (forward view, clear line, within 220 px) join in.
export function alertNearby(enemies, src, room, events, radius = 220) {
  for (const o of enemies) {
    if (o === src || o.dead || o.state !== 'patrol' || o.kind === 'turret' || (src.zone != null && o.zone !== src.zone)) continue;
    if (Math.hypot(o.x - src.x, o.y - src.y) > radius || !witnesses(o, src.x, src.y - src.h + 5, room)) continue;
    o.state = 'notice'; o.timer = ET.NOTICE + 0.15; o.facing = sign(src.x - o.x) || o.facing;
    if (events) events.push({ type: 'alert', e: o });
  }
}

// Who to face. Thugs and parry thugs turn instantly (Katana Zero rule); a brute is heavy and needs BRUTE_TURN s of Kit
// being on his other side before he swings round, so rolling past him opens his back (fun check: 'he always turned').
const BRUTE_TURN = 0.3;
function faceKit(e, dx, dt) {
  if (Math.abs(dx) <= 2) return;
  if (e.kind !== 'brute' || sign(dx) === e.facing) { e.turnLag = 0; e.facing = sign(dx); return; }
  e.turnLag = (e.turnLag || 0) + dt;
  if (e.turnLag >= BRUTE_TURN) { e.turnLag = 0; e.facing = sign(dx); }
}
function fightMelee(e, p, room, dt, events, K, dx, dy) {
  let tv = 0;
  if (e.act === 'guard') { // parry thug: the beat after a parry, bat across his chest, then he winds up
    e.actT -= dt;
    faceKit(e, dx, dt);
    if (e.actT <= 0) { e.act = 'windup'; e.actT = K.windup; events.push({ type: 'windup', e }); }
  } else if (e.act === 'windup') {
    e.actT -= dt;
    faceKit(e, dx, dt); // Katana Zero rule: they turn instantly, even mid wind-up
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
    faceKit(e, dx, dt);
    if (e.actT <= 0) e.act = 'chase';
  } else {
    e.act = 'chase';
    faceKit(e, dx, dt);
    const ground = onGround(room, e);
    if (Math.abs(dx) <= K.reach && Math.abs(dy) < 26 && ground) {
      e.act = 'windup'; e.actT = K.windup; events.push({ type: 'windup', e });
    } else if (e.hold && Math.abs(dx) > K.reach) { // waiting his turn in the ring (coordinate)
      const ad = Math.abs(dx), sway = Math.sin(e.clock * 2.3 + e.seed) * 6;
      if (ad < e.hold + sway - 6) { if (safeAhead(room, e, -e.facing, false)) tv = -e.facing * K.walk * 1.4; }
      else if (ad > e.hold + sway + 6 && ground && safeAhead(room, e, e.facing, false)) tv = e.facing * K.run * 0.55;
    } else if (Math.abs(dx) > K.reach - 6) {
      tryHop(room, e, K);
      if (ground ? safeAhead(room, e, e.facing, false) : e.hopping) tv = e.facing * K.run;
    }
  }
  return tv;
}

// ---------------------------------------------------------------------------------------------------------------
// Routes (nav.js). steerEnemies plans, every NAV.REPLAN s per man, where an alerted man should go when he can't fight
// from where he stands: a melee man whose target is on another run walks to it (hops, deliberate drops, corridors,
// doors); a gunman with no clear shot (Justin: "gun enemies should run towards me and not just look up") walks to the
// nearest spot on any reachable floor that has one. e.goTo is the next waypoint, e.navLink the link taken there.
export function steerEnemies(nav, enemies, p, room, dt, zoneId) {
  if (!nav) return;
  const kr = runAt(nav, p.x, p.y) || runBelow(nav, p.x, p.y);
  for (const e of enemies) {
    if (e.dead || e.kind === 'turret' || e.hidden || e.inCorr || (zoneId != null && e.zone !== zoneId)) continue;
    if (e.state !== 'fight' || p.caught) { e.goTo = null; e.navLink = null; continue; }
    if (e.navJump || e.air) continue; // mid hop or drop: finish it
    e.navT = (e.navT || 0) - dt;
    if (e.navT > 0) continue;
    e.navT = NAV.REPLAN + (e.seed % 7) * 0.02;
    const er = runAt(nav, e.x, e.y);
    if (!er || !kr) { e.goTo = null; e.navLink = null; continue; }
    const K = ENEMY_KINDS[e.kind];
    // pockets (Dec 4 slow-time pass): a man with a leash only takes routes that end inside his pocket or a linked one,
    // so an alarm stays local instead of emptying the floor onto Kit. The goal filter, not a second mover.
    const inLeash = (x, y) => leashOK(e, x, y);
    let route = null;
    if (GUN[e.kind]) {
      if (shotFrom(room, e.x, e.y, p, K)) { e.goTo = null; e.navLink = null; continue; } // he can shoot from here
      route = plan(nav, er, e.x, (r, rx) => { const f = fireSpot(room, r, rx, p, K); return f && inLeash(f.x, r.y) ? f : null; }, 3000, e.badLinks);
    } else if (er === kr) { e.goTo = null; e.navLink = null; continue; } // same floor: fight as usual
    if (!route) route = plan(nav, er, e.x, (r, rx) => { // melee (or a gunman with no spot): the reachable point nearest Kit
      const x = clamp(p.x, r.x0 + 6, r.x1 - 6);
      if (!inLeash(x, r.y)) return null;
      return { x, cost: Math.abs(x - rx) + (r === kr ? 0 : 200 + 3 * Math.hypot(x - p.x, r.y - p.y)) };
    }, 3000, e.badLinks);
    if (!route) { e.goTo = null; e.navLink = null; continue; }
    const l = route.links[0] || null;
    if (!l && Math.abs(route.goalX - e.x) < 4) { e.goTo = null; e.navLink = null; continue; } // there: hold the edge, fight
    e.navLink = l; e.goTo = l ? l.x : route.goalX;
  }
}
const shoulderY = (y) => y - 22;
// For tests (e2e-ai): does any spot with a clear shot at Kit exist on a run this man can reach?
const leashOK = (e, x, y) => !e.leash || e.leash.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
export function shotReachable(nav, e, p, room) { // a spot with a clear shot he can walk to, inside his leash
  const er = runAt(nav, e.x, e.y), K = ENEMY_KINDS[e.kind];
  if (!er) return null;
  return !!plan(nav, er, e.x, (r, rx) => { const f = fireSpot(room, r, rx, p, K); return f && leashOK(e, f.x, r.y) ? f : null; });
}
function shotFrom(room, x, y, p, K) {
  const d = Math.hypot(p.x - x, p.y - y);
  return d < K.range * 0.9 && clearLine(room, x, shoulderY(y), p.x, p.y - 8);
}
function fireSpot(room, r, rx, p, K) {
  let best = null;
  const lo = Math.max(r.x0 + 6, p.x - K.range), hi = Math.min(r.x1 - 6, p.x + K.range);
  if (lo > hi) return null;
  for (let x = lo; x <= hi + 0.1; x += 12) {
    if (Math.abs(x - p.x) < (K.near || 30) * 0.6 || !shotFrom(room, x, r.y, p, K)) continue;
    const c = Math.abs(x - rx);
    if (!best || c < best.cost) best = { x, cost: c };
  }
  return best;
}
// Walk the plan: to the waypoint, then take the link. A drop is deliberate: he stops at the edge facing out for a beat,
// then steps off and falls straight. A hop is a measured jump that lands on the far run.
function followNav(e, room, dt, K) {
  const l = e.navLink, ground = onGround(room, e);
  if (e.navJump) return e.navLink && e.navLink.kind === 'drop' ? (ground ? e.facing * K.walk * 1.5 : 0) : e.navVx || 0;
  if (e.goTo == null) return 0;
  const dx = e.goTo - e.x;
  if (Math.abs(dx) > 3 || !l) { if (Math.abs(dx) > 3) e.facing = sign(dx); return Math.abs(dx) > 3 ? e.facing * K.run : 0; }
  if (!ground) return 0;
  e.facing = l.dir || e.facing;
  if (l.kind === 'drop') {
    if (e.navWait == null) e.navWait = 0.22; // look before he leaps
    e.navWait -= dt;
    if (e.navWait > 0) return 0;
    e.navWait = null; e.navJump = true; e.navJumpT = 0;
    return e.facing * K.walk * 1.5;
  }
  if (l.kind === 'hop') {
    const rise = Math.max(0, e.y - l.to.y), v = Math.sqrt(2 * ET.GRAVITY * (rise + 14));
    const t = (v + Math.sqrt(Math.max(0, v * v - 2 * ET.GRAVITY * rise))) / ET.GRAVITY;
    const gap = l.dir > 0 ? l.to.x0 - e.x : e.x - l.to.x1;
    e.vy = -v; e.hopping = true; e.navJump = true; e.navJumpT = 0;
    e.navVx = l.dir * clamp((Math.max(0, gap) + 14) / t, 40, K.run);
    e.vx = e.navVx;
    return e.navVx;
  }
  return 0; // 'corr': corridors.js takes him in
}

// ---------------------------------------------------------------------------------------------------------------
// Crowd tactics (Justin, Dec 4: "they're all just running into me one by one"). Each frame the melee men fighting Kit
// on his floor are sorted: the nearest on each side press (a pincer when both sides have men; two together when one
// side does), the rest hold a ring 52-84 px out, stepping in and out, and fill the gap the moment a presser drops.
// When a presser starts his wind-up, a partner within reach starts his within 0.1 s, so they swing together.
// Gunmen keep shooting over the top (fightGunman). Group mates (def `group`) notice together (main.js 'alert').
const HOLD0 = 52, HOLD_STEP = 16, SYNC = 0.1;
export function coordinate(enemies, p, room, zoneId) {
  const f = [];
  for (const e of enemies) {
    e.hold = 0;
    if (e.dead || !MELEE[e.kind] || e.state !== 'fight' || e.hidden || e.goTo != null || e.navJump || (zoneId != null && e.zone !== zoneId)) continue;
    if (Math.abs(p.y - e.y) < 26) f.push(e);
  }
  if (f.length < 2) return;
  f.sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x));
  const L = f.filter((e) => e.x < p.x), R = f.filter((e) => e.x >= p.x);
  const press = [];
  if (L.length && R.length) press.push(L[0], R[0]); else press.push(f[0], f[1]);
  for (const side of [L, R]) {
    let k = 0;
    for (const e of side) if (!press.includes(e)) e.hold = HOLD0 + HOLD_STEP * k++;
  }
  const [a, b] = press;
  for (const [x, y] of [[a, b], [b, a]]) {
    const KX = ENEMY_KINDS[x.kind], KY = ENEMY_KINDS[y.kind];
    if (x.act === 'windup' && x.actT > KX.windup - SYNC && y.act === 'chase' && Math.abs(p.x - y.x) <= KY.reach + 14 && onGround(room, y)) {
      y.act = 'windup'; y.actT = KY.windup; y.facing = sign(p.x - y.x) || y.facing; y.synced = true;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Who saw it (Justin, Dec 4: "enemies shouldn't be insta aggroed just cause i kill one person above. line of sight
// should be realistic and important"). A man sees a point inside his forward view (SEE_FRONT, SEE_DY) with a clear
// line through no wall or floor; behind him he only senses it within BACK_SENSE px, still through clear air. A man
// already fighting looks all round.
const BACK_SENSE = 40;
export function witnesses(o, x, y, room) {
  if (o.dead || o.kind === 'turret' || o.hidden) return false;
  const s = eye(o), dx = x - s.x, dy = y - s.y;
  if (Math.abs(dy) > ET.SEE_DY) return false;
  const d = Math.hypot(dx, dy), front = dx * o.facing >= 0 || o.state === 'fight';
  if (d > (front ? ET.SEE_FRONT : BACK_SENSE)) return false;
  return clearLine(room, s.x, s.y, x, y);
}
// A patrolling man who sees a body (or a man going down) is alerted and hunts. Called each frame from main.
export function spotBodies(enemies, room, events, zoneId) {
  for (const o of enemies) {
    if (o.dead || o.kind === 'turret' || o.state !== 'patrol' || o.hidden || (zoneId != null && o.zone !== zoneId)) continue;
    for (const b of enemies) {
      if (!b.dead || b.kind === 'turret' || b === o || (zoneId != null && b.zone !== zoneId)) continue;
      if (Math.abs(b.x - o.x) > ET.SEE_FRONT || !witnesses(o, b.x, b.y - 5, room)) continue;
      o.state = 'notice'; o.timer = ET.NOTICE + 0.12; o.facing = sign(b.x - o.x) || o.facing; o.alertT = 0; o.hunt = true;
      if (o.vy === 0) o.vy = -70;
      if (events) events.push({ type: 'alert', e: o, aggro: true, body: b });
      break;
    }
  }
}
// A gunshot carries: 220 px to a man with a clear line to it, 90 px through walls and floors.
export function hearShot(e, x, y, room) {
  if (e.dead || e.kind === 'turret' || e.state !== 'patrol') return false;
  const s = eye(e), r = clearLine(room, s.x, s.y, x, y) ? 220 : 90;
  return hearNoise(e, x, y, r);
}

// Fire: one fast bullet (gunman, turret) or a 5-pellet fan (shotgunner). Every shot remembers its shooter (`from`),
// so main can delete a dead shooter's bullets in flight (rec 6).
function fire(e, K, bullets, events) {
  const m = muzzle(e), d = e.aimDir;
  if (bullets) {
    if (K.pellets) {
      const a0 = Math.atan2(d.y, d.x), n = K.pellets;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i - (n - 1) / 2) * K.spread, sp = K.bullet * (i % 2 ? 0.94 : 1);
        bullets.push({ x: m.x, y: m.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, owner: 'enemy', t: 0, kind: 'pellet', life: K.pelletLife, px: m.x, py: m.y, from: e });
      }
    } else bullets.push({ x: m.x, y: m.y, vx: d.x * K.bullet, vy: d.y * K.bullet, owner: 'enemy', t: 0, kind: 'bullet', px: m.x, py: m.y, from: e });
  }
  events.push({ type: 'shoot', x: m.x, y: m.y, e, pellets: !!K.pellets });
  e.flashT = K.pellets ? 0.12 : 0.09; e.recoil = K.pellets ? 0.24 : 0.16;
}

function fightGunman(e, p, room, dt, events, bullets, K, dx, dy, dist) {
  let tv = 0;
  const s = shoulder(e), tx = p.x, ty = p.y - 8;
  const laser = e.kind === 'gunman';
  const los = clearLine(room, s.x, s.y, tx, ty);
  e.cool -= dt;
  if (e.act === 'aim') {
    e.actT -= dt;
    e.pump = clamp(1 - e.actT / K.aim, 0, 1);
    if (e.actT > K.lock) { // tracking; the last K.lock seconds the aim freezes so Kit can step out of it
      if (!los) { e.act = 'move'; e.aim = null; e.pump = 0; e.cool = 0.3; return 0; }
      e.facing = sign(dx) || e.facing;
      const ax = tx - s.x, ay = ty - s.y, n = Math.hypot(ax, ay) || 1;
      let ux = ax / n, uy = ay / n;
      // a gun can't aim behind or straight down: keep the aim in the front half, at most ~70 degrees off level
      if (ux * e.facing < 0.34) { ux = e.facing * 0.34; uy = sign(uy) * Math.sqrt(1 - 0.34 * 0.34); }
      e.aimDir = { x: ux, y: uy };
    }
    const m = muzzle(e);
    e.aim = laser ? raycast(room, m.x, m.y, e.aimDir.x, e.aimDir.y) : null; // the shotgunner's tell is the pump
    if (e.actT <= 0) {
      fire(e, K, bullets, events);
      e.act = 'move'; e.cool = K.cool; e.aim = null; e.pump = 0;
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
    if (ground ? safeAhead(room, e, e.facing, false) : e.hopping) tv = e.facing * K.run;
  }
  if (e.cool <= 0 && los && dist < K.range && ground && !e.offscreen) { // never fires from off screen
    e.act = 'aim'; e.actT = K.aim; e.pump = 0;
    const ax = tx - s.x, ay = ty - s.y, n = Math.hypot(ax, ay) || 1;
    e.aimDir = { x: ax / n, y: ay / n };
    events.push({ type: 'aim', e });
    tv = 0;
  }
  return tv;
}

// Lookout turret: no notice beat, no movement. Sees Kit in range (front half for a wall mount, below for a ceiling
// mount), lasers for K.aim, fires once, cools down. A breaker sets e.disabled. Killed only by a slash.
function updateTurret(e, p, room, dt, events, bullets) {
  const K = ENEMY_KINDS.turret;
  if (!e.mount) { e.mount = solidAtPx(room, e.x0, e.y0 - 2) ? 'ceiling' : 'wall'; placeTurret(e); }
  if (e.dead) { e.koT += dt; return; }
  e.cool -= dt;
  if (e.disabled) { e.aim = null; e.act = null; return; }
  const s = shoulder(e), tx = p.x, ty = p.y - 8, ax = tx - s.x, ay = ty - s.y, d = Math.hypot(ax, ay) || 1;
  const inArc = e.mount === 'ceiling' ? ay > -4 : ax * e.facing > 0;
  const canSee = !p.caught && !(p.graceT > 0) && !e.offscreen && d < K.range && inArc && clearLine(room, s.x, s.y, tx, ty);
  if (e.act === 'aim') {
    e.actT -= dt;
    if (e.actT > K.lock) {
      if (!canSee) { e.act = null; e.aim = null; e.cool = 0.4; return; }
      e.aimDir = { x: ax / d, y: ay / d };
    }
    const m = muzzle(e);
    e.aim = raycast(room, m.x, m.y, e.aimDir.x, e.aimDir.y);
    if (e.actT <= 0) { fire(e, K, bullets, events); e.act = null; e.aim = null; e.cool = K.cool; }
    return;
  }
  e.aim = null;
  if (!e.aimDir) e.aimDir = e.mount === 'ceiling' ? { x: e.facing * 0.5, y: 0.87 } : { x: e.facing, y: 0 };
  if (e.cool <= 0 && canSee) { e.act = 'aim'; e.actT = K.aim + (e.lag || 0); e.aimDir = { x: ax / d, y: ay / d }; events.push({ type: 'aim', e }); } // lag: a second gun a beat behind the first (slow-time puzzles)
}

// ---------------------------------------------------------------------------------------------------------------
// Guards: which slashes bounce off. Kit is "in front" when he is on the side the enemy faces (directly overhead
// counts as behind, so jumping over a brute works).
// Slash magnetism (Justin, Dec 5: "if ur super close to the enemy, just allow the character to just dash slightly forward
// and hit the enemy ... they shouldn't be punished for just barely missing"). A new slash that would miss every man but
// would reach one with Kit up to MAGNET.RANGE px further along the swing's side carries Kit there in MAGNET.SPEED px/s
// (a few frames, inside the cut's live window). Never into a wall, a hazard (blue arcs) or off a ledge; not toward a
// guarded front (that would only bounce); men only (bosses and the Ronin aren't in the list). Gate: tools/check-magnet.mjs.
export const MAGNET = { RANGE: 14, SPEED: 300 };
export function slashMagnet(p, enemies, room, hitFn) {
  if (!p.slash || Math.abs(p.slash.dx) < 0.2) return null;
  const live = enemies.filter((e) => !e.dead && e.kind !== 'turret');
  if (live.some((e) => enemyHitBy(e, hitFn))) return null; // it lands already
  const d = sign(p.slash.dx), x0 = p.x, hazardAt = (x) => (room.hazards || []).some((z) => !z.off && x + p.w / 2 > z.x && x - p.w / 2 < z.x + z.w && p.y > z.y && p.y - p.h < z.y + z.h);
  let best = null;
  for (let s = 1; s <= MAGNET.RANGE && !best; s++) {
    const x = x0 + d * s;
    if (overlapsSolid(room, x, p.y, p.w, p.h) || hazardAt(x) || (p.grounded && !onGround(room, { ...p, x }))) break; // nothing past a wall, an arc or an edge
    p.x = x;
    best = live.find((e) => sign(e.x - x0) === d && enemyHitBy(e, hitFn) && !slashBlockedBy(e, p)) ? { x, d } : null;
  }
  p.x = x0;
  return best;
}
export function stepMagnet(p, room, dt) {
  const m = p.magnet; if (!m) return;
  const step = clamp(m.x - p.x, -MAGNET.SPEED * dt, MAGNET.SPEED * dt);
  if (p.caught || !p.slash || moveX(room, p, step) || Math.abs(m.x - p.x) < 0.5) p.magnet = null;
}

// Roll-behind grace (Justin, Dec 5: "a more generous hitbox for rolling behind the enemy and hitting them"): once Kit
// crosses to a guarded man's other side (a roll under or through him, a jump over), for BACKSTAB.GRACE s a cut from that
// side counts as his back even if he has already turned round, and Kit counts as behind until he is BACKSTAB.OVERLAP px in
// front of his centre (was 1 px behind it). main runs trackBackstab every frame before the slash step. Gate: tools/check-backstab.mjs.
export const BACKSTAB = { GRACE: 0.45, OVERLAP: 2 };
export function trackBackstab(enemies, p, dt) {
  for (const e of enemies) {
    if (e.dead || (e.kind !== 'brute' && e.kind !== 'parry')) continue;
    e.backT = Math.max(0, (e.backT || 0) - dt);
    const dx = p.x - e.x, side = Math.abs(dx) < 1 ? 0 : sign(dx);
    if (side && e.kitSide && side !== e.kitSide && !p.caught && Math.abs(p.y - e.y) < e.h) { e.backT = BACKSTAB.GRACE; e.backSide = side; }
    if (side) e.kitSide = side;
  }
}
const backOpen = (e, p) => {
  if (e.backT > 0 && sign(p.x - e.x) === e.backSide) return true; // he just got rolled past: that side is his back for a beat
  const dx = p.x - e.x;
  if (Math.abs(dx) < 3 && p.y < e.y - e.h + 4) return true;
  return dx * e.facing < BACKSTAB.OVERLAP; // was < -1 (inFront): Kit overlapping his middle now counts as behind
};
// -> 'parry' | 'block' | null (null = the slash lands).
export function slashBlockedBy(e, p) {
  if (!e || e.dead) return null;
  if (e.kind === 'parry') return e.act === 'recover' || e.staggerT > 0 || backOpen(e, p) ? null : 'parry';
  if (e.kind === 'brute') return backOpen(e, p) ? null : 'block'; // no front opening at all (Justin, Dec 3): slide under him and cut his back
  return null;
}
// Kit's slash bounced: shove him PARRY_PUSH px away, stagger him PARRY_STAGGER s (player.js freeze), end the slash.
export function knockBack(p, e, room) {
  const d = sign(p.x - e.x) || -e.facing;
  if (p.slash) p.slash.t = p.slash.dur; // spent (kept as an object so main's code after the kill loop still reads it)
  p.dashT = 0; p.vx = d * 110; p.vy = Math.min(p.vy, -70); // a bounce back and up; gravity still works (no midair hang)
  if (room) moveX(room, p, d * ET.PARRY_PUSH); else p.x += d * ET.PARRY_PUSH;
  p.staggerT = ET.PARRY_STAGGER; // main runs Kit with no input for this long
  p.slashCD = Math.max(p.slashCD || 0, ET.PARRY_STAGGER);
}
// The whole slash-vs-enemies step for main (replaces its kill loop): kills with a cut, or bounces off a guard.
// hitFn as in player.slashHit. Pushes 'parry' / 'block' events { e, x, y } on a bounce.
export function slashEnemies(enemies, p, hitFn, room, events) {
  for (const e of enemies) {
    if (e.dead || p.slash.hit.has(e) || !enemyHitBy(e, hitFn)) continue;
    p.slash.hit.add(e);
    const g = slashBlockedBy(e, p);
    if (g) {
      events.push({ type: g, e, x: e.x + e.facing * 5, y: e.y - e.h * 0.6 });
      if (g === 'parry') { e.act = 'guard'; e.actT = ENEMY_KINDS.parry.guard; e.parryT = 0.2; e.facing = sign(p.x - e.x) || e.facing; }
      else { e.parryT = 0.2; if (e.state !== 'fight') { e.state = 'fight'; e.act = 'chase'; } }
      knockBack(p, e, room);
      return; // the slash is spent
    }
    // armoured wall guns break to a slash too (Justin, Dec 4 pm: "i should be able to slash it and itll break. it shouldnt be
    // deflect only"); a deflected shot still breaks any turret
    if ((e.kind === 'brute' || (e.kind === 'parry' && !(e.staggerT > 0) && e.act !== 'recover')) && backOpen(e, p)) e.styleTag = 'BACKSTAB'; // read by main's score
    else if (e.kind !== 'turret' && e.state === 'patrol' && !e.hunt) e.styleTag = 'UNSEEN'; // he never knew Kit was there
    killEnemy(e, p.slash.dx, p.slash.dy, events, { cut: e.kind !== 'turret' });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Knockout. opts.cut (slash kills only): the body splits at the waist. The lower half ragdolls as e itself; the
// upper half is e.upper { x, y (its centre), vx, vy, rot, spin, rest }, launched along the slash, faster. Both push
// 'bleed' events { x, y, dx, dy } every BLEED_EVERY s of world time while flying and BLEED_AFTER s after resting.
// Throws, doors, bullets and props stay whole kills (knocked out, dizzy).
export function killEnemy(e, dx, dy, events, opts) {
  if (e.dead) return false;
  const n = Math.hypot(dx, dy) || 1, nx = n ? dx / n : 0, ny = n ? dy / n : 0;
  const cx = e.x, cy = e.y - e.h / 2;
  e.dead = true; e.state = 'dead'; e.act = null; e.aim = null; e.rest = false; e.koT = 0; e.staggerT = 0;
  if (e.kind === 'turret') { // a mount doesn't fall: it breaks, sparks, and stays
    e.vx = 0; e.vy = 0; e.rest = true;
    if (events) events.push({ type: 'enemyDown', e, x: cx, y: cy, dx: nx, dy: ny }, { type: 'spark', x: cx, y: cy });
    return true;
  }
  const cut = !!(opts && opts.cut);
  const R = RIG[e.kind], fullH = e.h;
  e.vx = nx * ET.KO_SPEED; e.vy = ny * ET.KO_SPEED - ET.KO_UP;
  e.spin = (sign(nx) || (e.seed & 1 ? 1 : -1)) * (11 + (e.seed % 5));
  e.rot = 0;
  e.facing = -(sign(nx) || e.facing); // knocked back: falls away from the hit, facing it
  e.h = 10; // ragdoll body: short box at the feet, so the tumble never sticks in ceilings
  e.drop = { x: cx + e.facing * 4, y: cy - 4, vx: nx * 120 + (e.seed % 40) - 20, vy: -170, rot: 0, spin: 16 * (sign(nx) || 1), rest: false };
  if (cut) {
    e.cut = true;
    // the legs only stagger back a little; the top half takes the slash
    e.vx = nx * ET.KO_SPEED * 0.3; e.vy = -40; e.spin = (sign(nx) || 1) * 4;
    const upY = e.y + (R.hip + R.sh) / 2 - 6; // centre of the upper half (waist up, head included)
    e.upper = {
      x: e.x, y: upY, vx: nx * ET.CUT_SPEED, vy: ny * ET.CUT_SPEED - ET.CUT_UP,
      rot: 0, spin: (sign(nx) || 1) * (9 + (e.seed % 4)), rest: false, restT: 0, bleedT: 0,
    };
    e.bleedT = 0; e.restT = 0;
    if (events) events.push({ type: 'bleed', x: e.x, y: e.y + R.hip, dx: nx, dy: ny - 0.5 });
  }
  if (events) events.push({ type: 'enemyDown', e, x: cx, y: cy, dx: nx, dy: ny, cut, h: fullH });
  return true;
}

// The cut ends in world space (for bleed events and the stump art).
function cutEnds(e) {
  const R = RIG[e.kind], f = e.facing || 1;
  const pivotY = R.hip / 2, lift = lowerLift(e);
  const v = (R.hip + 1) - pivotY, s = Math.sin(e.rot), c = Math.cos(e.rot);
  const lower = { x: e.x - v * s * f, y: e.y - lift + v * c, dx: -s * f, dy: c * -1 };
  const u = e.upper, uv = (R.hip) - upperPivot(e), us = Math.sin(u.rot), uc = Math.cos(u.rot);
  const upper = { x: u.x - uv * us * f, y: u.y + uv * uc, dx: -us * f, dy: uc };
  return { lower, upper };
}
const upperPivot = (e) => { const R = RIG[e.kind]; return (R.hip + R.sh) / 2 - 6; };
function lowerLift(e) {
  const R = RIG[e.kind], a = Math.abs(Math.sin(e.rot)), b = Math.abs(Math.cos(e.rot));
  return b * (-R.hip / 2) + a * (R.half - 1);
}

function updateUpper(e, room, dt, events) {
  const u = e.upper;
  if (!u.rest) {
    u.vy = Math.min(u.vy + ET.KO_GRAVITY * dt, 380);
    const nx = u.x + u.vx * dt;
    if (solidAtPx(room, nx + sign(u.vx) * 4, u.y)) { u.vx *= -0.35; u.spin *= -0.6; if (events && Math.abs(u.vx) > 40) events.push({ type: 'thud', x: u.x, y: u.y, e }); }
    else u.x = nx;
    const ny = u.y + u.vy * dt;
    if (u.vy > 0 && floorAt(room, u.x, ny + 4)) {
      u.y = Math.floor((ny + 4) / TILE) * TILE - 4;
      if (u.vy > 90) { u.vy *= -0.3; u.vx *= 0.55; u.spin *= 0.5; if (events) events.push({ type: 'thud', x: u.x, y: u.y, e }); }
      else { u.vy = 0; u.vx = approach(u.vx, 0, 520 * dt); }
      const lie = lyingAngle(u.rot);
      u.rot = approach(u.rot, lie, 12 * dt);
      if (Math.abs(u.vx) < 5 && u.vy === 0 && Math.abs(u.rot - lie) < 0.02) { u.rest = true; u.rot = lie; }
    } else if (u.vy < 0 && solidAtPx(room, u.x, ny - 5)) u.vy = 0;
    else { u.y = ny; u.rot += u.spin * dt; }
    if (u.y > room.h + 60) u.rest = true;
  } else u.restT += dt;
  // bleed from both cut ends
  const ends = cutEnds(e);
  u.bleedT += dt;
  if (u.restT < ET.BLEED_AFTER && u.bleedT >= ET.BLEED_EVERY) {
    u.bleedT = 0;
    if (events) events.push({ type: 'bleed', x: ends.upper.x, y: ends.upper.y, dx: ends.upper.dx + u.vx / 400, dy: ends.upper.dy + u.vy / 400 });
  }
  if (e.rest) e.restT += dt;
  e.bleedT += dt;
  if (e.restT < ET.BLEED_AFTER && e.bleedT >= ET.BLEED_EVERY) {
    e.bleedT = 0;
    if (events) events.push({ type: 'bleed', x: ends.lower.x, y: ends.lower.y, dx: ends.lower.dx, dy: Math.min(ends.lower.dy, -0.6) });
  }
}

function updateRagdoll(e, room, dt, events) {
  e.koT += dt;
  if (e.upper) updateUpper(e, room, dt, events);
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
// Bullets and thrown items. Bullet: {x,y,vx,vy,owner:'enemy'|'player',t, kind?:'bullet'|'pellet'|'throw', item?,
// life?, from?}. Pellets (shotgun) kill Kit and can't be slashed back. Rules on hitting enemies:
// - turret: a slash or a deflected bullet breaks it (Dec 4); a throw only sparks off it;
// - brute: a deflected bullet into his front is stopped by the guard; a thrown item into his front staggers him
//   (turns to face where it came from, guard down STAGGER s); a throw into his back kills;
// - parry thug: throws and bullets kill (that's his counter).
const ITEM_GRAVITY = { bottle: true, brick: true, knife: false };

function bodyHit(e, x, y, r) {
  return x + r > e.x - e.w / 2 && x - r < e.x + e.w / 2 && y + r > e.y - e.h && y - r < e.y;
}
const hitsFront = (e, vx) => e.facing * vx < 0; // the shot travels toward his face

export function updateBullets(bullets, enemies, room, p, dt, events) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.t = (b.t || 0) + dt;
    const thrown = b.kind === 'throw';
    // a hard throw flies where the cursor points for its first THROW_STRAIGHT s (~170 px, most of a screen), then drops
    if (thrown && ITEM_GRAVITY[b.item] !== false && b.t > ET.THROW_STRAIGHT) b.vy += ET.THROW_GRAVITY * dt;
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
          events.push(b.lesson ? { type: 'lessonHit', x: b.x, y: b.y } : { type: 'killPlayer', by: b.kind === 'pellet' ? 'pellet' : 'bullet', src: b.from || null, x: b.x, y: b.y }); gone = true; // a lesson shot (1-1) never kills
        }
      } else {
        const r = thrown ? 3 : 2;
        for (const e of enemies) {
          if (e.dead || !bodyHit(e, b.x, b.y, r)) continue;
          if (e.kind === 'turret') { // a bullet Kit sent back blows the gun apart, same as a slash (Justin, Dec 4); a throw only sparks
            if (b.deflected) { killEnemy(e, b.vx, b.vy, events); events.push({ type: 'spark', x: b.x, y: b.y }); gone = true; break; }
            if (thrown) { events.push({ type: 'spark', x: b.x, y: b.y, item: b.item }); gone = true; break; }
            continue;
          }
          if (e.kind === 'brute' && !(e.staggerT > 0) && hitsFront(e, b.vx)) {
            events.push({ type: 'spark', x: b.x, y: b.y, item: b.item }, { type: 'block', e, x: b.x, y: b.y });
            if (thrown) {
              e.staggerT = ENEMY_KINDS.brute.stagger; e.act = null; e.aim = null; e.state = 'fight';
              e.facing = -(sign(b.vx) || -e.facing); // turns toward where it came from
              events.push({ type: 'stagger', e });
            }
            gone = true; break;
          }
          killEnemy(e, b.vx, b.vy, events);
          if (thrown) events.push({ type: 'spark', x: b.x, y: b.y, item: b.item });
          gone = true; break;
        }
      }
    }
    const life = b.life || (thrown ? ET.THROW_LIFE : ET.BULLET_LIFE);
    if (!gone && (b.t > life || b.x < -24 || b.x > room.w + 24 || b.y < -80 || b.y > room.h + 24)) gone = true;
    if (gone) bullets.splice(i, 1);
  }
}

// hitFn(x, y, r) -> true if the point is inside Kit's slash. Returns how many bullets were sent back.
// Pellets are skipped (too many to deflect, rec 12): roll through a shotgun blast.
// Parry aim assist (Justin, Dec 5: "aiming perfectly is way too difficult and forces them to stand still"; "very
// forgiving, like if ur mouse is in the general direction"). A returned shot flies at the living man in clear sight
// whose direction is closest to the slash, within ASSIST.CONE degrees of it; its own shooter within ASSIST.SHOOTER
// degrees (the whole half the slash faces) and ASSIST.BONUS degrees ahead of the rest. Nobody in the cone: the slash.
export const ASSIST = { CONE: 75, SHOOTER: 90, BONUS: 20, RANGE: 420 };
export function assistAim(b, nx, ny, targets, room) {
  let best = null, bestScore = Infinity;
  for (const e of targets || []) {
    if (!e || e.dead) continue;
    const tx = e.x, ty = e.y - (e.h || 20) * 0.55, vx = tx - b.x, vy = ty - b.y, d = Math.hypot(vx, vy);
    if (d < 1 || d > ASSIST.RANGE) continue;
    const ang = Math.acos(clamp((vx * nx + vy * ny) / d, -1, 1)) * 180 / Math.PI, own = e === b.from;
    if (ang > (own ? ASSIST.SHOOTER : ASSIST.CONE)) continue;
    if (room && !clearLine(room, b.x, b.y, tx, ty)) continue;
    const score = ang - (own ? ASSIST.BONUS : 0);
    if (score < bestScore) { bestScore = score; best = { x: vx / d, y: vy / d, e }; }
  }
  return best;
}

export function deflectBullets(bullets, hitFn, dx, dy, events, targets = null, room = null) {
  const n = Math.hypot(dx, dy) || 1;
  let count = 0;
  for (const b of bullets) {
    if (b.owner !== 'enemy' || b.kind === 'throw' || b.kind === 'pellet') continue;
    if (!hitFn(b.x, b.y, 2)) continue;
    const sp = Math.hypot(b.vx, b.vy) * ET.DEFLECT_MULT, aim = assistAim(b, dx / n, dy / n, targets, room);
    const nx = aim ? aim.x : dx / n, ny = aim ? aim.y : dy / n;
    b.vx = nx * sp; b.vy = ny * sp; b.owner = 'player'; b.t = 0; b.deflected = true; b.assist = aim ? aim.e : null;
    events.push({ type: 'deflect', x: b.x, y: b.y });
    count++;
  }
  return count;
}

// Remove the bullets a dead shooter left in flight (fairness, rec 6). Main can call it on every enemyDown.
export function dropShooterBullets(bullets, e) {
  for (let i = bullets.length - 1; i >= 0; i--) if (bullets[i].from === e && bullets[i].owner === 'enemy') bullets.splice(i, 1);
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
  if (e.kind === 'turret') {
    if (e.dead || e.disabled) return out;
    const s = shoulder(e);
    out.push({ x: s.x + e.facing * 3, y: s.y - 2, radius: 12, r: 0.9, g: 0.08, b: 0.1, haze: 0.4, shadow: false, flash: true }); // red eye
    if (e.aim) {
      const m = muzzle(e);
      out.push({ x: m.x, y: m.y, radius: 20, r: 2.2, g: 0.1, b: 0.16, haze: 0.9, shadow: false, flash: true });
      out.push({ x: e.aim.x, y: e.aim.y, radius: 16, r: 2.2, g: 0.12, b: 0.2, haze: 0.6, shadow: false, flash: true });
    }
    if (e.flashT > 0) { const m = muzzle(e); out.push({ x: m.x, y: m.y, radius: 80, r: 2.8, g: 2.0, b: 1.0, haze: 1.5, shadow: false, flash: true }); }
    return out;
  }
  if (e.dead) return out;
  const big = e.kind === 'brute';
  out.push({ x: e.x - e.facing * 3, y: e.y - e.h * 0.6, radius: big ? 30 : 24, r: 0.55, g: 0.5, b: 0.95, haze: 0.35, shadow: false, flash: true });
  if (e.act === 'windup') {
    const K = ENEMY_KINDS[e.kind], k = 1 - e.actT / K.windup;
    const g = 0.6 + 1.6 * k;
    out.push({ x: e.x - e.facing * 3, y: e.y - e.h - 4, radius: 22 + 14 * k, r: 2.0 * g, g: 0.55 * g, b: 0.6 * g, haze: 0.8, shadow: false, flash: true });
  }
  if (e.kind === 'shotgunner' && e.act === 'aim') { // the pump: a red glow building at the gun
    const m = muzzle(e), g = 0.5 + 1.6 * e.pump;
    out.push({ x: m.x, y: m.y, radius: 18 + 14 * e.pump, r: 2.0 * g, g: 0.3 * g, b: 0.25 * g, haze: 0.9, shadow: false, flash: true });
  }
  if (e.aim) {
    const m = muzzle(e);
    out.push({ x: m.x, y: m.y, radius: 18, r: 2.0, g: 0.1, b: 0.18, haze: 0.9, shadow: false, flash: true });
    out.push({ x: e.aim.x, y: e.aim.y, radius: 16, r: 2.2, g: 0.12, b: 0.2, haze: 0.6, shadow: false, flash: true });
  }
  if (e.flashT > 0) {
    const m = muzzle(e);
    out.push({ x: m.x + (e.aimDir ? e.aimDir.x * 4 : 0), y: m.y, radius: e.kind === 'shotgunner' ? 110 : 90, r: 2.8, g: 2.0, b: 1.0, haze: 1.5, shadow: false, flash: true });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Art. Each enemy is posed on a small rig (hips, shoulders, two-bone arms and legs) and painted into a local sprite
// buffer, outlined with a neon rim, then flipped and rotated onto the layer. Original designs: a street gang in a
// rainy neon city. Thug: hood up, red bandana, track pants, cleaver. Gunman: black suit, red tie, shades, pistol.
// Brute: bald with a topknot, jade vest and tattoos, gold chain, taped steel pipe. Shotgunner: the gunman's build in
// an olive bomber, knit beanie and stubble, a long pump gun in both hands. Parry thug: lean, flat cap, white tee under
// an open shirt, a short taped bat held across his chest. Turret: a small grey camera-gun box with a red eye.
const BW = 80, BH = 80, OX = 40, OY = 64;
const bufC = new Array(BW * BH).fill(null), bufE = new Uint8Array(BW * BH), bufA = new Uint8Array(BW * BH);
let touched = [];
// Art res (ART > 1): a second buffer AS times finer. Limbs and torsos are rasterised straight into it (capsules and
// rows per art px, shaded round like cylinders); everything stamped per world px (heads, shoes, weapons, marks) lands
// as a tagged block that compose() replaces with its Scale3x'd version. The world buffer is still kept (fallback for
// world-res layers and the art=1 tests).
const AS = ART, ABW = BW * AS, ABH = BH * AS, AOX = OX * AS, AOY = OY * AS;
const aC = AS > 1 ? new Array(ABW * ABH).fill(null) : null, aE = AS > 1 ? new Uint8Array(ABW * ABH) : null;
const aA = AS > 1 ? new Uint8Array(ABW * ABH) : null, aT = AS > 1 ? new Int32Array(ABW * ABH).fill(-1) : null;
let aTouched = [], PM = 0, PIN = -1, PINK = 1; // put mode: 0 world + art block, 1 world only, 2 one pinned art px
function aput(I, J, c, em = 0, a = 255, tag = -1) { // art px relative to the feet
  const X = I + AOX, Y = J + AOY;
  if (X < 0 || Y < 0 || X >= ABW || Y >= ABH) return;
  const i = Y * ABW + X;
  if (!aC[i]) aTouched.push(i);
  aC[i] = c; aE[i] = em; aA[i] = a; aT[i] = tag;
}
const aHas = (I, J) => { const X = I + AOX, Y = J + AOY; if (X < 0 || Y < 0 || X >= ABW || Y >= ABH) return false; const i = Y * ABW + X; return !!aC[i] && aA[i] > 200; };
function put(x, y, c, em = 0, a = 255) {
  if (PM === 2) { if (PIN >= 0) { const I = (PIN % ABW) - AOX, J = ((PIN / ABW) | 0) - AOY; aput(I, J, PINK === 1 ? c : shade(c, PINK), em, a); } return; }
  x = Math.round(x); y = Math.round(y);
  const bx = x + OX, by = y + OY;
  if (bx < 0 || by < 0 || bx >= BW || by >= BH) return;
  const i = by * BW + bx;
  if (!bufC[i]) touched.push(i);
  bufC[i] = c; bufE[i] = em; bufA[i] = a;
  if (AS > 1 && PM === 0) for (let b = 0; b < AS; b++) for (let q = 0; q < AS; q++) aput(x * AS + q, y * AS + b, c, em, a, i);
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
  bomber: hex('#3c4231'), bomberS: hex('#262a1f'), bomberL: hex('#5a6443'), beanie: hex('#7a1f2a'), beanieL: hex('#a8404a'),
  cargo: hex('#2e2c28'), cargoS: hex('#1d1b18'), stubble: hex('#3a2a24'),
  tee: hex('#d8d4c8'), teeS: hex('#a09c90'), flannel: hex('#283c5e'), flannelS: hex('#1a2640'), flannelL: hex('#a83040'),
  cap: hex('#2c2834'), capL: hex('#4a4456'), jeans: hex('#2a3448'), jeansS: hex('#1a2030'),
  bat: hex('#8a5a30'), batL: hex('#c08850'), batTape: hex('#e4dccc'),
  stump: [150, 14, 28], stumpHot: [225, 40, 56], meat: [240, 120, 130],
  tur: hex('#50545e'), turS: hex('#2c2f36'), turL: hex('#9097a6'), turEye: [255, 40, 50], turOff: hex('#3a1a1e'),
};

const RIM_0 = shade(PAL.rim, 1.15), RIM_1 = shade(PAL.rim, 0.7), RIM_T0 = shade(PAL.rimTop, 1.15), RIM_T1 = shade(PAL.rimTop, 0.7);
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
  if (AS > 1 && PM === 0) { PM = 1; seg(x0, y0, x1, y1, w, c, em); PM = 0; segArt(x0, y0, x1, y1, w, c, em); return; }
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  const o = Math.floor((w - 1) / 2);
  for (let k = 0; k <= n; k++) {
    const t = k / n, x = Math.round(x0 + (x1 - x0) * t) - o, y = Math.round(y0 + (y1 - y0) * t) - o;
    for (let i = 0; i < w; i++) for (let j = 0; j < w; j++) put(x + i, y + j, c, em);
  }
}
// The same segment as a capsule per art px: round ends, a lit edge toward the upper front, a shaded far edge, so limbs
// read as round. Thin lines (w 1) are 2 art px, not 3.
const LX = 0.45, LY = -0.89;
function segArt(x0, y0, x1, y1, w, c, em) {
  const off = 0.5 + (w % 2 === 0 ? 0.5 : 0), ax = x0 + off, ay = y0 + off, bx = x1 + off, by = y1 + off;
  const r = w === 1 ? 0.36 : w / 2, dx = bx - ax, dy = by - ay, dd = dx * dx + dy * dy || 1e-9;
  const I0 = Math.floor((Math.min(ax, bx) - r) * AS), I1 = Math.ceil((Math.max(ax, bx) + r) * AS);
  const J0 = Math.floor((Math.min(ay, by) - r) * AS), J1 = Math.ceil((Math.max(ay, by) + r) * AS);
  const lit = shade(c, 1.2), dark = shade(c, 0.76), r2 = r * r;
  for (let J = J0; J <= J1; J++) for (let I = I0; I <= I1; I++) {
    const cx = (I + 0.5) / AS, cy = (J + 0.5) / AS;
    const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / dd));
    const ex = cx - (ax + dx * t), ey = cy - (ay + dy * t), d2 = ex * ex + ey * ey;
    if (d2 > r2) continue;
    let col = c;
    if (w >= 2) { const sd = (ex * LX + ey * LY) / r; col = sd > 0.5 ? lit : sd < -0.45 ? dark : c; }
    aput(I, J, col, em);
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
  shotgunner: { hip: -13, sh: -22, thigh: 7, shin: 6.5, up: 5, fore: 5, limb: 2, top: 3.8, bot: 3, belly: 0, half: 4 },
  parry: { hip: -12, sh: -22, thigh: 6.5, shin: 6.5, up: 5, fore: 5, limb: 2, top: 3, bot: 2.5, belly: 0, half: 4 },
  turret: { hip: -2, sh: -6, thigh: 1, shin: 1, up: 1, fore: 1, limb: 1, top: 4, bot: 4, belly: 0, half: 4 },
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
    if (e.state === 'fight' && GUN[e.kind] && sign(e.vx) !== e.facing) pose.lean = -1; // backpedal
  } else {
    pose.bob = Math.sin(e.clock * 2.4 + e.seed) > 0.55 ? 1 : 0; // breathing
    pose.footF = [2.5, 0]; pose.footB = [-2.5, 0];
  }
  // arms: default swing
  const sw = speed > 4 && !e.air ? Math.sin(ph) * (run ? 4 : 2) : 0;
  pose.handF = [1 - sw + (run ? 2 : 0), R.sh + R.up + R.fore - 2 - (run ? 3 : 0)];
  pose.handB = [-1 + sw, R.sh + R.up + R.fore - 2 - (run ? 3 : 0)];
  pose.wAng = GUN[e.kind] ? Math.PI * 0.45 : e.kind === 'brute' ? Math.PI * 0.4 : Math.PI * 0.3;
  if (run && !GUN[e.kind]) { pose.wAng = -Math.PI * 0.15; pose.handF = [4, R.sh + 6]; }
  if (e.kind === 'shotgunner') { pose.handF = [4, R.sh + 8]; pose.handB = [-2, R.sh + 9]; pose.wAng = -Math.PI * 0.12; } // carried in both hands
  if (e.kind === 'parry' && !run) { pose.handF = [3, R.sh + 6]; pose.handB = [-1, R.sh + 4]; pose.wAng = -Math.PI * 0.82; } // bat across the chest
  if (e.state === 'notice') {
    pose.lean = -1; pose.handF = [3, R.sh + 2]; pose.handB = [-3, R.sh + 3]; pose.wAng = -Math.PI * 0.3;
    pose.bang = 1;
  }
  if (e.state === 'fight' && e.act === 'move' && e.kind === 'gunman') {
    // gun held ready at chest height
    pose.handF = [5, R.sh + 6]; pose.wAng = Math.PI * 0.12;
  }
  if (e.state === 'fight' && e.act === 'move' && e.kind === 'shotgunner') { pose.handF = [6, R.sh + 6]; pose.handB = [0, R.sh + 7]; pose.wAng = Math.PI * 0.05; }
  if (e.act === 'guard' || e.parryT > 0) { // parry / block: weapon up across the body, braced
    pose.lean = -1; pose.footF = [4, 0]; pose.footB = [-4, 0];
    pose.handF = [4, R.sh + 2]; pose.handB = [1, R.sh + 1];
    pose.wAng = -Math.PI * 0.6;
    pose.glow = e.parryT > 0 ? 0.9 : 0;
  }
  if (e.staggerT > 0) { // reeling: thrown back, arms out, guard down
    const w = Math.sin(e.clock * 22) * 1.5;
    pose.lean = -3; pose.footF = [5 + w, 0]; pose.footB = [-3, 0];
    pose.handF = [6, R.sh - 1 + w]; pose.handB = [-6, R.sh + 1 - w]; pose.wAng = -Math.PI * 0.05;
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
  if (GUN[e.kind] && (e.act === 'aim' || e.recoil > 0)) {
    const d = e.aimDir || { x: e.facing, y: 0 };
    let a = Math.atan2(d.y, d.x * e.facing);
    if (e.recoil > 0) a -= (e.kind === 'shotgunner' ? 0.7 : 0.5) * (e.recoil / (e.kind === 'shotgunner' ? 0.24 : 0.16));
    if (e.kind === 'shotgunner' && e.act === 'aim') pose.pump = e.pump; // the fore-grip racks back and forward
    pose.gunAng = a;
    const L = 9.5;
    pose.handF = [1 + Math.cos(a) * L, R.sh + 1 + Math.sin(a) * L];
    pose.handB = [1 + Math.cos(a) * (L - 2), R.sh + 2 + Math.sin(a) * (L - 2)]; // two-handed grip while aiming
    if (e.kind === 'shotgunner') { // stock at the shoulder, the back hand on the fore-grip (racks during the pump)
      const rack = e.act === 'aim' ? Math.sin(clamp(e.pump * 1.6, 0, 1) * Math.PI) * 3 : 0;
      pose.handF = [1 + Math.cos(a) * 5, R.sh + 1 + Math.sin(a) * 5];
      pose.handB = [1 + Math.cos(a) * (11 - rack), R.sh + 2 + Math.sin(a) * (11 - rack)];
      pose.rack = rack;
    }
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
// Pump gun: wooden stock behind the grip hand, a long double tube forward, a fore-grip that racks. glow = the pump tell.
function drawShotgun(P, hx, hy, ang, flash, glow = 0, rack = 0) {
  const c = Math.cos(ang), s = Math.sin(ang), nx = -s, ny = c;
  for (let t = -5; t <= 0; t += 0.5) for (let k = -0.5; k <= (t < -2.5 ? 1.5 : 1); k += 0.5) P(hx + c * t + nx * k, hy + s * t + ny * k, k < 0 ? PAL.batL : PAL.bat); // stock
  for (let t = 0; t <= 13; t += 0.5) for (let k = -1; k <= 0.5; k += 0.5) {
    let col = k < -0.5 ? PAL.gunH : t > 2 && k > 0 ? PAL.gunL : PAL.gun, em = 0;
    if (glow > 0 && k < -0.5) { col = mix(col, glow > 0.8 ? PAL.teleHot : PAL.tele, glow); em = Math.round(200 * glow); }
    P(hx + c * t + nx * k, hy + s * t + ny * k, col, em);
  }
  const g0 = 7 - rack; // the fore-grip
  for (let t = g0; t <= g0 + 3; t += 0.5) for (let k = 0.5; k <= 1.5; k += 0.5) P(hx + c * t + nx * k, hy + s * t + ny * k, t > g0 + 2 ? PAL.batL : PAL.bat);
  const mx = hx + c * 13.5, my = hy + s * 13.5;
  if (flash > 0) for (let t = 1; t <= 7; t += 0.5) {
    const w = t < 3 ? 2 : t < 5 ? 3 : 1.5;
    for (let k = -w; k <= w; k += 0.5) if ((Math.abs(k) + t) % 2 < 1.4) P(mx + c * t + nx * k, my + s * t + ny * k, t < 3 ? [255, 255, 230] : [255, 190, 80], 255);
  }
  return { x: mx, y: my };
}
// Short bat: taped grip, thick wooden end with a steel band.
function drawBat(P, hx, hy, ang, glow) {
  const c = Math.cos(ang), s = Math.sin(ang), nx = -s, ny = c;
  for (let t = -2; t <= 11; t += 0.5) {
    const thick = t > 4 ? 1.5 : t > 1 ? 1 : 0.5;
    for (let k = -thick + 0.5; k <= thick; k += 0.5) {
      let col = t < 2 ? (Math.floor(t * 2) % 2 ? PAL.batTape : PAL.ink) : k < 0 ? PAL.batL : PAL.bat;
      if (t >= 8 && t <= 8.5) col = PAL.steel;
      let em = 0;
      if (glow > 0 && t >= 2) { col = mix(col, glow > 0.8 ? PAL.teleHot : PAL.tele, (k < 0 ? 1 : 0.5) * glow); em = Math.round((k < 0 ? 255 : 110) * glow); }
      P(hx + c * t + nx * k, hy + s * t + ny * k, col, em);
    }
  }
  return { x: hx + c * 11, y: hy + s * 11 };
}
function drawWeapon(P, kind, hx, hy, ang, glow, flash, rack) {
  if (kind === 'thug') return drawCleaver(P, hx, hy, ang, glow);
  if (kind === 'brute') return drawPipe(P, hx - Math.cos(ang) * 2, hy - Math.sin(ang) * 2, ang, glow);
  if (kind === 'parry') return drawBat(P, hx, hy, ang, glow);
  if (kind === 'shotgunner') return drawShotgun(P, hx, hy, ang, flash, glow, rack);
  return drawPistol(P, hx, hy, ang, flash);
}
const weaponLen = { thug: 10, gunman: 7, brute: 18, shotgunner: 13, parry: 11 };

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
  shotgunner: [
    '..bbbb..',
    '.bBBBBb.',
    'bbbbbbbb',
    '.essssss',
    '.esssEsn',
    '.ksssssn',
    '..kkkMk.',
    '..kkkk..',
  ],
  parry: [
    '.ccccc...',
    'cCCCCCCC.',
    '.kksssss.',
    '.kssEsss.',
    '.essssn..',
    '..sssMs..',
    '..ssss...',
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
  if (e.kind === 'shotgunner') return {
    b: PAL.beanie, B: PAL.beanieL, s: pal.skin, e: pal.skinS, n: pal.skinL, E: eyeC, k: PAL.stubble, M: pal.skinS,
  };
  if (e.kind === 'parry') return {
    c: PAL.cap, C: PAL.capL, k: PAL.hair, s: pal.skin, e: pal.skinS, n: pal.skinL, E: eyeC, M: pal.skinS,
  };
  return {
    s: pal.skin, S: pal.skinL, e: pal.skinS, t: shade(pal.skin, 0.62), E: eyeC, B: PAL.ink, c: mix(pal.skin, [255, 255, 255], 0.35),
    M: shade(pal.skin, 0.45), k: PAL.hair, n: PAL.hair,
  };
}

function torsoRows(R, hipX, hipY, shX, shY, fn) {
  if (AS > 1 && PM === 0) { // world buffer as before, then every art px of the torso through the same colour fn
    PM = 1; torsoRows(R, hipX, hipY, shX, shY, fn); PM = 2;
    for (let J = Math.floor(shY * AS); J < (hipY + 1) * AS; J++) {
      const v = (J + 0.5) / AS - 0.5, t = Math.max(0, Math.min(1, (v - shY) / Math.max(1, hipY - shY)));
      const cx = shX + (hipX - shX) * t;
      const hw = R.top + (R.bot - R.top) * t + R.belly * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.5;
      for (let I = Math.floor((cx - hw) * AS); I <= Math.ceil((cx + hw + 1) * AS); I++) {
        const u = ((I + 0.5) / AS - 0.5 - cx) / hw;
        if (u < -1 || u > 1) continue;
        // round body: a soft light band on the front, the back falls off, a lit shoulder line on top
        PINK = (u > 0.5 && u < 0.85 ? 1.1 : u < -0.7 ? 0.84 : 1) * (J < shY * AS + 1 ? 1.22 : 1) * (1 - Math.max(0, t - 0.8) * 0.4);
        PIN = (J + AOY) * ABW + I + AOX;
        fn(Math.round((I + 0.5) / AS - 0.5), Math.floor((J + 0.5) / AS), u, t, cx);
      }
    }
    PM = 0; PIN = -1; PINK = 1;
    return;
  }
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
  const legC = { thug: PAL.pants, gunman: PAL.suit, brute: PAL.trousers, shotgunner: PAL.cargo, parry: PAL.jeans }[kind];
  const legS = { thug: PAL.pantsS, gunman: PAL.suitS, brute: PAL.trousersS, shotgunner: PAL.cargoS, parry: PAL.jeansS }[kind];
  const armC = { thug: pal.hood[0], gunman: PAL.suit, brute: pal.skin, shotgunner: PAL.bomber, parry: PAL.flannel }[kind];
  const armS = { thug: pal.hood[1], gunman: PAL.suitS, brute: pal.skinS, shotgunner: PAL.bomberS, parry: PAL.flannelS }[kind];
  const shoeKind = kind === 'parry' ? 'thug' : kind === 'shotgunner' ? 'brute' : kind;

  const leg = (foot, back) => {
    const hx = hipX + (back ? -1 : 1), j = ik(hx, hipY, foot[0], foot[1] - 1, R.thigh, R.shin, 1);
    const c = back ? legS : legC;
    seg(hx, hipY, j.jx, j.jy, R.limb + (kind === 'brute' ? 1 : 0), c);
    seg(j.jx, j.jy, j.ex, j.ey, R.limb, c);
    if (kind === 'thug' && !back) { seg(hx + 1, hipY + 1, j.jx + 1, j.jy, 1, PAL.stripe); seg(j.jx + 1, j.jy, j.ex + 1, j.ey - 1, 1, PAL.stripe); }
    if (kind === 'gunman' && !back) seg(j.jx + 1, j.jy, j.ex + 1, j.ey - 1, 1, PAL.suitL); // trouser crease catching light
    if (kind === 'shotgunner' && !back) put(j.jx + 1, j.jy + 1, PAL.bomberL); // cargo pocket
    shoe(shoeKind, j.ex, j.ey + 1, back);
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
    if (kind === 'shotgunner') put(j.ex - (j.ex - j.jx) * 0.15, j.ey - (j.ey - j.jy) * 0.15, PAL.bomberS); // ribbed cuff
    if (kind === 'parry') { put(j.ex - (j.ex - j.jx) * 0.2, j.ey - (j.ey - j.jy) * 0.2, pal.skin); put((sx + j.jx) / 2, (sy + j.jy) / 2, PAL.flannelL); } // rolled sleeve, check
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
  } else if (kind === 'shotgunner') {
    torsoRows(R, hipX, hipY, shX, shY, (x, y, u, t, cx) => {
      let c = u < -0.4 ? PAL.bomberS : u > 0.6 ? PAL.bomberL : PAL.bomber;
      const rel = x - Math.round(cx);
      if (t < 0.15) c = PAL.bomberS; // collar
      if (rel === 2 && t > 0.15 && t < 0.9) c = PAL.gunH; // zip
      if (y >= hipY - 1) c = PAL.bomberS; // ribbed waistband
      put(x, y, c);
    });
    put(shX - 2, shY + 3, PAL.beanie); put(shX - 1, shY + 3, PAL.beanie); // sleeve patch
    for (let i = -1; i <= 3; i++) put(shX + i - (i > 1 ? 1 : 0), shY + 2 + i, (i & 1) ? PAL.cargoS : PAL.cargo); // shell strap
  } else if (kind === 'parry') {
    torsoRows(R, hipX, hipY, shX, shY, (x, y, u, t, cx) => {
      const rel = x - cx;
      let c = u < -0.3 ? PAL.flannelS : PAL.flannel;
      if ((Math.round(y) + Math.round(x)) % 4 === 0) c = PAL.flannelL; // check pattern
      if (rel > -0.5 && rel < 3.5) c = u > 0.6 ? PAL.teeS : PAL.tee; // open shirt over a white tee
      if (y === hipY) c = PAL.ink; // belt
      put(x, y, c);
    });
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
  HEADC = [hx0 + rows[0].length / 2, headY, Math.max(rows.length, rows[0].length) / 2 + 0.5];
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
    const glow = kind === 'shotgunner' && e.act === 'aim' ? (e.pump > 0.6 ? (Math.floor(e.clock * 30) % 2 ? 1 : 0.7) : 0.3 + e.pump * 0.6) : pose.glow;
    tip = drawWeapon(put, kind, hx, hy, pose.wAng, glow, e.flashT > 0 ? 1 : 0, pose.rack || 0);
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
  const tele = (pose.glow > 0 && e.act === 'windup') || (e.kind === 'shotgunner' && e.act === 'aim' && e.pump > 0.5);
  if (tele && e.kind === 'shotgunner') pose.glow = e.pump > 0.8 ? 1 : 0.8;
  if (AS > 1) { composeArt(); outlineArt(pose, tele); return; }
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

// Art res finish: stamped blocks become their Scale3x'd shapes (sampled from the world figure, so a head rounds off
// against the hood or collar around it), then a 1 art px catch light on every top edge and a darker underside.
let HEADC = null;
function composeArt() {
  const get = (x, y) => { const bx = x + OX, by = y + OY; if (bx < 0 || by < 0 || bx >= BW || by >= BH) return null; const i = by * BW + bx; return bufC[i] && bufA[i] > 200 ? bufC[i] : null; };
  const cache = new Map(), o9 = new Array(9);
  for (const i of aTouched) {
    const tag = aT[i]; if (tag < 0 || !aC[i] || aA[i] <= 200) continue;
    let blk = cache.get(tag);
    if (!blk) { blk = scale3x(get, (tag % BW) - OX, ((tag / BW) | 0) - OY, o9).slice(); cache.set(tag, blk); }
    const X = i % ABW, Y = (i / ABW) | 0, q = (Y % AS) * 3 + (X % AS);
    if (AS === 3 && blk[q]) aC[i] = blk[q];
    if (HEADC) { // the head as a ball: lit upper front, falling off to the back and the jaw
      const u = ((X - AOX + 0.5) / AS - HEADC[0]) / HEADC[2], v = ((Y - AOY + 0.5) / AS - HEADC[1]) / HEADC[2], d = u * u + v * v;
      if (d < 1) { const k = 1 + (u * 0.5 - v * 0.85) * 0.16 * (1 - d * 0.3) - d * 0.1; aC[i] = shade(aC[i], k); }
    }
  }
  HEADC = null;
  const lift = [], drop = [];
  for (const i of aTouched) {
    if (!aC[i] || aA[i] <= 200) continue;
    const I = (i % ABW) - AOX, J = ((i / ABW) | 0) - AOY;
    if (!aHas(I, J - 1)) lift.push(i); else if (!aHas(I, J + 1)) drop.push(i);
  }
  for (const i of lift) { const c = aC[i]; aC[i] = [Math.min(255, c[0] * 1.28 + 8), Math.min(255, c[1] * 1.28 + 8), Math.min(255, c[2] * 1.28 + 10)]; }
  for (const i of drop) { const c = aC[i]; aC[i] = [c[0] * 0.74, c[1] * 0.74, c[2] * 0.74]; }
}
// Art res outline, 3 art px (one world px): a 2 px neon rim on the back and top edges over a 1 px ink line, ink
// elsewhere; red while winding up.
const aV = AS > 1 ? new Uint32Array(ABW * ABH) : null; let aGen = 0; // dedupe stamps for the outline rings
const solidA = (i) => !!aC[i] && aA[i] > 200;
function outlineArt(pose, tele) {
  // ring by ring: ring 0 grows from every figure px, later rings only from the px the last ring added
  let src = aTouched.filter(solidA);
  const N4 = [1, -1, ABW, -ABW];
  for (let ring = 0; ring < 3; ring++) {
    aGen++;
    const cand = [];
    for (const i of src) {
      const X = i % ABW; if (X < 2 || X >= ABW - 2 || i < 2 * ABW || i >= (ABH - 2) * ABW) continue;
      for (const d of N4) { const n = i + d; if (!aC[n] && aV[n] !== aGen) { aV[n] = aGen; cand.push(n); } }
    }
    const fill = [];
    for (const n of cand) {
      let c = PAL.ink, em = 0;
      if (tele) { c = pose.glow >= 1 ? PAL.teleHot : PAL.tele; em = Math.round(150 + 105 * Math.min(1, pose.glow)); if (ring === 2) c = shade(c, 0.6); }
      else if (ring < 2) { // which side of the figure is this? a back or top edge has the figure toward +x / +y
        let vx = 0, vy = 0;
        for (let bb = -2; bb <= 2; bb++) for (let a2 = -2; a2 <= 2; a2++) if (solidA(n + bb * ABW + a2)) { vx += a2; vy += bb; }
        if (vx * 0.8 + vy > 0.5) { c = vy > vx * 1.5 ? (ring ? RIM_T1 : RIM_T0) : (ring ? RIM_1 : RIM_0); em = ring ? 20 : 50; }
      }
      fill.push(n, c, em);
    }
    for (let k = 0; k < fill.length; k += 3) { const n = fill[k]; aTouched.push(n); aC[n] = fill[k + 1]; aE[n] = fill[k + 2]; aA[n] = 255; aT[n] = -1; }
    src = cand;
  }
}

// in time slow enemies glow a little so the green grade keeps them readable (main sets it)
let ENEMY_GLOW = 0;
export function setEnemyGlow(v) { ENEMY_GLOW = v; }
// keepY(ly) (optional) picks which rows of the sprite to draw (a cut half); keep = don't clear the buffer after.
function blit(D, sx, sy, f, rot, lift, pivotY, keepY, keep) {
  if (AS > 1 && D.hp && (D.s || 1) === AS) { blitArt(D, sx, sy, f, rot, lift, pivotY, keepY); if (!keep) clearBuf(); return; }
  if (!rot && !keepY && D.hp && ART === 3 && (D.s || 1) === 3) {
    // art scale: Scale3x the world-px figure (smooth diagonals, no new colours), then a 1 art px catch light on
    // every top edge and a darker 1 px underside, so the figure reads at the art resolution
    const get = (x, y) => { const bx = x + OX, by = y + OY; if (bx < 0 || by < 0 || bx >= BW || by >= BH) return null; const i = by * BW + bx; return bufC[i] && bufA[i] > 200 ? bufC[i] : null; };
    const o9 = new Array(9), S = 3, drawn = new Set(), key = (X, Y) => (Y + 4096) * 16384 + X + 4096;
    for (const i of touched) {
      const lx = (i % BW) - OX, ly = ((i / BW) | 0) - OY;
      if (!bufC[i]) continue;
      if (bufA[i] <= 200) { const x = sx + lx * f, y = sy + ly; D.px(x, y, bufC[i], bufA[i]); continue; }
      scale3x(get, lx, ly, o9);
      const em = Math.max(bufE[i] || 0, ENEMY_GLOW);
      for (let q = 0; q < 9; q++) {
        let c = o9[q]; if (!c) continue;
        const qx = q % 3, qy = (q / 3) | 0;
        // neighbour art px above / below inside this figure (approximate from the world grid)
        if (qy === 0 && !get(lx, ly - 1)) c = [Math.min(255, c[0] * 1.3 + 8), Math.min(255, c[1] * 1.3 + 8), Math.min(255, c[2] * 1.3 + 10)];
        else if (qy === 2 && !get(lx, ly + 1)) c = [c[0] * 0.72, c[1] * 0.72, c[2] * 0.72];
        const X = (sx + lx * f) * S + (f > 0 ? qx : 2 - qx), Y = (sy + ly) * S + qy;
        D.hp(X, Y, c, 255);
        drawn.add(key(X, Y));
        if (em) D.haux(X, Y, 0, em);
        if (D.keepHue) D.haux(X, Y, 1, 150);
      }
    }
    // a 1 art px ink contour outside the whole figure, so a thug reads against a busy, equally bright stall or shutter
    // (Dec 4 contrast check: mid-tone hoods vanished into the 1-1 market stalls)
    for (const k of [...drawn]) {
      const X = (k % 16384) - 4096, Y = Math.floor(k / 16384) - 4096;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nk = key(X + dx, Y + dy);
        if (drawn.has(nk)) continue;
        drawn.add(nk); D.hp(X + dx, Y + dy, PAL.ink, 255);
        for (let ch = 0; ch < 4; ch++) D.haux(X + dx, Y + dy, ch, 0);
      }
    }
  } else if (!rot && !keepY) {
    for (const i of touched) {
      const lx = (i % BW) - OX, ly = ((i / BW) | 0) - OY, x = sx + lx * f, y = sy + ly;
      D.px(x, y, bufC[i], bufA[i]);
      if (bufE[i] || ENEMY_GLOW) D.aux(x, y, 0, Math.max(bufE[i] || 0, ENEMY_GLOW));
    }
  } else {
    let R = 0;
    for (const i of touched) { const lx = (i % BW) - OX, ly = ((i / BW) | 0) - OY; if (!keepY || keepY(ly)) R = Math.max(R, Math.hypot(lx, ly - pivotY)); }
    R = Math.ceil(R) + 1;
    const c = Math.cos(rot), s = Math.sin(rot), cx = sx, cy = Math.round(sy - lift);
    if (D.hp && ART === 3 && (D.s || 1) === 3) {
      // art res: every art px samples the Scale3x'd figure at its exact rotated position (a smooth rotation with clean
      // diagonals instead of world-px stair steps), so falling bodies and cut halves keep the figure's detail
      const S = 3, cache = new Map(), o9 = new Array(9);
      const get = (x, y) => { const bx = x + OX, by = y + OY; if (bx < 0 || by < 0 || bx >= BW || by >= BH) return null; const i = by * BW + bx; return bufC[i] && bufA[i] > 200 ? bufC[i] : null; };
      for (let dY = -R * S; dY < R * S; dY++) for (let dX = -R * S; dX < R * S; dX++) {
        const dx = (dX + 0.5) / S, dy = (dY + 0.5) / S;
        const ux = dx * c + dy * s, uy = -dx * s + dy * c;
        const fx = ux * f + OX + 0.5, fy = uy + pivotY + OY + 0.5, bx = Math.floor(fx), by = Math.floor(fy);
        if (bx < 0 || by < 0 || bx >= BW || by >= BH) continue;
        const i = by * BW + bx;
        if (!bufC[i] || (keepY && !keepY(by - OY))) continue;
        let blk = cache.get(i);
        if (!blk) { blk = bufA[i] > 200 ? scale3x(get, bx - OX, by - OY, o9).slice() : null; cache.set(i, blk); }
        const q = Math.min(2, Math.floor((fy - by) * S)) * 3 + Math.min(2, Math.floor((fx - bx) * S));
        const col = blk ? blk[q] : bufC[i];
        if (!col) continue;
        const X = cx * S + dX, Y = cy * S + dY;
        D.hp(X, Y, col, blk ? 255 : bufA[i]);
        if (bufE[i]) D.haux(X, Y, 0, bufE[i]);
      }
    } else
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const ux = dx * c + dy * s, uy = -dx * s + dy * c;
      const bx = Math.round(ux * f) + OX, by = Math.round(uy + pivotY) + OY;
      if (bx < 0 || by < 0 || bx >= BW || by >= BH) continue;
      const i = by * BW + bx;
      if (!bufC[i] || (keepY && !keepY(by - OY))) continue;
      D.px(cx + dx, cy + dy, bufC[i], bufA[i]);
      if (bufE[i]) D.aux(cx + dx, cy + dy, 0, bufE[i]);
    }
  }
  if (keep) return;
  clearBuf();
}
function clearBuf() {
  for (const i of touched) { bufC[i] = null; bufE[i] = 0; bufA[i] = 0; }
  touched = [];
  if (AS > 1) { for (const i of aTouched) { aC[i] = null; aE[i] = 0; aA[i] = 0; aT[i] = -1; } aTouched = []; }
}
// Copy the art buffer to an art-scale layer: straight (flipped by facing) or rotated about a pivot, every destination
// art px sampling the figure at its exact rotated position.
function blitArt(D, sx, sy, f, rot, lift, pivotY, keepY) {
  const glowAll = ENEMY_GLOW;
  const write = (X, Y, i) => {
    D.hp(X, Y, aC[i], aA[i]);
    const em = Math.max(aE[i] || 0, glowAll);
    if (em) D.haux(X, Y, 0, em);
    if (D.keepHue) D.haux(X, Y, 1, 150);
  };
  if (!rot && !keepY) {
    for (const i of aTouched) {
      if (!aC[i]) continue;
      const I = (i % ABW) - AOX, J = ((i / ABW) | 0) - AOY;
      write(sx * AS + (f > 0 ? I : AS - 1 - I), sy * AS + J, i);
    }
    return;
  }
  let R = 0;
  for (const i of aTouched) { const I = (i % ABW) - AOX, J = ((i / ABW) | 0) - AOY; if (!keepY || keepY(Math.floor(J / AS))) R = Math.max(R, Math.hypot(I / AS, J / AS - pivotY)); }
  R = Math.ceil(R) + 1;
  const c = Math.cos(rot), s = Math.sin(rot), cy = Math.round(sy - lift);
  for (let dY = -R * AS; dY < R * AS; dY++) for (let dX = -R * AS; dX < R * AS; dX++) {
    const dx = (dX + 0.5) / AS, dy = (dY + 0.5) / AS;
    const ux = dx * c + dy * s, uy = -dx * s + dy * c;
    const X0 = Math.floor(ux * f * AS) + AOX, Y0 = Math.floor((uy + pivotY) * AS) + AOY;
    if (X0 < 0 || Y0 < 0 || X0 >= ABW || Y0 >= ABH) continue;
    const i = Y0 * ABW + X0;
    if (!aC[i] || (keepY && !keepY(Math.floor((Y0 - AOY) / AS)))) continue;
    write(sx * AS + dX, cy * AS + dY, i);
  }
}

function bang(D, x, y, time) {
  // "!" with a dark outline, emissive red
  const pts = [[0, 0], [0, 1], [0, 2], [0, 4]];
  for (const [px, py] of pts) for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) D.px(x + px + ox, y + py + oy, PAL.ink);
  for (const [px, py] of pts) { D.px(x + px, y + py, py === 0 ? PAL.teleHot : PAL.bang); D.aux(x + px, y + py, 0, 255); }
}

// A small camera-gun box on a wall plate or a ceiling stem: red eye, short barrel along the aim.
function drawTurret(D, e, sx, sy, time) {
  const f = e.facing || 1, dead = e.dead, off = e.disabled || dead;
  const ceil = e.mount !== 'wall';
  const P = (x, y, c, em = 0, a = 255) => { D.px(Math.round(x), Math.round(y), c, a); if (em) D.aux(Math.round(x), Math.round(y), 0, em); };
  const x0 = sx - 5, y0 = sy - 8; // the box, 10 x 8
  const tilt = dead ? 2 : 0;
  // mount
  if (ceil) { for (let y = y0 - 2; y < y0 + 1; y++) { P(sx - 1, y, PAL.turS); P(sx, y, PAL.tur); } P(sx - 2, y0 - 2, PAL.turS); P(sx + 1, y0 - 2, PAL.turS); }
  else { const wx = f > 0 ? x0 - 1 : x0 + 10; for (let y = y0 - 1; y <= y0 + 8; y++) { P(wx, y, PAL.turS); P(wx - f, y, PAL.ink); } }
  // box with an ink outline
  for (let j = -1; j <= 8; j++) for (let i = -1; i <= 10; i++) {
    const edge = i < 0 || i > 9 || j < 0 || j > 7;
    const yy = y0 + j + (dead ? Math.round((i - 5) * f * tilt / 10) : 0);
    if (edge) { P(x0 + i, yy, PAL.ink); continue; }
    let c = j === 0 ? PAL.turL : j > 5 ? PAL.turS : PAL.tur;
    if (i === (f > 0 ? 0 : 9)) c = PAL.turS;
    if (j === 3 && (i === 2 || i === 4)) c = PAL.turS; // vents
    P(x0 + i, yy, c);
  }
  // barrel along the aim (droops when dead)
  const d = dead ? { x: f * 0.5, y: 0.87 } : e.aimDir || (ceil ? { x: f * 0.5, y: 0.87 } : { x: f, y: 0 });
  const s = { x: sx, y: ceil ? sy - 3 : sy - 4 };
  for (let t = 2; t <= 7; t += 0.5) { P(s.x + d.x * t, s.y + d.y * t, PAL.gun); P(s.x + d.x * t - d.y, s.y + d.y * t + d.x * 0.5, PAL.gunL); }
  // the eye
  const ex = sx + f * 3, ey = y0 + 2;
  const hot = !off && (e.act === 'aim' || Math.floor(time * 2 + e.seed) % 3 !== 0);
  P(ex, ey, off ? PAL.turOff : hot ? [255, 210, 210] : PAL.turEye, off ? 0 : 255);
  P(ex - f, ey, off ? PAL.turOff : PAL.turEye, off ? 0 : 200);
  if (e.flashT > 0) for (let t = 7; t <= 11; t++) P(s.x + d.x * t, s.y + d.y * t, [255, 240, 200], 255);
  // dead: a crack and the odd spark
  if (dead) {
    P(x0 + 4, y0 + 1, PAL.ink); P(x0 + 5, y0 + 2, PAL.ink); P(x0 + 5, y0 + 3, PAL.ink); P(x0 + 6, y0 + 4, PAL.ink);
    if (Math.floor(e.koT * 9) % 5 === 0 && e.koT < 6) P(x0 + 5 + (Math.floor(e.koT * 13) % 3) - 1, y0 + 8 + (Math.floor(e.koT * 9) % 2), [190, 230, 255], 255);
  }
}

// Turn the rows at the cut into a red stump on both halves.
function paintStump(cutY) {
  if (AS > 1) for (const i of aTouched) {
    if (!aC[i] || aA[i] < 200) continue;
    const J = ((i / ABW) | 0) - AOY, ly = Math.floor(J / AS);
    if (ly === cutY || ly === cutY - 1) { const h = hash2(i % ABW, J); aC[i] = h < 0.3 ? PAL.meat : h < 0.65 ? PAL.stump : PAL.stumpHot; aE[i] = 150; }
  }
  for (const i of touched) {
    if (!bufC[i] || bufA[i] < 200) continue;
    const ly = ((i / BW) | 0) - OY;
    if (ly === cutY || ly === cutY - 1) { bufC[i] = (i % 3 === 0) ? PAL.meat : (i % 2 ? PAL.stump : PAL.stumpHot); bufE[i] = 150; }
  }
}

export function drawEnemy(D, e, sx, sy, time) {
  sx = Math.round(sx); sy = Math.round(sy);
  if (e.kind === 'turret') { drawTurret(D, e, sx, sy, time); drawLaser(D, e, sx, sy); return; }
  if ((sx < -90 || sx > (D.w || W) + 90 || sy < -60 || sy > (D.h || H) + 140) && !e.drop) { drawLaser(D, e, sx, sy); return; } // off screen: no figure to paint
  const pose = computePose(e);
  const R = RIG[e.kind], K = ENEMY_KINDS[e.kind];
  const info = paintBody(e, pose);
  outline(e, pose);
  const f = e.facing || 1;
  if (!e.dead) {
    blit(D, sx, sy, f, 0, 0, 0);
    if (e.staggerT > 0) { // reeling: two stars over the head
      for (let i = 0; i < 2; i++) {
        const an = e.clock * 6 + i * 3.14, x = Math.round(sx + Math.cos(an) * 5), y = Math.round(sy - K.h - 4 + Math.sin(an) * 1.5);
        D.px(x, y, PAL.star); D.aux(x, y, 0, 220);
      }
    }
  } else if (e.cut && e.upper) {
    const cutY = R.hip - 1;
    paintStump(cutY);
    // lower half: legs and belt, ragdolling as e
    blit(D, sx, sy, f, e.rot || 0.0001, lowerLift(e), R.hip / 2, (ly) => ly >= cutY, true);
    // upper half: flying piece
    const u = e.upper, ux = Math.round(u.x + (sx - e.x)), uy = Math.round(u.y + (sy - e.y));
    blit(D, ux, uy, f, u.rot || 0.0001, 0, upperPivot(e), (ly) => ly < cutY);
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
    if (e.kind === 'brute') drawPipe(P, bx, by, d.rot, 0);
    else drawWeapon(P, e.kind, bx, by - (d.rest ? (e.kind === 'thug' ? 2 : 1) : 0), d.rot, 0, 0, 0);
  }
  // notice "!" and the gunman's laser (screen space)
  if (e.state === 'notice') {
    const hop = Math.round(Math.max(0, e.timer / ET.NOTICE) * 2);
    bang(D, sx, sy - K.h - 10 - hop, time);
  }
  drawLaser(D, e, sx, sy);
}
// The aim line (gunman, turret): shimmering while it tracks, solid and bright for the last `lock` seconds.
function drawLaser(D, e, sx, sy) {
  if (e.aim) {
    const m = muzzle(e), ox = sx - e.x, oy = sy - e.y;
    const x0 = Math.round(m.x + ox), y0 = Math.round(m.y + oy), x1 = Math.round(e.aim.x + ox), y1 = Math.round(e.aim.y + oy);
    const K2 = ENEMY_KINDS[e.kind], locked = e.actT <= K2.lock;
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
  // the split-second glint: a white star flares on the muzzle for the last `lock` seconds before any gun fires
  if (e.act === 'aim' && !e.dead) {
    const K2 = ENEMY_KINDS[e.kind];
    if (e.actT <= K2.lock) {
      const m = muzzle(e), gx = Math.round(m.x + sx - e.x), gy = Math.round(m.y + sy - e.y);
      const k = 1 - Math.max(0, e.actT) / K2.lock, r = 2 + Math.round(3 * k);
      D.px(gx, gy, [255, 255, 255]); D.aux(gx, gy, 0, 255);
      for (let i = 1; i <= r; i++) for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = i < r ? [255, 250, 220] : [255, 200, 120];
        D.px(gx + ux * i, gy + uy * i, c, 255 - i * 30); D.aux(gx + ux * i, gy + uy * i, 0, 255 - i * 30);
      }
      for (const [ux, uy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { D.px(gx + ux, gy + uy, [255, 240, 200], 200); D.aux(gx + ux, gy + uy, 0, 200); }
    }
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
