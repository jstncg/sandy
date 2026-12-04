// Skyline (district k) screenshot tool: one headless browser, many framed spots, saved as PNGs.
// Usage: PW=... node tools/shots-k.mjs <outDir> [roomFilter]
// Each spot puts Kit at x,y (test mode, deterministic), steps past the title card, freezes the camera, and shoots.
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/k-shots'); fs.mkdirSync(out, { recursive: true });
const only = process.argv[3] || '';
export const SPOTS = [
  // name, room, Kit x, Kit y (feet); the camera follows Kit as in play
  ['k1-a-arrive', 'k1', 1640, 408],
  ['k1-b-tank', 'k1', 1376, 288],
  ['k1-c-enforcer', 'k1', 1150, 340],
  ['k1-d-mast', 'k1', 728, 160],
  ['k1-e-billboard', 'k1', 520, 208],
  ['k1-f-passage', 'k1', 250, 320],
  ['k1-g-chimney', 'k1', 200, 48],
  ['k2-a-arrive', 'k2', 1440, 736],
  ['k2-b-stumps', 'k2', 812, 560],
  ['k2-c-kite', 'k2', 300, 736],
  ['k2-d-line', 'k2', 760, 470],
  ['k2-e-high', 'k2', 1240, 380],
  ['k2-f-exit', 'k2', 1540, 440],
  ['k2-g-top', 'k2', 340, 200],
  ['k3-a-arrive', 'k3', 80, 248],
  ['k3-b-jibA', 'k3', 520, 160],
  ['k3-c-jibB', 'k3', 1100, 240],
  ['k3-d-hook', 'k3', 1284, 340],
  ['k3-e-hole', 'k3', 1600, 480],
  ['k3-f-gangway', 'k3', 1860, 256],
];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
for (const [name, room, x, y] of SPOTS) {
  if (only && !name.startsWith(only)) continue;
  await page.goto(`http://localhost:${port}/?play&test&art=3&all&room=${room}&x=${x}&y=${y}`);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  await page.evaluate(() => { window.__step(2); __game.titleCard = null; __game.msg = null; __game.msgT = 0; window.__step(1); });
  await page.screenshot({ path: path.join(out, name + '.png') });
  // light budget at this spot: room lights the hook returns (static + wire arcs), and lit lanterns on screen
  const n = await page.evaluate(() => {
    const g = __game, cam = g.cam, W = 480, H = 270, on = (x, y) => x > cam.x - 40 && x < cam.x + W + 40 && y > cam.y - 40 && y < cam.y + H + 40;
    const hl = g.room.hooks && g.room.hooks.lights ? g.room.hooks.lights({ game: g }) : [];
    return { room: hl.length + g.room.lights.length, lanterns: (g.lanterns || []).filter((l) => on(l.x, l.y)).length };
  });
  console.log('shot', name, 'roomLights', n.room, 'lanterns', n.lanterns);
}
await browser.close(); server.close();
