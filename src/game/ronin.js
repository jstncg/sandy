// The Ronin: the secret boss (Justin, Dec 3). Art: Justin's sprites (refs/ronin-sprites/), converted into
// ronin-sprites.js by tools/ronin-from-png.py. He moves like Kit: runs, jumps, kicks off walls, dashes, rolls, and slashes
// nonstop. His own time slow has a tiny tell (an aqua eye flash and ring, 0.14 s); miss it and he seems to teleport
// behind Kit. Kit kills him in 5 cuts, one per opening, and only while he recovers from a swing. Any other slash
// clashes on his blade. A hit while Kit's Sandevistan is on throws Kit back and snaps time to normal (forced reset).
// After the 5th cut they bounce apart, he says his line, runs off, and the game ends. One cut from him kills Kit; a
// death restarts the whole fight (main.js). All updates take WORLD dt, so Kit's slow slows him. No Math.random.
import { clamp, sign } from '../engine/core.js';
import { drawText, textWidth } from '../engine/painter.js';
import { RONIN_PAL, RONIN_ANIMS, RONIN_EM, RONIN_EYE } from './ronin-sprites.js';

export const RONIN = {
  HITS: 5, W: 12, H: 34, G: 980, RUN: 150, JUMP: 360, GAP: 0.16, INTRO: 1.0,
  WINDUP: 0.15, SLASH: 0.12, LUNGE: 190, REACH: 30, RECOVER: 0.36, CLASH: 0.22,
  DASH_TELL: 0.12, DASH: 440, DASH_T: 0.3, ROLL: 270, ROLL_T: 0.32,
  SLOW_TELL: 0.14, SLOW_SPEED: 1100, SLOW_RECOVER: 0.42, HURT: 0.45,
  PART_PUSH: 260, LINE_T: 2.8, LEAVE: 210,
  LINE: 'WE CAN CONTINUE THIS ANOTHER TIME..', // Justin's line
};
const K = RONIN;
// a fixed cycle of plans: nonstop pressure, a time slow every few moves
const PLAN = ['rush', 'rush', 'slow', 'dash', 'rush', 'leap', 'slow', 'rush', 'wall', 'dash', 'slow', 'rush'];

function arenaOf(room) {
  if (room.arena) return room.arena;
  const fy = room.h - 32;
  return { floorY: fy, x0: 24, x1: room.w - 24, cx: room.w / 2, ledges: [], ledgeY: fy - 56, bossStart: { x: room.w - 120, y: fy, face: -1 } };
}

export function createRonin(room) {
  const ar = arenaOf(room);
  return {
    room, ar, x: ar.bossStart.x, y: ar.floorY, vx: 0, vy: 0, facing: -1, grounded: true, hits: 0,
    state: 'intro', t: 0, gapT: K.INTRO, plan: 0, anim: 0, frameT: 0, opened: false, ghosts: [], dodge: 0,
    target: null, line: null, gone: false, flashT: 0, barFlash: 0, sparks: [], lastSlash: null, swing: null,
  };
}

const kitBox = (p) => ({ x0: p.x - 3, x1: p.x + 3, y0: p.y - (p.h || 14), y1: p.y });
const bodyBox = (r) => ({ x0: r.x - K.W / 2, x1: r.x + K.W / 2, y0: r.y - K.H, y1: r.y });
const overlap = (a, c) => a.x0 < c.x1 && a.x1 > c.x0 && a.y0 < c.y1 && a.y1 > c.y0;
function set(r, s) { r.state = s; r.t = 0; r.frameT = 0; }
function killKit(p, events) { if (!p.caught && !(p.invuln > 0) && !(p.roll > 0) && !events.some((e) => e.type === 'killPlayer')) events.push({ type: 'killPlayer', by: 'ronin' }); }
function toIdle(r) { set(r, 'idle'); r.gapT = K.GAP; r.swing = null; }
const vulnerable = (r) => r.state === 'recover' && !r.opened; // one hit per opening, ever (Justin, Dec 3)

// Simple body physics on the arena: floor, the catwalks (one-way from above), the side walls.
function physics(r, dt) {
  const ar = r.ar, py = r.y;
  if (!r.grounded) r.vy += K.G * dt;
  r.x += r.vx * dt; r.y += r.vy * dt;
  r.wall = 0;
  if (r.x < ar.x0 + K.W / 2) { r.x = ar.x0 + K.W / 2; r.wall = -1; }
  if (r.x > ar.x1 - K.W / 2) { r.x = ar.x1 - K.W / 2; r.wall = 1; }
  r.grounded = false;
  if (r.y >= ar.floorY) { r.y = ar.floorY; r.vy = 0; r.grounded = true; r.onLedge = null; return; }
  if (r.vy >= 0) for (const L of ar.ledges || []) {
    if (r.x > L[0] && r.x < L[1] && py <= ar.ledgeY + 0.5 && r.y >= ar.ledgeY) { r.y = ar.ledgeY; r.vy = 0; r.grounded = true; r.onLedge = L; return; }
  }
  if (r.onLedge && r.vy === 0 && r.x > r.onLedge[0] && r.x < r.onLedge[1] && Math.abs(r.y - ar.ledgeY) < 0.5) r.grounded = true;
}
function jumpTo(r, tx, ty, T) { // a ballistic hop that lands at (tx, ty) after T s
  r.grounded = false; r.onLedge = null;
  r.vx = (tx - r.x) / T; r.vy = (ty - r.y - 0.5 * K.G * T * T) / T;
}

export function updateRonin(r, ctx, dt, events) {
  const p = ctx.player, ar = r.ar;
  r.t += dt; r.anim += dt; r.frameT += dt;
  r.flashT = Math.max(0, r.flashT - dt); r.barFlash = Math.max(0, r.barFlash - dt);
  for (const s of r.sparks) s.t -= dt; r.sparks = r.sparks.filter((s) => s.t > 0);
  for (const g of r.ghosts) g.t -= dt; r.ghosts = r.ghosts.filter((g) => g.t > 0);
  if (r.gone) return;
  const dx = p.x - r.x, calm = p.caught || p.graceT > 0;
  const face = () => { if (Math.abs(dx) > 2) r.facing = sign(dx); };
  const ghost = (k = 0.25) => r.ghosts.push({ x: r.x, y: r.y, f: r.facing, a: r.state, fr: frameOf(r), t: k, k });

  // reactive dodge: Kit swings at him while he isn't committed -> he rolls through (every other time) or away
  const kitSwing = p.slash && p.slash.t < 0.12 && !p.caught;
  if (kitSwing && (r.state === 'idle' || r.state === 'run') && r.grounded && Math.abs(dx) < 46 && r.lastSlash !== p.slash) {
    r.lastSlash = p.slash; r.dodge++;
    const through = r.dodge % 2 === 1;
    r.facing = sign(dx) || r.facing; set(r, 'roll'); r.vx = (through ? 1 : -1) * r.facing * K.ROLL;
    events.push({ type: 'roninRoll', x: r.x, y: r.y });
  }

  switch (r.state) {
    case 'intro': case 'idle': {
      face(); r.vx = 0;
      if (!calm) r.gapT -= dt;
      if (r.gapT <= 0 && r.grounded) startPlan(r, p, events);
      break;
    }
    case 'run': { // close in for a cut
      face(); r.vx = r.facing * K.RUN;
      if (Math.abs(dx) < K.REACH - 4 || r.t > 0.8) { r.vx = 0; set(r, 'windup'); events.push({ type: 'roninWindup', x: r.x, y: r.y - 20 }); }
      break;
    }
    case 'windup': { // a short crouch with the blade glinting: the only tell for a normal cut
      if (r.grounded) r.vx = 0;
      if (r.t >= K.WINDUP) { set(r, 'slash'); r.swing = { hit: false }; if (r.grounded) r.vx = r.facing * K.LUNGE; events.push({ type: 'roninSlash', x: r.x + r.facing * 16, y: r.y - 18 }); }
      break;
    }
    case 'slash': {
      if (r.grounded) r.vx *= Math.pow(0.02, dt);
      const blade = { x0: r.facing > 0 ? r.x : r.x - K.REACH, x1: r.facing > 0 ? r.x + K.REACH : r.x, y0: r.y - 30, y1: r.y - 2 };
      if (!p.caught && overlap(kitBox(p), blade)) {
        if (p.slash && p.slash.t < 0.14 && sign(p.x - r.x) === r.facing) { // both cut at once: blades meet
          clash(r, p, events); break;
        }
        killKit(p, events);
      }
      if (r.t >= K.SLASH) { set(r, 'recover'); r.opened = false; r.recoverT = r.fromSlow ? K.SLOW_RECOVER : K.RECOVER; r.fromSlow = false; }
      break;
    }
    case 'recover': { // the opening: blade out low, a beat to breathe
      if (r.grounded) r.vx = 0;
      if (r.t >= r.recoverT) toIdle(r);
      break;
    }
    case 'clash': { r.vx *= Math.pow(0.01, dt); if (r.t >= K.CLASH) { face(); set(r, 'windup'); events.push({ type: 'roninWindup', x: r.x, y: r.y - 20 }); } break; } // counter at once
    case 'dashTell': { r.vx = 0; if (r.t >= K.DASH_TELL) { set(r, 'dash'); r.vx = r.facing * K.DASH; r.dashTo = clamp(p.x + r.facing * 40, ar.x0 + 10, ar.x1 - 10); events.push({ type: 'roninDash', x: r.x, y: r.y }); } break; }
    case 'dash': { // straight through Kit and past him; no cut on the way (a feint), the cut comes after the turn
      ghost(0.18);
      if ((r.facing > 0 && r.x >= r.dashTo) || (r.facing < 0 && r.x <= r.dashTo) || r.t > K.DASH_T || r.wall) { r.vx = 0; face(); set(r, 'windup'); events.push({ type: 'roninWindup', x: r.x, y: r.y - 20 }); }
      break;
    }
    case 'roll': { ghost(0.12); if (r.t >= K.ROLL_T) { r.vx = 0; face(); toIdle(r); r.gapT = 0.08; } break; }
    case 'leap': case 'wallKick': { // in the air; lands and cuts
      if (r.state === 'leap' && r.t > 0.1) ghost(0.1);
      if (r.state === 'wallKick' && r.wall && !r.kicked && !r.grounded) { // kick off the wall at Kit
        r.kicked = true; r.facing = -r.wall; const T = 0.34;
        jumpTo(r, clamp(p.x - r.facing * 18, ar.x0 + 10, ar.x1 - 10), ar.floorY, T); events.push({ type: 'roninKick', x: r.x, y: r.y - 16 });
      }
      if (r.grounded && r.t > 0.08) { r.vx = 0; face(); set(r, 'windup'); events.push({ type: 'roninWindup', x: r.x, y: r.y - 20 }); }
      if (r.t > 2) toIdle(r);
      break;
    }
    case 'slowTell': { // the tiny tell: his eyes flash aqua and a ring snaps in, 0.14 s
      r.vx = 0;
      if (r.t >= K.SLOW_TELL) {
        set(r, 'slow'); events.push({ type: 'roninSlow', x: r.x, y: r.y - 20 });
        const side = p.facing ? -p.facing : -r.facing; // behind Kit
        r.target = clamp(p.x + side * 22, ar.x0 + 10, ar.x1 - 10); r.grounded = true; r.y = Math.max(r.y, Math.min(ar.floorY, p.y));
      }
      break;
    }
    case 'slow': { // his time: he crosses the room in a blink, a line of afterimages behind him
      const d = r.target - r.x, step = K.SLOW_SPEED * dt;
      ghost(0.35);
      if (Math.abs(d) <= step || r.t > 0.4) { r.x = r.target; r.y = p.grounded ? p.y : ar.floorY; r.vy = 0; r.facing = sign(p.x - r.x) || r.facing; set(r, 'windup'); r.fromSlow = true; r.t = K.WINDUP * 0.35; }
      else { r.x += sign(d) * step; r.facing = sign(d); }
      r.vx = 0;
      break;
    }
    case 'hurt': { r.vx *= Math.pow(0.02, dt); if (r.t >= K.HURT) { toIdle(r); r.gapT = 0.12; } break; }
    case 'parting': { // the 5th cut: both bounce apart; he lands, straightens, and speaks
      r.vx *= Math.pow(0.05, dt);
      if (r.t > 0.5 && r.grounded && !r.line) { r.line = { s: K.LINE, t: 0 }; events.push({ type: 'roninLine', x: r.x, y: r.y - 40 }); }
      if (r.line) { r.line.t += dt; face(); }
      if (r.line && r.line.t >= K.LINE_T) { set(r, 'leave'); r.facing = r.x < ar.cx ? -1 : 1; }
      break;
    }
    case 'leave': { // runs off through the nearer door; the fight (and the game) ends
      r.vx = r.facing * K.LEAVE; ghost(0.08);
      if (r.line) r.line.t += dt;
      if (r.x <= ar.x0 + K.W / 2 + 0.5 || r.x >= ar.x1 - K.W / 2 - 0.5) { r.gone = true; r.line = null; events.push({ type: 'roninGone' }); }
      break;
    }
    default: break;
  }
  const keepWalls = r.state === 'leave';
  if (keepWalls) { r.x += r.vx * dt; r.grounded = true; r.y = Math.min(r.y, ar.floorY); if (r.x < ar.x0 + K.W / 2) r.x = ar.x0 + K.W / 2 - 0.4; if (r.x > ar.x1 - K.W / 2) r.x = ar.x1 - K.W / 2 + 0.4; }
  else if (r.state !== 'slow') physics(r, dt);
}

function startPlan(r, p, events) {
  const a = PLAN[r.plan % PLAN.length]; r.plan++;
  const ar = r.ar, dx = p.x - r.x;
  r.facing = sign(dx) || r.facing; r.kicked = false;
  if (a === 'rush') { set(r, 'run'); return; }
  if (a === 'slow') { set(r, 'slowTell'); events.push({ type: 'roninSlowTell', x: r.x, y: r.y - 22 }); return; }
  if (a === 'dash') { set(r, 'dashTell'); return; }
  if (a === 'leap') { // over Kit, lands behind him
    const tx = clamp(p.x + r.facing * 30, ar.x0 + 10, ar.x1 - 10);
    set(r, 'leap'); jumpTo(r, tx, ar.floorY, 0.5); events.push({ type: 'roninJump', x: r.x, y: r.y }); return;
  }
  if (a === 'wall') { // jump at the wall behind him, kick off it at Kit
    const w = -r.facing, wx = w < 0 ? ar.x0 : ar.x1;
    if (Math.abs(wx - r.x) > 150) { set(r, 'run'); return; }
    set(r, 'wallKick'); r.facing = w; jumpTo(r, wx + w * 4, Math.min(r.y, ar.floorY) - 50, 0.28); events.push({ type: 'roninJump', x: r.x, y: r.y }); return;
  }
  set(r, 'run');
}

function clash(r, p, events) {
  const s = sign(p.x - r.x) || r.facing;
  set(r, 'clash'); r.vx = -s * 150; r.swing = null;
  p.vx = s * 190; if (!p.grounded) p.vy = Math.min(p.vy, -80);
  if (p.slash) p.slash.t = p.slash.dur;
  if (p.dashT > 0) p.dashT = 0;
  const x = (r.x + p.x) / 2, y = r.y - 18;
  r.sparks.push({ x, y, t: 0.2 });
  events.push({ type: 'roninClash', x, y }); events.push({ type: 'spark', x, y }); events.push({ type: 'shake', k: 3 });
}

// Kit's slash. Call once per frame while it is active. -> 'hit' | 'clash' | 'miss' | null
export function slashRonin(r, hitFn, p, events, slowOn) {
  if (!r || r.gone || ['parting', 'leave'].includes(r.state)) return null;
  const slash = p.slash; if (!slash || r.lastHitBy === slash) return null;
  let touched = false;
  for (const k of [0.15, 0.45, 0.75]) if (hitFn(r.x, r.y - K.H * k, K.W / 2)) { touched = true; break; }
  if (!touched) return null;
  r.lastHitBy = slash;
  if (['roll', 'dash', 'slow', 'hurt'].includes(r.state)) return 'miss'; // not there to be cut
  const s = sign(p.x - r.x) || -r.facing;
  if (vulnerable(r)) {
    r.opened = true; r.hits++; r.flashT = 0.12; r.barFlash = 0.5;
    // they always bounce apart; in Kit's slow time he is thrown much harder and the slow snaps off (Justin, Dec 3)
    p.vx = s * (slowOn ? 320 : 170); p.vy = Math.min(p.vy, slowOn ? -170 : -90); if (p.dashT > 0) p.dashT = 0;
    r.vx = -s * 120;
    events.push({ type: 'roninHit', hits: r.hits, x: r.x, y: r.y - 18, slow: !!slowOn });
    events.push({ type: 'shake', k: 5 });
    if (r.hits >= K.HITS) { set(r, 'parting'); r.vx = -s * K.PART_PUSH; p.vx = s * K.PART_PUSH; p.vy = -160; events.push({ type: 'roninParting', x: r.x, y: r.y - 18 }); }
    else set(r, 'hurt');
    return 'hit';
  }
  clash(r, p, events);
  return 'clash';
}

// ---------------------------------------------------------------------------------------------------------------
// Art: Justin's Ronin frames (tools/ronin-from-png.py), flipped by facing; afterimages in aqua; the tell ring; sparks.

const ANIM = { intro: 'idle', idle: 'idle', run: 'dash', windup: 'slash', slash: 'slash', recover: 'slash', clash: 'slash', dashTell: 'dash', dash: 'dash', roll: 'roll', leap: 'jump', wallKick: 'jump', slowTell: 'idle', slow: 'dash', hurt: 'roll', parting: 'idle', leave: 'dash' };
function frameOf(r) {
  const a = ANIM[r.state] || 'idle', F = RONIN_ANIMS[a], n = F.length, t = r.t;
  let i;
  if (r.state === 'windup') i = Math.min(1, Math.floor(t / K.WINDUP * 2));
  else if (r.state === 'slash') i = 2 + Math.min(2, Math.floor(t / K.SLASH * 3));
  else if (r.state === 'recover' || r.state === 'clash') i = 5 + Math.min(2, Math.floor(t / 0.12));
  else if (r.state === 'roll' || r.state === 'hurt') i = Math.min(n - 1, Math.floor(t / (K.ROLL_T / n)));
  else if (r.state === 'leap' || r.state === 'wallKick') i = r.grounded ? n - 1 : clamp(2 + Math.floor(((r.vy || 0) + 300) / 120), 1, n - 2);
  else if (r.state === 'dashTell') i = 1;
  else if (r.state === 'dash' || r.state === 'slow') i = 3 + Math.floor(r.anim * 14) % 2;
  else if (r.state === 'run' || r.state === 'leave') i = 5 + Math.floor(r.anim * 12) % 3;
  else i = Math.floor(r.anim * 8) % n;
  return { a, i };
}
function blitFrame(D, fr, sx, sy, f, tint, alpha = 255, em = 0) {
  const F = RONIN_ANIMS[fr.a][fr.i], ax = Math.floor(F.ax);
  for (let y = 0; y < F.h; y++) {
    const row = F.rows[y], Y = sy + (y - F.ay);
    for (let x = 0; x < F.w; x++) {
      const ch = row.charCodeAt(x); if (ch === 46) continue; // '.'
      const ci = ch >= 97 ? ch - 97 : ch - 39, c = tint || RONIN_PAL[ci];
      const X = f > 0 ? sx + (x - ax) : sx - (x - ax) - 1;
      D.px(X, Y, c, alpha); if (em) D.aux(X, Y, 0, em); else if (!tint && RONIN_EM.includes(ci)) D.aux(X, Y, 0, 230);
    }
  }
}

export function drawRonin(r, D, cam, t) {
  if (!r || r.gone) return;
  for (const g of r.ghosts) { // afterimages: aqua, fading
    const k = g.t / g.k;
    blitFrame(D, g.fr, Math.round(g.x - cam.x), Math.round(g.y - cam.y), g.f, [70, 230, 255], Math.round(110 * k), Math.round(80 * k));
  }
  const sx = Math.round(r.x - cam.x), sy = Math.round(r.y - cam.y), f = r.facing;
  const white = r.flashT > 0.04;
  blitFrame(D, frameOf(r), sx, sy, f, white ? [255, 245, 240] : null, 255, white ? 200 : 0);
  // the eye under the fringe, aqua; it flares on the slow tell
  const tell = r.state === 'slowTell', ex = sx + f * RONIN_EYE[0], ey = sy + RONIN_EYE[1];
  if (tell || r.state === 'slow') {
    for (const [ox, oy] of [[0, 0], [f, 0], [0, -1], [0, 1], [-f, 0]]) { D.px(ex + ox, ey + oy, [170, 255, 255]); D.aux(ex + ox, ey + oy, 0, 255); }
    if (tell) { // the ring snapping in to him: the whole tell is 0.14 s
      const rr = 26 * (1 - r.t / K.SLOW_TELL) + 3, n = Math.ceil(rr * 6);
      for (let i = 0; i < n; i += 2) { const a = i / n * 6.283, x = Math.round(sx + Math.cos(a) * rr), y = Math.round(sy - 18 + Math.sin(a) * rr); D.px(x, y, [90, 240, 255], 220); D.aux(x, y, 0, 230); }
    }
  }
  // the glint on the blade during the wind-up (normal cut tell)
  if (r.state === 'windup') { const gx = sx + f * 10, gy = sy - 16; for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { D.px(gx + ox, gy + oy, ox || oy ? [180, 240, 255] : [255, 255, 255]); D.aux(gx + ox, gy + oy, 0, 255); } }
  // the cut: a bright arc in front of him
  if (r.state === 'slash') {
    const k = r.t / K.SLASH;
    for (let i = 0; i <= 18; i++) {
      const a = -1.2 + i / 18 * 2.2, rad = 22 + 3 * Math.sin(i * 0.5);
      if (i / 18 > k + 0.35) continue;
      const x = Math.round(sx + f * Math.cos(a) * rad), y = Math.round(sy - 16 + Math.sin(a) * rad * 0.8);
      D.px(x, y, [235, 255, 255]); D.aux(x, y, 0, 255); D.px(x - f, y, [90, 220, 255], 200); D.aux(x - f, y, 0, 200);
    }
  }
  for (const s of r.sparks) for (let k = 0; k < 8; k++) {
    const a = k * 0.785 + s.t * 4, rr = (0.2 - s.t) * 70, x = Math.round(s.x - cam.x + Math.cos(a) * rr), y = Math.round(s.y - cam.y + Math.sin(a) * rr);
    D.px(x, y, [255, 240, 170]); D.aux(x, y, 0, 255);
  }
}

export function roninLights(r) {
  if (!r || r.gone) return [];
  const out = [{ x: r.x, y: r.y - 26, radius: 34, r: 0.35, g: 0.7, b: 0.95, haze: 0.3, shadow: false, flash: true }];
  if (r.state === 'slowTell' || r.state === 'slow') out.push({ x: r.x, y: r.y - 28, radius: 80, r: 0.4, g: 2.4, b: 2.8, haze: 1.0, shadow: false, flash: true });
  if (r.state === 'windup') out.push({ x: r.x + r.facing * 10, y: r.y - 16, radius: 26, r: 1.6, g: 2.2, b: 2.6, haze: 0.6, shadow: false, flash: true });
  if (r.state === 'slash') out.push({ x: r.x + r.facing * 16, y: r.y - 16, radius: 60, r: 1.4, g: 2.4, b: 2.8, haze: 0.9, shadow: false, flash: true });
  return out;
}

// HUD: his name and 5 segments; his line in a small box over his head (screen space).
export function drawRoninBar(r, hud) {
  if (!r || r.gone || r.state === 'leave' && !r.line) return;
  const name = 'THE RONIN', W = 480, segW = 22, gap = 3, total = K.HITS * segW + (K.HITS - 1) * gap, x0 = Math.floor((W - total) / 2);
  hud.rect(x0 - 4, 4, total + 8, 20, [8, 7, 12], 190);
  drawText(hud, name, Math.floor((W - textWidth(name)) / 2), 7, r.barFlash > 0 ? [230, 255, 255] : [190, 235, 245]);
  for (let i = 0; i < K.HITS; i++) { const left = i >= r.hits; hud.rect(x0 + i * (segW + gap), 16, segW, 4, left ? [70, 210, 240] : [30, 40, 48]); if (left) hud.rect(x0 + i * (segW + gap), 16, segW, 1, [190, 250, 255]); }
}
export function drawRoninLine(r, hud, cam) {
  if (!r || !r.line) return;
  const s = r.line.s, n = Math.min(s.length, Math.floor(r.line.t * 26)), shown = s.slice(0, n);
  if (!shown) return;
  const w = textWidth(s) + 10, x = clamp(Math.round(r.x - cam.x - w / 2), 4, 476 - w), y = Math.round(r.y - cam.y) - 60;
  hud.rect(x, y, w, 13, [8, 7, 12], 220); hud.rect(x, y + 12, w, 1, [70, 210, 240], 200);
  drawText(hud, shown, x + 5, y + 3, [220, 250, 255]);
}
