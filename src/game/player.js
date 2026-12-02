// Kit: controller (game feel numbers in tuning.js) and a procedural pixel rig drawn every frame.
import { T } from './tuning.js';
import { approach, clamp, sign } from '../engine/core.js';
import { moveX, moveY, onGround, overlapsSolid } from './world.js';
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
    abilities: { slide: false, walljump: false, grapple: false },
    grapple: null, stealT: 0, stealTarget: null,
    anim: 0, landT: 0, hem: 0, caught: false, dropThrough: 0, noiseT: 0,
    hidden: false, visibility: 0,
  };
}

export function updatePlayer(p, input, room, dt, events) {
  if (p.caught) { p.vx = approach(p.vx, 0, 600 * dt); return; }
  const wasGrounded = p.grounded;
  p.grounded = onGround(room, p);
  if (p.grounded) { p.coyote = T.COYOTE; if (!wasGrounded && p.vy >= 0) { p.landT = 0.12; events.push({ type: 'land', x: p.x, y: p.y, v: p.lastVy || 0 }); } }
  else p.coyote -= dt;
  p.buffer = input.jumpPressed() ? T.BUFFER : p.buffer - dt;
  p.dropThrough = Math.max(0, p.dropThrough - dt);

  const dir = (input.right() ? 1 : 0) - (input.left() ? 1 : 0);
  p.sneaking = input.sneak() && p.grounded && !p.sliding;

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
    else if (dir !== 0) {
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

  // jump
  if (p.buffer > 0) {
    if (p.coyote > 0 && !p.sliding) {
      p.vy = -T.JUMP; p.coyote = 0; p.buffer = 0; p.jumping = true; events.push({ type: 'jump', x: p.x, y: p.y });
    } else if (p.coyote > 0 && p.sliding && !overlapsSolid(room, p.x, p.y, p.w, T.HIT_H)) {
      p.sliding = 0; p.h = T.HIT_H; p.vy = -T.JUMP; p.coyote = 0; p.buffer = 0; p.jumping = true;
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
  p.hem += (-p.vx * 0.04 - p.hem) * Math.min(1, dt * 10);
}

// Draw Kit into the dynamic layer at screen coords (sx, sy = feet).
export function drawPlayer(D, p, sx, sy, time) {
  sx = Math.round(sx); sy = Math.round(sy);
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

  if (p.sliding) {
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
