// Builds one stage's palette the pixelcore way (its references/style.md §7 and light.md §14): the colours the LIGHT
// makes, measured from the pre-snap frames (?pc=1&nosnap) of every room in the stage, plus reserved accent slots so
// small saturated colours (Kit's coat, neon tubes, blood) keep a home, plus each emitter's own ramp up to near-white.
// Writes src/game/palettes/stage<N>.js. Needs the pixelcore skill folder for refkit (k-means in Oklab):
//   node tools/pc-palette.mjs 1 --skill <pixelcore skill folder> [--n 160] [--accents 32]
// Then check the fit: refkit quantize each frame with the palette (mean dE <= ~2-3) and look.mjs on the snapped frame.
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import os from 'node:os'; import { execFileSync } from 'node:child_process';
import { paletteBudget, rampFrom, hexToOklab, oklabToHex } from '../src/engine/pc-palette.js';

const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const stage = +args[0] || 1, skill = opt('--skill', process.env.PIXELCORE), n = +opt('--n', 48), accents = +opt('--accents', 8), nSpread = +opt('--spread', 24), minShare = +opt('--min-share', 0.0001);
if (!skill) { console.error('pc-palette: pass --skill <pixelcore skill folder>'); process.exit(2); }
const refkit = path.join(skill, 'scripts/refkit.mjs');
const floor = fs.readFileSync(path.join(root, `src/game/floors/floor${stage}.js`), 'utf8');
const zones = [...floor.matchAll(/id: '(\d+-\d+)', room: '([a-z0-9-]+)'/g)].map((m) => m[1]);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), `pc-pal-${stage}-`));

const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const frames = [];
const actorCols = new Map(); // distinct opaque actor colours (the dyn layer: Kit, enemies, effects), unlit
for (const z of zones) {
  const page = await b.newPage({ viewport: { width: 1440, height: 810 } });
  await page.goto(`http://localhost:${server.address().port}/?play&floor=${stage}&zone=${z}&pc=1&nosnap&test&art=3`);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room, null, { timeout: 60000 });
  const w = await page.evaluate(() => __game.room.play.w);
  for (const f of [0.08, 0.3, 0.52, 0.74, 0.94]) {
    await page.evaluate((x) => { __game.player.x = x; __step(30); }, Math.round(w * f));
    const out = path.join(dir, `${z}-${Math.round(f * 100)}.png`);
    await page.screenshot({ path: out });
    frames.push(out);
    const cols = await page.evaluate(() => { const A = __dyn.albedo, m = {}; for (let i = 0; i < A.length; i += 4) if (A[i + 3] === 255) { const k = (A[i] << 16) | (A[i + 1] << 8) | A[i + 2]; m[k] = (m[k] || 0) + 1; } return m; });
    for (const [k, v] of Object.entries(cols)) actorCols.set(+k, (actorCols.get(+k) || 0) + v);
  }
  await page.close();
}
await b.close(); server.close();

// one sheet of every frame at 1:1, then k-means in Oklab with accent slots (refkit palette)
const sheet = path.join(dir, 'sheet.png');
execFileSync('node', [refkit, 'sheet', sheet, ...frames, '--cols', '5', '--scale', '1', '--bg', '#000000', '--pad', '0'], { stdio: 'pipe' });
const palJson = path.join(dir, 'measured.json');
execFileSync('node', [refkit, 'palette', sheet, '--n', String(n), '--accents', String(accents), '--out', palJson], { stdio: 'pipe' });
const readPal = (f) => { const m = JSON.parse(fs.readFileSync(f, 'utf8')); return (Array.isArray(m) ? m : m.colors || m.palette).map((c) => parseInt(String(c.hex || c).replace('#', ''), 16)); };
const hexes = readPal(palJson);

// the same frames again, each DISTINCT lit colour weighted once (5 bits a channel, seen on >= 4 px): share-weighted
// k-means spends its colours on the big dark walls, so a small saturated material (a yellow poster, Kit's coat) had
// no home and went beige. This is pixelcore's "every material gets a ramp, whatever its area", measured.
const img = await import(path.join(skill, 'scripts/lib/image.mjs'));
const cells = new Map();
for (const f of frames) {
  const im = img.loadImage(f), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
    let c = cells.get(k); if (!c) cells.set(k, c = [0, 0, 0, 0]);
    c[0] += d[i]; c[1] += d[i + 1]; c[2] += d[i + 2]; c[3]++;
  }
}
const uniq = [...cells.values()].filter((c) => c[3] >= 4).map((c) => [c[0] / c[3], c[1] / c[3], c[2] / c[3]]);
const side = Math.ceil(Math.sqrt(uniq.length)), U = img.createImage(side, side, [0, 0, 0, 255]);
uniq.forEach((c, i) => { const o = i * 4; U.data[o] = c[0]; U.data[o + 1] = c[1]; U.data[o + 2] = c[2]; });
const uniqPng = path.join(dir, 'distinct.png'), uniqJson = path.join(dir, 'spread.json');
img.saveImage(uniqPng, U);
execFileSync('node', [refkit, 'palette', uniqPng, '--n', String(nSpread), '--out', uniqJson], { stdio: 'pipe' });
const spread = readPal(uniqJson);
console.log(`${uniq.length} distinct lit colours -> ${nSpread} spread entries`);

// one lit ramp per hue band (style.md §7: cover each material's hue band with its own ramp, or an accent hue snaps
// into the big neighbouring band): every chromatic px of the frames, by 20 degree band, cut into 5 equal-L slices,
// each slice's mean Oklab one step, muted and saturated px apart (else brown walls pull a yellow poster's band to
// tan), a step per 0.1 of L (style.md: dL 0.06-0.15 between steps). A band needs --min-share (0.01 %) of the px to get a ramp.
const bands = Array.from({ length: 36 }, () => []); // 18 hues x 2 chroma tiers (muted, saturated)
let total = 0;
for (const c of cells.values()) {
  total += c[3];
  const [L, A, B] = hexToOklab((Math.round(c[0] / c[3]) << 16) | (Math.round(c[1] / c[3]) << 8) | Math.round(c[2] / c[3])), ch = Math.hypot(A, B);
  if (ch < 0.04 || L < 0.12) continue;
  bands[Math.floor(((Math.atan2(B, A) * 180 / Math.PI + 360) % 360) / 20) * 2 + (ch >= 0.09 ? 1 : 0)].push([L, A, B, c[3]]);
}
const hueRamps = [];
for (const band of bands) {
  const w = band.reduce((a, p) => a + p[3], 0);
  if (w < total * minShare) continue;
  band.sort((p, q) => p[0] - q[0]);
  const lo = band[0][0], hi = band[band.length - 1][0], ramp = [], steps = Math.max(2, Math.min(5, Math.ceil((hi - lo) / 0.12)));
  for (let k = 0; k < steps; k++) {
    const a = lo + (hi - lo) * k / steps, b = lo + (hi - lo) * (k + 1) / steps;
    let L = 0, A = 0, B = 0, ww = 0;
    for (const p of band) if (p[0] >= a && (k === steps - 1 ? p[0] <= hi : p[0] < b)) { L += p[0] * p[3]; A += p[1] * p[3]; B += p[2] * p[3]; ww += p[3]; }
    if (ww) ramp.push(oklabToHex(L / ww, A / ww, B / ww));
  }
  hueRamps.push(ramp);
  if (process.env.PC_DEBUG) console.log(`band w ${(w / total * 100).toFixed(3)}%`, ramp.map((c) => c.toString(16)).join(" "));
}
console.log(`${hueRamps.length} hue-band ramps`);

// figures: their own lit ramps (pixelcore characters.md: a figure must read on the lit frame). Each saturated actor
// colour seen on 60+ px, lit like the scene shader does it (albedo bytes x light, then this game's tonemap in
// renderer.js FINAL_FS), from the room's fill up to a strong lamp, 3 steps. A figure is too small for the frame
// measurement to keep its hues (Kit's yellow coat went pale).
const tonemap = (c) => c.map((x, i) => { x *= 1.55; let a = Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14))); a = a * (1 - 0.5) + a * [0.92, 0.94, 1.08][i] * 0.5; return Math.round(Math.pow(Math.min(1, a), 1.1) * 255); });
const actorRamps = [...actorCols].filter(([c, v]) => v >= 60 && Math.hypot(...hexToOklab(c).slice(1)) > 0.08).sort((a, b) => b[1] - a[1]).slice(0, 12)
  .map(([c]) => [0.5, 1.1, 1.9].map((u) => { const t = tonemap([((c >> 16) & 255) / 255 * u, ((c >> 8) & 255) / 255 * u, (c & 255) / 255 * u]); return (t[0] << 16) | (t[1] << 8) | t[2]; }));
console.log(`${actorRamps.length} actor ramps`);

// emitters: each saturated, bright measured colour gets its own short ramp up to near-white, so a tube's core and its
// bloom step through its own hue instead of jumping to the palette's palest neutral (style.md §7, light above the
// lightest neutral)
const emitters = hexes.filter((c) => { const [L, A, B] = hexToOklab(c); return L > 0.62 && Math.hypot(A, B) > 0.12; });
const ramps = [hexes, spread, ...hueRamps, ...actorRamps, ...emitters.slice(0, 8).map((c) => rampFrom([c, 0xfff8f0], 3).slice(1))];
const budget = paletteBudget({ ramps, colors: [0x000000, 0x050407], names: ['measured', 'spread', ...hueRamps.map((r, i) => `hue ${i}`), ...actorRamps.map((r, i) => `actor ${i}`), ...emitters.map((c, i) => `emitter ${i}`)] });
console.log(budget.message);
if (!budget.ok) process.exit(1);
const outFile = path.join(root, `src/game/palettes/stage${stage}.js`);
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, `// Stage ${stage} palette, built by tools/pc-palette.mjs from ${frames.length} pre-snap frames of ${zones.join(', ')}
// (k-means in Oklab: ${n} by share with ${accents} accent slots, ${nSpread} over the distinct colours, emitter ramps). ${budget.count} colours. Regenerate after
// a change to the stage's materials or lights; every lit colour needs a home in it (pixelcore style.md §7).
export const PALETTE = [
${budget.colors.map((c) => '0x' + c.toString(16).padStart(6, '0')).join(', ').replace(/(([^,]*,){10})/g, '$1\n')}
];
`);
console.log(`wrote ${path.relative(root, outFile)} (${budget.count} colours); frames in ${dir}`);
