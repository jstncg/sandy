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
  // name, room, kit x, kit y (feet), cam x, cam y
  ['k1-a-arrive', 'k1', 1690, 408, 1280, 178],
  ['k1-b-tank', 'k1', 1180, 408, 1000, 178],
  ['k1-c-mast', 'k1', 620, 328, 460, 150],
  ['k1-d-chimney', 'k1', 110, 40, 0, 0],
  ['k2-a-arrive', 'k2', 1400, 736, 1120, 498],
  ['k2-b-wires', 'k2', 820, 584, 560, 498],
  ['k2-c-hook', 'k2', 260, 736, 80, 498],
  ['k2-d-swing', 'k2', 900, 470, 760, 290],
  ['k2-e-exit', 'k2', 1540, 440, 1120, 240],
  ['k3-a-arrive', 'k3', 80, 248, 0, 120],
  ['k3-b-jibA', 'k3', 520, 160, 360, 40],
  ['k3-c-jibB', 'k3', 1100, 240, 900, 110],
  ['k3-d-yard', 'k3', 1560, 504, 1360, 274],
  ['k3-e-gangway', 'k3', 1840, 256, 1440, 120],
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
for (const [name, room, x, y, cx, cy] of SPOTS) {
  if (only && !name.startsWith(only)) continue;
  await page.goto(`http://localhost:${port}/?play&test&all&room=${room}&x=${x}&y=${y}&cam=${cx},${cy}`);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  await page.evaluate(() => { __game.enemies.forEach((e) => { e.frozen = true; }); window.__step(200); });
  await page.screenshot({ path: path.join(out, name + '.png') });
  console.log('shot', name);
}
await browser.close(); server.close();
