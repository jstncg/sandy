// Art-res surface materials (the 3x art scale). Each function takes a point in WORLD px (u, v: the centre of one art
// px, so fractions matter) and returns a colour. Units stay in world px, so a brick is still 8 x 4 world px, but every
// edge is now 1 art px: mortar lines, bevel highlights on the top and left of each unit, shade on the bottom and right,
// chips, cracks, grain in 2 art px clusters. Painters call these through L.fill on an art-scale layer.
import { ART, PC, hash2 } from '../../engine/core.js';
import { shade, mix, setN } from '../../engine/painter.js';

const P = 1 / ART; // one art px, in world px
const fl = Math.floor;
const ai = (u) => fl(u * ART); // art index
// A turned edge. Under ?pc=1 the edge gets a normal and keeps its albedo (the lamps light it, pixelcore law 3);
// otherwise the old baked tone k is returned.
const ed = (k, nx, ny) => { if (!PC) return k; setN(nx, ny); return 1; };

export function grime(x, y, s = 23) {
  const gx = x / 16, gy = y / 16, x0 = fl(gx), y0 = fl(gy), fx = gx - x0, fy = gy - y0;
  const a = hash2(x0 + s, y0), b = hash2(x0 + 1 + s, y0), c = hash2(x0 + s, y0 + 1), d = hash2(x0 + 1 + s, y0 + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}
// fine grain: 2 art px clusters, +-amt
const grain = (u, v, amt, s = 0) => 1 + (hash2((ai(u) >> 1) + s * 31, ai(v) >> 1) - 0.5) * 2 * amt;
// thin vertical water streaks running down a wall from random starts (1 art px wide, fading downward)
function wallStreak(u, v, seed) {
  const col = ai(u), h = hash2(col + seed * 7, 77);
  if (h > 0.06) return 0;
  const y0 = hash2(col, seed + 3) * 300, len = 12 + hash2(col, seed + 5) * 60, t = (v - (y0 % 64)) % 64;
  return t > 0 && t < len ? (1 - t / len) * 0.35 : 0;
}

// Brick in running bond: 8 x 4 world px units, 1 art px mortar, bevelled faces, per-brick tone, chips, cracks, gaps.
export function brickAt(u, v, seed, pal) {
  const row = fl(v / 4), off = (row & 1) * 4;
  const bx = fl((u + off) / 8), bu = u + off - bx * 8, bv = v - row * 4;
  const id = hash2(bx + seed * 17, row);
  const g = (0.8 + grime(u, v, seed) * 0.3) * (1 - wallStreak(u, v, seed));
  if (bv > 4 - P || bu > 8 - P) return shade(pal.mortar, g * (0.5 + hash2(ai(u), ai(v)) * 0.12));
  if (id > 0.975) { // a missing brick: a dark recess, its top inner edge in shadow, a lit bottom lip
    if (PC) { if (bv < 2 * P) setN(0, 0.8); else if (bv > 4 - 3 * P) setN(0, -0.8); return shade(pal.stain, bv < 2 * P ? 0.85 : 1.2); }
    return shade(pal.stain, bv < 2 * P ? 0.7 : bv > 4 - 3 * P ? 1.9 : 1.2);
  }
  const base = id < 0.3 ? pal.brickA : id < 0.62 ? pal.brickB : id < 0.9 ? pal.brickC : pal.brickD;
  let k = g * (0.9 + hash2(bx, row + 9) * 0.16);
  if (bv < P) k *= ed(1.45, 0, -0.85); else if (bv < 2 * P) k *= ed(1.15, 0, -0.45); // lit top arris
  else if (bu < P) k *= ed(1.12, -0.6, 0);
  if (bv > 4 - 2 * P) k *= ed(0.74, 0, 0.8); // shaded underside
  else if (bu > 8 - 2 * P) k *= ed(0.84, 0.6, 0);
  if (id > 0.9 && id < 0.94 && bu < 1.4 && bv < 1.2 - bu * 0.6) k *= PC ? (setN(-0.55, -0.55), 0.85) : 0.55; // a chipped corner
  if (id > 0.94 && id < 0.975 && Math.abs(bu - 2 - bv * 1.3) < P * 0.9) k *= 0.5; // a crack
  return shade(base, k * grain(u, v, 0.05, seed));
}

// Glazed tile, 4 x 3 world px: 1 art px grout, a glossy top-left catch light, a soft fall-off down the tile.
export function tileAt(u, v, seed, pal) {
  const tx = fl(u / 4), ty = fl(v / 3), tu = u - tx * 4, tv = v - ty * 3;
  const id = hash2(tx + seed * 5, ty);
  const g = (0.8 + grime(u, v, seed) * 0.28) * (1 - wallStreak(u, v, seed + 1));
  if (tu > 4 - P || tv > 3 - P) return shade(mix(pal.grout, pal.tileB, 0.35), g * 0.62);
  if (id > 0.985) return shade(pal.stain, 1.4);
  let k = g * (0.9 + id * 0.12) * (PC ? (setN(0, (tv / 3 - 0.5) * 0.5), 1) : 1.08 - tv / 3 * 0.16); // a faint dome
  if (tv < P) k *= ed(1.22, 0, -0.7); else if (tu < P) k *= ed(1.1, -0.5, 0);
  if (tv < 2 * P && tu > P && tu < 3 * P) k *= ed(1.35, -0.35, -0.9); // catch light
  if (tv > 3 - 2 * P) k *= ed(0.85, 0, 0.6); else if (tu > 4 - 2 * P) k *= ed(0.85, 0.5, 0);
  return shade(id < 0.5 ? pal.tileA : pal.tileB, k * grain(u, v, 0.03, seed));
}

// Render / plaster: two-tone mottling, fine grain, water streaks, horizontal tide marks under each slab.
export function plasterAt(u, v, seed, pal) {
  const g = (0.78 + grime(u, v, seed) * 0.32) * (1 - wallStreak(u, v, seed + 2) * 1.2);
  const base = grime(u * 2, v, seed + 9) > 0.62 ? pal.plasterB : pal.plaster;
  const mottle = grime(u * 4, v * 4, seed + 4) * 0.1;
  return shade(base, g * (0.92 + mottle) * grain(u, v, 0.06, seed));
}

// Cast concrete: pour lines every 24 px and form-tie holes on a grid, both 1-2 art px, grain and stains.
export function concreteAt(u, v, seed, base) {
  let k = (0.8 + grime(u, v, seed) * 0.35) * grain(u, v, 0.07, seed);
  const pv = v % 24, pu = (u + fl(v / 24) * 13) % 40;
  if (pv < P) k *= 0.62; else if (pv < 2 * P) k *= ed(1.12, 0, -0.6); // pour joint, lit lip below it
  if (pu < P) k *= 0.72;
  const hu = (u + 3) % 12, hv = (v + 5) % 8;
  if (hu < 2 * P && hv < 2 * P) k *= 0.45; // form-tie hole
  else if (hu < 2 * P && hv < 3 * P) k *= ed(1.15, 0, -0.6);
  return shade(base, k * (1 - wallStreak(u, v, seed + 3)));
}

// Wet asphalt: aggregate glints (single bright art px, sparse), tar seams, fine grain.
export function asphaltAt(u, v, base) {
  const X = ai(u), Y = ai(v);
  let k = (0.62 + hash2(fl(u), fl(v)) * 0.1) * grain(u, v, 0.08, 5);
  const hh = hash2(X * 3 + 1, Y * 5 + 2);
  if (hh > 0.985) k *= 1.9; else if (hh < 0.02) k *= 0.6;
  if (Math.abs(((u * 0.37 + v * 1.7) % 53) - 26) < P * 0.8 && hash2(fl(u / 20), 3) < 0.4) k *= 0.55; // tar seam
  return shade(base, k);
}

// Roller shutter slats, 3 world px each: a lit crown, a rounded body that darkens downward, a dark groove.
export function slatAt(u, v, top, seed, pal) {
  const t = v - top, slat = fl(t / 3), sv = t - slat * 3;
  const wear = 0.86 + hash2(slat, seed) * 0.16;
  const dent = hash2(fl(u / 6), slat + seed * 3) > 0.94 ? 0.82 : 1;
  let k;
  if (sv < P) k = ed(1.32, 0, -0.9); else if (sv < 2 * P) k = ed(1.12, 0, -0.5); else if (sv > 3 - P) k = 0.42;
  else if (sv > 3 - 2 * P) k = PC ? (setN(0, 0.75), 0.85) : 0.7;
  else k = PC ? (setN(0, -0.1 + sv / 3 * 0.6), 1) : 1.0 - (sv - 2 * P) / 3 * 0.25; // a rounded body
  return shade(pal.shutter, k * wear * dent * grain(u, v, 0.05, seed) * (0.9 + hash2(fl(u), fl(v) + seed) * 0.08));
}
