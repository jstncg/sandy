// Kit: controller (game feel numbers in tuning.js) and a procedural pixel rig drawn every frame.
import { T } from './tuning.js';
import { approach, clamp, sign } from '../engine/core.js';
import { moveX, moveY, onGround, overlapsSolid, lineOfSight } from './world.js';
import { hex, shade } from '../engine/painter.js';

const COL = {
  coat: hex('#c8962e'), coatDark: hex('#8a6420'), coatLight: hex('#e0b850'), face: hex('#2a2024'), skin: hex('#c89070'),
  eye: hex('#f0e8d8'), bootL: hex('#a8323a'), bootR: hex('#2e5a9a'), pouch: hex('#6a4a30'), legs: hex('#2a2a3a'),
};

export function createPlayer(x, y) {
  return {
    x, y, w: T.HIT_W, h: T.HIT_H, vx: 0, vy: 0, facing: 1,
    grounded: false, coyote: 0, buffer: 0, jumping: false,
    wallDir: 0, wallCoyote: 0, wallLock: 0,
    sliding: 0, slideCooldown: 0, sneaking: false,
    abilities: { dash: true, walljump: true, climb: true, grapple: true }, // all unlocked from the start (movement test build)
    dashes: 1, dashT: 0, freeze: 0, trail: [], stamina: T.STAMINA,
    grapple: null, stealT: 0, stealTarget: null,
    anim: 0, landT: 0, hem: 0, caught: false, dropThrough: 0, noiseT: 0,
    hidden: false, visibility: 0,
    fling: 0, aimTarget: null, mouseAimT: 0, lastMouse: null,
  };
}

// Grapple (Kite Hook). Range and max swing speed live in tuning.js; the rest of the rope feel is here.
// The rope is a distance constraint: Kit falls and moves freely, and when the rope is taut the outward part of his
// velocity is removed, so he swings like a pendulum and keeps his momentum when he lets go.
const GR = {
  HAND: 10,        // rope attaches this far above Kit's feet
  REEL: 170,       // px/s the hook reels in right after it bites (lifts Kit off a roof)
  REEL_TO: 0.65,    // reel down to this share of the first rope length
  MIN_LEN: 30,
  MIN_REEL: 12,
  CLIMB_ROPE: 110,  // px/s up or down the rope while holding Up or Down
  MAX_ROPE: 150,    // a sign at head height still lifts Kit to hang under it
  LIFT: 20,        // every hook reels in at least this much, so a hook from the ground always lifts
  PUMP: 400,       // px/s^2 along the swing when holding a direction below the anchor
  MAX_FALL: 420,
  RELEASE_VX: 1.1, RELEASE_VY: 55, JUMP_VY: 140, // let-go boost (jump to let go gives more lift)
  FLING_DRAG: 70,  // after letting go, air speed above a run fades this slowly (px/s^2)
  AIM_COS: 0.45,   // mouse aim: sign must be within about 63 degrees of the cursor direction
  KEYS: ['KeyF', 'KeyK'],
};

// Grapple points Kit can reach from where he is (in range, line of sight, ability unlocked).
export function reachable(p, room) {
  const pts = room.grapplePoints;
  if (!pts || !p.abilities.grapple) return [];
  const hx = p.x, hy = p.y - GR.HAND;
  return pts.filter((g) => Math.hypot(g.x - hx, g.y - hy) <= T.GRAPPLE_RANGE && lineOfSight(room, hx, hy, g.x, g.y));
}

// Mouse aim: of the reachable points in the cursor's direction, the one nearest the cursor.
export function mouseTarget(p, room, mouse, cam) {
  if (!mouse || !cam) return null;
  const mx = mouse.x + cam.x, my = mouse.y + cam.y, hx = p.x, hy = p.y - GR.HAND;
  const ax = mx - hx, ay = my - hy, al = Math.hypot(ax, ay) || 1;
  let best = null, bd = Infinity;
  for (const g of reachable(p, room)) {
    const gx = g.x - hx, gy = g.y - hy, gl = Math.hypot(gx, gy) || 1;
    const d = Math.hypot(g.x - mx, g.y - my);
    if (d < bd) { bd = d; best = g; }
  }
  return best;
}

// Keyboard aim: the nearest reachable point in the facing direction (or straight overhead).
export function keyTarget(p, room) {
  let best = null, bd = Infinity;
  for (const g of reachable(p, room)) {
    // prefer signs ahead of Kit, but one just behind still counts (forgiving)
    let d = Math.hypot(g.x - p.x, g.y - (p.y - GR.HAND)) + ((g.x - p.x) * p.facing < -10 ? 60 : 0);
    if (g === p.lastHook && p.lastHookT > 0) d += 200; // just let go of it: reach for the next one
    if (p.lastHook && p.lastHookT > 0 && g.y > p.lastHook.y) d += 200; // climbing a chain: reach up, not back down
    if (d < bd) { bd = d; best = g; }
  }
  return best;
}

function attachGrapple(p, g, src, events) {
  const len = Math.hypot(p.x - g.x, p.y - GR.HAND - g.y);
  p.grapple = { x: g.x, y: g.y, point: g, len, reelTo: Math.max(GR.MIN_REEL, Math.min(len * GR.REEL_TO, len - GR.LIFT)), t: 0, src };
  p.sliding = 0; p.h = T.HIT_H; p.jumping = false; p.fling = 0; p.dashT = 0; p.dashes = 1; p.stamina = T.STAMINA; // a hook refills grip like the ground does
  events.push({ type: 'grapple', x: g.x, y: g.y });
}

function releaseGrapple(p, jump, events) {
  p.lastHook = p.grapple.point; p.lastHookT = 0.8;
  p.grapple = null;
  p.vx *= GR.RELEASE_VX;
  p.vy -= jump ? GR.JUMP_VY : GR.RELEASE_VY;
  p.buffer = 0; p.coyote = 0; p.jumping = false;
  p.fling = 1;
  events.push({ type: 'grappleRelease', x: p.x, y: p.y });
}

// The rope stays on until Kit lets go on purpose: Space, a second click, or F/K again. No holding needed.
function letGo(p, input) {
  if (p.grapple.t <= 0.05) return false;
  return (input.mouse && input.mouse.clicked) || GR.KEYS.some((k) => input.pressed && input.pressed.has(k));
}

// One step on the rope. Returns false once Kit has let go (the normal controller runs this frame).
function updateGrapple(p, input, room, dt, events, dir) {
  const g = p.grapple;
  g.t += dt;
  if (input.jumpPressed()) { releaseGrapple(p, true, events); return false; }
  if (letGo(p, input)) { releaseGrapple(p, false, events); return false; }
  // landed while holding on: the rope only lets go if Kit stands on a slack rope and runs off (never in the first 0.6 s)
  if (p.grounded && g.t > 0.6 && g.len <= g.reelTo + 0.5 && input.left() !== input.right()
    && Math.hypot(p.x - g.x, p.y - GR.HAND - g.y) < g.len - 2) { p.grapple = null; return false; }

  p.vy = Math.min(p.vy + T.GRAVITY * dt, GR.MAX_FALL);
  let dx = p.x - g.x, dy = p.y - GR.HAND - g.y, d = Math.hypot(dx, dy) || 1;
  if (dir && dy > 0) { // pump along the tangent
    const tx = dy / d, ty = -dx / d;
    p.vx += dir * tx * GR.PUMP * dt; p.vy += dir * ty * GR.PUMP * dt;
  }
  // hold Up to climb the rope (reel in close under the ring), Down to let rope out
  if (input.up()) g.reelTo = Math.max(GR.MIN_REEL, g.reelTo - GR.CLIMB_ROPE * dt);
  else if (input.down()) g.reelTo = Math.min(GR.MAX_ROPE, g.reelTo + GR.CLIMB_ROPE * dt);
  if (g.len > g.reelTo) g.len = Math.max(g.reelTo, g.len - GR.REEL * dt);
  else if (g.len < g.reelTo) g.len = Math.min(g.reelTo, g.len + GR.CLIMB_ROPE * dt);
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > T.GRAPPLE_SWING) { p.vx *= T.GRAPPLE_SWING / sp; p.vy *= T.GRAPPLE_SWING / sp; }

  if (moveX(room, p, p.vx * dt)) p.vx = 0;
  if (moveY(room, p, p.vy * dt)) p.vy = 0;
  dx = p.x - g.x; dy = p.y - GR.HAND - g.y; d = Math.hypot(dx, dy) || 1;
  g.taut = d >= g.len - 0.5;
  if (d > g.len) {
    const nx = dx / d, ny = dy / d;
    moveX(room, p, g.x + nx * g.len - p.x);
    moveY(room, p, g.y + ny * g.len + GR.HAND - p.y);
    const vr = p.vx * nx + p.vy * ny;
    if (vr > 0) { p.vx -= vr * nx; p.vy -= vr * ny; }
  }
  if (Math.abs(p.vx) > 15) p.facing = sign(p.vx);
  return true;
}

export function updatePlayer(p, input, room, dt, events, cam) {
  if (p.caught) { p.vx = approach(p.vx, 0, 600 * dt); p.grapple = null; p.dashT = 0; return; }
  if (p.lastHookT > 0) p.lastHookT -= dt;
  if (p.trail.length) p.trail = p.trail.filter((t) => (t.t -= dt) > 0);
  if (p.freeze > 0) { p.freeze -= dt; return; } // hit-pause at the start of a dash
  const wasGrounded = p.grounded;
  p.grounded = onGround(room, p);
  if (p.grounded) { p.coyote = T.COYOTE; p.fling = 0; if (!wasGrounded && p.vy >= 0) { p.landT = 0.12; events.push({ type: 'land', x: p.x, y: p.y, v: p.lastVy || 0 }); } }
  else p.coyote -= dt;
  p.buffer = input.jumpPressed() ? T.BUFFER : p.buffer - dt;
  p.dropThrough = Math.max(0, p.dropThrough - dt);

  const dir = (input.right() ? 1 : 0) - (input.left() ? 1 : 0);

  // grapple: aim (mouse once it moves, otherwise facing), attach on click or F/K, swing while held
  const mouse = input.mouse;
  if (mouse) {
    if (p.lastMouse && (mouse.x !== p.lastMouse.x || mouse.y !== p.lastMouse.y)) p.mouseAimT = 2.5;
    p.lastMouse = { x: mouse.x, y: mouse.y };
    if (mouse.clicked) p.mouseAimT = 2.5;
  }
  p.mouseAimT = Math.max(0, p.mouseAimT - dt);
  const keyPressed = GR.KEYS.some((k) => input.pressed && input.pressed.has(k));
  if (keyPressed) p.mouseAimT = 0;
  p.aimTarget = null;
  if (!p.grapple && p.abilities.grapple) {
    const mt = p.mouseAimT > 0 ? mouseTarget(p, room, mouse, cam) : null;
    p.aimTarget = p.mouseAimT > 0 ? mt : keyTarget(p, room);
    // a click anywhere hooks the sign nearest the cursor, or else the nearest sign Kit faces
    const ct = mouse && mouse.clicked ? (mt || mouseTarget(p, room, mouse, cam) || keyTarget(p, room)) : null;
    if (ct) attachGrapple(p, ct, 'mouse', events);
    else if (mouse && mouse.clicked && cam) events.push({ type: 'hookMiss', x: mouse.x + cam.x, y: mouse.y + cam.y });
    else if (keyPressed) { const kt = keyTarget(p, room); if (kt) attachGrapple(p, kt, 'key', events); else events.push({ type: 'hookMiss', x: p.x + p.facing * 30, y: p.y - 30 }); }
  }
  // a click on a ring while on the rope: hook that ring if it is in reach, say so if not; only a click away from rings lets go
  if (p.grapple && p.grapple.t > 0.05 && mouse && mouse.clicked && cam && room.grapplePoints) {
    const wx = mouse.x + cam.x, wy = mouse.y + cam.y;
    const near = room.grapplePoints.filter((g) => g !== p.grapple.point && Math.hypot(g.x - wx, g.y - wy) < 26);
    if (near.length) {
      const ok = near.find((g) => reachable(p, room).includes(g));
      if (ok) attachGrapple(p, ok, 'mouse', events); else events.push({ type: 'hookMiss', x: wx, y: wy });
      mouse.clicked = false;
    }
  }
  if (p.grapple && updateGrapple(p, input, room, dt, events, dir)) {
    p.anim += Math.abs(p.vx) * dt * 0.05;
    p.landT = Math.max(0, p.landT - dt);
    p.hem += (clamp(-p.vx * 0.04, -3, 3) - p.hem) * Math.min(1, dt * 10);
    p.lastVy = p.vy;
    return;
  }
  p.sneaking = false;

  // dash: 8 directions from the held keys (facing if none). One in the air; ground, walls and the hook refill it.
  const vdir = (input.down() ? 1 : 0) - (input.up() ? 1 : 0);
  if (p.grounded && p.dashT <= 0.05) p.dashes = 1;
  if (p.abilities.dash && input.dashPressed && input.dashPressed() && p.dashes > 0 && p.dashT <= 0) {
    let dx = dir, dy = vdir;
    if (!dx && !dy) dx = p.facing;
    if (p.grounded && dy > 0) dy = 0; // down-dash on the ground = a low dash along it
    const n = Math.hypot(dx, dy);
    p.vx = dx / n * T.DASH_SPEED; p.vy = dy / n * T.DASH_SPEED;
    p.dashT = T.DASH_TIME; p.dashes--; p.freeze = T.DASH_FREEZE; p.dashDir = { x: dx / n, y: dy / n };
    if (dx) p.facing = sign(dx);
    p.sliding = 0; p.jumping = false; p.fling = 0;
    if (p.grounded && dy === 0) { p.h = T.SLIDE_H; p.lowDash = true; } // ground dashes duck under low gaps
    events.push({ type: 'dash', x: p.x, y: p.y, dx, dy });
  }
  if (p.dashT > 0) {
    p.dashT -= dt;
    p.trail.push({ x: p.x, y: p.y, t: 0.18, f: p.facing });
    // jump out of a ground dash keeps the speed (a long, fast jump)
    if (p.buffer > 0 && p.coyote > 0 && !overlapsSolid(room, p.x, p.y, p.w, T.HIT_H)) {
      p.dashT = 0; p.h = T.HIT_H; p.lowDash = false; p.vy = -T.JUMP; p.buffer = 0; p.coyote = 0; p.jumping = true; p.fling = 1;
      events.push({ type: 'jump', x: p.x, y: p.y });
    } else {
      if (moveX(room, p, p.vx * dt)) p.vx = 0;
      if (moveY(room, p, p.vy * dt)) p.vy = 0;
      if (p.dashT <= 0) { p.vx *= T.DASH_KEEP; if (p.vy < 0) p.vy *= 0.5; else p.vy *= T.DASH_KEEP; if (Math.abs(p.vx) > T.RUN) p.fling = 1; }
      p.anim += Math.abs(p.vx) * dt * 0.12;
      p.lastVy = p.vy;
      return;
    }
  }
  if (p.lowDash) { // stand back up once there is headroom
    if (!overlapsSolid(room, p.x, p.y, p.w, T.HIT_H)) { p.h = T.HIT_H; p.lowDash = false; }
    else if (p.grounded) p.vx = (sign(p.vx) || p.facing) * Math.max(Math.abs(p.vx), 60);
  }

  // slide
  p.slideCooldown -= dt;
  if (p.abilities.slide && input.slidePressed() && p.grounded && !p.sliding && p.slideCooldown <= 0) {
    p.sliding = T.SLIDE_TIME;
    p.vx = (dir || p.facing) * T.SLIDE_SPEED;
    p.facing = dir || p.facing;
    p.h = T.SLIDE_H;
    events.push({ type: 'slide', x: p.x, y: p.y });
  } else if (!p.abilities.slide && input.slidePressed() && p.grounded && input.down() && dir === 0) {
    // drop through one-way platforms with down
    p.dropThrough = 0.2;
  }
  if (input.down() && input.jumpPressed() && p.grounded) { p.dropThrough = 0.2; p.buffer = 0; }

  if (p.sliding) {
    p.sliding -= dt;
    p.vx = approach(p.vx, sign(p.vx) * T.SLIDE_MIN, 300 * dt);
    if (p.sliding <= 0) {
      if (overlapsSolid(room, p.x, p.y, p.w, T.HIT_H)) p.sliding = 0.05; // stay low under a ceiling
      else { p.sliding = 0; p.h = T.HIT_H; p.slideCooldown = T.SLIDE_COOLDOWN; }
    }
  } else {
    const max = p.sneaking ? T.SNEAK : T.RUN;
    const air = p.grounded ? 1 : T.AIR_MULT;
    if (p.wallLock > 0) p.wallLock -= dt;
    else if (p.fling && !p.grounded && (dir === 0 || dir === sign(p.vx)) && (dir === 0 || Math.abs(p.vx) > max)) {
      // flung off the rope: keep the momentum, fade it slowly
      p.vx = approach(p.vx, dir * max, GR.FLING_DRAG * dt);
    } else if (dir !== 0) {
      const turning = sign(p.vx) !== dir && p.vx !== 0;
      p.vx = approach(p.vx, dir * max, (turning ? T.TURN : T.ACCEL) * air * dt);
      p.facing = dir;
    } else p.vx = approach(p.vx, 0, T.DECEL * air * dt);
  }

  // wall contact
  p.wallDir = 0;
  if (!p.grounded && p.abilities.walljump) {
    for (const d of [-1, 1]) if (overlapsSolid(room, p.x + d * 1.5, p.y - 2, p.w, p.h - 4)) p.wallDir = d;
    if (p.wallDir) p.wallCoyote = T.WALL_COYOTE; else p.wallCoyote -= dt;
  }
  if (p.grounded) p.stamina = T.STAMINA;

  // jump
  if (p.buffer > 0) {
    if (p.coyote > 0 && !p.sliding) {
      p.vy = -T.JUMP; p.coyote = 0; p.buffer = 0; p.jumping = true; events.push({ type: 'jump', x: p.x, y: p.y });
    } else if (p.coyote > 0 && p.sliding && !overlapsSolid(room, p.x, p.y, p.w, T.HIT_H)) {
      p.sliding = 0; p.h = T.HIT_H; p.vy = -T.JUMP; p.coyote = 0; p.buffer = 0; p.jumping = true;
    } else if (p.climbing && p.wallDir && p.stamina > 0.25) {
      // climb-jump: jump straight up the wall while climbing (costs stamina)
      p.vy = -T.JUMP * 0.9; p.buffer = 0; p.jumping = true; p.stamina -= 0.35;
      events.push({ type: 'jump', x: p.x, y: p.y });
    } else if (p.abilities.walljump && (p.wallDir || p.wallCoyote > 0) && !p.grounded) {
      const wd = p.wallDir || p.lastWall || 1;
      p.vx = -wd * T.WALL_JUMP_VX; p.vy = -T.WALL_JUMP_VY; p.facing = -wd;
      p.wallLock = T.WALL_JUMP_LOCK; p.buffer = 0; p.wallCoyote = 0; p.jumping = true;
      events.push({ type: 'walljump', x: p.x, y: p.y });
    }
  }
  if (p.wallDir) p.lastWall = p.wallDir;
  if (p.jumping && !input.jumpHeld() && p.vy < 0) { p.vy *= T.JUMP_CUT; p.jumping = false; }
  if (p.vy >= 0) p.jumping = false;

  // gravity
  let g = T.GRAVITY;
  if (Math.abs(p.vy) < 40 && p.jumping) g *= 0.6; // hang at apex
  p.vy = Math.min(p.vy + g * dt, T.MAX_FALL);
  if (p.wallDir && p.vy > T.WALL_SLIDE_MAX && dir === p.wallDir) p.vy = T.WALL_SLIDE_MAX;
  // Grip Gloves: hold up against a wall to climb it (stamina refills on the ground)
  if (p.abilities.climb && p.wallDir && dir === p.wallDir && input.up() && p.stamina > 0) {
    if (p.vy > -T.CLIMB) p.vy = -T.CLIMB; p.stamina -= dt; p.climbing = true; // never slows a climb-jump already rising faster
  } else p.climbing = false;

  // mantle: pushing into a wall whose top is level with Kit's body pops Kit up onto the ledge (no stalling under a lip)
  if (!p.grounded && dir && p.vy > -140 && p.vy < 20 && !input.down() && overlapsSolid(room, p.x + dir * 1.5, p.y - 1, p.w, 2)) {
    const lx = p.x + dir * (p.w + 1);
    for (let up = 1; up <= p.h - 1; up++) {
      const ny = Math.floor(p.y) - up;
      if (overlapsSolid(room, lx, ny, p.w, p.h) || !overlapsSolid(room, lx, ny + 1, p.w, 1)) continue;
      if (overlapsSolid(room, p.x, ny, p.w, p.h)) break;
      p.x = lx; p.y = ny; p.vy = 0; p.vx = dir * 30; p.climbing = false; p.jumping = false;
      events.push({ type: 'land', x: p.x, y: p.y, v: 0 });
      break;
    }
  }

  // move
  p.lastVy = p.vy;
  if (moveX(room, p, p.vx * dt)) {
    // corner correction when bumping a ledge lip while rising
    p.vx = 0;
  }
  if (moveY(room, p, p.vy * dt)) {
    if (p.vy < 0) {
      // try nudging around the corner
      for (let k = 1; k <= T.CORNER; k++) for (const d of [-1, 1]) {
        if (!overlapsSolid(room, p.x + d * k, p.y - 1, p.w, p.h)) { p.x += d * k; return; }
      }
    }
    p.vy = 0;
  }
  if (p.y > room.h + 40) { p.y = room.start.y; p.x = room.start.x; }

  // animation state
  p.anim += Math.abs(p.vx) * dt * 0.12;
  p.landT = Math.max(0, p.landT - dt);
  const hemTo = -p.vx * 0.04;
  p.hem += ((p.fling ? clamp(hemTo, -3, 3) : hemTo) - p.hem) * Math.min(1, dt * 10);
}

const ROPE = hex('#8a8494'), ROPE_DARK = hex('#4a4652'), HOOK = hex('#c8c8d4'), AIM = hex('#f4eef8');

// Draw Kit into the dynamic layer at screen coords (sx, sy = feet), plus the grapple rope and the aim marker.
export function drawPlayer(D, p, sx, sy, time) {
  sx = Math.round(sx); sy = Math.round(sy);
  // dash afterimages: magenta-to-teal silhouettes that glow and fade
  for (const t of p.trail) {
    const gx = Math.round(sx + t.x - p.x), gy = Math.round(sy + t.y - p.y), a = t.t / 0.18;
    const c = a > 0.5 ? [255, 80, 200] : [200, 70, 190];
    // a solid Kit-shaped smear (head narrower than the body), thinning as it fades
    for (let y = -p.h + 1; y <= 0; y++) for (let x = -2; x <= 2; x++) {
      if ((y < -10 && Math.abs(x) > 1) || (a < 0.5 && (y & 1))) continue;
      if (D.getA && D.getA(gx + x, gy + y) > 0) continue;
      D.px(gx + x, gy + y, c); D.aux(gx + x, gy + y, 0, Math.round(140 * a));
    }
  }
  drawKit(D, p, sx, sy, time);
  // stamina: a thin bar beside Kit while it is draining (climbing) or not yet refilled
  if (p.abilities.climb && p.stamina < T.STAMINA - 0.01 && !p.grounded) {
    const n = Math.round(clamp(p.stamina / T.STAMINA, 0, 1) * 12), bx = sx - p.facing * 6;
    const c = p.stamina < 0.4 ? [255, 70, 80] : [255, 210, 90];
    for (let i = 0; i < 12; i++) { D.px(bx, sy - 1 - i, i < n ? c : [40, 36, 48]); if (i < n) D.aux(bx, sy - 1 - i, 0, 160); }
  }
  // dash-ready pip over Kit's head: lit magenta when a dash is available
  if (p.abilities.dash && !p.caught) {
    const c = p.dashes > 0 ? [255, 110, 215] : [70, 60, 80];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { D.px(sx + dx, sy - p.h - 6 + dy, c); if (p.dashes > 0) D.aux(sx + dx, sy - p.h - 6 + dy, 0, 220); }
  }
  if (p.grapple && !p.caught) drawRope(D, p, sx, sy, time);
}

// Corner brackets around the sign Kit would grapple: pulsing, emissive so they read in the dark.
function drawAim(D, g, ox, oy, time) {
  const cx = Math.round(g.x + ox), cy = Math.round(g.y + oy);
  const hw = Math.round((g.w || 12) / 2) + 4, hh = Math.round((g.h || 12) / 2) + 4;
  const pulse = Math.floor(time * 4) % 2;
  const k = hw + pulse, j = hh + pulse;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (let i = 0; i < 3; i++) {
      const a = [cx + sx * (k - i), cy + sy * j], b = [cx + sx * k, cy + sy * (j - i)];
      for (const [x, y] of [a, b]) { D.px(x, y, AIM); D.aux(x, y, 0, 230); }
    }
  }
}

// Thin cable from Kit's raised hand to the hook on the sign; sags when slack, shoots out over the first frames.
function drawRope(D, p, sx, sy, time) {
  const g = p.grapple;
  const f = p.facing;
  const hx = sx + Math.round(Math.sign(g.x - p.x) || f), hy = sy - 13;
  let ax = sx + (g.x - p.x), ay = sy + (g.y - p.y);
  // the hook bites the edge of the sign box, not its middle
  const pt = g.point || {};
  if (pt.w && pt.h) {
    const dx = hx - ax, dy = hy - ay;
    const k = Math.min(Math.abs(dx) > 0 ? (pt.w / 2 + 1) / Math.abs(dx) : Infinity, Math.abs(dy) > 0 ? (pt.h / 2 + 1) / Math.abs(dy) : Infinity);
    if (k < 1) { ax = Math.round(ax + dx * k); ay = Math.round(ay + dy * k); }
  }
  const shoot = Math.min(1, g.t / 0.07);
  const d = Math.hypot(ax - hx, ay - hy);
  const slack = Math.max(0, g.len - d);
  const sag = Math.min(14, Math.sqrt(slack * Math.max(1, d)) * 0.35);
  const n = Math.max(2, Math.ceil(d / 2));
  let lx = hx, ly = hy;
  for (let k = 1; k <= Math.round(n * shoot); k++) {
    const t = k / n;
    const x = hx + (ax - hx) * t, y = hy + (ay - hy) * t + Math.sin(Math.PI * t) * sag;
    D.line(lx, ly, x, y, k % 3 === 0 ? ROPE_DARK : ROPE);
    D.aux(Math.round(x), Math.round(y), 0, 45);
    lx = x; ly = y;
  }
  if (shoot >= 1) { D.px(ax, ay, HOOK); D.px(ax - 1, ay - 1, HOOK); D.px(ax + 1, ay - 1, HOOK); D.aux(ax, ay, 0, 200); }
  else { D.px(lx, ly, HOOK); D.aux(Math.round(lx), Math.round(ly), 0, 200); }
  // raised arm (sleeve) toward the anchor
  const ux = (ax - hx) / (d || 1), uy = (ay - hy) / (d || 1);
  for (let k = 0; k < 4; k++) D.px(Math.round(sx + ux * k), Math.round(sy - 9 + uy * k), k < 2 ? COL.coat : COL.coatLight);
  D.px(hx, hy, COL.skin);
}

function drawKit(D, p, sx, sy, time) {
  const f = p.facing;
  const px = (dx, dy, c) => D.px(sx + dx * f, sy + dy, c);
  const run = Math.abs(p.vx) > 8 && p.grounded;
  const phase = p.anim * 2.4;
  const bob = run ? Math.round(Math.abs(Math.sin(phase)) * 1) : 0;
  const crouch = p.sneaking ? 2 : 0;
  const land = p.landT > 0 ? 1 : 0;

  if (p.caught) {
    // startled: arms up, hood back
    for (let y = -12; y <= -3; y++) for (let x = -3; x <= 3; x++) px(x, y, y < -9 ? COL.coatLight : COL.coat);
    px(-4, -12, COL.coat); px(4, -12, COL.coat); px(-4, -13, COL.coat); px(4, -13, COL.coat);
    for (let y = -17; y <= -12; y++) for (let x = -3; x <= 3; x++) if (Math.abs(x) + Math.max(0, -15 - y) < 5) px(x, y, COL.coat);
    px(0, -14, COL.face); px(1, -14, COL.face); px(0, -13, COL.face); px(1, -13, COL.eye);
    px(-2, -2, COL.bootL); px(2, -2, COL.bootR); px(-2, -1, COL.bootL); px(2, -1, COL.bootR);
    return;
  }

  if (p.sliding || p.lowDash) {
    // low slide: body horizontal, hood forward
    for (let x = -6; x <= 4; x++) for (let y = -5; y <= -1; y++) if (!(x < -4 && y < -3)) px(x, y, y === -5 ? COL.coatLight : COL.coat);
    for (let y = -7; y <= -2; y++) for (let x = 3; x <= 7; x++) if ((x - 5) ** 2 + (y + 4) ** 2 <= 7) px(x, y, COL.coat);
    px(6, -4, COL.face); px(7, -4, COL.face); px(7, -3, COL.eye);
    px(-7, -1, COL.bootL); px(-8, -1, COL.bootR); px(-7, -2, COL.bootL);
    return;
  }

  const top = -14 + crouch + land - bob;
  // legs / boots
  const legSwing = run ? Math.round(Math.sin(phase) * 2) : 0;
  const airLeg = !p.grounded ? (p.vy < 0 ? -1 : 1) : 0;
  const legs = [[-1, legSwing, COL.bootL], [1, -legSwing, COL.bootR]];
  for (const [lx, sw, bc] of legs) {
    const fx = lx + sw;
    const lift = run && sw * f < 0 ? 1 : 0;
    px(fx, -3 - lift + airLeg, COL.legs);
    px(fx, -2 - lift + airLeg, bc); px(fx, -1 - lift + airLeg, bc); px(fx + 1, -1 - lift + airLeg, bc);
  }
  // coat body (trapezoid), hem flaps with speed
  const hem = Math.round(p.hem);
  for (let y = top + 5; y <= -3; y++) {
    const t = (y - (top + 5)) / Math.max(1, -3 - (top + 5));
    const half = Math.round(2 + t * 2);
    for (let x = -half; x <= half; x++) {
      let c = x * f < -1 ? COL.coatDark : COL.coat;
      if (y === top + 5) c = COL.coatLight;
      px(x + (y === -3 ? hem : 0), y, c);
    }
  }
  // pouch on string
  px(-2, top + 9, COL.pouch); px(-2, top + 10, COL.pouch); px(-1, top + 8, COL.coatDark);
  // arm (sleeve past the hand)
  const arm = run ? Math.round(Math.sin(phase + Math.PI) * 2) : (p.stealT > 0 ? 3 : 0);
  px(1 + Math.max(0, arm), top + 7, COL.coatDark); px(2 + Math.max(0, arm), top + 8, COL.coat);
  // hood / head: big round hood, pointed tip
  const hy = top + 1;
  for (let y = -4; y <= 3; y++) for (let x = -4; x <= 4; x++) {
    if (x * x + y * y * 1.1 <= 17) px(x, hy + y, y < -2 ? COL.coatLight : (x * f < -2 ? COL.coatDark : COL.coat));
  }
  px(-1, hy - 5, COL.coat); px(-2, hy - 5, COL.coatLight); px(-3, hy - 4, COL.coat);
  // face opening toward facing direction
  for (let y = -1; y <= 2; y++) for (let x = 0; x <= 3; x++) if (!(x === 3 && (y === -1 || y === 2))) px(x, hy + y, COL.face);
  px(1, hy, COL.skin); px(2, hy + 1, COL.skin);
  const blink = (Math.floor(time * 0.7) % 5 === 0) && (time % 1.43 < 0.12);
  if (!blink) { px(2, hy, COL.eye); }
}
