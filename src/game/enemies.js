// Enforcers and lookouts: patrol, notice (light-based vision + noise), suspicion, chase, search, return.
import { T } from './tuning.js';
import { approach, clamp, sign } from '../engine/core.js';
import { moveX, moveY, onGround, lineOfSight, lightLevel, overlapsSolid } from './world.js';
import { hex, shade } from '../engine/painter.js';

export function createEnemy(def) {
  return {
    ...def, x0: def.x, y0: def.y, w: def.kind === 'enforcer' ? 12 : 8, h: def.kind === 'enforcer' ? 40 : 34,
    vx: 0, vy: 0, facing: def.face || 1, state: 'patrol', sus: 0, timer: 0, lastSeen: null, lostT: 0,
    turnT: def.turnEvery || 0, anim: 0, loot0: def.loot, smoke: Math.random() * 10,
  };
}

export function resetEnemy(e) {
  Object.assign(e, { x: e.x0, y: e.y0, vx: 0, vy: 0, facing: e.face || 1, state: 'patrol', sus: 0, timer: 0, lostT: 0, lastSeen: null, turnT: e.turnEvery || 0 });
}

export function enemyEye(e) { return { x: e.x + e.facing * 3, y: e.y - e.h + 6 }; }

// Flashlight for lookouts (a real light: it lights the scene and it is what they see with).
export function enemyLights(e, time) {
  const out = [];
  if (e.kind === 'lookout') {
    const dx = e.facing, dy = 0.28, n = Math.hypot(dx, dy);
    out.push({ x: e.x + e.facing * 5, y: e.y - 20, radius: 150, r: 1.5, g: 1.35, b: 1.0, haze: 1.4, cone: 0.9, dirX: dx / n, dirY: dy / n, flash: true });
    // a dim cool glow on the lookout's own body so he never hides in the dark (the beam alone lit only what he looked at)
    out.push({ x: e.x - e.facing * 2, y: e.y - 14, radius: 22, r: 0.55, g: 0.7, b: 0.9, haze: 0.5, shadow: false, flash: true });
  } else {
    const flick = 0.75 + 0.25 * Math.sin(time * 3 + e.smoke);
    out.push({ x: e.x + e.facing * 4, y: e.y - e.h + 9, radius: 14, r: 1.6 * flick, g: 0.5 * flick, b: 0.1, haze: 0.6, shadow: false });
    out.push({ x: e.x, y: e.y - 12, radius: 24, r: 0.55, g: 0.6, b: 0.8, haze: 0.4, shadow: false, flash: true }); // body glow: never lost in the dark
  }
  return out;
}

export function canSee(e, p, room, lights) {
  if (p.caught) return 0;
  const eye = enemyEye(e);
  const dx = p.x - e.x, dy = (p.y - 7) - eye.y;
  if (sign(dx) !== e.facing && Math.abs(dx) > 6) return 0;
  if (Math.abs(dy) > T.SEE_DY + (e.kind === 'lookout' ? 30 : 0)) return 0;
  // a narrow eye-level cone: the further away, the more it opens, but only a little
  if (Math.abs(dy) > 12 + Math.abs(dx) * T.SEE_SLOPE && !(e.kind === 'lookout' && e.beam && inBeam(e.beam, p.x, p.y - 7))) return 0;
  const vis = p.visibility;
  let range = T.SEE_BASE + T.SEE_LIGHT * Math.min(1, vis * 2);
  if (p.sneaking) range *= T.SNEAK_SEE_MULT;
  if (p.hidden) range = T.HIDDEN_SEE;
  if (e.kind === 'lookout') {
    // in the beam = seen far away
    const beam = e.beam;
    if (beam && inBeam(beam, p.x, p.y - 7)) range = Math.max(range, 130);
  }
  const d = Math.hypot(dx, dy);
  if (d > range) return 0;
  if (!lineOfSight(room, eye.x, eye.y, p.x, p.y - 8)) return 0;
  return clamp(1.2 - d / range, 0.25, 1);
}

function inBeam(l, x, y) {
  const dx = x - l.x, dy = y - l.y, d = Math.hypot(dx, dy);
  if (d > l.radius) return false;
  return (dx * l.dirX + dy * l.dirY) / (d || 1) > l.cone;
}

export function updateEnemy(e, p, room, lights, dt, events, time) {
  const walk = e.kind === 'enforcer' ? T.ENFORCER_WALK : T.LOOKOUT_WALK;
  const chase = e.kind === 'enforcer' ? T.ENFORCER_CHASE : T.LOOKOUT_CHASE;
  e.beam = e.kind === 'lookout' ? enemyLights(e, time)[0] : null;
  const seen = e.dazed > 0 ? 0 : canSee(e, p, room, lights);
  e.seeing = seen > 0;
  let targetVx = 0;

  if (e.state === 'chase') {
    if (seen) { e.lastSeen = { x: p.x, y: p.y }; e.lostT = 0; } else e.lostT += dt;
    const tx = e.lastSeen ? e.lastSeen.x : p.x;
    if (Math.abs(tx - e.x) > 3) { e.facing = sign(tx - e.x); targetVx = e.facing * chase; }
    // hop small ledges
    if (onGround(room, e) && overlapsSolid(room, e.x + e.facing * 3, e.y - 2, e.w, 10) && !overlapsSolid(room, e.x + e.facing * 3, e.y - 20, e.w, 10)) e.vy = -230;
    if (e.lostT > T.LOSE_TIME) { e.state = 'search'; e.timer = T.SEARCH_TIME; e.sus = 0.6; events.push({ type: 'lost', e }); }
  } else if (e.state === 'search') {
    e.timer -= dt;
    e.flipT = (e.flipT || 0) - dt;
    if (e.flipT <= 0) { e.facing = -e.facing; e.flipT = 0.6; }
    if (seen) e.sus += dt * T.SUSPECT_RATE * 2;
    if (e.timer <= 0) e.state = 'return';
  } else {
    // patrol / idle / return
    if (seen) {
      // about 1 s to "!" up close in full light, about 2 s at the edge: always time to duck away
      e.sus += dt * T.SUSPECT_RATE * (1 + seen);
      e.lastSeen = { x: p.x, y: p.y };
      e.state = e.sus > 0.35 ? 'suspicious' : e.state;
    } else e.sus = Math.max(0, e.sus - dt * T.SUSPECT_DECAY);
    if (e.state === 'suspicious') {
      if (e.lastSeen) e.facing = sign(e.lastSeen.x - e.x) || e.facing;
      if (!seen && e.sus < 0.2) e.state = 'return';
      else if (e.lastSeen && !seen) targetVx = e.facing * walk * 0.8;
    } else if (e.state === 'return') {
      const home = e.patrol ? clamp(e.x, e.patrol[0], e.patrol[1]) : e.x0;
      if (Math.abs(home - e.x) > 2) { e.facing = sign(home - e.x); targetVx = e.facing * walk; } else { e.state = 'patrol'; if (e.face) e.facing = e.face; }
    } else if (e.patrol) {
      if (e.timer > 0) e.timer -= dt;
      else {
        targetVx = e.facing * walk;
        if ((e.facing > 0 && e.x >= e.patrol[1]) || (e.facing < 0 && e.x <= e.patrol[0])) { e.facing = -e.facing; e.timer = 1.6; }
      }
    } else if (e.turnEvery) {
      e.turnT -= dt;
      if (e.turnT <= 0) { e.facing = -e.facing; e.turnT = e.turnEvery; }
    }
    if (e.sus >= 1) { e.state = 'chase'; e.lostT = 0; events.push({ type: 'alert', e }); }
  }

  if (e.dazed > 0) { targetVx = 0; if (e.state === 'chase') e.lostT += dt; }
  e.vx = approach(e.vx, targetVx, 600 * dt);
  e.vy = Math.min(e.vy + 830 * dt, 330);
  if (moveX(room, e, e.vx * dt)) e.vx = 0;
  if (moveY(room, e, e.vy * dt)) e.vy = 0;
  e.anim += Math.abs(e.vx) * dt * 0.09;

  // catch
  if (!p.caught && !(e.dazed > 0) && !(p.dashT > 0) && Math.abs(p.x - e.x) < (e.w + p.w) / 2 && p.y > e.y - e.h && p.y - p.h < e.y) {
    if (e.state === 'chase') events.push({ type: 'caught', e });
  }
}

export function hearNoise(e, x, y, radius) {
  const d = Math.hypot(e.x - x, e.y - y);
  if (d > radius || e.state === 'chase') return;
  e.sus = Math.min(0.6, Math.max(e.sus, 0.3) + T.NOISE_SUSPECT * (1 - d / radius)); // noise turns heads, never alerts alone
  e.lastSeen = { x, y };
  e.facing = sign(x - e.x) || e.facing;
  if (e.state === 'patrol' || e.state === 'return') e.state = 'suspicious';
}

const EC = {
  suit: hex('#1e1e26'), suitLight: hex('#2c2c36'), shirt: hex('#8a7a84'), skin: hex('#9a6a52'), hair: hex('#0e0e12'),
  glasses: hex('#08080a'), umbrella: hex('#16161c'), umbrellaEdge: hex('#2a2a34'), chain: hex('#c8a040'),
  wallet: hex('#6a3a24'), hood: hex('#23232c'), hoodLight: hex('#30303a'), pants: hex('#1a1a22'), shoe: hex('#0a0a0c'),
  flash: hex('#d8d8d0'), ember: hex('#ff7020'),
};

export function drawEnemy(D, e, sx, sy, time) {
  sx = Math.round(sx); sy = Math.round(sy);
  const f = e.facing;
  const px = (dx, dy, c) => D.px(sx + dx * f, sy + dy, c);
  const walking = Math.abs(e.vx) > 4;
  const ph = e.anim * 2;
  const sw = walking ? Math.round(Math.sin(ph) * (e.state === 'chase' ? 4 : 2)) : 0;
  if (e.kind === 'enforcer') {
    // legs
    for (let y = -14; y <= -1; y++) { px(-2 + Math.round(sw * (y + 14) / 14), y, EC.suit); px(-3 + Math.round(sw * (y + 14) / 14), y, EC.suit); px(2 - Math.round(sw * (y + 14) / 14), y, EC.pants); px(3 - Math.round(sw * (y + 14) / 14), y, EC.pants); }
    px(-3 + sw, 0, EC.shoe); px(-2 + sw, 0, EC.shoe); px(-1 + sw, 0, EC.shoe); px(2 - sw, 0, EC.shoe); px(3 - sw, 0, EC.shoe); px(4 - sw, 0, EC.shoe);
    // torso: big, heavy
    for (let y = -32; y <= -14; y++) for (let x = -6; x <= 6; x++) {
      const round = (y < -29 && Math.abs(x) > 4) ? false : true;
      if (round) px(x, y, x * f < -3 ? EC.suit : EC.suitLight);
    }
    // open collar + chain
    for (let y = -32; y <= -26; y++) { px(1, y, EC.shirt); px(2, y, EC.shirt); }
    px(1, -27, EC.chain); px(2, -28, EC.chain);
    // wallet in back pocket
    if (e.loot > 0) { px(-6, -15, EC.wallet); px(-6, -16, EC.wallet); px(-5, -15, EC.wallet); }
    // head
    for (let y = -40; y <= -33; y++) for (let x = -3; x <= 3; x++) px(x, y, y < -38 ? EC.hair : EC.skin);
    px(-3, -38, EC.hair); px(-3, -37, EC.hair);
    px(1, -37, EC.glasses); px(2, -37, EC.glasses); px(3, -37, EC.glasses); px(4, -37, EC.glasses);
    // cigarette ember
    px(4, -34, EC.shirt); px(5, -34, EC.ember); D.aux(sx + 5 * f, sy - 34, 0, 255);
    // umbrella arm + canopy (held up, unless chasing)
    if (e.state !== 'chase') {
      for (let y = -48; y <= -24; y++) px(-4, y, EC.umbrellaEdge);
      for (let x = -16; x <= 12; x++) {
        const t = (x + 2) / 14, dome = Math.round(Math.sqrt(Math.max(0, 1 - t * t)) * 6);
        for (let y = -48 - dome; y <= -47; y++) px(x, y, y === -48 - dome ? EC.umbrellaEdge : EC.umbrella);
        if ((x + 16) % 7 === 0) px(x, -46, EC.umbrellaEdge);
      }
    } else {
      // arms reaching forward
      for (let x = 3; x <= 9; x++) { px(x, -26, EC.suitLight); px(x, -25, EC.suit); }
      px(10, -26, EC.skin); px(10, -25, EC.skin);
    }
  } else {
    // lookout: thin, hood, flashlight
    for (let y = -12; y <= -1; y++) { px(-2 + Math.round(sw * (y + 12) / 12), y, EC.pants); px(1 - Math.round(sw * (y + 12) / 12), y, EC.pants); }
    px(-2 + sw, 0, EC.shoe); px(-1 + sw, 0, EC.shoe); px(1 - sw, 0, EC.shoe); px(2 - sw, 0, EC.shoe);
    for (let y = -26; y <= -12; y++) for (let x = -3; x <= 3; x++) px(x, y, x * f < -1 ? EC.hood : EC.hoodLight);
    for (let y = -34; y <= -27; y++) for (let x = -3; x <= 3; x++) if (x * x + (y + 30) ** 2 <= 13) px(x, y, EC.hood);
    px(1, -30, EC.skin); px(2, -30, EC.skin); px(2, -29, EC.skin);
    // arm + flashlight
    for (let x = 1; x <= 5; x++) px(x, -20 + (x > 3 ? 1 : 0), EC.hoodLight);
    px(6, -19, EC.flash); px(7, -19, EC.flash); D.aux(sx + 7 * f, sy - 19, 0, 255);
    if (e.loot > 0) { px(-3, -13, EC.wallet); px(-3, -14, EC.wallet); }
  }
}
