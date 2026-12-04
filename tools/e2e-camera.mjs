// Camera follow check (Justin, Dec 4 pm, live build: "it feels like the camera isnt catching up to the player").
// 1-1's street, enemies cleared, step-driven at 60 fps (the follow is simulation, so the GPU doesn't change it):
// Kit stands, runs right for 1.3 s (150 -> ~380, clear of the box truck), stops; then rolls. Measures
//   aheadRun  px of picture ahead of Kit (right edge - Kit) after 1.2 s of running (centre is 240)
//   minAhead  least picture ahead of Kit during the run (how far the camera fell behind)
//   settleT   s after Kit stops until the camera moves under 3 px/s;  drift = px it moved after he stopped
//   rollAhead least picture ahead of Kit during a roll from standing
// Prints JSON, then fails unless aheadRun >= 260, minAhead >= 200, settleT <= 0.6, drift <= 60, rollAhead >= 200.
//   node tools/e2e-camera.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = process.env.CM_ROOT ? path.resolve(process.env.CM_ROOT) : path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); let checks = 0; const MIN_CHECKS = 2; // vacuous-truth guard (tools/lint.mjs test-guard)
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://localhost:${server.address().port}/index.html?play&test&zone=1-1&art=1`);
await page.waitForFunction(() => window.__game && window.__tick, null, { timeout: 60000 });
const r = await page.evaluate(() => {
  const g = __game, p = g.player, W = 480, k = (c, d) => window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c }));
  const ahead = () => g.cam.x + W - p.x;
  const setup = (x) => { __resetZone('restart'); g.enemies.length = 0; g.readyT = 0; g.respawnFreeze = 0; p.x = x; p.y = 328; p.vx = 0; p.facing = 1; g.camS = null; __tick(90); };
  setup(150);
  const a0 = ahead(); let minAhead = 1e9, aheadRun = null;
  k('KeyD', true);
  for (let f = 1; f <= 78; f++) { __tick(1); const a = ahead(); minAhead = Math.min(minAhead, a); if (f === 72) aheadRun = Math.round(a); }
  k('KeyD', false);
  const x0 = g.cam.x; let last = g.cam.x, settleT = null;
  for (let f = 1; f <= 180; f++) { __tick(1); const v = Math.abs(g.cam.x - last) * 60; last = g.cam.x; if (settleT == null && f > 3 && v < 3) settleT = +(f / 60).toFixed(2); }
  const drift = Math.round(Math.abs(g.cam.x - x0));
  setup(200); let rollAhead = 1e9;
  k('KeyD', true); k('KeyS', true); __tick(1); k('KeyS', false);
  for (let f = 0; f < 30; f++) { __tick(1); rollAhead = Math.min(rollAhead, ahead()); } k('KeyD', false);
  return { standAhead: Math.round(a0), aheadRun, minAhead: Math.round(minAhead), settleT, drift, rollAhead: Math.round(rollAhead), died: g.state === 'dead' };
});
await browser.close(); server.close();
console.log(JSON.stringify(r));
{ // the gate always runs (tools/test.mjs reads PASS lines)
  const ok = r.aheadRun >= 260 && r.minAhead >= 200 && r.settleT != null && r.settleT <= 0.6 && r.drift <= 60 && r.rollAhead >= 200 && !r.died && !errors.length;
  checks += 2;
  console.log(`${ok ? 'PASS' : 'FAIL'}  the camera keeps up: picture ahead while running ${r.aheadRun} (>= 260), never under ${r.minAhead} (>= 200), roll ${r.rollAhead} (>= 200), settles in ${r.settleT} s (<= 0.6) moving ${r.drift} px (<= 60)`);
  console.log(errors.length ? 'FAIL  page errors ' + errors.slice(0, 2) : 'PASS  no page errors');
  process.exitCode = ok && !errors.length ? 0 : 1;
}
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); process.exitCode = 1; }
