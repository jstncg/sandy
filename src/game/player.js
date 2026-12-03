// Kit: controller (game-feel numbers in tuning.js) and a procedural pixel rig drawn every frame.
// Katana Zero style controls: slash toward the aim (the first slash of each airtime is a strong lunge, the air
// mobility), dodge roll on S/Down, wall slide + wall jump, walk on Ctrl, fast fall on Down in the air.
// While time is slowed (p.slowmo, set by main) and during a lunge, Kit leaves Sandevistan afterimages.
import { T } from './tuning.js';
import { approach, clamp, sign, TILE } from '../engine/core.js';
import { moveX, moveY, onGround, overlapsSolid, tileAt, SOLID, ONEWAY } from './world.js';
import { hex, shade } from '../engine/painter.js';

const DEG = Math.PI / 180, TAU = Math.PI * 2;
const COL = {
  coat: hex('#c8962e'), coatDark: hex('#8a6420'), coatLight: hex('#e0b850'), coatShine: hex('#f2d27a'),
  clasp: hex('#5a3e18'), face: hex('#2a2024'), skin: hex('#c89070'), eye: hex('#f0e8d8'),
  bootL: hex('#a8323a'), bootLHi: hex('#d0545a'), bootR: hex('#2e5a9a'), bootRHi: hex('#4e80c4'), sole: hex('#1c1820'),
  pouch: hex('#6a4a30'), coin: hex('#f0d070'), legs: hex('#2a2a3a'),
  scab: hex('#26202e'), grip: hex('#5a3848'), pommel: hex('#c8c8d4'),
  steel: hex('#d8dce8'), steelDark: hex('#8a90a4'), edge: hex('#ff50d2'),
};
const ARC = { core: [255, 246, 255], mag: [255, 60, 205], cyan: [70, 228, 255] };

export function createPlayer(x, y) {
  return {
    x, y, w: T.HIT_W, h: T.HIT_H, vx: 0, vy: 0, facing: 1,
    grounded: false, coyote: 0, buffer: 0, jumping: false, lastVy: 0,
    wallDir: 0, wallCoyote: 0, wallLock: 0, lastWall: 0,
    abilities: { dash: true, walljump: true },
    // dashes = the strong air lunge (1 per airtime); dashT = time left in the lunge
    dashes: 1, dashT: 0, dashDir: null, freeze: 0, invuln: 0, refillT: 0, fling: 0,
    slash: null, slashCD: 0, slashBuf: 0, slashFlip: false,
    roll: 0, rollDir: 1, rollCD: 0,
    ghosts: [], ghostT: 0, slowmo: false,
    held: null, // 'bottle' | 'knife' | 'brick' | null, set by main; drawn in Kit's hand
    walking: false, sneaking: false, fastFall: false,
    anim: 0, landT: 0, hem: 0, caught: false, caughtT: 0, dropThrough: 0, noiseT: 0,
    hidden: false, visibility: 0, stealT: 0, stealTarget: null,
    grapple: null, aimTarget: null, // the grapple is gone; kept null so old checks read false
  };
}

// Grapple removed. Kept as a no-op so an old import still resolves; remove once main.js no longer imports it.
export function reachable() { return []; }

// Unit aim vector from Kit's centre: the world mouse when it is on the canvas, else held keys, else facing.
export function aimVector(p, input, cam) {
  const m = input && input.mouse;
  if (m && m.seen && cam) {
    const dx = m.x + cam.x - p.x, dy = m.y + cam.y - (p.y - 7), l = Math.hypot(dx, dy);
    if (l > 1.5) return { x: dx / l, y: dy / l };
  }
  const dx = (input.right() ? 1 : 0) - (input.left() ? 1 : 0), dy = (input.down() ? 1 : 0) - (input.up() ? 1 : 0);
  if (dx || dy) { const l = Math.hypot(dx, dy); return { x: dx / l, y: dy / l }; }
  return { x: p.facing, y: 0 };
}

// Restore the strong lunge (main calls this on a kill or a lantern; landing and walls call it here).
export function refillDash(p) {
  if (p.dashes < 1) { p.dashes = 1; p.refillT = 0.25; }
}

export function slashActive(p) { return !!(p.slash && !p.caught && p.slash.t < T.SLASH_ACTIVE); }

// Is the point (x, y), with radius r, inside the active slash sector?
export function slashHit(p, x, y, r = 0) {
  if (!slashActive(p)) return false;
  const dx = x - p.x, dy = y - (p.y - 7), d = Math.hypot(dx, dy);
  if (d - r > T.SLASH_RANGE) return false;
  if (d <= r + 4) return true;
  const c = clamp((dx * p.slash.dx + dy * p.slash.dy) / d, -1, 1);
  return Math.acos(c) <= T.SLASH_HALF_ANGLE * DEG + Math.asin(Math.min(1, r / d));
}

const headroom = (room, p) => !overlapsSolid(room, p.x, p.y, p.w, T.HIT_H);

// Standing on a one-way platform with no solid tile under either foot.
function onOneWayOnly(room, p) {
  const ty = Math.floor((p.y + 0.5) / TILE);
  let one = false;
  for (const x of [p.x - p.w / 2 + 0.5, p.x + p.w / 2 - 0.5]) {
    const t = tileAt(room, Math.floor(x / TILE), ty);
    if (t === SOLID) return false;
    if (t === ONEWAY) one = true;
  }
  return one;
}

function startSlash(p, input, room, cam, events) {
  const a = aimVector(p, input, cam);
  if (p.roll > 0) endRoll(p);
  p.slashFlip = !p.slashFlip;
  p.slash = { t: 0, dur: T.SLASH_TIME, dx: a.x, dy: a.y, hit: new Set(), flip: p.slashFlip };
  p.slashCD = T.SLASH_COOLDOWN;
  if (Math.abs(a.x) > 0.15) p.facing = sign(a.x);
  const launch = p.grounded ? a.y < -T.SLASH_LAUNCH_DY : true;
  let boost = false;
  if (launch && p.dashes > 0 && p.dashT <= 0) {
    // the strong lunge: velocity held for LUNGE_TIME, gravity off, invulnerable, a tiny hit-freeze first
    boost = true; p.dashes = 0;
    p.vx = a.x * T.SLASH_BOOST; p.vy = a.y * T.SLASH_BOOST;
    p.dashT = T.LUNGE_TIME; p.dashDir = { x: a.x, y: a.y }; p.freeze = T.LUNGE_FREEZE;
    p.invuln = Math.max(p.invuln, T.LUNGE_FREEZE + T.LUNGE_INVULN);
    p.jumping = false; p.fling = 0; p.wallLock = 0;
  } else if (p.grounded) {
    const hx = Math.abs(a.x) > 0.15 ? sign(a.x) : p.facing;
    p.vx = hx * T.SLASH_GROUND_LUNGE * Math.max(0.5, Math.abs(a.x)) + p.vx * 0.35;
  } else if (p.dashT <= 0) {
    // later air slashes: a small push along the aim and a short float
    p.vx = p.vx * 0.6 + a.x * T.SLASH_PUSH;
    if (a.y > 0.5) p.vy = Math.max(p.vy, a.y * T.SLASH_PUSH * 1.4);
    else if (p.vy > 0) p.vy *= T.SLASH_AIR_FLOAT;
    if (Math.abs(p.vx) > T.RUN) p.fling = 1;
  }
  events.push({ type: 'slash', x: p.x, y: p.y, cx: p.x, cy: p.y - 7, dx: a.x, dy: a.y, boost });
}

function endLunge(p) {
  p.dashT = 0;
  p.vx *= T.LUNGE_KEEP;
  p.vy *= p.vy < 0 ? T.LUNGE_KEEP_UP : T.LUNGE_KEEP;
  if (Math.abs(p.vx) > T.RUN) p.fling = 1;
}

function startRoll(p, d, events) {
  p.roll = T.ROLL_TIME; p.rollDir = d; p.facing = d; p.h = T.SLIDE_H;
  p.vx = d * T.ROLL_SPEED; p.invuln = Math.max(p.invuln, T.ROLL_TIME);
  events.push({ type: 'roll', x: p.x, y: p.y, dir: d });
}

function endRoll(p) { p.roll = 0; p.h = T.HIT_H; p.rollCD = T.ROLL_COOLDOWN; }

// Horizontal move that steps up over a lip of up to 4 px (lunges clip ledge corners instead of stopping dead).
function moveXStep(room, p, dx) {
  if (!moveX(room, p, dx)) return false;
  const s = sign(dx);
  for (let k = 1; k <= 4; k++) {
    if (!overlapsSolid(room, p.x + s, p.y - k, p.w, p.h) && !overlapsSolid(room, p.x, p.y - k, p.w, p.h)) {
      p.y -= k; moveX(room, p, s); return false;
    }
  }
  return true;
}

// Rising into a ceiling corner: nudge sideways up to CORNER px. Returns true if nudged.
function cornerNudge(room, p) {
  for (let k = 1; k <= T.CORNER; k++) for (const d of [-1, 1]) {
    if (!overlapsSolid(room, p.x + d * k, p.y - 1, p.w, p.h)) { p.x += d * k; return true; }
  }
  return false;
}

export function updatePlayer(p, input, room, dt, events, cam) {
  stepPlayer(p, input, room, dt, events, cam);
  trackGhosts(p, dt);
}

function stepPlayer(p, input, room, dt, events, cam) {
  p.invuln = Math.max(0, p.invuln - dt);
  p.refillT = Math.max(0, p.refillT - dt);
  // read this step's presses first so a press during the hit-freeze is kept
  p.slashBuf = input.slashPressed && input.slashPressed() ? T.ACTION_BUFFER : p.slashBuf - dt;
  p.buffer = input.jumpPressed() ? T.BUFFER : p.buffer - dt;
  const rollPressed = !!(input.rollPressed && input.rollPressed());

  if (p.caught) { // knocked flat: slide to a stop under gravity
    p.caughtT += dt; p.slash = null; p.dashT = 0; p.roll = 0; p.freeze = 0;
    p.grounded = onGround(room, p);
    p.vx = approach(p.vx, 0, (p.grounded ? 500 : 120) * dt);
    p.vy = Math.min(p.vy + T.GRAVITY * dt, T.MAX_FALL);
    if (moveX(room, p, p.vx * dt)) p.vx *= -0.3;
    if (moveY(room, p, p.vy * dt)) p.vy = 0;
    return;
  }
  p.caughtT = 0;

  if (p.slash) { if (p.freeze <= 0) p.slash.t += dt; if (p.slash.t >= p.slash.dur) p.slash = null; }
  p.slashCD -= dt; p.rollCD -= dt;
  if (p.freeze > 0) { p.freeze -= dt; return; } // hit-pause at the start of a lunge

  const wasGrounded = p.grounded;
  p.grounded = onGround(room, p);
  if (p.grounded) {
    p.coyote = T.COYOTE; p.fling = 0;
    if (!wasGrounded && p.vy >= 0) { p.landT = 0.12; events.push({ type: 'land', x: p.x, y: p.y, v: p.lastVy || 0 }); }
    if (p.dashT <= 0 && p.dashes < 1) p.dashes = 1;
  } else p.coyote -= dt;
  p.dropThrough = Math.max(0, p.dropThrough - dt);

  const dir = (input.right() ? 1 : 0) - (input.left() ? 1 : 0);
  p.walking = !!(input.walkHeld && input.walkHeld());
  p.sneaking = p.walking && p.grounded;

  // slash (buffered); a roll under a low ceiling can't be cancelled into a standing slash
  if (p.slashBuf > 0 && p.slashCD <= 0 && !(p.roll > 0 && !headroom(room, p))) {
    p.slashBuf = 0;
    startSlash(p, input, room, cam, events);
    if (p.freeze > 0) { p.lastVy = p.vy; return; }
  }

  // the strong lunge: straight line at fixed speed; Jump cancels it into a wall jump or a coyote jump
  if (p.dashT > 0) {
    p.dashT -= dt;
    let wallNear = false;
    for (const d of [-1, 1]) if (overlapsSolid(room, p.x + d * 2, p.y - 2, p.w, p.h - 4)) wallNear = true;
    if (p.buffer > 0 && ((p.coyote > 0 && p.dashDir.y > -0.3) || (wallNear && !p.grounded))) endLunge(p);
    else {
      if (moveXStep(room, p, p.vx * dt)) p.vx = 0;
      if (moveY(room, p, p.vy * dt)) { if (!(p.vy < 0 && cornerNudge(room, p))) p.vy = 0; }
      if (p.dashT <= 0) endLunge(p);
      p.lastVy = p.vy;
      animate(p, dt);
      return;
    }
  }

  // roll (S/Down on the ground). Standing still on a one-way platform, Down drops through instead.
  if (rollPressed && p.grounded && p.roll <= 0 && p.rollCD <= 0) {
    if (!dir && onOneWayOnly(room, p)) p.dropThrough = 0.2;
    else startRoll(p, dir || p.facing, events);
  }
  if (input.down() && input.jumpPressed() && p.grounded && onOneWayOnly(room, p)) { p.dropThrough = 0.2; p.buffer = 0; }

  if (p.roll > 0) {
    p.roll -= dt;
    const k = clamp(1 - p.roll / T.ROLL_TIME, 0, 1);
    p.vx = p.rollDir * (T.ROLL_SPEED + (T.ROLL_END_SPEED - T.ROLL_SPEED) * k);
    p.invuln = Math.max(p.invuln, p.roll);
    const head = headroom(room, p);
    if (p.buffer > 0 && p.coyote > 0 && head) { endRoll(p); p.fling = 1; } // roll-jump: the jump below keeps the roll speed
    else if (!p.grounded && head) endRoll(p); // rolled off a ledge
    else if (p.roll <= 0) { if (head) endRoll(p); else p.roll = 0.05; } // stay curled under a low ceiling
  } else if (p.h !== T.HIT_H) {
    if (headroom(room, p)) p.h = T.HIT_H; else { p.roll = 0.05; p.rollDir = p.facing; }
  }

  // horizontal control
  if (p.roll <= 0) {
    const max = p.walking && p.grounded ? T.WALK : T.RUN;
    const air = p.grounded ? 1 : T.AIR_MULT;
    const sl = p.slash && p.slash.t < T.SLASH_ACTIVE + 0.03 ? T.SLASH_CONTROL : 1;
    if (p.wallLock > 0) p.wallLock -= dt;
    else if (p.fling && !p.grounded && (dir === 0 || dir === sign(p.vx)) && Math.abs(p.vx) > max) {
      p.vx = approach(p.vx, dir * max, T.CARRY_DRAG * dt); // keep lunge momentum, fade it
    } else if (dir !== 0) {
      const turning = sign(p.vx) !== dir && p.vx !== 0;
      p.vx = approach(p.vx, dir * max, (turning ? T.TURN : T.ACCEL) * air * sl * dt);
      if (!p.slash) p.facing = dir;
    } else p.vx = approach(p.vx, 0, T.DECEL * air * sl * dt);
  }

  // wall contact (refills the lunge)
  p.wallDir = 0;
  if (!p.grounded && p.abilities.walljump !== false && p.roll <= 0) {
    for (const d of [-1, 1]) if (overlapsSolid(room, p.x + d * 1.5, p.y - 2, p.w, p.h - 4)) p.wallDir = d;
    if (p.wallDir) { p.wallCoyote = T.WALL_COYOTE; p.lastWall = p.wallDir; refillDash(p); } else p.wallCoyote -= dt;
  }

  // jump
  if (p.buffer > 0) {
    if (p.coyote > 0 && p.roll <= 0) {
      p.vy = -T.JUMP; p.coyote = 0; p.buffer = 0; p.jumping = true;
      events.push({ type: 'jump', x: p.x, y: p.y });
    } else if (p.abilities.walljump !== false && (p.wallDir || p.wallCoyote > 0) && !p.grounded) {
      const wd = p.wallDir || p.lastWall || 1, away = dir === -wd;
      p.vx = -wd * (away ? T.WALL_JUMP_AWAY_VX : T.WALL_JUMP_VX); p.vy = -T.WALL_JUMP_VY; p.facing = -wd;
      p.wallLock = away ? T.WALL_JUMP_LOCK * 1.5 : T.WALL_JUMP_LOCK;
      p.buffer = 0; p.wallCoyote = 0; p.jumping = false; p.fling = 0; // wall jumps are fixed height (no jump cut)
      events.push({ type: 'walljump', x: p.x, y: p.y, dir: -wd });
    }
  }
  if (p.jumping && !input.jumpHeld() && p.vy < 0) { p.vy *= T.JUMP_CUT; p.jumping = false; }
  if (p.vy >= 0) p.jumping = false;

  // gravity: apex hang while Jump is held, fast fall while Down is held
  let g = T.GRAVITY, maxFall = T.MAX_FALL;
  if (!p.grounded && Math.abs(p.vy) < T.APEX_V && input.jumpHeld()) g *= T.APEX_G;
  p.fastFall = !p.grounded && input.down() && p.vy > -40;
  if (p.fastFall) { g *= T.FAST_FALL_G; maxFall = T.FAST_FALL; }
  if (p.vy < maxFall) p.vy = Math.min(p.vy + g * dt, maxFall);
  else p.vy = approach(p.vy, maxFall, 900 * dt);
  if (p.wallDir && !p.fastFall && dir !== -p.wallDir && p.vy > T.WALL_SLIDE_MAX) p.vy = approach(p.vy, T.WALL_SLIDE_MAX, 2400 * dt);

  // mantle: pushing into a wall whose top is level with Kit's body pops Kit up onto the ledge
  if (!p.grounded && dir && p.roll <= 0 && p.vy > -140 && p.vy < 20 && !input.down() && overlapsSolid(room, p.x + dir * 1.5, p.y - 1, p.w, 2)) {
    const lx = p.x + dir * (p.w + 1);
    for (let up = 1; up <= p.h - 1; up++) {
      const ny = Math.floor(p.y) - up;
      if (overlapsSolid(room, lx, ny, p.w, p.h) || !overlapsSolid(room, lx, ny + 1, p.w, 1)) continue;
      if (overlapsSolid(room, p.x, ny, p.w, p.h)) break;
      p.x = lx; p.y = ny; p.vy = 0; p.vx = dir * 30; p.jumping = false;
      events.push({ type: 'land', x: p.x, y: p.y, v: 0 });
      break;
    }
  }

  // move
  p.lastVy = p.vy;
  if (moveX(room, p, p.vx * dt)) p.vx = 0;
  if (moveY(room, p, p.vy * dt)) { if (!(p.vy < 0 && cornerNudge(room, p))) p.vy = 0; }
  if (p.y > room.h + 40) { p.y = room.start.y; p.x = room.start.x; }
  animate(p, dt);
}

function animate(p, dt) {
  p.anim += Math.abs(p.vx) * dt * 0.12;
  p.landT = Math.max(0, p.landT - dt);
  const hemTo = -p.vx * 0.04;
  p.hem += (clamp(hemTo, -2, 2) - p.hem) * Math.min(1, dt * 10);
}

// Afterimages: a pose snapshot every GHOST_EVERY while time is slowed or Kit is lunging.
function trackGhosts(p, dt) {
  if (p.ghosts.length) p.ghosts = p.ghosts.filter((g) => (g.life -= dt) > 0);
  if (p.caught || !(p.slowmo || p.dashT > 0 || p.freeze > 0)) { p.ghostT = 0; return; }
  p.ghostT -= dt;
  if (p.ghostT > 0) return;
  p.ghostT = T.GHOST_EVERY;
  const last = p.ghosts[p.ghosts.length - 1];
  if (last && !p.slash && last.facing === p.facing && Math.abs(last.x - p.x) + Math.abs(last.y - p.y) < 1) return;
  p.ghosts.push({
    x: p.x, y: p.y, facing: p.facing, anim: p.anim, vx: p.vx, vy: p.vy, grounded: p.grounded, landT: p.landT,
    hem: p.hem, roll: p.roll, rollDir: p.rollDir, h: p.h, wallDir: p.wallDir, walking: p.walking, held: p.held,
    fastFall: p.fastFall, caught: false,
    slash: p.slash ? { t: p.slash.t, dur: p.slash.dur, dx: p.slash.dx, dy: p.slash.dy, flip: p.slash.flip } : null,
    life: T.GHOST_LIFE, max: T.GHOST_LIFE,
  });
  if (p.ghosts.length > T.GHOST_MAX) p.ghosts.shift();
}

// ---------------------------------------------------------------- drawing

const GHOST_STOPS = [[0, [150, 255, 125]], [0.3, [60, 240, 232]], [0.65, [255, 70, 220]], [1, [125, 40, 205]]];
function ghostColor(a) {
  for (let i = 1; i < GHOST_STOPS.length; i++) {
    const [t1, c1] = GHOST_STOPS[i], [t0, c0] = GHOST_STOPS[i - 1];
    if (a <= t1) { const k = (a - t0) / (t1 - t0); return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k]; }
  }
  return GHOST_STOPS[GHOST_STOPS.length - 1][1];
}

// Slash sweep: from one edge of the sector to the other with a snappy ease-out; alternates direction each slash.
function sweep(sl) {
  const aim = Math.atan2(sl.dy, sl.dx), half = T.SLASH_HALF_ANGLE * DEG;
  const dir = (sl.dx >= 0 ? 1 : -1) * (sl.flip ? -1 : 1);
  const te = sl.t + 1 / 60; // show the first sliver on the frame the slash starts
  const u = Math.min(1, te / T.SLASH_ACTIVE), lead = 1 - (1 - u) ** 3;
  const start = aim - half * dir;
  return { start, dir, half, lead, te, ang: start + dir * 2 * half * lead };
}

// Draw Kit into the dynamic layer at screen coords (sx, sy = feet): afterimages, Kit, the slash arc, the lunge cue.
export function drawPlayer(D, p, sx, sy, time) {
  sx = Math.round(sx); sy = Math.round(sy);
  // afterimages, newest first; a ghost never paints over a pixel already drawn, so newer ones sit in front
  for (let i = p.ghosts.length - 1; i >= 0; i--) {
    const g = p.ghosts[i], age = clamp(1 - g.life / g.max, 0, 1);
    const lvl = age < 0.45 ? 0 : age < 0.75 ? 1 : 2;
    const skip = (x, y) => (D.getA && D.getA(x, y) > 0)
      || (lvl === 1 && ((x + y + i) & 1) === 1) || (lvl === 2 && (((x + i) & 1) === 1 || (y & 1) === 1));
    const tint = { col: ghostColor(age), emit: Math.round(220 * (1 - age) ** 1.3), skip };
    drawKit(D, g, Math.round(sx + g.x - p.x), Math.round(sy + g.y - p.y), time, tint);
  }
  drawKit(D, p, sx, sy, time, null);
  if (p.slash && !p.caught) drawSlashArc(D, p.slash, sx, sy - 7);
  if (p.caught) return;
  // lunge cue in the air: a small magenta pip over the hood, lit while the strong lunge is ready
  if (!p.grounded && p.abilities.dash !== false) {
    const c = p.dashes > 0 ? [255, 110, 215] : [70, 60, 80];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      D.px(sx + dx, sy - p.h - 6 + dy, c); D.aux(sx + dx, sy - p.h - 6 + dy, 0, p.dashes > 0 ? 220 : 0);
    }
  }
  // refill flash: a four-point spark that pops outward
  if (p.refillT > 0) {
    const k = 1 - p.refillT / 0.25, r = 3 + Math.round(k * 7), cy = sy - 7;
    const c = k < 0.5 ? [255, 240, 255] : [255, 90, 215], e = Math.round(255 * (1 - k));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let j = 0; j < 2; j++) {
      const x = sx + dx * (r + j), y = cy + dy * (r + j);
      D.px(x, y, c); D.aux(x, y, 0, e);
    }
  }
}

// The slash: a crescent sweeping across the sector. White-hot core inside, magenta, then a cyan outer edge; each
// pixel smears and cools for SLASH_SMEAR after the leading edge passes it.
function drawSlashArc(D, sl, cx, cy) {
  const act = T.SLASH_ACTIVE, tail = T.SLASH_SMEAR;
  const { start, dir, half, lead, te } = sweep(sl);
  if (te > act + tail) return;
  const R = T.SLASH_RANGE - 3, span = 2 * half;
  for (let y = -R - 1; y <= R + 1; y++) for (let x = -R - 1; x <= R + 1; x++) {
    const depth = R + 0.5 - Math.hypot(x, y); // 0 at the outer edge
    if (depth < 0 || depth > 5.5) continue;
    let a = (Math.atan2(y, x) - start) * dir;
    a = ((a % TAU) + TAU) % TAU;
    const v = a / span;
    if (v > lead) continue;
    const age = Math.max(0, te - act * (1 - Math.cbrt(1 - v)));
    if (age > tail) continue;
    const fade = 1 - age / tail;
    const th = (0.9 + 3.6 * Math.pow(Math.sin(Math.PI * v), 0.8)) * (0.4 + 0.6 * fade);
    if (depth > th) continue;
    const rel = depth / th;
    let band = rel < 0.3 ? 0 : rel < 0.58 ? 1 : 2; // 0 cyan edge, 1 magenta, 2 white core
    if (fade < 0.55) band = Math.max(0, band - 1); // cooling
    if (fade < 0.3 && ((x + y) & 1)) continue; // dithered as it dies
    const c = band === 2 ? ARC.core : band === 1 ? ARC.mag : ARC.cyan;
    const e = (band === 2 ? 255 : band === 1 ? 215 : 160) * (0.35 + 0.65 * fade);
    D.px(cx + x, cy + y, c); D.aux(cx + x, cy + y, 0, Math.round(e));
  }
}

// Kit, or an afterimage of Kit when `tint` is given ({col, emit, skip(x, y)}): a flat glowing silhouette of the pose.
function drawKit(D, s, sx, sy, time, tint) {
  const f = s.facing || 1;
  const put = tint
    ? (x, y) => { if (tint.skip(x, y)) return; D.px(x, y, tint.col); D.aux(x, y, 0, tint.emit); }
    : (x, y, c) => { D.px(x, y, c); D.aux(x, y, 0, 0); };
  const glow = tint ? (x, y) => put(x, y) : (x, y, c, e) => { D.px(x, y, c); D.aux(x, y, 0, e); };
  const px = (dx, dy, c) => put(sx + dx * f, sy + dy, c);
  const pxg = (dx, dy, c, e) => glow(sx + dx * f, sy + dy, c, e);

  if (s.caught) { drawDown(px, pxg, s); return; }

  if (s.roll > 0) {
    // curled ball tumbling forward: hood and boots orbit the centre
    const th = -Math.PI / 2 + s.anim * 1.1, ca = Math.cos(th), sa = Math.sin(th);
    for (let y = -8; y <= 0; y++) for (let x = -4; x <= 4; x++) {
      const d = x * x + (y + 4) * (y + 4);
      if (d > 14) continue;
      const lit = (x * ca + (y + 4) * sa) / 3.7; // the side where the hood is catches the light
      px(x, y, d >= 10 ? (y < -4 ? COL.coat : COL.coatDark) : lit > 0.45 ? COL.coatLight : COL.coat);
    }
    // hood opening with the face, on the rim, turning with the roll
    const hx = Math.round(ca * 2.6), hy = -4 + Math.round(sa * 2.6);
    px(hx, hy, COL.face); px(hx + Math.round(-sa), hy + Math.round(ca), COL.face);
    px(Math.round(ca * 1.4), -4 + Math.round(sa * 1.4), COL.skin);
    // boots tucked opposite the hood, the coat hem trailing behind
    const bx = Math.round(-ca * 3.2), by = -4 + Math.round(-sa * 3.2);
    px(bx, by, COL.bootL); px(bx + Math.round(-sa), by + Math.round(ca), COL.bootR);
    px(-4, -1, COL.coatDark); px(-5, 0, COL.coatDark);
    return;
  }

  const air = !s.grounded;
  const run = Math.abs(s.vx) > 8 && s.grounded;
  const phase = s.anim * 2.4;
  const bob = run ? Math.round(Math.abs(Math.sin(phase))) : 0;
  const crouch = s.walking && s.grounded ? 1 : 0;
  const land = s.landT > 0 ? 1 : 0;
  const top = -14 + crouch + land - bob;
  const onWall = air && s.wallDir && s.vy > 0;

  // blade in its dark scabbard across the back (hilt up behind the hood), when not in hand
  if (!s.slash) {
    for (let k = 0; k <= 12; k++) {
      const bx = Math.round(-5 + k * 2 / 12), by = top - 2 + k;
      px(bx, by, k < 1 ? COL.pommel : k < 4 ? COL.grip : COL.scab);
    }
    pxg(-3, top + 10, COL.edge, 70); // the magenta edge shows at the scabbard mouth
  }

  // legs and mismatched boots (red left, blue right)
  const legSwing = run ? Math.round(Math.sin(phase) * 2) : 0;
  const airLeg = air ? (s.vy < 0 ? -1 : 1) : 0;
  for (const [lx, sw, bc, hi] of [[-1, legSwing, COL.bootL, COL.bootLHi], [1, -legSwing, COL.bootR, COL.bootRHi]]) {
    const fx = lx + sw, lift = (run && sw * f < 0 ? 1 : 0) - airLeg;
    px(fx, -3 - lift, COL.legs);
    px(fx, -2 - lift, hi); px(fx, -1 - lift, bc); px(fx + 1, -1 - lift, bc);
    if (!lift) px(fx + 1, -2, shade(bc, 0.8));
  }
  // oversized raincoat (trapezoid), hem flaps with speed and billows up when falling
  const hem = Math.round(s.hem);
  for (let y = top + 5; y <= -3; y++) {
    const t = (y - (top + 5)) / Math.max(1, -3 - (top + 5));
    const half = Math.round(2 + t * 2);
    for (let x = -half; x <= half; x++) {
      let c = x * f < -1 ? COL.coatDark : COL.coat;
      if (y === top + 5) c = COL.coatLight;
      else if (y === -3) c = x * f < 0 ? COL.coatDark : COL.coat;
      px(x + (y === -3 ? hem : y === -4 ? Math.trunc(hem / 2) : 0), y, c);
    }
  }
  if (air && s.vy > 60) { px(-5, -4, COL.coatDark); px(5, -4, COL.coat); }
  // rain sheen down the front, toggle clasps
  px(2, top + 6, COL.coatShine); px(2, top + 7, COL.coatShine);
  px(1, top + 7, COL.clasp); px(1, top + 9, COL.clasp);
  // coin pouch on a string
  px(-1, top + 8, COL.coatDark);
  px(-2, top + 9, COL.pouch); px(-3, top + 9, COL.pouch); px(-2, top + 10, COL.pouch); px(-3, top + 10, COL.pouch);
  px(-2, top + 9, COL.coin);

  // arm (sleeve past the hand); on a wall the hand presses the wall; holds an item if Kit carries one
  if (!s.slash) {
    if (onWall) {
      const ws = s.wallDir * f;
      px(2 * ws, top + 6, COL.coatDark); px(3 * ws, top + 5, COL.coat); px(4 * ws, top + 5, COL.skin);
    } else if (s.held) {
      px(2, top + 7, COL.coatDark); px(3, top + 7, COL.coat);
      drawHeld(px, s.held, 4, top + 7);
    } else {
      const arm = run ? Math.round(Math.sin(phase + Math.PI) * 2) : 0;
      px(1 + Math.max(0, arm), top + 7, COL.coatDark); px(2 + Math.max(0, arm), top + 8, COL.coat);
    }
  }

  // hood: big round hood with a pointed tip, light rim
  const hy = top + 1 + (s.fastFall ? 1 : 0);
  for (let y = -4; y <= 3; y++) for (let x = -4; x <= 4; x++) {
    if (x * x + y * y * 1.1 <= 17) px(x, hy + y, y < -2 ? COL.coatLight : (x * f < -2 ? COL.coatDark : COL.coat));
  }
  px(-1, hy - 5, COL.coat); px(-2, hy - 5, COL.coatLight); px(-3, hy - 4, COL.coat);
  px(4, hy - 1, COL.coatLight); px(4, hy + 2, COL.coatLight);
  // face opening toward the facing direction
  for (let y = -1; y <= 2; y++) for (let x = 0; x <= 3; x++) if (!(x === 3 && (y === -1 || y === 2))) px(x, hy + y, COL.face);
  px(1, hy, COL.skin); px(2, hy + 1, COL.skin);
  const blink = (Math.floor(time * 0.7) % 5 === 0) && (time % 1.43 < 0.12);
  if (!blink || tint) px(2, hy, COL.eye);

  // slash: arm out along the aim, blade in hand following the sweep
  if (s.slash) {
    const sw = sweep(s.slash);
    const ox = sx, oy = sy + top + 6;
    let hx = ox, hy2 = oy;
    for (let k = 1; k <= 4; k++) {
      hx = Math.round(ox + s.slash.dx * k); hy2 = Math.round(oy + s.slash.dy * k);
      put(hx, hy2, k === 4 ? COL.skin : k < 3 ? COL.coatDark : COL.coat);
    }
    const ca = Math.cos(sw.ang), sa = Math.sin(sw.ang);
    const nx = -sa * sw.dir, ny = ca * sw.dir; // the leading side of the blade
    for (let k = 1; k <= 9; k++) {
      const bx = Math.round(hx + ca * k), by = Math.round(hy2 + sa * k);
      if (k === 1) { put(bx, by, COL.grip); continue; }
      glow(bx, by, k === 9 ? [255, 250, 255] : COL.steel, k === 9 ? 200 : 60);
      if (k > 2) glow(Math.round(bx + nx), Math.round(by + ny), COL.edge, 150);
    }
  }
}

// An item in Kit's front hand (local coords, hand at hx, hy).
function drawHeld(px, kind, hx, hy) {
  if (kind === 'bottle') {
    const g = [58, 140, 92], gl = [160, 228, 186];
    px(hx, hy - 4, [150, 110, 70]); px(hx, hy - 3, [92, 176, 120]);
    for (let y = -2; y <= 1; y++) { px(hx, hy + y, g); px(hx + 1, hy + y, g); }
    px(hx + 1, hy - 1, gl);
  } else if (kind === 'knife') {
    px(hx, hy, [60, 40, 44]); px(hx + 1, hy, [60, 40, 44]);
    px(hx + 2, hy - 1, COL.steel); px(hx + 3, hy - 1, COL.steel); px(hx + 4, hy - 2, [240, 244, 255]);
  } else if (kind === 'brick') {
    const b = [150, 70, 52], bd = [104, 46, 36];
    for (let y = -1; y <= 0; y++) for (let x = 0; x <= 2; x++) px(hx + x, hy + y, y === 0 ? bd : b);
    px(hx + 1, hy - 1, [180, 120, 100]);
  } else {
    px(hx, hy, [150, 150, 160]); px(hx + 1, hy, [150, 150, 160]); px(hx, hy - 1, [190, 190, 200]);
  }
  px(hx - 1, hy, COL.skin);
}

// Dead: a startled flinch for a moment, then knocked flat on his back with the blade dropped ahead.
function drawDown(px, pxg, s) {
  if ((s.caughtT || 0) < 0.08) {
    for (let y = -12; y <= -3; y++) for (let x = -3; x <= 3; x++) px(x, y, y < -9 ? COL.coatLight : COL.coat);
    px(-4, -12, COL.coat); px(4, -12, COL.coat); px(-4, -13, COL.coat); px(4, -13, COL.coat);
    for (let y = -17; y <= -12; y++) for (let x = -3; x <= 3; x++) if (Math.abs(x) + Math.max(0, -15 - y) < 5) px(x, y, COL.coat);
    px(0, -14, COL.face); px(1, -14, COL.face); px(0, -13, COL.face); px(1, -13, COL.eye);
    px(-2, -2, COL.bootL); px(2, -2, COL.bootR); px(-2, -1, COL.bootL); px(2, -1, COL.bootR);
    return;
  }
  // coat spread flat
  for (let x = -3; x <= 4; x++) for (let y = -3; y <= -1; y++) px(x, y, y === -3 ? COL.coatLight : x < -1 ? COL.coatDark : COL.coat);
  px(5, -1, COL.coatDark); px(-3, -4, COL.coat); px(-2, -4, COL.coatLight); px(-1, -4, COL.coat);
  px(1, -2, COL.clasp); px(-1, -2, COL.pouch); px(-1, -1, COL.coin);
  // hood at the back end, face up, eyes shut
  for (let y = -5; y <= -1; y++) for (let x = -8; x <= -4; x++) if ((x + 6) ** 2 + (y + 3) ** 2 <= 5) px(x, y, y < -3 ? COL.coatLight : COL.coat);
  px(-9, -2, COL.coat);
  px(-7, -4, COL.face); px(-6, -4, COL.face); px(-5, -4, COL.face); px(-6, -5, COL.face); px(-6, -4, COL.skin);
  // legs and boots, one knee up
  px(5, -2, COL.legs); px(6, -3, COL.legs);
  px(7, -3, COL.bootR); px(7, -4, COL.bootRHi); px(8, -3, COL.bootR);
  px(6, -1, COL.legs); px(7, -1, COL.bootL); px(8, -1, COL.bootL); px(7, -2, COL.bootLHi);
  // the blade, dropped ahead, its edge still faintly lit
  for (let x = 11; x <= 18; x++) px(x, -1, x === 11 ? COL.grip : x === 12 ? COL.pommel : COL.steel);
  for (let x = 13; x <= 18; x++) pxg(x, -2, COL.edge, 80);
}
