// Stacks district screenshots: every room at fixed camera spots (frozen camera, test mode, all moves).
// Usage: PW=... [NOENEMY=1] node tools/shots-s.mjs <outDir> [room ids...]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/shots-s'); fs.mkdirSync(out, { recursive: true });
const only = process.argv.slice(3);
// [name, camX, camY, kitX, kitY] (kit placed near the view so the frame shows scale)
export const SPOTS = {
  s1: [['foot', 0, 274, 420, 504], ['escapes', 0, 120, 200, 272], ['canyon', 400, 200, 590, 400], ['roofs', 380, 0, 330, 48], ['east', 480, 274, 720, 504]],
  s2: [['bottom', 80, 818, 200, 1048], ['lines', 0, 640, 360, 976], ['balcony', 0, 400, 160, 560], ['head', 160, 0, 520, 160], ['sign', 60, 140, 290, 256]],
  s3: [['entry', 720, 274, 1190, 400], ['boilers', 400, 274, 700, 400], ['west', 0, 274, 180, 504], ['flue', 0, 40, 100, 104]],
  s4: [['arrive', 320, 210, 500, 440], ['tower', 60, 140, 260, 440], ['crown', 60, 0, 300, 48], ['signs', 320, 0, 560, 440]],
};
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
for (const [id, spots] of Object.entries(SPOTS)) {
  if (only.length && !only.includes(id)) continue;
  for (const [name, cx, cy, kx, ky] of spots) {
    await page.goto(base + `?play&test&art=3&all&room=${id}&x=${kx}&y=${ky}&cam=${cx},${cy}`);
    await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
    await page.evaluate(([cx, cy, clear]) => {
      if (clear) window.__game.enemies.length = 0; // art review: no guards, no alarms
      window.__step(90); const g = window.__game; g.msg = null; g.titleCard = null; g.hints = new Proxy({}, { get: () => true });
      Object.defineProperty(g.cam, 'x', { get: () => cx, set() {} }); Object.defineProperty(g.cam, 'y', { get: () => cy, set() {} });
      window.__step(2);
    }, [cx, cy, !!process.env.NOENEMY]);
    await page.screenshot({ path: path.join(out, `${id}-${name}.png`) });
  }
  console.log(id, 'ok');
}
if (errs.length) console.log('ERRORS', errs.join('\n'));
await browser.close(); server.close();
