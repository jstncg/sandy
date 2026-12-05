import { CHARS as HI_CHARS, HI } from './font-hi.js';
// CPU pixel painter. Everything in the game is drawn by code into these buffers, then lit on the GPU.
// A layer has two RGBA buffers:
//   albedo: surface color (alpha = coverage)
//   aux:    R = emissive (0..255), G = wetness (0..255), B = distance in px up to the wet surface line
//           (for mirror reflections), A = occluder (255 blocks light for shadows)
import { hash2 } from './core.js';

export function hex(c) {
  const n = parseInt(c.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
export function shade(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];

// Layers are sized in WORLD px (w, h). With an art scale s > 1 the buffers hold s x s art px per world px:
// px/set/aux/getA keep taking world px (a world px fills its s x s block, so old art looks the same), and the hp/hset/
// haux/hgetA family takes ART px for detail finer than a world px. bw/bh are the buffer size in art px.
export function createLayer(w, h, s = 1) {
  const bw = w * s, bh = h * s;
  const albedo = new Uint8ClampedArray(bw * bh * 4);
  const aux = new Uint8ClampedArray(bw * bh * 4);
  const L = { w, h, s, bw, bh, albedo, auxBuf: aux };
  // Dirty bands: which 8-row bands were written since the last clear (albedo and aux share the byte indexing), so
  // clear() and the renderer's texture upload touch only those rows. A frame draws on 1-2% of dyn's pixels and about a
  // third of its rows, but every frame used to clear and upload all of it (art x3: 2 x 4.7 MB). Code that writes
  // albedo/auxBuf directly calls L.mark(firstByte, lastByte).
  const BAND = 8, nb = Math.ceil(bh / BAND), inv = 1 / (4 * bw * BAND), bands = new Uint8Array(nb);
  const mk = (i) => { bands[(i * inv) | 0] = 1; };
  L.mark = (i0, i1) => { for (let b = (i0 * inv) | 0, e = (i1 * inv) | 0; b <= e; b++) bands[b] = 1; };
  L.bands = bands; L.bandRows = BAND;

  const put = (i, c, a) => {
    mk(i);
    if (a >= 255) { albedo[i] = c[0]; albedo[i + 1] = c[1]; albedo[i + 2] = c[2]; albedo[i + 3] = 255; return; }
    const t = a / 255, inv = 1 - t;
    albedo[i] = albedo[i] * inv + c[0] * t; albedo[i + 1] = albedo[i + 1] * inv + c[1] * t;
    albedo[i + 2] = albedo[i + 2] * inv + c[2] * t; albedo[i + 3] = Math.max(albedo[i + 3], a);
  };
  // art-px writes
  L.hp = (X, Y, c, a = 255) => {
    X = Math.floor(X); Y = Math.floor(Y);
    if (X < 0 || Y < 0 || X >= bw || Y >= bh || a <= 0) return;
    put((Y * bw + X) * 4, c, a);
  };
  L.hset = (X, Y, c, a = 255) => {
    X = Math.floor(X); Y = Math.floor(Y);
    if (X < 0 || Y < 0 || X >= bw || Y >= bh) return;
    const i = (Y * bw + X) * 4; mk(i);
    albedo[i] = c[0]; albedo[i + 1] = c[1]; albedo[i + 2] = c[2]; albedo[i + 3] = a;
  };
  L.haux = (X, Y, ch, v) => {
    X = Math.floor(X); Y = Math.floor(Y);
    if (X < 0 || Y < 0 || X >= bw || Y >= bh) return;
    const i = (Y * bw + X) * 4; mk(i);
    aux[i + ch] = v;
  };
  L.hgetA = (X, Y) => (X < 0 || Y < 0 || X >= bw || Y >= bh) ? 0 : albedo[((Y | 0) * bw + (X | 0)) * 4 + 3];

  if (s === 1) {
    L.px = (x, y, c, a = 255) => {
      x |= 0; y |= 0;
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      put((y * w + x) * 4, c, a);
    };
    // Exact write (used to mark emissive pixels on unlit layers with alpha 250).
    L.set = (x, y, c, a = 255) => {
      x |= 0; y |= 0;
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = (y * w + x) * 4; mk(i);
      albedo[i] = c[0]; albedo[i + 1] = c[1]; albedo[i + 2] = c[2]; albedo[i + 3] = a;
    };
    L.aux = (x, y, ch, v) => {
      x |= 0; y |= 0;
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = (y * w + x) * 4; mk(i);
      aux[i + ch] = v;
    };
    L.getA = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : albedo[((y | 0) * w + (x | 0)) * 4 + 3];
  } else {
    L.px = (x, y, c, a = 255) => {
      x |= 0; y |= 0;
      if (x < 0 || y < 0 || x >= w || y >= h || a <= 0) return;
      for (let j = 0; j < s; j++) { let i = ((y * s + j) * bw + x * s) * 4; for (let k = 0; k < s; k++, i += 4) put(i, c, a); }
    };
    L.set = (x, y, c, a = 255) => {
      x |= 0; y |= 0;
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      mk(((y * s) * bw + x * s) * 4); mk(((y * s + s - 1) * bw + x * s) * 4);
      for (let j = 0; j < s; j++) { let i = ((y * s + j) * bw + x * s) * 4; for (let k = 0; k < s; k++, i += 4) { albedo[i] = c[0]; albedo[i + 1] = c[1]; albedo[i + 2] = c[2]; albedo[i + 3] = a; } }
    };
    L.aux = (x, y, ch, v) => {
      x |= 0; y |= 0;
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      mk(((y * s) * bw + x * s) * 4); mk(((y * s + s - 1) * bw + x * s) * 4);
      for (let j = 0; j < s; j++) { let i = ((y * s + j) * bw + x * s) * 4 + ch; for (let k = 0; k < s; k++, i += 4) aux[i] = v; }
    };
    L.getA = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : albedo[((y | 0) * s * bw + (x | 0) * s) * 4 + 3];
  }

  L.rect = (x, y, rw, rh, c, a = 255) => {
    for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) L.px(x + i, y + j, c, a);
  };
  // Vertical gradient with ordered dither between two colors.
  L.grad = (x, y, rw, rh, c0, c1) => {
    if (s > 1) { // dithered per art px: s times finer steps
      L.fill(x, y, x + rw, y + rh, (u, v, X, Y) => {
        const t = rh <= 1 ? 0 : (v - y - 0.5 / s) / (rh - 1 / s), q = Math.max(0, Math.min(1, t)) * 8, lo = Math.floor(q), f = q - lo;
        return mix(c0, c1, (lo + (f > bayer(X, Y) ? 1 : 0)) / 8);
      });
      return;
    }
    for (let j = 0; j < rh; j++) {
      const t = rh <= 1 ? 0 : j / (rh - 1);
      for (let i = 0; i < rw; i++) {
        const q = t * 4, lo = Math.floor(q), f = q - lo;
        const tt = (lo + (f > bayer(x + i, y + j) ? 1 : 0)) / 4;
        L.px(x + i, y + j, mix(c0, c1, tt));
      }
    }
  };
  // Rect with per-pixel noise for grime.
  L.noisy = (x, y, rw, rh, c, amt = 0.12, seed = 0) => {
    if (s > 1) { // grain in 2 art px clusters (never single-px speckle) plus the old world-px variation, softened
      L.fill(x, y, x + rw, y + rh, (u, v, X, Y) => shade(c, 1 + ((hash2(Math.floor(u) + seed * 131, Math.floor(v)) - 0.5) * 1.2 + (hash2((X >> 1) + seed * 7, Y >> 1) - 0.5) * 0.8) * amt));
      return;
    }
    for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) {
      const n = hash2(x + i + seed * 131, y + j) - 0.5;
      L.px(x + i, y + j, shade(c, 1 + n * amt * 2));
    }
  };
  L.line = (x0, y0, x1, y1, c, a = 255) => {
    if (s > 1) { L.fline(x0, y0, x1, y1, c, a, s); return; } // same weight, but stepped per art px (no world-px stairs)
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      L.px(x0, y0, c, a);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  };
  // Hanging cable between two points. On an art-scale layer it is a 2 art px wire with a 1 px lit top, not a world-px rope.
  L.cable = (x0, y0, x1, y1, sag, c) => {
    if (s > 1) {
      const n = Math.max(2, Math.ceil(Math.abs(x1 - x0) * s * 1.2));
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = x0 + (x1 - x0) * t + 0.5, y = y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag + 0.5;
        const X = Math.floor(x * s), Y = Math.floor(y * s);
        L.hp(X, Y - 1, shade(c, 2.2), 200); L.hp(X, Y, c); L.hp(X, Y + 1, shade(c, 0.7));
      }
      return;
    }
    const n = Math.max(2, Math.abs(x1 - x0));
    let px = x0, py = y0;
    for (let k = 1; k <= n; k++) {
      const t = k / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag;
      L.line(px, py, x, y, c); px = x; py = y;
    }
  };
  // ---- art-res primitives (world px in, art px out; on a scale-1 layer they behave like px/rect) ----
  // one art px at a world position
  L.fpx = (x, y, c, a = 255) => L.hp(Math.floor(x * s), Math.floor(y * s), c, a);
  // a rect with world-px edges at sub-px positions
  L.frect = (x, y, rw, rh, c, a = 255) => {
    const X0 = Math.round(x * s), Y0 = Math.round(y * s), X1 = Math.round((x + rw) * s), Y1 = Math.round((y + rh) * s);
    for (let Y = Y0; Y < Y1; Y++) for (let X = X0; X < X1; X++) L.hp(X, Y, c, a);
  };
  // a line w art px thick (default 1), stepped per art px
  L.fline = (x0, y0, x1, y1, c, a = 255, w = 1) => {
    const X0 = (x0 + 0.5) * s - w / 2, Y0 = (y0 + 0.5) * s - w / 2, X1 = (x1 + 0.5) * s - w / 2, Y1 = (y1 + 0.5) * s - w / 2;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(X1 - X0), Math.abs(Y1 - Y0))));
    for (let k = 0; k <= n; k++) {
      const X = Math.floor(X0 + (X1 - X0) * k / n), Y = Math.floor(Y0 + (Y1 - Y0) * k / n);
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) L.hp(X + i, Y + j, c, a);
    }
  };
  // fill a world-px box per art px: fn(u, v, X, Y) gets the art px centre in world px (and its art index) and returns
  // a colour (or null to leave it). The way to give a surface detail finer than the world grid.
  L.fill = (x0, y0, x1, y1, fn, a = 255) => {
    const X0 = Math.max(0, Math.floor(x0 * s)), Y0 = Math.max(0, Math.floor(y0 * s)), X1 = Math.min(bw, Math.ceil(x1 * s)), Y1 = Math.min(bh, Math.ceil(y1 * s));
    for (let Y = Y0; Y < Y1; Y++) for (let X = X0; X < X1; X++) {
      const c = fn((X + 0.5) / s, (Y + 0.5) / s, X, Y);
      if (c) put((Y * bw + X) * 4, c, a);
    }
  };
  // recolour what is there, per art px: fn([r,g,b,a], u, v, X, Y) -> [r,g,b] or [r,g,b,a] (exact write) or null
  L.remap = (x0, y0, x1, y1, fn) => {
    const X0 = Math.max(0, Math.floor(x0 * s)), Y0 = Math.max(0, Math.floor(y0 * s)), X1 = Math.min(bw, Math.ceil(x1 * s)), Y1 = Math.min(bh, Math.ceil(y1 * s));
    for (let Y = Y0; Y < Y1; Y++) for (let X = X0; X < X1; X++) {
      const i = (Y * bw + X) * 4;
      const c = fn([albedo[i], albedo[i + 1], albedo[i + 2], albedo[i + 3]], (X + 0.5) / s, (Y + 0.5) / s, X, Y);
      if (!c) continue;
      mk(i); albedo[i] = c[0]; albedo[i + 1] = c[1]; albedo[i + 2] = c[2]; if (c.length > 3) albedo[i + 3] = c[3];
    }
  };
  // copy another layer of the same scale onto this one at a world offset: albedo blended, aux maxed (wet with its distance)
  L.blitFrom = (src, dx, dy) => {
    const A = src.albedo, X = src.auxBuf, sb = src.bw || src.w, sh = src.bh || src.h, oy = dy * s, ox = dx * s;
    for (let Y = 0; Y < sh; Y++) {
      const ty = Y + oy; if (ty < 0 || ty >= bh) continue;
      for (let Xx = 0; Xx < sb; Xx++) {
        const tx = Xx + ox; if (tx < 0 || tx >= bw) continue;
        const i = (Y * sb + Xx) * 4, k = (ty * bw + tx) * 4, a = A[i + 3];
        if (a) put(k, [A[i], A[i + 1], A[i + 2]], a);
        mk(k);
        if (X[i] > aux[k]) aux[k] = X[i];
        if (X[i + 1] > aux[k + 1]) { aux[k + 1] = X[i + 1]; aux[k + 2] = X[i + 2]; }
        if (X[i + 3]) aux[k + 3] = X[i + 3];
      }
    }
  };
  // reads (world px: the top-left art px of its block)
  L.get = (x, y) => {
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= w || y >= h) return [0, 0, 0, 0];
    const i = (y * s * bw + x * s) * 4; return [albedo[i], albedo[i + 1], albedo[i + 2], albedo[i + 3]];
  };
  L.getAux = (x, y, ch) => { x |= 0; y |= 0; return (x < 0 || y < 0 || x >= w || y >= h) ? 0 : aux[(y * s * bw + x * s) * 4 + ch]; };
  // raise an aux channel to at least v over a world px
  L.auxMax = (x, y, ch, v) => { if (L.getAux(x, y, ch) < v) L.aux(x, y, ch, v); };
  L.emit = (x, y, rw, rh, v) => { for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) L.aux(x + i, y + j, 0, v); };
  L.wet = (x, y, rw, rh, v, surfaceY) => {
    for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) {
      L.aux(x + i, y + j, 1, v);
      if (surfaceY !== undefined) L.aux(x + i, y + j, 2, Math.min(255, y + j - surfaceY));
    }
  };
  L.occlude = (x, y, rw, rh) => { for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) L.aux(x + i, y + j, 3, 255); };
  L.clear = () => {
    const rowB = 4 * bw * BAND;
    for (let b = 0; b < nb; b++) {
      if (!bands[b]) continue;
      let e = b; while (e + 1 < nb && bands[e + 1]) e++;
      const a = b * rowB, z = Math.min(albedo.length, (e + 1) * rowB);
      albedo.fill(0, a, z); aux.fill(0, a, z); bands.fill(0, b, e + 1); b = e;
    }
  };
  return L;
}

// 3x5 pixel font for HUD and signs.
const GLYPHS = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
  9: '111101111001110', ' ': '000000000000000', '.': '000000000000010', '!': '010010010000010', '?': '110001010000010',
  ':': '000010000010000', '-': '000000111000000', '+': '000010111010000', '/': '001001010100100', "'": '010010000000000',
  ',': '000000000010100', '(': '010100100100010', ')': '010001001001010', '=': '000111000111000', '%': '101001010100101', '$': '011110010011110', '<': '001010100010001', '>': '100010001010100',
};
export function textWidth(s) { return s.length * 4 - 1; }
// The hi-res HUD font (Justin, Dec 5: "make the fonts less pixel-y ... increase the number of pixels used so they look
// like much better letters"). A layer at art scale 3 with L.hiText draws each letter as a 12k x 15k art-px glyph in
// the same 4k x 5k world-px cell as the 3x5 font, so every layout (textWidth) is unchanged. LOW quality (art 1) keeps
// the 3x5 font. Glyphs: src/engine/font-hi.js (tools/gen-font.mjs).
const HI_GLYPH = {};
function hiGlyph(k, chr) {
  const key = k + chr; if (key in HI_GLYPH) return HI_GLYPH[key];
  const i = HI_CHARS.indexOf(chr), hex = i < 0 ? null : HI[k].split(',')[i];
  let bits = null;
  if (hex) { bits = new Uint8Array(hex.length * 4); for (let j = 0; j < hex.length; j++) { const v = parseInt(hex[j], 16); bits[j * 4] = v >> 3 & 1; bits[j * 4 + 1] = v >> 2 & 1; bits[j * 4 + 2] = v >> 1 & 1; bits[j * 4 + 3] = v & 1; } }
  return (HI_GLYPH[key] = bits);
}
export function drawTextK(L, s, x, y, k, c, a = 255) {
  s = String(s).toUpperCase();
  if (!(L.hiText && L.s === 3 && HI[k])) { // world-px font, scaled up by k
    if (k === 1) { drawText3x5(L, s, x, y, c, a); return; }
    for (let n = 0; n < s.length; n++) { const g = GLYPHS[s[n]] || GLYPHS[' ']; for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1') L.rect(x + (n * 4 + i) * k, y + j * k, k, k, c, a); }
    return;
  }
  const cw = 12 * k, ch = 15 * k, X0 = Math.round(x * 3), Y0 = Math.round(y * 3);
  for (let n = 0; n < s.length; n++) {
    const b = hiGlyph(k, s[n]); if (!b) continue;
    const gx = X0 + n * cw;
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) if (b[j * cw + i]) L.hp(gx + i, Y0 + j, c, a);
  }
}
export function drawText(L, s, x, y, c, a = 255) { drawTextK(L, s, x, y, 1, c, a); }
function drawText3x5(L, s, x, y, c, a) {
  for (let k = 0; k < s.length; k++) {
    const g = GLYPHS[s[k]] || GLYPHS[' '];
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1') L.px(x + k * 4 + i, y + j, c, a);
  }
}

// AdvMAME3x / Scale3x for sprites drawn on the world grid: each world px becomes 3 x 3 art px, diagonals are
// smoothed without new colours, so a world-px figure reads as a cleaner art-res one. get(x, y) -> colour array or
// null (empty). Returns the 9 colours of (x, y)'s block, row by row. Used by figures that are still built per world px.
const same = (a, b) => a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);
export function scale3x(get, x, y, out) {
  const E = get(x, y);
  const A = get(x - 1, y - 1), B = get(x, y - 1), C = get(x + 1, y - 1), D = get(x - 1, y), F = get(x + 1, y);
  const G = get(x - 1, y + 1), H = get(x, y + 1), I = get(x + 1, y + 1);
  if (!same(B, H) && !same(D, F)) {
    out[0] = same(D, B) ? D : E;
    out[1] = (same(D, B) && !same(E, C)) || (same(B, F) && !same(E, A)) ? B : E;
    out[2] = same(B, F) ? F : E;
    out[3] = (same(D, B) && !same(E, G)) || (same(D, H) && !same(E, A)) ? D : E;
    out[4] = E;
    out[5] = (same(B, F) && !same(E, I)) || (same(H, F) && !same(E, C)) ? F : E;
    out[6] = same(D, H) ? D : E;
    out[7] = (same(D, H) && !same(E, I)) || (same(H, F) && !same(E, G)) ? H : E;
    out[8] = same(H, F) ? F : E;
  } else for (let k = 0; k < 9; k++) out[k] = E;
  return out;
}

// Art-scale refinement of whatever a layer still holds at world res (props, sign boards, trucks, stalls, letters
// that older painters draw per world px). Every s x s block that is one flat colour is Scale3x'd against its
// neighbours (smooth diagonals and rounded corners, no new colours; albedo and aux move together), then gets a 1 art
// px bevel where it meets a different block: lit top and left, shaded bottom and right. Blocks already painted at art
// res (not flat) are left alone and never match a neighbour. Runs once per layer (L.refined).
export function refineLegacy(L) {
  if (!L || L.refined || (L.s || 1) !== 3) return;
  L.refined = true;
  const { w, h, bw, albedo: A, auxBuf: X } = L, S = 3;
  const key = new Int32Array(w * h); // packed rgb, -2 empty, -1 not flat (art-res detail or partial alpha)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i0 = ((y * S) * bw + x * S) * 4, r = A[i0], g = A[i0 + 1], b = A[i0 + 2], a = A[i0 + 3];
    let k = a === 0 ? -2 : a === 255 ? (r << 16) | (g << 8) | b : -1;
    if (k !== -1) for (let j = 0; j < S && k !== -1; j++) for (let i = 0; i < S; i++) {
      const q = (((y * S + j) * bw) + x * S + i) * 4;
      if (A[q + 3] !== a || (a && (A[q] !== r || A[q + 1] !== g || A[q + 2] !== b))) { k = -1; break; }
    }
    key[y * w + x] = k;
  }
  const K = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -3 : key[y * w + x]);
  // flat colours within a small distance count as the same surface (older painters add per world px noise)
  const dist = (a, b) => Math.abs((a >> 16) - (b >> 16)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255));
  const eq = (a, b) => a !== -1 && a !== -3 && b !== -1 && b !== -3 && (a === b || (a >= 0 && b >= 0 && dist(a, b) < 30));
  const edge = (n, E) => n !== -1 && n !== -3 && (n === -2 || dist(n, E) > 60); // a real edge, not noise
  const srcA = A.slice(), srcX = X.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const E = key[y * w + x];
    if (E === -1) continue;
    const Bk = K(x, y - 1), Dk = K(x - 1, y), Fk = K(x + 1, y), Hk = K(x, y + 1);
    const Ak = K(x - 1, y - 1), Ck = K(x + 1, y - 1), Gk = K(x - 1, y + 1), Ik = K(x + 1, y + 1);
    // which block each art px copies: 0 self, else a neighbour offset
    const o = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    if (!eq(Bk, Hk) && !eq(Dk, Fk)) {
      const DB = eq(Dk, Bk), BF = eq(Bk, Fk), DH = eq(Dk, Hk), HF = eq(Hk, Fk);
      if (DB) o[0] = 'D'; if ((DB && !eq(E, Ck)) || (BF && !eq(E, Ak))) o[1] = 'B'; if (BF) o[2] = 'F';
      if ((DB && !eq(E, Gk)) || (DH && !eq(E, Ak))) o[3] = 'D'; if ((BF && !eq(E, Ik)) || (HF && !eq(E, Ck))) o[5] = 'F';
      if (DH) o[6] = 'D'; if ((DH && !eq(E, Ik)) || (HF && !eq(E, Gk))) o[7] = 'H'; if (HF) o[8] = 'F';
    }
    const emis = srcX[((y * S + 1) * bw + x * S + 1) * 4] > 0;
    for (let q = 0; q < 9; q++) {
      const qx = q % 3, qy = (q / 3) | 0, d = (((y * S + qy) * bw) + x * S + qx) * 4;
      let sx = x, sy = y;
      if (o[q] === 'B') sy--; else if (o[q] === 'H') sy++; else if (o[q] === 'D') sx--; else if (o[q] === 'F') sx++;
      if (o[q]) { const s0 = ((sy * S + qy) * bw + sx * S + qx) * 4; for (let c = 0; c < 4; c++) { A[d + c] = srcA[s0 + c]; X[d + c] = srcX[s0 + c]; } continue; }
      if (E < 0 || emis) continue;
      // bevel on the block's own px: only where the neighbour on that side is a different flat colour or empty
      let k = 1;
      if (qy === 0 && edge(Bk, E)) k *= 1.16; else if (qy === 2 && edge(Hk, E)) k *= 0.8;
      if (qx === 0 && edge(Dk, E)) k *= 1.07; else if (qx === 2 && edge(Fk, E)) k *= 0.9;
      k *= 1 + (hash2(((x * S + qx) >> 1) + 517, (y * S + qy) >> 1) - 0.5) * 0.09; // 2 art px grain on flat surfaces
      if (k !== 1) { A[d] = Math.min(255, A[d] * k); A[d + 1] = Math.min(255, A[d + 1] * k); A[d + 2] = Math.min(255, A[d + 2] * k); }
    }
  }
}

// A world-res layer (s = 1) copied up to art scale: each world px becomes an s x s block (albedo and aux), so the
// refine pass can smooth and bevel rooms whose painters are not art-res yet. The copy is cached on the source layer.
export function upscaleLayer(L, s) {
  if (!L || (L.s || 1) !== 1 || s === 1) return L;
  if (L._up && L._up.s === s) return L._up;
  const U = createLayer(L.w, L.h, s), bw = L.w * s;
  for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
    const i = (y * L.w + x) * 4;
    for (let j = 0; j < s; j++) for (let k = 0; k < s; k++) {
      const d = ((y * s + j) * bw + x * s + k) * 4;
      for (let c = 0; c < 4; c++) { U.albedo[d + c] = L.albedo[i + c]; U.auxBuf[d + c] = L.auxBuf[i + c]; }
    }
  }
  L._up = U;
  return U;
}
