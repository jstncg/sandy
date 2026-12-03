// Dev-only: paints the Ronin (the secret boss, our own design) into src/game/ronin-sprites.js.
// Look: a wide straw kasa hat over a face in shadow with aqua eyes, a tattered indigo coat with an ochre sash,
// bandaged forearms, a long blade with a teal-corded hilt. Facing right, feet on the bottom anchor row.
// 5 animations x 8 frames: idle, slash (0-1 wind-up, 2-4 cut, 5-7 recover), dash (1 tell, 3-4 dash, 5-7 run),
// roll, jump (0 crouch .. 4 apex .. 7 land). Usage: node tools/ronin-art.mjs
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const PAL = { // Justin's palette (Dec 3): black kimono, white collar and belt, maroon scabbard, gold trim, tan skin; our own silhouette
  ink: [23, 8, 20], hat: [38, 34, 34], hatD: [23, 18, 20], hatL: [66, 66, 66], band: [214, 170, 18],
  coat: [38, 34, 34], coatL: [66, 66, 66], coatD: [23, 18, 20], band2: [238, 238, 238], band2D: [201, 201, 201],
  face: [172, 112, 74], eye: [120, 250, 255], blade: [218, 230, 240], bladeD: [140, 156, 172], cord: [255, 206, 26],
  pants: [48, 44, 44], foot: [216, 120, 10], sash: [201, 201, 201], sheath: [97, 17, 48],
};
const NAMES = Object.keys(PAL), EM = ['eye', 'blade'];
const W = 44, H = 50, AX = 20, AY = 47; // grid and anchor (feet on row AY-1)

function frame() {
  const g = Array.from({ length: H }, () => new Array(W).fill(null));
  const P = (x, y, c) => { const X = Math.round(AX + x), Y = Math.round(AY - 1 + y); if (X >= 0 && X < W && Y >= 0 && Y < H) g[Y][X] = c; };
  const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) P(x + i, y + j, c); };
  const seg = (x0, y0, x1, y1, w, c) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2)), o = Math.floor((w - 1) / 2);
    for (let k = 0; k <= n; k++) { const t = k / n; rect(Math.round(x0 + (x1 - x0) * t) - o, Math.round(y0 + (y1 - y0) * t) - o, w, w, c); }
  };
  return { g, P, rect, seg };
}
function outline(g) {
  const out = g.map((r) => r.slice());
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (g[y][x]) continue;
    const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const c = g[y + dy] && g[y + dy][x + dx]; return c && c !== 'blade' && c !== 'eye'; });
    if (n) out[y][x] = 'ink';
  }
  return out;
}

// One standing/acting figure. o: crouch, lean, hatTilt, flutter, back:[x,y] front:[x,y] (feet, relative to ground
// under the hip), blade: null (sheathed) | angle in degrees (0 forward, -90 up, 90 down, 180 back), drawLen.
function figure(o) {
  const F = frame(), { P, rect, seg } = F;
  const cr = o.crouch || 0, ln = o.lean || 0;
  const hipX = Math.round(ln * 0.35), hipY = -13 + cr, shX = Math.round(ln), shY = -24 + cr;
  const back = o.back || [-3, 0], front = o.front || [3, 0];
  // legs: wide trousers to sandals
  for (const [f, c] of [[back, 'pants'], [front, 'pants']]) {
    const fx = hipX + f[0], fy = f[1], kx = (hipX + fx) / 2 + (o.knee || 1), ky = (hipY + fy) / 2 - 1;
    seg(hipX, hipY, kx, ky, 3, c); seg(kx, ky, fx, fy - 1, 3, c);
    rect(fx - 1, fy - 1, 3, 1, 'foot'); P(fx + 2, fy - 1, 'foot');
  }
  // the sheath and hilt at the hip when the blade is away
  if (o.blade == null && !o.noSheath) { seg(hipX + 2, hipY - 1, hipX - 12, hipY + 4, 2, 'sheath'); seg(hipX + 3, hipY - 2, hipX + 7, hipY - 4, 1, 'cord'); }
  // back arm (bandaged) toward the hilt or out for balance
  const hand = o.blade == null ? [hipX + 5, hipY - 3] : [shX - 5, shY + 8];
  seg(shX - 2, shY + 1, hand[0], hand[1], 2, 'band2D');
  // the coat: shoulders to a tattered hem, swept back by the wind of moving
  const fl = o.flutter || 0;
  for (let y = shY; y <= hipY + 8; y++) {
    const k = (y - shY) / (hipY + 8 - shY), half = 4 + Math.round(k * 2.5), sweep = Math.round(k * k * fl);
    const x0 = shX + Math.round((hipX - shX) * k) - half - sweep, x1 = shX + Math.round((hipX - shX) * k) + half - Math.round(sweep * 0.5);
    for (let x = x0; x <= x1; x++) {
      if (y > hipY + 4 && ((x * 7 + y * 3) % 5 === 0 || (y > hipY + 6 && (x + y) % 3 === 0))) continue; // the tatters
      P(x, y, x === x1 || x === x1 - 1 ? 'coatL' : x <= x0 + 1 ? 'coatD' : 'coat');
    }
  }
  rect(shX - 1, shY, 3, 3, 'coatL'); P(shX, shY + 3, 'coatL'); // the collar's open V
  rect(hipX - 5, hipY - 1, 11, 2, 'sash'); P(hipX - 6 - Math.round(fl * 0.5), hipY + 1, 'sash'); P(hipX - 7 - fl, hipY + 2, 'sash'); // sash and its tail
  // front arm and the blade
  if (o.blade != null) {
    const a = o.blade * Math.PI / 180, hx = shX + 4 + Math.cos(a) * 5, hy = shY + 5 + Math.sin(a) * 5;
    seg(shX + 2, shY + 2, hx, hy, 2, 'band2');
    seg(hx - Math.cos(a) * 2, hy - Math.sin(a) * 2, hx + Math.cos(a) * 1, hy + Math.sin(a) * 1, 1, 'cord');
    const L = o.drawLen ?? 17;
    for (let k = 2; k <= L; k++) P(hx + Math.cos(a) * k, hy + Math.sin(a) * k, k > L - 3 ? 'blade' : k % 4 === 0 ? 'bladeD' : 'blade');
  } else seg(shX + 2, shY + 2, hipX + 5, hipY - 3, 2, 'band2');
  // head in the hat's shadow, aqua eyes
  const hx = shX + 1, hy = shY - 3;
  rect(hx - 2, hy - 2, 5, 4, 'face'); P(hx + 1, hy - 1, 'eye'); P(hx + 2, hy - 1, 'eye');
  // the kasa: a wide flat cone, tilted
  const t = o.hatTilt || 0, by = hy - 2;
  for (let r = 0; r < 5; r++) {
    const half = 1 + r * 2 - (r === 4 ? 0 : 0), y = by - 4 + r, cx = hx + Math.round(t * (4 - r) * 0.5);
    for (let x = cx - half; x <= cx + half; x++) P(x, y, r === 4 ? (x === cx - half || x === cx + half ? 'hatD' : 'band') : (x - cx) > 0 ? 'hatD' : x === cx - half ? 'hatL' : 'hat');
  }
  for (let x = hx - 8; x <= hx + 8; x++) P(x + Math.round(t * 0.5), by + 1, (x & 1) ? 'hatD' : 'hat'); // the brim, woven
  return outline(F.g);
}

// A tumble: a ball of coat with the hat rim and blade going round.
function ball(a, lift = 0) {
  const F = frame(), { P, seg } = F;
  const cx = 0, cy = -8 - lift;
  for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) if (x * x + y * y <= 49) {
    const ang = Math.atan2(y, x) - a, light = Math.cos(ang) > 0.6;
    P(cx + x, cy + y, light ? 'coatL' : (x * x + y * y > 36 ? 'coatD' : 'coat'));
  }
  const hx = cx + Math.cos(a) * 6, hy = cy + Math.sin(a) * 6, tx = -Math.sin(a), ty = Math.cos(a);
  seg(hx - tx * 7, hy - ty * 7, hx + tx * 7, hy + ty * 7, 2, 'hat');
  P(hx + tx * 7, hy + ty * 7, 'hatD'); P(hx - tx * 7, hy - ty * 7, 'hatL');
  const ex = cx + Math.cos(a + 0.5) * 3, ey = cy + Math.sin(a + 0.5) * 3; P(ex, ey, 'eye');
  const sx = cx + Math.cos(a + Math.PI) * 6, sy = cy + Math.sin(a + Math.PI) * 6; seg(sx, sy, sx + tx * 8, sy + ty * 8, 1, 'sheath');
  const bx = cx + Math.cos(a + 1.8) * 5, by = cy + Math.sin(a + 1.8) * 5; seg(bx, by, bx + Math.cos(a + 1.8) * 4, by + Math.sin(a + 1.8) * 4, 2, 'pants');
  P(cx + Math.cos(a - 2) * 6, cy + Math.sin(a - 2) * 6, 'sash');
  return outline(F.g);
}

const A = {
  idle: [0, 0, 1, 1, 1, 0, 0, 0].map((c, i) => figure({ crouch: c, flutter: [0, 1, 1, 2, 1, 1, 0, 0][i], hatTilt: i < 4 ? 0 : 1 })),
  slash: [
    figure({ crouch: 2, lean: -1, back: [-5, 0], front: [4, 0] }),
    figure({ crouch: 4, lean: -2, blade: 168, drawLen: 16, back: [-6, 0], front: [5, 0], hatTilt: -1 }),
    figure({ crouch: 2, lean: 3, blade: -70, back: [-7, 0], front: [6, 0], flutter: 2 }),
    figure({ crouch: 3, lean: 6, blade: -8, back: [-8, 0], front: [8, 0], flutter: 4, hatTilt: 1 }),
    figure({ crouch: 4, lean: 6, blade: 42, back: [-8, 0], front: [8, 0], flutter: 5, hatTilt: 1 }),
    figure({ crouch: 4, lean: 4, blade: 62, back: [-7, 0], front: [7, 0], flutter: 3 }),
    figure({ crouch: 3, lean: 3, blade: 72, back: [-6, 0], front: [6, 0], flutter: 2 }),
    figure({ crouch: 2, lean: 2, blade: 80, back: [-5, 0], front: [5, 0], flutter: 1 }),
  ],
  dash: [
    figure({}),
    figure({ crouch: 4, lean: 3, back: [-6, 0], front: [5, 0], hatTilt: 1 }),
    figure({ crouch: 5, lean: 6, back: [-8, 0], front: [6, 0], flutter: 3, hatTilt: 2 }),
    figure({ crouch: 7, lean: 9, back: [-11, -1], front: [7, 0], flutter: 7, hatTilt: 2, knee: 2 }),
    figure({ crouch: 7, lean: 9, back: [-10, 0], front: [8, -1], flutter: 8, hatTilt: 2, knee: 2 }),
    figure({ crouch: 2, lean: 4, back: [-6, -2], front: [5, 0], flutter: 3, hatTilt: 1 }),
    figure({ crouch: 1, lean: 4, back: [-1, 0], front: [1, -2], flutter: 4, hatTilt: 1 }),
    figure({ crouch: 2, lean: 4, back: [5, 0], front: [-5, -2], flutter: 3, hatTilt: 1 }),
  ],
  roll: Array.from({ length: 8 }, (_, i) => ball(-Math.PI / 2 + i * Math.PI / 4, i === 0 || i === 7 ? 1 : 0)),
  jump: [
    figure({ crouch: 5, lean: 1, back: [-5, 0], front: [5, 0] }),
    figure({ crouch: -2, lean: 1, back: [-2, 2], front: [2, 3], flutter: -2 }),
    figure({ crouch: 0, lean: 2, back: [-5, -6], front: [4, -4], flutter: -3, hatTilt: -1 }),
    figure({ crouch: 1, lean: 2, back: [-5, -7], front: [5, -6], flutter: -2 }),
    figure({ crouch: 2, lean: 3, back: [-4, -8], front: [6, -8], flutter: 0, hatTilt: 1 }),
    figure({ crouch: 0, lean: 2, back: [-4, -3], front: [4, -4], flutter: 2 }),
    figure({ crouch: -1, lean: 1, back: [-3, 1], front: [3, 1], flutter: 4, hatTilt: -1 }),
    figure({ crouch: 5, lean: 2, back: [-6, 0], front: [6, 0], flutter: 2 }),
  ],
};

// pack: palette indices as letters, '.' = clear; trim to the used box but keep the anchor
const KEYS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const out = {};
for (const [name, frames] of Object.entries(A)) {
  out[name] = frames.map((g) => {
    let x0 = W, x1 = -1, y0 = H, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const rows = [];
    for (let y = y0; y <= y1; y++) { let s = ''; for (let x = x0; x <= x1; x++) s += g[y][x] ? KEYS[NAMES.indexOf(g[y][x])] : '.'; rows.push(s); }
    return { w: x1 - x0 + 1, h: y1 - y0 + 1, ax: AX - x0, ay: AY - y0, rows };
  });
}
let js = '// Generated by tools/ronin-art.mjs: the Ronin, our own design (kasa hat, aqua eyes, tattered indigo coat). Do not edit by hand.\n';
js += 'export const RONIN_PAL = ' + JSON.stringify(NAMES.map((n) => PAL[n])) + ';\n';
js += 'export const RONIN_EM = ' + JSON.stringify(EM.map((n) => NAMES.indexOf(n))) + ';\n';
js += 'export const RONIN_ANIMS = ' + JSON.stringify(out) + ';\n';
fs.writeFileSync(path.join(root, 'src/game/ronin-sprites.js'), js);
// a contact sheet for checking by eye (scratch, not shipped)
if (process.argv[2]) {
  const S = 6, rowsN = Object.keys(out).length, sheetW = 8 * (W * S), sheetH = rowsN * (H * S);
  const buf = Buffer.alloc(sheetW * sheetH * 3, 40);
  Object.values(A).forEach((frames, r) => frames.forEach((g, c) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = g[y][x]; if (!k) continue; const col = PAL[k];
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const X = c * W * S + x * S + i, Y = r * H * S + y * S + j, o = (Y * sheetW + X) * 3; buf[o] = col[0]; buf[o + 1] = col[1]; buf[o + 2] = col[2]; } }
  }));
  fs.writeFileSync(process.argv[2], `P6\n${sheetW} ${sheetH}\n255\n`);
  fs.appendFileSync(process.argv[2], buf);
}
console.log('wrote src/game/ronin-sprites.js', Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])), js.length, 'bytes');
