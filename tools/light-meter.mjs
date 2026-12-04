// Brightness of every playable room, measured from real frames (Dec 4: "report numbers, not adjectives").
// For each zone (and the old hand-built reference rooms) the camera visits a grid of spots across the room; each frame
// is saved as a PNG, and tools/light-meter.py turns them into mean luminance, the dark share (pixels under 18/255) and
// the lit share (over 90/255) per room. Usage: node tools/light-meter.mjs <outdir> [zone ...]
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const [out, ...want] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const ZONES = want.length ? want : ['1-1', '1-2', '1-3', '2-1', '2-2', '2-3', '3-1', '3-2', '3-3', '4-1', '4-2', '4-3', 'room=m1', 'room=s1', 'room=k1', 'room=t3'];
for (const z of ZONES) {
  const page = await b.newPage({ viewport: { width: 480, height: 270 } });
  await page.goto(`http://localhost:${server.address().port}/?play&test&art=3&${z.startsWith('room=') ? z : 'zone=' + z}`);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room, null, { timeout: 60000 });
  const spots = await page.evaluate(() => { __step(30); const r = __game.room, xs = [0, 0.33, 0.66, 1], ys = r.h > 300 ? [0, 0.5, 1] : [0]; const out = []; for (const fy of ys) for (const fx of xs) out.push([Math.round(fx * Math.max(0, r.w - 480)), Math.round(fy * Math.max(0, r.h - 270))]); return out; });
  for (const [x, y] of spots) {
    await page.evaluate(([x, y]) => { const g = __game; g.freezeCam = true; g.cam.x = x; g.cam.y = y; const p = g.player; p.graceT = 99; __step(4); }, [x, y]);
    await page.screenshot({ path: path.join(out, `${z.replace('room=', 'ref-')}_${x}_${y}.png`) });
  }
  await page.close();
}
await b.close(); server.close();
