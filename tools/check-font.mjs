// The text font (Justin, Dec 5: the fonts "look like completely 8-bit", "increase the number of pixels used so they
// look like much better letters ... throughout the entire thing"). At art x3 the HUD layer draws text from the
// 12x15-art-px font (src/engine/font-hi.js, rasterized by tools/gen-font.mjs), at 2x and 3x sizes too, in the same
// 4x5 world-px cell so every layout stays put. QUALITY LOW (art x1) keeps the old 3x5 font, which reads at that size.
// Usage: node tools/check-font.mjs
import { createLayer, drawText, drawTextK, textWidth } from '../src/engine/painter.js';
import { CHARS, HI } from '../src/engine/font-hi.js';
let fails = 0, checks = 0;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail ?? '')}`); };
const W = 120, H = 40;
// lit art pixels and distinct lit rows of one glyph drawn at (2,2)
function ink(L, s, k = 1) {
  L.albedo.fill(0); drawTextK(L, s, 2, 2, k, [255, 255, 255]);
  let n = 0; const rows = new Set(), cols = new Set(), shapes = new Set();
  for (let y = 0; y < L.bh; y++) {
    let line = '';
    for (let x = 0; x < L.bw; x++) { const on = L.albedo[(y * L.bw + x) * 4 + 3] > 0; line += on ? 1 : 0; if (on) { n++; rows.add(y); cols.add(x); } }
    if (line.includes('1')) shapes.add(line);
  }
  return { n, rows: rows.size, cols: cols.size, shapes: shapes.size }; // shapes: distinct lit rows (3x5 blocks give at most 5)
}
const hi = createLayer(W, H, 3); hi.hiText = true;
const old = createLayer(W, H, 3); // a x3 layer without hiText draws the old font in 3x3 blocks
const low = createLayer(W, H, 1); low.hiText = true; // QUALITY LOW
const a = ink(hi, 'A'), b = ink(old, 'A'), c = ink(low, 'A');
check('every glyph of the old font has a hi-res glyph at 1x, 2x and 3x', [1, 2, 3].every((k) => HI[k] && HI[k].split(',').length === CHARS.length), CHARS.length);
check('at art x3 a letter has real shape detail, not 3x5 blocks (more distinct pixel rows)', a.shapes >= 7 && b.shapes <= 5, { hi: a, old: b });
check('the hi-res letter fits the same 4x5 world-px cell, so layouts do not move', a.rows <= 15 && a.cols <= 12, a);
check('QUALITY LOW (art x1) keeps the 3x5 font: 5 rows, 3 columns', c.rows === 5 && c.cols === 3, c);
check('text width is unchanged (4 px a character)', textWidth('SANDY') === 19, textWidth('SANDY'));
const k2 = ink(hi, 'A', 2), k3 = ink(hi, 'A', 3);
check('big text (2x, 3x) is hi-res too and twice/three times as tall', k2.rows >= 24 && k2.rows <= 30 && k3.rows >= 36 && k3.rows <= 45, { k2, k3 });
const all = [...CHARS].filter((ch) => ch !== ' ').map((ch) => [ch, ink(hi, ch).n]);
check('every printable character draws something at art x3', all.every(([, n]) => n > 0), all.filter(([, n]) => !n).map(([ch]) => ch));
drawText(hi, 'éé', 2, 2, [255, 255, 255]);
check('characters the font lacks are skipped, not crashed on', true, '');
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
