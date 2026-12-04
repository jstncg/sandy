// Lever check (Dec 4, Justin: "make sure the lever is much more obvious right now i cant see the levers"): finds every
// zone on every floor with a breaker prop, holds the camera on it and its wire, screenshots the crop, and measures the
// lever's mean brightness against a ring of its surroundings. Gate: lever at least 2x its surroundings.
//   node tools/lever-shots.mjs <outDir>
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/levers'); fs.mkdirSync(out, { recursive: true });
const types = { '.js': 'text/javascript', '.html': 'text/html', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const list = await (async () => {
  const page = await b.newPage(); await page.goto(base + '?test&art=3');
  const r = await page.evaluate(async () => {
    const { FLOORS } = await import('/src/game/floors/index.js'), found = [];
    FLOORS.forEach((f, fi) => (f.zones || []).forEach((z) => (z.props || []).forEach((p, i) => { if (p.kind === 'breaker') found.push({ floor: fi + 1, zone: z.id, i, x: p.x, y: p.y }); })));
    return found;
  });
  await page.close(); return r;
})();
// Shoot one lever's view. bare: the same view with that lever (and its wire) removed, i.e. the wall behind it.
async function shoot(L, bare, file) {
  const page = await b.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${base}?play&test&art=3&zone=${L.zone}`);
  await page.waitForFunction(() => window.__game && window.__step && __game.props, null, { timeout: 30000 });
  const info = await page.evaluate(({ L, bare }) => {
    const g = __game, br = g.props.list.filter((q) => q.kind === 'breaker')[0];
    g.player.graceT = 999; __step(10);
    const hz = (g.room.hazards || []).filter((z) => (br.links || []).includes(z.fence));
    const xs = [br.x, ...hz.map((z) => z.x), ...(br.turrets || []).map((q) => q.x)];
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const cx = Math.max(0, Math.min(g.room.w - 480, Math.round((minX + maxX) / 2 - 240)));
    const cy = Math.max(0, Math.min(g.room.h - 270, Math.round(br.y - 135)));
    g.cam.x = cx; g.cam.y = cy; g.freezeCam = true;
    if (bare === true) g.props.list = g.props.list.filter((q) => q !== br);
    if (bare === 'thrown') br.on = false; // how it looks once flipped: handle down, glow and wire dead
    __step(4);
    return { lx: br.x - cx, ly: br.y - cy, x0: Math.max(0, minX - cx - 20), x1: Math.min(480, maxX - cx + 20) };
  }, { L, bare });
  const png = await page.screenshot();
  const meas = await page.evaluate(async ({ data, lx, ly }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, s = c.width / 480;
    const lum = (px, py) => { const i = (Math.round(py * s) * c.width + Math.round(px * s)) * 4; return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; };
    const inL = (px, py) => px >= lx - 10 && px <= lx + 9 && py >= ly - 22 && py <= ly + 12; // the lever art: box, glow frame, handle and knob
    let a = 0, na = 0, r = 0, nr = 0;
    for (let py = ly - 46; py <= ly + 34; py++) for (let px = lx - 32; px <= lx + 32; px++) {
      if (px < 0 || py < 0 || px >= 480 || py >= 270) continue;
      if (inL(px, py)) { a += lum(px, py); na++; } else { r += lum(px, py); nr++; }
    }
    return { lever: +(a / na).toFixed(1), ring: +(r / nr).toFixed(1) };
  }, { data: png.toString('base64'), lx: info.lx, ly: info.ly });
  if (file) { const y0 = Math.max(0, info.ly - 70), y1 = Math.min(270, info.ly + 50); await page.screenshot({ path: file, clip: { x: info.x0 * 2, y: y0 * 2, width: (info.x1 - info.x0) * 2, height: (y1 - y0) * 2 } }); }
  await page.close();
  return { ...meas, errs };
}
// Gate: the lever's mean brightness is at least 2x the wall around it (the same ring measured with no lever there).
// The ratio against the ring with the lever present is printed too: that ring holds the lever's own wire, chevron and
// bloom, so it runs higher.
let fails = 0;
for (const L of list) {
  const file = path.join(out, `lever-${L.zone}-${L.i}.png`);
  const wall = await shoot(L, true, null), on = await shoot(L, false, file);
  await shoot(L, 'thrown', file.replace(/\.png$/, '-thrown.png'));
  const ratio = +(on.lever / Math.max(1, wall.ring)).toFixed(2), withOwn = +(on.lever / Math.max(1, on.ring)).toFixed(2);
  const ok = ratio >= 2 && !on.errs.length && !wall.errs.length; if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${L.zone} lever ${L.i}: lever ${on.lever} vs wall ${wall.ring} = ${ratio}x (vs ring incl. its own wire and glow ${on.ring} = ${withOwn}x)  ${file}${on.errs.length ? ' ERR ' + on.errs[0] : ''}`);
}
await b.close(); server.close();
const per = {}; for (const r of list) per[r.floor] = (per[r.floor] || 0) + 1;
console.log(JSON.stringify({ levers: list.length, perStage: per }));
if (!list.length) { console.log('FAIL  no levers found'); process.exit(1); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${list.length} levers)`); process.exit(fails ? 1 : 0);
