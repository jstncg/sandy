// Triad Tower screenshot spots: loads each t-room at fixed camera spots (frozen camera, Kit placed in view),
// steps a few frames so animation and lights settle, and saves 960x540 shots. Usage:
//   PW=... node tools/shots-t.mjs <outDir> [roomFilter]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/district-t'); fs.mkdirSync(out, { recursive: true });
const filter = process.argv[3] || '';
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;

// [name, kit x, kit y]  (room px). Kit is held in place; the camera follows him as in play.
export const SPOTS = {
  t1: [['1-roof', 470, 80], ['2-signs', 330, 330], ['3-slot', 440, 640], ['4-base', 260, 1056]],
  t2: [['1-floor1', 200, 632], ['2-floor2', 600, 488], ['3-floor4', 300, 200], ['4-shaft', 830, 104]],
  t3: [['1-entry', 160, 248], ['2-tables', 420, 224], ['3-balcony', 820, 152], ['4-safe', 1050, 96]],
  t4: [['1-top', 120, 336], ['2-slab2', 500, 528], ['3-shutter', 200, 720], ['4-street', 500, 1056]],
};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [id, spots] of Object.entries(SPOTS)) {
  if (filter && !id.includes(filter)) continue;
  for (const [name, kx, ky] of spots) {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(base + `?play&test&art=3&all&room=${id}&x=${kx}&y=${ky}`);
    await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
    await page.evaluate(([x, y]) => {
      const g = __game; g.enemies.forEach((e) => { e.x += 0; });
      for (let i = 0; i < 150; i++) { g.enemies.forEach((e) => { e.dazed = 9; e.state = 'patrol'; e.sus = 0; }); g.flash = 0; Object.assign(g.player, { x, y, vx: 0, vy: 0, caught: false }); g.state = 'play'; g.fade = 1; window.__step(1); }
      g.msg = null; g.titleCard = null; g.popups.length = 0; Object.assign(g.player, { x, y, vx: 0, vy: 0 }); window.__step(1);
    }, [kx, ky]);
    const lc = await page.evaluate(() => { const g = __game; const hk = g.room.hooks && g.room.hooks.lights ? g.room.hooks.lights({ game: g }).length : 0; return { room: hk, total: g.lights.length }; });
    console.log('lights', id, name, 'room', lc.room, 'total', lc.total);
    await page.screenshot({ path: path.join(out, `${id}-${name}.png`) });
    if (errors.length) console.log('ERR', id, name, errors);
    await page.close();
  }
  console.log('shot', id);
}
await browser.close(); server.close();
