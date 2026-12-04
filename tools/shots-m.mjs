// Gom Market shots: one headless browser, many rooms/spots. Usage: node tools/shots-m.mjs <outDir> [filter]
// Each spot loads ?play&test&art=3&all&room=<id>&x=..&y=.., steps past the title card and saves <id>-<name>.png.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

export const SPOTS = [
  ['m1', 'start', 120, 328], ['m1', 'pit', 470, 328], ['m1', 'lantern', 598, 328], ['m1', 'well', 860, 328], ['m1', 'roofs', 900, 96], ['m1', 'grate', 1240, 328],
  ['m2', 'awnings', 260, 384], ['m2', 'hall', 700, 240], ['m2', 'fishshop', 1080, 384], ['m2', 'boots', 1110, 112], ['m2', 'lanterngap', 1240, 384], ['m2', 'shutter', 1600, 384],
  ['m3', 'shaft', 40, 296], ['m3', 'pipe1', 300, 296], ['m3', 'cable', 760, 296], ['m3', 'ring', 1110, 296], ['m3', 'pit2', 1250, 296], ['m3', 'exit', 1800, 296],
];
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'shots');
const filter = process.argv[3] || '';
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
for (const [id, name, x, y] of SPOTS) {
  if (filter && !(id + '-' + name).includes(filter) && id !== filter) continue;
  // a fresh page per spot: reusing one page let swiftshader hand back a stale frame from an earlier spot
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`http://localhost:${port}/?play&test&art=3&all&room=${id}&x=${x}&y=${y}`);
  await page.waitForFunction(() => window.__step);
  // a few frames only (guards would catch Kit in a long run), then drop the title card and hints and count lights
  const t0 = Date.now();
  const n = await page.evaluate(() => { window.__step(3); const g = window.__game; g.titleCard = null; g.msg = null; g.msgT = 0; g.fade = 1; window.__step(1);
    const room = g.room.hooks && g.room.hooks.lights ? g.room.hooks.lights({ game: g }).length : 0; return { room, all: (g.room.allLights || []).length }; });
  const ms = (Date.now() - t0) / 4;
  await page.screenshot({ path: path.join(out, `${id}-${name}.png`) });
  console.log(id, name, 'room lights on screen', n.room, 'of', n.all, 'ms/frame(sw)', ms.toFixed(1), errs.length ? 'ERR ' + errs.join(' | ') : '');
  await page.close();
}
await browser.close(); server.close();
