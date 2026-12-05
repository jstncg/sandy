// Kit: controller (game-feel numbers in tuning.js) and a procedural pixel rig drawn every frame.
// Katana Zero style controls: slash toward the aim (no lunge: a slash never moves Kit, Justin Dec 3), dodge roll on S/Down, wall slide + wall jump, walk on Ctrl, fast fall on Down in the air.
// While time is slowed (p.slowmo, set by main) and during a lunge, Kit leaves Sandevistan afterimages.
import { T, launchSpeed } from './tuning.js';
import { approach, clamp, sign, TILE, ART } from '../engine/core.js';
import { moveX, moveY, onGround, overlapsSolid, tileAt, SOLID, ONEWAY } from './world.js';
import { hex } from '../engine/painter.js';

const DEG = Math.PI / 180, TAU = Math.PI * 2;
export function createPlayer(x, y) {
  return {
    x, y, w: T.HIT_W, h: T.HIT_H, vx: 0, vy: 0, facing: 1,
    grounded: false, coyote: 0, buffer: 0, jumping: false, jumpY: 0, holdT: 0, ffLatch: false, lastVy: 0,
    wallDir: 0, wallCoyote: 0, wallLock: 0, lastWall: 0,
    abilities: { dash: true, walljump: true },
    // dashes = the strong air lunge (1 per airtime); dashT = time left in the lunge
    dashes: 1, dashT: 0, dashDir: null, freeze: 0, invuln: 0, refillT: 0, fling: 0,
    slash: null, slashCD: 0, slashBuf: 0, slashFlip: false,
    roll: 0, rollDir: 1, rollCD: 0, rollA0: 0,
    fx: [], // dust puffs (world coords)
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
  p.airSwings = 0;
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
// A live arc ('z' tile) under Kit's standing body: a roll that would end inside one carries on through (Dec 4 cold play:
// a roll begun from the 1-1 spawn ended 3 px short of the far edge and killed him, so the same input won or died).
const inArc = (room, p) => !!(room.hazards && room.hazards.some((z) => z.arc && !z.fence && !z.off
  && p.x + p.w / 2 > z.x && p.x - p.w / 2 < z.x + z.w && p.y > z.y && p.y - T.HIT_H < z.y + z.h));

// Standing on a one-way platform with no solid tile under either foot.
export function onOneWayOnly(room, p) {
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
  if (p.grounded) p.airSwings = 0;
  // Justin, Dec 3: Kit has no slash lunge at all (the Ronin has it). A slash never moves Kit: on the ground he plants
  // his feet, in the air his jump carries on, with a short hang on the first swing so a cut at the apex can still land.
  const boost = false;
  if (p.grounded) dust(p, 4, -(Math.abs(a.x) > 0.15 ? sign(a.x) : p.facing)); // Dec 5: a running slash keeps the run (was vx x 0.35)
  else {
    const f = Math.pow(0.5, p.airSwings || 0);
    p.airSwings = (p.airSwings || 0) + 1;
    if (p.vy > 0) p.vy *= 1 - (1 - T.SLASH_AIR_FLOAT) * f;
    // Justin, Dec 4: the cut is strong enough to nudge Kit along it, very slightly. Up: at most n px/s of rise
    // (about 3 px), never added on top of a jump's rise. Sideways: capped just over a run, and the carry drag fades it.
    const n = T.SLASH_NUDGE * f, vx0 = Math.abs(p.vx);
    p.vx += a.x * n; if (Math.abs(a.x) > 0.2) p.nudgeT = T.SLASH_NUDGE_T; // the side push eases off instead of being braked at once
    const cap = Math.max(vx0, T.RUN + 30); if (Math.abs(p.vx) > cap) p.vx = sign(p.vx) * cap;
    if (a.y < 0) p.vy = Math.min(p.vy, Math.max(p.vy + a.y * n, -n)); else p.vy += a.y * n * 0.5;
  }
  events.push({ type: 'slash', x: p.x, y: p.y, cx: p.x, cy: p.y - 7, dx: a.x, dy: a.y, boost });
}

function endLunge(p) {
  p.dashT = 0;
  p.vx *= T.LUNGE_KEEP;
  p.vy *= p.vy < 0 ? T.LUNGE_KEEP_UP : T.LUNGE_KEEP;
  if (Math.abs(p.vx) > T.RUN) p.fling = 1;
}

function dust(p, n, dir, spread = 1) {
  for (let i = 0; i < n; i++) {
    const r = Math.random(), q = Math.random();
    p.fx.push({ x: p.x + (r - 0.5) * 6 * spread, y: p.y - 1, vx: (dir * (30 + 60 * q) + (r - 0.5) * 50) * spread, vy: -12 - 30 * r,
      life: 0.3 + 0.2 * q, max: 0.3 + 0.2 * q, r: 0.8 + q * 0.9 });
  }
  if (p.fx.length > 40) p.fx.splice(0, p.fx.length - 40);
}

function startRoll(p, d, events) {
  p.rollA0 = p.anim; dust(p, 4, -d, 0.8);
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
  if (p.fx.length) p.fx = p.fx.filter((d) => { d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= 1 - 4 * dt; d.vy += 20 * dt; return (d.life -= dt) > 0; });
  p.refillT = Math.max(0, p.refillT - dt);
  // read this step's presses first so a press during the hit-freeze is kept
  p.slashBuf = input.slashPressed && input.slashPressed() ? T.ACTION_BUFFER : p.slashBuf - dt;
  p.buffer = input.jumpPressed() ? T.BUFFER : p.buffer - dt;
  p.holdT = input.jumpPressed() ? 0 : input.jumpHeld() ? p.holdT + dt : p.holdT; // how long this press of Jump has been held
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
    if (!wasGrounded && p.vy >= 0) { p.landT = 0.12; p.airSwings = 0; p.nudgeT = 0; // a landing resets the air float and nudge
      if ((p.lastVy || 0) > 200) { dust(p, 3, -1, 0.7); dust(p, 3, 1, 0.7); } events.push({ type: 'land', x: p.x, y: p.y, v: p.lastVy || 0 }); }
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
    const head = headroom(room, p) && !inArc(room, p);
    if (p.buffer > 0 && p.coyote > 0 && head) { endRoll(p); p.fling = 1; } // roll-jump: the jump below keeps the roll speed
    else if (!p.grounded && head) endRoll(p); // rolled off a ledge
    else if (p.roll <= 0) { if (head) endRoll(p); else p.roll = 0.05; } // stay curled under a low ceiling or in an arc
  } else if (p.h !== T.HIT_H) {
    if (headroom(room, p)) p.h = T.HIT_H; else { p.roll = 0.05; p.rollDir = p.facing; }
  }

  // horizontal control
  if (p.roll <= 0) {
    const max = p.walking && p.grounded ? T.WALK : T.RUN;
    const air = p.grounded ? 1 : T.AIR_MULT;
    const sl = p.slash && p.slash.t < T.SLASH_ACTIVE + 0.03 ? T.SLASH_CONTROL : 1;
    if (p.nudgeT > 0) p.nudgeT -= dt;
    if (p.wallLock > 0) p.wallLock -= dt;
    else if (p.nudgeT > 0 && !p.grounded && (dir === 0 || dir === sign(p.vx)) && Math.abs(p.vx) > (dir ? max : 0)) {
      p.vx = approach(p.vx, dir * max, T.SLASH_NUDGE_DRAG * dt); // an air slash's nudge fading (Dec 4)
    } else if (Math.abs(p.vx) > max && (dir === sign(p.vx) || (dir === 0 && !p.grounded && p.fling))) {
      // Dec 5 (Justin: "as fast as possible"): speed above a run (roll, roll-jump, wall kick) is kept while Kit pushes
      // the same way and fades, instead of the instant acceleration snapping it back to a run
      p.vx = approach(p.vx, sign(p.vx) * max, (p.grounded ? T.GROUND_DRAG : T.CARRY_DRAG) * dt);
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
      p.vy = -T.JUMP; p.coyote = 0; p.buffer = 0; p.jumping = true; p.jumpY = p.y; p.ffLatch = false;
      events.push({ type: 'jump', x: p.x, y: p.y });
    } else if (p.abilities.walljump !== false && (p.wallDir || p.wallCoyote > 0) && !p.grounded) {
      const wd = p.wallDir || p.lastWall || 1, away = dir === -wd;
      p.vx = -wd * (away ? T.WALL_JUMP_AWAY_VX : T.WALL_JUMP_VX); p.vy = -T.WALL_JUMP_VY; p.facing = -wd;
      p.wallLock = away ? T.WALL_JUMP_LOCK * 1.5 : T.WALL_JUMP_LOCK;
      p.buffer = 0; p.wallCoyote = 0; p.jumping = false; p.fling = 0; // wall jumps are fixed height (no jump cut)
      events.push({ type: 'walljump', x: p.x, y: p.y, dir: -wd });
    }
  }
  // two fixed heights (Justin, Dec 5): Jump let go within JUMP_HOLD of the press snaps the rise to the short arc;
  // held that long, the tall arc is committed and letting go no longer matters
  if (p.jumping && p.vy < 0) {
    if (!input.jumpHeld()) {
      const v = launchSpeed(T.JUMP_SHORT - (p.jumpY - p.y), T.GRAVITY, dt);
      p.vy = Math.max(p.vy, -v); p.jumping = false;
    } else if (p.holdT >= T.JUMP_HOLD) p.jumping = false;
  }
  if (p.vy >= 0) p.jumping = false;

  // fast fall: Down pressed in the air starts it at once, even while rising (Down on the ground is the roll); Down held
  // from before (a drop through a catwalk) starts it once the rise is spent
  if (!p.grounded && rollPressed && p.roll <= 0) { p.ffLatch = true; p.jumping = false; if (p.vy < T.FAST_FALL_KICK) p.vy = T.FAST_FALL_KICK; }
  if (p.grounded || !input.down()) p.ffLatch = false;
  // gravity: rising at GRAVITY, a short hang just past the apex, then a heavier fall (FALL_G)
  let g = T.GRAVITY, maxFall = T.MAX_FALL;
  if (!p.grounded && p.vy >= 0) g *= p.vy < T.APEX_V ? T.APEX_G : T.FALL_G;
  p.fastFall = !p.grounded && input.down() && (p.ffLatch || p.vy > -40);
  if (p.fastFall) { g = T.GRAVITY * T.FALL_G * T.FAST_FALL_G; maxFall = T.FAST_FALL; }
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
// In slow time (Sandevistan) every snapshot stays: none age until time speeds up again, so the whole path Kit took
// hangs behind him as a trail (Justin, Dec 3: "i want to see all my traces behind me, literally every single one").
const TRAIL_EVERY = 0.012, TRAIL_MAX = 260, TRAIL_GAP = 11;
function trackGhosts(p, dt) {
  if (p.ghosts.length) p.ghosts = p.slowmo && !p.caught ? p.ghosts : p.ghosts.filter((g) => (g.life -= dt) > 0);
  if (p.caught || !(p.slowmo || p.dashT > 0 || p.freeze > 0)) { p.ghostT = 0; return; }
  p.ghostT -= dt;
  if (p.ghostT > 0) return;
  p.ghostT = p.slowmo ? TRAIL_EVERY : T.GHOST_EVERY;
  const last = p.ghosts[p.ghosts.length - 1];
  if (last && !p.slash && last.facing === p.facing && Math.abs(last.x - p.x) + Math.abs(last.y - p.y) < (p.slowmo ? TRAIL_GAP : 1)) return; // distinct copies, not a smear
  p.ghosts.push({
    x: p.x, y: p.y, facing: p.facing, anim: p.anim, vx: p.vx, vy: p.vy, grounded: p.grounded, landT: p.landT,
    hem: p.hem, roll: p.roll, rollDir: p.rollDir, h: p.h, wallDir: p.wallDir, walking: p.walking, held: p.held,
    fastFall: p.fastFall, caught: false, dashT: p.dashT, dashDir: p.dashDir, freeze: p.freeze, rollA0: p.rollA0,
    slash: p.slash ? { t: p.slash.t, dur: p.slash.dur, dx: p.slash.dx, dy: p.slash.dy, flip: p.slash.flip } : null,
    life: T.GHOST_LIFE, max: T.GHOST_LIFE, trail: !!p.slowmo,
  });
  if (p.ghosts.length > (p.slowmo ? TRAIL_MAX : T.GHOST_MAX)) p.ghosts.shift();
}

// ---------------------------------------------------------------- drawing
// Kit (about 17, slim, ~25 px tall; the head and hood draw above the 6x14 collision box) is a small 2D rig: each
// pose sets the hips, chest, hands, feet and coat hem, animated continuously from Kit's state (so walk, run, jump,
// fall and slash blend smoothly), knees and elbows come from 2-bone IK. The rig is rasterised into a local buffer
// with a material per pixel, shaded (rim light on top edges, shadow on back and bottom edges and where a nearer part
// overlaps), then blitted mirrored by facing. Afterimages reuse the same rig as flat glowing silhouettes.

const pal = (...c) => c.map(hex);
const M = { COAT: 1, LINING: 2, SHIRT: 3, PANTS: 4, BOOTL: 5, BOOTR: 6, SKIN: 7, HAIR: 8, BELT: 9, METAL: 10,
  POUCH: 11, COIN: 12, STEEL: 13, GRIP: 14, EDGE: 15, GLASS: 16, BRICK: 17, EYE: 18 };
const PALS = [];
PALS[M.COAT] = pal('#5e3c10', '#94661a', '#c8901f', '#efc24c');
PALS[M.LINING] = pal('#2e1c0c', '#43290f', '#5c3a16', '#7a5222');
PALS[M.SHIRT] = pal('#0e0c12', '#17151d', '#23202b', '#3a3646');
PALS[M.PANTS] = pal('#100e16', '#1a1822', '#262330', '#3c384a');
PALS[M.BOOTL] = pal('#4a1218', '#7a1e26', '#a8323a', '#d85c62');
PALS[M.BOOTR] = pal('#121e3e', '#1e3466', '#2e5a9a', '#5488cc');
PALS[M.SKIN] = pal('#6a4234', '#9a6650', '#c08a6c', '#e2b494');
PALS[M.HAIR] = pal('#07060a', '#0f0d14', '#1a1722', '#2e2a3a');
PALS[M.BELT] = pal('#1c120c', '#2c1e14', '#3e2c1e', '#5a4430');
PALS[M.METAL] = pal('#5a5460', '#8a8490', '#c4bec8', '#f4f0f8');
PALS[M.POUCH] = pal('#3a2618', '#523822', '#6e4c2e', '#8e6840');
PALS[M.COIN] = pal('#a07a20', '#d0a838', '#f0d070', '#fff0b0');
PALS[M.STEEL] = pal('#4e5466', '#7c8498', '#bcc4d6', '#eef4ff');
PALS[M.GRIP] = pal('#1a1220', '#281c2c', '#3a283a', '#563e56');
PALS[M.EDGE] = pal('#2a64a8', '#3e90e0', '#7cd0ff', '#d8f6ff');
PALS[M.GLASS] = pal('#1c4a30', '#2e7a4e', '#4aa872', '#a8e8c4');
PALS[M.BRICK] = pal('#4a2016', '#6e3022', '#94442e', '#b8664a');
PALS[M.EYE] = pal('#a8a4b0', '#c8c4d0', '#e8e4ee', '#ffffff');
const NO_SHADE = new Set([M.STEEL, M.EDGE, M.COIN, M.EYE, M.METAL]);

// local buffer in ART px (RS per world px, so Kit is rasterised at the full art resolution): x forward, feet at
// y = 0. Rig coordinates stay in world px; every shape is filled per art px, so silhouettes, folds and highlights are
// RS times finer than the world grid.
const RS = ART;
const BW = 112 * RS, BH = 84 * RS, OX = 56 * RS, OY = 62 * RS;
const bM = new Uint8Array(BW * BH), bL = new Int8Array(BW * BH), bP = new Uint8Array(BW * BH), bE = new Uint8Array(BW * BH);
let part = 0, x0b = BW, x1b = -1, y0b = BH, y1b = -1;
function bclear() {
  if (x1b >= 0) for (let y = y0b; y <= y1b; y++) { const k = y * BW; bM.fill(0, k + x0b, k + x1b + 1); }
  part = 0; x0b = BW; x1b = -1; y0b = BH; y1b = -1;
}
// one art px (I, J are art px relative to the feet)
function aplot(I, J, m, l, e = 0) {
  const x = I + OX, y = J + OY;
  if (x < 1 || y < 1 || x >= BW - 1 || y >= BH - 1) return;
  const k = y * BW + x;
  bM[k] = m; bL[k] = l; bP[k] = part; bE[k] = e;
  if (x < x0b) x0b = x; if (x > x1b) x1b = x; if (y < y0b) y0b = y; if (y > y1b) y1b = y;
}
// a world-px-sized dot at a sub-px position (eyes, buckles, single marks keep their old weight)
function plot(i, j, m, l, e = 0, size = RS) {
  const I = Math.floor(i * RS), J = Math.floor(j * RS);
  for (let b = 0; b < size; b++) for (let a = 0; a < size; a++) aplot(I + a, J + b, m, l, e);
}
// iterate the art px whose centres fall in a world-space box; cb gets the centre in world px
function scan(xa, ya, xb, yb, cb) {
  for (let J = Math.floor(ya * RS); J <= Math.ceil(yb * RS); J++) for (let I = Math.floor(xa * RS); I <= Math.ceil(xb * RS); I++) cb(I, J, (I + 0.5) / RS, (J + 0.5) / RS);
}
function capsule(a, b, r, m, l, e = 0) {
  part++;
  const [ax, ay] = a, [bx, by] = b, dx = bx - ax, dy = by - ay, dd = dx * dx + dy * dy || 1e-9;
  scan(Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r, (I, J, cx, cy) => {
    const t = clamp(((cx - ax) * dx + (cy - ay) * dy) / dd, 0, 1);
    const ex = ax + dx * t - cx, ey = ay + dy * t - cy;
    if (ex * ex + ey * ey <= r * r) aplot(I, J, m, l, e);
  });
}
const disc = (c, r, m, l, e) => capsule(c, c, r, m, l, e);
function ellipse(c, rx, ry, m, l) {
  part++;
  scan(c[0] - rx, c[1] - ry, c[0] + rx, c[1] + ry, (I, J, cx, cy) => {
    const u = (cx - c[0]) / rx, v = (cy - c[1]) / ry;
    if (u * u + v * v <= 1) aplot(I, J, m, l);
  });
}
function poly(pts, m, l) {
  part++;
  let xa = Infinity, xb = -Infinity, ya = Infinity, yb = -Infinity;
  for (const [x, y] of pts) { xa = Math.min(xa, x); xb = Math.max(xb, x); ya = Math.min(ya, y); yb = Math.max(yb, y); }
  scan(xa, ya, xb, yb, (I, J, cx, cy) => {
    let inside = false;
    for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
      const [xi, yi] = pts[a], [xj, yj] = pts[b];
      if ((yi > cy) !== (yj > cy) && cx < (xj - xi) * (cy - yi) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) aplot(I, J, m, l);
  });
}
// a stroke: w = its width in art px (default a world px wide, like the old 1 px lines; folds and seams pass 1)
function seg(a, b, m, l, e = 0, w = RS) {
  part++;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * RS));
  for (let k = 0; k <= n; k++) plot(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, m, l, e, w);
}

const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const lerpP = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const THIGH = 5.2, SHIN = 5.0, UPPER = 3.6, FORE = 3.4;
// 2-bone IK: the middle joint between a and b; bend +1 puts it on the +x side of a downward limb
function ik(a, b, l1, l2, bend) {
  let dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1e-6;
  const ux = dx / d, uy = dy / d;
  d = Math.min(d, l1 + l2 - 0.05);
  const al = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - al * al));
  return [a[0] + ux * al + uy * h * bend, a[1] + uy * al - ux * h * bend];
}
function reach(a, b, len) { // clamp an end effector to the limb's length
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
  return d <= len ? b : [a[0] + dx / d * len, a[1] + dy / d * len];
}
const POSE_KEYS = ['hip', 'chest', 'aB', 'aF', 'hB', 'hF', 'hemB', 'hemF'];
function blendPose(A, B, t) {
  const o = {};
  for (const k of POSE_KEYS) o[k] = lerpP(A[k], B[k], t);
  o.blade = A.blade + (B.blade - A.blade) * t;
  return o;
}

// The facing Kit is drawn with (on a wall Kit looks away from it, ready to jump off).
const drawFacing = (s) => (!s.grounded && s.wallDir && s.vy > 0 && !s.slash && !s.caught && !(s.roll > 0)) ? -s.wallDir : (s.facing || 1);

// Pose for Kit's state, in local coords (x forward). Returns the pose plus a list of transforms.
function poseFor(s, f, time) {
  const breath = (Math.sin(time * 2.4) + 1) / 2;
  const idle = {
    hip: [0, -10.8], chest: [0.4, -17.6 - breath * 0.7], aB: [-1.8, -1], aF: [2, -1],
    hB: [-1.2, -11.6 - breath * 0.3], hF: [2.4, -11.2 - breath * 0.3], blade: 1.15,
    hemB: [-4.4 + Math.sin(time * 1.6) * 0.4, -5.0], hemF: [2.4, -5.6],
  };
  let P = idle, X = null;
  if (s.caught) {
    const k = Math.min(1, (s.caughtT || 0) / 0.28), e = 1 - (1 - k) * (1 - k);
    P = { hip: [0, -10.8], chest: [-1.4, -17.3], aB: [-1.2, -1.4], aF: [2.6, -2], hB: [-4.2, -16.5], hF: [-3.4, -20.5],
      blade: 2.4, hemB: [-4, -4.4], hemF: [3.2, -5.4] };
    X = { rot: -Math.PI / 2 * e, c: [0, -2.6] };
    return { P, X, dropped: (s.caughtT || 0) > 0.1 };
  }
  if (s.roll > 0) {
    P = { hip: [-0.6, -4.4], chest: [2.0, -8.2], aB: [1.2, -1.8], aF: [2.4, -3.0], hB: [3.0, -3.2], hF: [3.8, -4.4],
      blade: 2.9, hemB: [-3.0, -1.6], hemF: [1.8, -1.0] };
    return { P, X: { rot: ((s.anim || 0) - (s.rollA0 || 0)) * 0.95, c: [0.4, -4.6] }, roll: true };
  }
  if (s.slash) return slashPose(s, f, time);
  if (s.grounded) {
    const sp = Math.abs(s.vx), k = clamp(sp / T.RUN, 0, 1);
    if (sp > 6) {
      const ph = (s.anim || 0) * 2.0, s1 = Math.sin(ph), c1 = Math.cos(ph);
      // Dec 4 (Justin: 'sprinting low like the ronin'): at full speed the hips drop about 2 px and the chest pitches
      // well forward, longer strides, hands trailing back: a low, sleek sprint.
      const hip = [1.0 * k, -10.5 + 1.9 * k - 0.7 * k * Math.abs(s1)];
      const chest = add(hip, [4.0 * k + 0.3, -6.8 + 1.4 * k]);
      const run = {
        hip, chest,
        aF: [hip[0] + s1 * 5.6 * k + 0.4, -1 - Math.max(0, c1) * 3.0 * k],
        aB: [hip[0] - s1 * 5.6 * k - 0.4, -1 - Math.max(0, -c1) * 3.0 * k],
        hB: add(chest, [s1 * 2.0 * k - 0.6 - 2.6 * k, 4.2 - Math.max(0, s1) * 1.2 * k]),
        hF: add(chest, [-s1 * 1.2 * k + 0.9 - 2.0 * k, 4.4 - Math.max(0, -s1) * 0.8 * k]),
        blade: 1.15 + (2.55 - 1.15) * k + s1 * 0.12,
        hemB: [hip[0] - 4.6 - 2.0 * k + Math.sin(time * 17) * 0.6 * k, -5.2 - 1.8 * k + Math.cos(time * 13) * 0.5 * k],
        hemF: [hip[0] + 2.2 - 0.6 * k, -5.6 - 0.6 * k],
      };
      P = blendPose(idle, run, clamp(sp / 20, 0, 1));
    }
    if (s.landT > 0) X = { scale: [1 + 0.1 * s.landT / 0.12, 1 - 0.12 * s.landT / 0.12], c: [0, 0] };
    return { P, X };
  }
  if (s.wallDir && s.vy > 0) {
    P = { hip: [-0.6, -10.8], chest: [-1.1, -17.6], aB: [-3.0, -4.6], aF: [1.4, -1.2], hB: [-3.4, -20.4], hF: [2.4, -12],
      blade: 1.3, hemB: [-3.3, -5.6], hemF: [3.0, -6.6 + Math.sin(time * 15) * 0.6] };
    return { P, X };
  }
  const rise = {
    hip: [0, -11.4], chest: [0.9, -18.1], aF: [2.8, -6.0], aB: [-2.2, -2.2], hF: [3.8, -16.0], hB: [-3.2, -15.2],
    blade: -2.6, hemB: [-4.8, -4.6], hemF: [2.2, -5.4],
  };
  const fl = Math.sin(time * 20) * 0.6;
  const fall = {
    hip: [0, -11], chest: [0.3, -17.8], aF: [1.6, -0.6], aB: [-1.6, -1.8], hF: [4.0, -18.4], hB: [-4.0, -18.0],
    blade: -1.9, hemB: [-6.2, -7.6 + fl], hemF: [3.8, -7.6 - fl],
  };
  if (s.fastFall) { fall.aF = [0.8, 0.2]; fall.aB = [-0.8, -0.2]; fall.hemB = [-5, -8 + fl]; fall.hemF = [3, -8 - fl]; }
  P = blendPose(rise, fall, clamp((s.vy + 60) / 220, 0, 1));
  return { P, X };
}

// Slash poses: the body pose snaps to the aim octant (forward, up-forward, up, down-forward, down), the sword arm
// follows the exact aim, the blade follows the sweep. A lunge stretches the whole rig along its direction.
function slashPose(s, f, time) {
  const ax = s.slash.dx * f, ay = s.slash.dy;
  const oa = Math.round(Math.atan2(ay, ax) / (Math.PI / 4)) * (Math.PI / 4), ox = Math.cos(oa), oy = Math.sin(oa);
  let hip, aF, aB;
  if (s.grounded) {
    hip = [ox * 1.2, -10 + (oy < -0.5 ? -1.0 : oy > 0.5 ? 1.2 : 0)];
    aF = oy < -0.5 ? [2.2, -1] : [3.9, -1]; aB = oy < -0.5 ? [-2.2, -1] : [-3.6, -1];
  } else { hip = [ox * 1, -11]; aF = [2.6, -5.6]; aB = [-2.4, -2.6]; }
  const chest = add(hip, [ox * 2.4 + 0.4, -6.6 + Math.max(0, oy) * 1.1]);
  const shF = add(chest, [0.5, 0.6]);
  const sw = sweep(s.slash), la = Math.atan2(Math.sin(sw.ang), Math.cos(sw.ang) * f);
  const P = {
    hip, chest, aF, aB,
    hF: add(shF, [ax * 6.2, ay * 6.2]),
    hB: add(chest, [-3.4 - ox * 0.6, 2.0 + oy * 0.8]),
    blade: la,
    hemB: [hip[0] - 5.2 - ox * 1.4 + Math.sin(time * 19) * 0.5, -5.6 - Math.max(0, -oy) * 1.4], hemF: [hip[0] + 2.6, -5.8],
  };
  let X = null;
  if ((s.freeze || 0) > 0 && s.dashDir) X = { dir: [s.dashDir.x * f, s.dashDir.y], k: [0.84, 1.12], c: [0, -11] }; // anticipation squash
  else if ((s.dashT || 0) > 0 && s.dashDir) X = { dir: [s.dashDir.x * f, s.dashDir.y], k: [1.24, 0.84], c: [0, -11] }; // lunge stretch
  return { P, X, edgeSide: sw.dir * f };
}

function transformPt(pt, X) {
  if (!X) return pt;
  const dx = pt[0] - X.c[0], dy = pt[1] - X.c[1];
  if (X.rot !== undefined) {
    const c = Math.cos(X.rot), s = Math.sin(X.rot);
    return [X.c[0] + dx * c - dy * s, X.c[1] + dx * s + dy * c];
  }
  if (X.scale) return [X.c[0] + dx * X.scale[0], X.c[1] + dy * X.scale[1]];
  const [ux, uy] = X.dir, a = dx * ux + dy * uy, b = -dx * uy + dy * ux; // along / across
  const A = a * X.k[0], B = b * X.k[1];
  return [X.c[0] + A * ux - B * uy, X.c[1] + A * uy + B * ux];
}

// Rasterise Kit's rig into the local buffer.
function buildKit(s, f, time, bladeGlow) {
  bclear();
  const { P, X, dropped, roll, edgeSide } = poseFor(s, f, time);
  const tp = (p) => transformPt(p, X);
  const hip = P.hip, chest = P.chest;
  const shB = add(chest, [-0.7, 0.3]), shF = add(chest, [0.5, 0.6]);
  const head = roll ? add(chest, [1.8, 0.4]) : add(chest, [0.6 + (chest[0] - hip[0]) * 0.15, -3.4]);
  const aB = reach(hip, P.aB, THIGH + SHIN - 0.05), aF = reach(hip, P.aF, THIGH + SHIN - 0.05);
  const hB = reach(shB, P.hB, UPPER + FORE - 0.05), hF = reach(shF, P.hF, UPPER + FORE - 0.05);
  const kB = ik(hip, aB, THIGH, SHIN, 1), kF = ik(hip, aF, THIGH, SHIN, 1);
  const eB = ik(shB, hB, UPPER, FORE, -1), eF = ik(shF, hF, UPPER, FORE, -1);
  const J = {};
  for (const [k, v] of Object.entries({ hip, chest, shB, shF, head, aB, aF, hB, hF, kB, kF, eB, eF, hemB: P.hemB, hemF: P.hemF })) J[k] = tp(v);
  const rot = X && X.rot !== undefined ? X.rot : 0;
  const R = (v) => [v[0] * Math.cos(rot) - v[1] * Math.sin(rot), v[0] * Math.sin(rot) + v[1] * Math.cos(rot)];
  const at = (p, v) => add(p, R(v)); // offset in the rig's own (possibly rotated) frame

  // back arm (far side, shaded down), and anything Kit carries in it
  capsule(J.shB, J.eB, 1.3, M.COAT, 1); capsule(J.eB, J.hB, 1.1, M.COAT, 1); disc(J.hB, 0.85, M.SKIN, 1);
  if (s.held) drawHeld(s.held, J.hB);
  // back leg: red boot
  capsule(J.hip, J.kB, 1.2, M.PANTS, 1); capsule(J.kB, J.aB, 1.0, M.PANTS, 1); boot(J.aB, M.BOOTL, 1, rot);
  // dark clothes under the open coat
  capsule(J.hip, J.chest, 1.7, M.SHIRT, 2);
  // the oversized raincoat, worn open: yellow over the back and side, the dark shirt shows down the front
  const hemMid = add(lerpP(J.hemF, J.hemB, 0.5), R([0, 0.9 + Math.sin(time * 11) * 0.3]));
  const coat = [
    at(J.chest, [-1.7, -1.1]), at(J.chest, [0.8, -1.5]), at(J.chest, [-0.1, 1.4]), at(J.hip, [-0.3, -0.2]),
    J.hemF, hemMid, add(lerpP(J.hemF, J.hemB, 0.8), R([0, -0.5])), J.hemB, at(J.hip, [-2.8, -0.4]), at(J.chest, [-2.3, 0.8]),
  ];
  poly(coat, M.COAT, 2);
  seg(J.hemF, hemMid, M.LINING, 2); // the lining shows at the hem
  seg(at(J.chest, [-0.9, 1.2]), add(lerpP(J.hemB, J.hemF, 0.35), R([0, -1.2])), M.COAT, 1, 0, 1); // folds: thin creases
  seg(at(J.hip, [-1.9, 0.4]), add(lerpP(J.hemB, J.hemF, 0.12), R([0.4, -1.0])), M.COAT, 1, 0, 1);
  seg(at(J.chest, [-1.6, 0.2]), add(lerpP(J.hemB, J.hemF, 0.62), R([0, -1.6])), M.COAT, 1, 0, 1);
  seg(at(J.chest, [0.2, -0.9]), at(J.hip, [0.4, -0.6]), M.LINING, 2, 0, 1); // the coat's open front edge
  for (const t of [0.25, 0.55, 0.85]) { part++; plot(...lerpP(at(J.chest, [0.0, -0.6]), at(J.hip, [0.2, -0.5]), t), M.METAL, 1, 0, 1); } // toggles
  // front leg: blue boot
  capsule(J.hip, J.kF, 1.2, M.PANTS, 2); capsule(J.kF, J.aF, 1.0, M.PANTS, 2); boot(J.aF, M.BOOTR, 2, rot);
  // belt, buckle, coin pouch on a string
  seg(at(J.hip, [-1.4, -0.7]), at(J.hip, [1.7, -0.7]), M.BELT, 2);
  part++; plot(...at(J.hip, [1.4, -0.7]), M.METAL, 2);
  seg(at(J.hip, [0.9, -0.2]), at(J.hip, [1.3, 1.6]), M.BELT, 1);
  disc(at(J.hip, [1.5, 2.6]), 1.05, M.POUCH, 2);
  part++; plot(...at(J.hip, [1.9, 2.2]), M.COIN, 2);
  // head: hair in the shadow of the hood, a sliver of face, one eye catching the light; pointed hood
  disc(at(J.head, [-0.5, -0.1]), 3.25, M.COAT, 2);
  poly([at(J.head, [0.6, -3.4]), at(J.head, [-4.1, -3.7]), at(J.head, [-3.4, -0.6]), at(J.head, [-0.5, -1.0])], M.COAT, 2);
  ellipse(at(J.head, [1.8, 0.7]), 1.7, 2.1, M.HAIR, 1);
  part++;
  plot(...at(J.head, [1.9, 1.3]), M.SKIN, 2); plot(...at(J.head, [2.6, 1.3]), M.SKIN, 1); plot(...at(J.head, [1.9, 2.2]), M.SKIN, 1);
  plot(...at(J.head, [2.5, 0.2]), M.EYE, 2);
  plot(...at(J.head, [2.9, -0.8]), M.HAIR, 2); plot(...at(J.head, [3.3, -0.2]), M.HAIR, 1);
  seg(at(J.head, [-2.6, 2.6]), at(J.head, [1.0, 3.0]), M.LINING, 2); // hood rim under the chin
  // sword arm: oversized sleeve, cuff, hand, the blade
  capsule(J.shF, J.eF, 1.35, M.COAT, 3); capsule(J.eF, J.hF, 1.15, M.COAT, 3);
  const fd = [J.hF[0] - J.eF[0], J.hF[1] - J.eF[1]], fl = Math.hypot(fd[0], fd[1]) || 1;
  disc(add(J.hF, [-fd[0] / fl * 0.7, -fd[1] / fl * 0.7]), 1.0, M.COAT, 3);
  disc(J.hF, 0.85, M.SKIN, 2);
  if (roll) { /* blade tucked along the body while rolling */ } else if (!dropped) drawBlade(J.hF, P.blade + rot, edgeSide || 1, bladeGlow);
  else { // knocked out of his hand, lying ahead
    seg([4, -1], [5, -1], M.GRIP, 2); part++; plot(6, -1, M.METAL, 2); plot(6, -2, M.METAL, 2);
    seg([7, -1], [15, -1], M.STEEL, 2); seg([8, -2], [15, -2], M.EDGE, 2, 70);
  }
}

function boot(a, m, l, rot) {
  const R = (v) => [a[0] + v[0] * Math.cos(rot) - v[1] * Math.sin(rot), a[1] + v[0] * Math.sin(rot) + v[1] * Math.cos(rot)];
  capsule(R([-0.2, -1.1]), R([0.1, -0.2]), 1.1, m, l);
  capsule(R([0.2, 0.25]), R([1.9, 0.35]), 0.72, m, l);
  part++; plot(...R([-0.4, -1.9]), M.PANTS, 3); // rolled cuff
}

function drawBlade(h, ang, side, glow) {
  const ux = Math.cos(ang), uy = Math.sin(ang);
  // the edge runs one whole pixel beside the steel, on the leading side, so the two lines stay parallel
  const ex = Math.abs(ux) > Math.abs(uy) ? 0 : Math.sign(-uy * side) || 1, ey = Math.abs(ux) > Math.abs(uy) ? Math.sign(ux * side) || 1 : 0;
  const nx = -uy * side, ny = ux * side;
  seg([h[0] - ux * 1.2, h[1] - uy * 1.2], [h[0] + ux * 1.3, h[1] + uy * 1.3], M.GRIP, 2);
  part++; plot(h[0] + ux * 1.9, h[1] + uy * 1.9, M.METAL, 2);
  plot(h[0] + ux * 1.9 + nx, h[1] + uy * 1.9 + ny, M.METAL, 2); plot(h[0] + ux * 1.9 - nx, h[1] + uy * 1.9 - ny, M.METAL, 2);
  part++;
  // the blade at art res: a spine of dark steel, a bright polished flat, a 1 px cutting edge on the leading side,
  // narrowing to a point; walked per art px so the lines stay parallel at any angle
  const L0 = 2.6, LEN = 9.0, n = Math.ceil(LEN * RS * 1.4);
  for (let k = 0; k <= n; k++) {
    const t = k / n, d = L0 + LEN * t, cx = h[0] + ux * d, cy = h[1] + uy * d;
    const wid = t > 0.86 ? 1 : 2; // art px of steel across the blade; the tip thins to one
    for (let q = -1; q < wid; q++) {
      const px = cx - nx * (q + 0.5) / RS, py = cy - ny * (q + 0.5) / RS;
      plot(px, py, M.STEEL, q < 0 ? (glow ? 2 : 0) : glow ? 3 : (q === 0 ? 2 : 1), 0, 1);
    }
    if (t > 0.04) plot(cx + nx * 0.5 / RS, cy + ny * 0.5 / RS, M.EDGE, glow ? 3 : 1, glow ? 170 : 35, 1);
  }
  part++; plot(h[0] + ux * 11.6, h[1] + uy * 11.6, M.STEEL, glow ? 3 : 2, glow ? 220 : 70);
}

function drawHeld(kind, h) {
  const [x, y] = h;
  if (kind === 'bottle') {
    capsule([x + 1.2, y - 1.6], [x + 1.2, y + 0.8], 1.0, M.GLASS, 2);
    seg([x + 1.2, y - 3.4], [x + 1.2, y - 2.6], M.GLASS, 3); part++; plot(x + 1.2, y - 4.2, M.POUCH, 2);
    plot(x + 1.6, y - 1.2, M.GLASS, 3);
  } else if (kind === 'knife') {
    seg([x - 0.4, y], [x + 1.2, y], M.GRIP, 2); seg([x + 1.8, y - 0.3], [x + 4.4, y - 1.2], M.STEEL, 2);
  } else if (kind === 'brick') {
    poly([[x - 0.5, y - 1.6], [x + 3, y - 1.6], [x + 3, y + 1], [x - 0.5, y + 1]], M.BRICK, 2);
    part++; plot(x + 1, y - 0.2, M.BRICK, 0);
  } else disc([x + 1, y], 1.1, M.METAL, 1);
  disc(h, 0.8, M.SKIN, 2);
}

// Blit the local buffer to the layer. Shaded normally, or a flat glowing silhouette for an afterimage.
let KIT_GLOW = 0; // in time slow Kit glows a little so the green grade keeps his colours
// Blit the art-px buffer. On an art-scale layer (D.hp) every art px goes down as it is; on a plain recorder (the
// death pieces, masks) it falls back to world px.
function blitKit(D, sx, sy, f, tint) {
  const hi = !!D.hp && (D.s || 1) === RS;
  const put = hi ? D.hp : (X, Y, c) => D.px(Math.floor(X / RS), Math.floor(Y / RS), c);
  const aux = hi ? D.haux : (X, Y, ch, v) => D.aux(Math.floor(X / RS), Math.floor(Y / RS), ch, v);
  const SX = sx * RS, SY = sy * RS;
  for (let y = y0b; y <= y1b; y++) for (let x = x0b; x <= x1b; x++) {
    const k = y * BW + x, m = bM[k];
    if (!m) continue;
    const X = SX + (x - OX) * f, Y = SY + (y - OY);
    if (tint) { if (tint.skip(X, Y)) continue; put(X, Y, tint.col); aux(X, Y, 0, tint.emit); continue; }
    let l = bL[k];
    if (!NO_SHADE.has(m)) {
      // form light at art res: a bright 1 px rim on top edges, a softer second row, the back and bottom edges in
      // shade, and a 1 px occlusion line wherever a nearer part overlaps (sleeve over coat, face in the hood)
      const P = bP[k];
      const up = bM[k - BW], up2 = bM[k - 2 * BW], back = bM[k - 1], back2 = bM[k - 2], down = bM[k + BW], down2 = bM[k + 2 * BW];
      if (!up) l++;
      else if (!up2 && l < 2) l++;
      else if (!back || !down) l--;
      else if (!down2 && !back2) l--;
      if ((bM[k - BW] && bP[k - BW] > P) || (bM[k + 1] && bP[k + 1] > P) || (bM[k - 1] && bP[k - 1] > P) || (bM[k + BW] && bP[k + BW] > P)) l--;
      l = l < 0 ? 0 : l > 3 ? 3 : l;
    }
    put(X, Y, PALS[m][l]); aux(X, Y, 0, Math.max(bE[k], KIT_GLOW)); aux(X, Y, 1, 230);
  }
}

// the built rig's covered art px as (dx, dy) pairs from the feet, already mirrored by f
function kitMask(f) {
  let n = 0;
  for (let y = y0b; y <= y1b; y++) for (let x = x0b; x <= x1b; x++) if (bM[y * BW + x]) n++;
  const out = new Int16Array(n * 2);
  let i = 0;
  for (let y = y0b; y <= y1b; y++) for (let x = x0b; x <= x1b; x++) if (bM[y * BW + x]) { out[i++] = (x - OX) * f; out[i++] = y - OY; }
  return out;
}
function blitMask(D, sx, sy, mask, col, emit, skip, lvl, gi) {
  const hi = !!D.hp && (D.s || 1) === RS, SX = sx * RS, SY = sy * RS;
  if (hi && D.albedo && D.auxBuf && D.mark && !D.noGhosts) { // straight into the layer's buffers: the same rule as skip, without a call per art px
    const A = D.albedo, X4 = D.auxBuf, bw = D.bw, bh = D.bh, r = col[0], g = col[1], b = col[2];
    let k0 = Infinity, k1 = -1;
    for (let i = 0; i < mask.length; i += 2) {
      const X = SX + mask[i], Y = SY + mask[i + 1];
      if (X < 0 || Y < 0 || X >= bw || Y >= bh) continue;
      if ((lvl === 1 && ((X + Y + gi) & 1) === 1) || (lvl === 2 && (((X + gi) & 1) === 1 || (Y & 1) === 1))) continue;
      const k = (Y * bw + X) * 4;
      if (A[k + 3] > 0) continue; // a newer afterimage (or anything drawn first) already owns this px
      A[k] = r; A[k + 1] = g; A[k + 2] = b; A[k + 3] = 255; X4[k] = emit;
      if (k < k0) k0 = k; if (k > k1) k1 = k;
    }
    if (k1 >= 0 && D.mark) D.mark(k0, k1);
    return;
  }
  for (let i = 0; i < mask.length; i += 2) {
    const X = SX + mask[i], Y = SY + mask[i + 1];
    if (skip(X, Y)) continue;
    if (hi) { D.hp(X, Y, col); D.haux(X, Y, 0, emit); } else { const x = Math.floor(X / RS), y = Math.floor(Y / RS); D.px(x, y, col); D.aux(x, y, 0, emit); }
  }
}

const GHOST_STOPS = [[0, [150, 255, 125]], [0.3, [60, 240, 232]], [0.65, [255, 70, 220]], [1, [125, 40, 205]]]; // Sandevistan green (Justin, Dec 3: keep the green)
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

// Draw Kit into the dynamic layer at screen coords (sx, sy = feet): dust, afterimages, Kit, the slash, the lunge cue.
export function drawPlayer(D, p, sx, sy, time) {
  KIT_GLOW = p.slowmo ? 30 : 0;
  sx = Math.round(sx); sy = Math.round(sy);
  for (const d of p.fx || []) drawDust(D, d, sx + d.x - p.x, sy + d.y - p.y);
  // afterimages, newest first; a ghost never paints over a pixel already drawn, so newer ones sit in front
  const nG = D.noGhosts ? 0 : p.ghosts.length;
  for (let i = nG - 1; i >= 0; i--) {
    // a slow-time trail is coloured by its place in the line (newest green, oldest violet) while time is slowed,
    // then fades out by age once it speeds up
    const g = p.ghosts[i], lifeAge = clamp(1 - g.life / g.max, 0, 1);
    const age = g.trail ? Math.max(lifeAge, 0.85 * (1 - (i + 1) / nG)) : lifeAge;
    const lvl = g.trail && p.slowmo ? (age < 0.6 ? 0 : 1) : age < 0.45 ? 0 : age < 0.75 ? 1 : 2;
    const getA = D.hgetA && (D.s || 1) === RS ? D.hgetA : D.getA ? (x, y) => D.getA(Math.floor(x / RS), Math.floor(y / RS)) : null;
    const skip = (x, y) => (getA && getA(x, y) > 0)
      || (lvl === 1 && ((x + y + i) & 1) === 1) || (lvl === 2 && (((x + i) & 1) === 1 || (y & 1) === 1));
    // an afterimage is a frozen pose: its silhouette is rasterised once and kept on the ghost (rebuilding up to
    // TRAIL_MAX rigs every frame made slow time the slowest frames in the game, and the crosshair lagged with them)
    if (!g.mask) { const gf = drawFacing(g); buildKit(g, gf, time, false); g.mask = kitMask(gf); }
    blitMask(D, Math.round(sx + g.x - p.x), Math.round(sy + g.y - p.y), g.mask, ghostColor(age), Math.round(120 * (1 - age) ** 1.3), skip, lvl, i);
  }
  const f = drawFacing(p);
  buildKit(p, f, time, !!p.slash);
  blitKit(D, sx, sy, f, null);
  if (p.slash && !p.caught) drawSlashArc(D, p.slash, sx, sy - 9);
  if (p.caught) return;
  // lunge cue in the air: a small pip over the hood, lit while the strong lunge is ready
  if (!p.grounded && p.abilities.dash !== false) {
    const c = p.dashes > 0 ? [120, 210, 255] : [60, 62, 80];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      D.px(sx + dx, sy - 30 + dy, c); D.aux(sx + dx, sy - 30 + dy, 0, p.dashes > 0 ? 220 : 0);
    }
  }
  // refill flash: a four-point spark that pops outward
  if (p.refillT > 0) {
    const k = 1 - p.refillT / 0.25, r = 4 + Math.round(k * 8), cy = sy - 11;
    const c = k < 0.5 ? [240, 252, 255] : [90, 190, 255], e = Math.round(255 * (1 - k));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let j = 0; j < 2; j++) {
      const x = sx + dx * (r + j), y = cy + dy * (r + j);
      D.px(x, y, c); D.aux(x, y, 0, e);
    }
  }
}

function drawDust(D, d, x, y) {
  const a = 1 - d.life / d.max, r = d.r * (0.6 + a * 1.1);
  const c = [150 - a * 60, 142 - a * 58, 146 - a * 54];
  for (let j = Math.floor(-r); j <= Math.ceil(r); j++) for (let i = Math.floor(-r); i <= Math.ceil(r); i++) {
    if (i * i + j * j > r * r) continue;
    const X = Math.round(x + i), Y = Math.round(y + j);
    if (a > 0.45 && ((X + Y) & 1)) continue;
    if (a > 0.75 && (X & 1)) continue;
    D.px(X, Y, j < 0 ? c : [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8]); D.aux(X, Y, 0, 0);
  }
}

// The slash, Katana Zero blue: a crisp crescent sweeping across the sector. White-hot core inside, electric cyan,
// then a blue outer edge. The newest sliver of the sweep is a bright white leading edge; each pixel smears and
// cools for SLASH_SMEAR after the edge passes it. The first frame adds a white streak along the aim.
const ARC = { core: [240, 252, 255], cyan: [110, 220, 255], blue: [40, 118, 255] };
function drawSlashArc(D, sl, cx, cy) {
  const act = T.SLASH_ACTIVE, tail = T.SLASH_SMEAR, frame = 1 / 60;
  const { start, dir, half, lead, te } = sweep(sl);
  if (te > act + tail) return;
  const R = T.SLASH_RANGE - 3, span = 2 * half;
  if (te <= frame * 1.5) { // 1-frame flash streak along the aim
    for (let k = 4; k <= R + 3; k++) {
      const x = Math.round(cx + sl.dx * k), y = Math.round(cy + sl.dy * k);
      D.px(x, y, ARC.core); D.aux(x, y, 0, 255);
      if (k > 8 && k < R) { const nx = Math.round(-sl.dy), ny = Math.round(sl.dx); D.px(x + nx, y + ny, ARC.cyan); D.aux(x + nx, y + ny, 0, 200); }
    }
  }
  for (let y = -R - 2; y <= R + 2; y++) for (let x = -R - 2; x <= R + 2; x++) {
    const depth = R + 0.5 - Math.hypot(x, y); // 0 at the outer edge
    if (depth < -1.2 || depth > 6) continue;
    let a = (Math.atan2(y, x) - start) * dir;
    a = ((a % TAU) + TAU) % TAU;
    const v = a / span;
    if (v > lead) continue;
    const age = Math.max(0, te - act * (1 - Math.cbrt(1 - v)));
    if (age > tail) continue;
    const fade = 1 - age / tail, leading = age < frame * 0.4 && te <= act + frame;
    const th = (0.9 + 3.8 * Math.pow(Math.sin(Math.PI * v), 0.8)) * (0.4 + 0.6 * fade) + (leading ? 0.6 : 0);
    if (depth > th || (depth < 0 && !leading)) continue;
    let c, e;
    if (leading) { c = ARC.core; e = 255; } else {
      const rel = depth / th;
      let band = rel < 0.3 ? 0 : rel < 0.6 ? 1 : 2; // 0 blue edge, 1 cyan, 2 white core
      if (fade < 0.55) band = Math.max(0, band - 1); // cooling
      if (fade < 0.3 && ((x + y) & 1)) continue; // dithered as it dies
      c = band === 2 ? ARC.core : band === 1 ? ARC.cyan : ARC.blue;
      e = (band === 2 ? 255 : band === 1 ? 225 : 175) * (0.4 + 0.6 * fade);
    }
    D.px(cx + x, cy + y, c); D.aux(cx + x, cy + y, 0, Math.round(e));
  }
}
