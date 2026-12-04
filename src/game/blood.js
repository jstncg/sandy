// Blood (Justin Dec 3: "the blood from Hotline Miami / Katana Zero"). Droplets fly from a kill along the cut, stick
// where they hit a wall, floor or ceiling, and stay there as stains. Bodies leak a small pool once they come to rest.
// Stains live per room. A death drops every stain made since Kit entered the zone, even after its CLEAR (Justin, Dec 4:
// the level resets so it looks like nobody has died yet); stains are kept for good only once Kit moves on.
//
//   const B = createBlood();
//   enterRoom(B, roomId)                     on room load (keeps each room's stains)
//   spray(B, x, y, dx, dy, n, strength)       on a kill (dx, dy = direction of the cut / shot)
//   splat(B, x, y, n)                         small hit (a body slamming a wall)
//   updateBlood(B, room, dt, enemies)          world dt; enemies to grow pools under resting bodies
//   drawBlood(B, dyn, cam)                    stains first, then droplets
//   dropAttempt(B) / keepAttempt(B)            zone restart / zone cleared
//   ghost(B, on)                               replay: new stains go to a throwaway layer, dropped when it ends
import { TILE } from '../engine/core.js';
import { SOLID, ONEWAY } from './world.js';

const MAX_STAINS = 9000, MAX_DROPS = 700;
const COLS = [[214, 18, 40], [236, 34, 52], [176, 10, 30], [250, 60, 70], [150, 6, 24]];

export function createBlood() {
  return { rooms: new Map(), stains: null, drops: [], attempt: new Map(), seed: 1 }; // attempt: key -> the colour it had before (null = new)
}
function rnd(B) { B.seed = (B.seed * 1103515245 + 12345) >>> 0; return (B.seed >>> 8) / 16777216; }

export function enterRoom(B, id) {
  if (!B.rooms.has(id)) B.rooms.set(id, new Map());
  B.stains = B.rooms.get(id); B.drops = []; B.attempt = new Map();
  if (B.ghost) B.ghost = new Map();
}
export function ghost(B, on) { B.ghost = on ? new Map() : null; B.drops = []; }
export function dropAttempt(B) { if (B.stains) for (const [k, old] of B.attempt) { if (old) B.stains.set(k, old); else B.stains.delete(k); } B.attempt = new Map(); B.drops = []; }
export function keepAttempt(B) { B.attempt = new Map(); }

function stain(B, x, y, c) {
  if (!B.stains) return;
  x |= 0; y |= 0;
  const k = y * 8192 + x;
  if (B.ghost) { if (B.ghost.size < MAX_STAINS) B.ghost.set(k, c); return; } // replay blood never sticks for good
  const old = B.stains.get(k);
  // overlapping blood darkens
  const col = old ? [Math.max(120, old[0] - 18), old[1], old[2]] : c;
  if (!B.attempt.has(k)) B.attempt.set(k, old || null); // remember what was there, so a restart puts it back exactly
  if (!old && B.stains.size >= MAX_STAINS) { const first = B.stains.keys().next().value; B.stains.delete(first); }
  B.stains.set(k, col);
}

export function spray(B, x, y, dx, dy, n = 46, strength = 1) {
  const len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
  for (let i = 0; i < n && B.drops.length < MAX_DROPS; i++) {
    const a = (rnd(B) - 0.5) * (i < n * 0.7 ? 0.9 : 2.6); // most go along the cut, the rest burst wide
    const ca = Math.cos(a), sa = Math.sin(a);
    const vx = ux * ca - uy * sa, vy = ux * sa + uy * ca;
    const sp = (90 + rnd(B) * 260) * strength;
    B.drops.push({ x: x + (rnd(B) - 0.5) * 4, y: y + (rnd(B) - 0.5) * 6, vx: vx * sp, vy: vy * sp - 40 * rnd(B),
      c: COLS[(rnd(B) * COLS.length) | 0], big: rnd(B) < 0.5, t: 0, life: 1.6 + rnd(B),
      back: rnd(B) < 0.45 ? 0.03 + rnd(B) * 0.22 : 0 }); // 'back' drops hit the wall behind the fight (side view)
  }
  // a dense splash right at the wound
  for (let i = 0; i < 10; i++) B.drops.push({ x, y, vx: (rnd(B) - 0.5) * 60 + ux * 40, vy: (rnd(B) - 0.6) * 60, c: COLS[0], big: true, t: 0, life: 1 });
}
export function splat(B, x, y, n = 8) { spray(B, x, y, 0, -1, n, 0.45); }

function solidAt(room, px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (tx < 0 || ty < 0 || tx >= room.tw || ty >= room.th) return 0;
  return room.tiles[ty * room.tw + tx];
}

export function updateBlood(B, room, dt, enemies) {
  if (!room) return;
  const g = 620;
  for (let i = B.drops.length - 1; i >= 0; i--) {
    const d = B.drops[i];
    d.t += dt;
    if (d.t > d.life || d.y > room.h + 20) { B.drops.splice(i, 1); continue; }
    d.vy = Math.min(d.vy + g * dt, 420); d.vx *= 1 - 0.6 * dt;
    if (d.back && d.t >= d.back) { // splash on the back wall: a blot with a short streak along its flight
      const sp = Math.hypot(d.vx, d.vy) || 1, ux = d.vx / sp, uy = d.vy / sp, len = d.big ? 4 : 2;
      for (let k = 0; k < len; k++) stain(B, d.x - ux * k, d.y - uy * k, d.c);
      if (d.big) { stain(B, d.x + 1, d.y, d.c); stain(B, d.x, d.y + 1, d.c); stain(B, d.x, d.y + 2 + ((rnd(B) * 3) | 0), d.c); }
      B.drops.splice(i, 1); continue;
    }
    // march in small steps so fast drops don't skip through a wall
    const steps = Math.max(1, Math.ceil(Math.hypot(d.vx, d.vy) * dt / 3));
    let stuck = false;
    for (let s = 0; s < steps && !stuck; s++) {
      const nx = d.x + d.vx * dt / steps, ny = d.y + d.vy * dt / steps;
      if (solidAt(room, nx, d.y) === SOLID) { // hit a wall face: stain it and run down a little
        const wx = d.vx > 0 ? Math.floor(nx / TILE) * TILE : Math.floor(nx / TILE) * TILE + TILE - 1;
        const run = (d.big ? 3 : 1) + ((rnd(B) * 4) | 0); // a drip running down the wall
        for (let k = 0; k < run; k++) if (solidAt(room, wx, d.y + k) === SOLID) stain(B, wx, d.y + k, d.c);
        stuck = true;
      } else if (d.vy > 0 && (solidAt(room, d.x, ny) === SOLID || (solidAt(room, d.x, ny) === ONEWAY && Math.floor(ny / TILE) !== Math.floor(d.y / TILE)))) {
        const fy = Math.floor(ny / TILE) * TILE; // floor top surface
        const smear = 1 + Math.min(7, Math.abs(d.vx) / 40) * (d.big ? 1.4 : 0.8), dir = Math.sign(d.vx) || 1; // skids along the floor
        for (let k = 0; k < smear; k++) if (solidAt(room, d.x + dir * k, fy + 1)) { stain(B, d.x + dir * k, fy, d.c); if (d.big || k < 2) stain(B, d.x + dir * k, fy - 1, d.c); }
        if (d.big) stain(B, d.x, fy + 1, d.c);
        stuck = true;
      } else if (d.vy < 0 && solidAt(room, d.x, ny) === SOLID) { // ceiling
        stain(B, d.x, Math.floor(ny / TILE) * TILE + TILE - 1, d.c); stuck = true;
      } else { d.x = nx; d.y = ny; }
    }
    if (stuck) B.drops.splice(i, 1);
  }
  // pools under resting bodies grow for ~2 s
  if (enemies) for (const e of enemies) {
    if (!e.dead || !e.rest) continue;
    e.poolT = (e.poolT || 0) + dt;
    if (e.poolT > 2.2 || rnd(B) > dt * 40) continue;
    const w = 2 + e.poolT * 7, x = e.x + (rnd(B) - 0.5) * 2 * w;
    const fy = Math.floor((e.y + 2) / TILE) * TILE;
    if (solidAt(room, x, fy + 1)) stain(B, x, fy, COLS[(rnd(B) * 3) | 0]);
  }
}

export function drawBlood(B, dyn, cam) {
  const W = dyn.w || 480, H = dyn.h || 270;
  for (const M of [B.stains, B.ghost]) if (M) for (const [k, c] of M) {
    const x = (k % 8192) - cam.x, y = Math.floor(k / 8192) - cam.y;
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    dyn.px(x | 0, y | 0, c); dyn.aux(x | 0, y | 0, 0, 34); dyn.aux(x | 0, y | 0, 1, 170); // faint self-light so it reads in the dark; keeps red in time slow
  }
  if (dyn.hp && (dyn.s || 1) > 1) { drawDropsHi(B, dyn, cam); return; }
  for (const d of B.drops) {
    const x = Math.round(d.x - cam.x), y = Math.round(d.y - cam.y);
    dyn.px(x, y, d.c); dyn.aux(x, y, 0, 60); dyn.aux(x, y, 1, 200);
    if (d.big) { const tx = Math.round(x - d.vx * 0.012), ty = Math.round(y - d.vy * 0.012); dyn.px(tx, ty, d.c); dyn.aux(tx, ty, 0, 60); dyn.aux(tx, ty, 1, 200); }
  }
}

// Art-res drops: a glossy bead (a hot catch light, a dark crimson rim) with a tapering streak behind it along its
// motion, so blood reads on a red-and-white awning or a red sign instead of melting into it (Dec 4 contrast check).
const RIM = [46, 2, 12];
function drawDropsHi(B, dyn, cam) {
  const S = dyn.s, BW = dyn.bw, BH = dyn.bh, mark = new Set();
  const put = (X, Y, c, e, k) => {
    if (X < 0 || Y < 0 || X >= BW || Y >= BH) return;
    dyn.hp(X, Y, c, 255); dyn.haux(X, Y, 0, e); dyn.haux(X, Y, 1, k); mark.add(Y * BW + X);
  };
  for (const d of B.drops) {
    const fx = (d.x - cam.x) * S, fy = (d.y - cam.y) * S, X = Math.round(fx), Y = Math.round(fy);
    const sp = Math.hypot(d.vx, d.vy) || 1, ux = d.vx / sp, uy = d.vy / sp;
    const n = d.big ? Math.min(7, 2 + Math.round(sp / 40)) : Math.min(4, 1 + Math.round(sp / 60));
    for (let i = n; i >= 1; i--) { // streak: darker and thinner toward the tail
      const t = i / (n + 1), c = [d.c[0] * (0.85 - t * 0.4), d.c[1] * (0.7 - t * 0.3), d.c[2] * (0.75 - t * 0.3)];
      put(Math.round(fx - ux * i), Math.round(fy - uy * i), c, 40, 200);
    }
    const r = d.big ? 1 : 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + (r ? 1 : 0)) put(X + dx, Y + dy, d.c, 60, 200);
    put(X - r, Y - r, [255, 190, 190], 90, 200); // catch light
  }
  for (const k of [...mark]) { // 1 art px dark rim round every bead and streak
    const X = k % BW, Y = (k / BW) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = X + dx, ny = Y + dy;
      if (nx < 0 || ny < 0 || nx >= BW || ny >= BH || mark.has(ny * BW + nx)) continue;
      mark.add(ny * BW + nx); dyn.hp(nx, ny, RIM, 255); dyn.haux(nx, ny, 0, 0); dyn.haux(nx, ny, 1, 200);
    }
  }
}
