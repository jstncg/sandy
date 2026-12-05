// Camera follow check (Justin, Dec 4 pm: "it feels like the camera isnt catching up to the player"; Dec 5: "i want the
// camera to be more natural"). Runs on 4-2's long open floor (y 480, x 232..1192), enemies cleared, step-driven at 60 fps
// (the follow is simulation, so the GPU doesn't change it). Until Dec 5 this ran on 1-1, where the deflect lesson's wall
// stopped Kit at x 236 and the camera sat on the room's left edge the whole time, so it never measured a moving camera.
//   run       Kit stands, runs right 1.3 s, stops. aheadRun = picture ahead of Kit after 1.2 s (centre is 240), minAhead =
//             least picture ahead during the run, settleT = s after the stop until the camera moves under 3 px/s,
//             drift = px it moved after the stop, moved = px the camera travelled (proves it wasn't pinned to an edge)
//   roll      least picture ahead during a roll from standing
//   turn      runs right 0.8 s then left 0.8 s: peak camera speed vs Kit's run speed (180), camera path vs Kit's path
//   swing     six 0.25 s steps back and forth (a fight on the spot): camera path and direction changes
//   hops      three jumps on the spot: vertical camera travel
// Prints JSON, then fails unless aheadRun >= 260, minAhead >= 200, settleT <= 0.6, drift <= 60, moved >= 150,
// rollAhead >= 195, turnPeak <= 1.5 x run, turnPath <= 1.3 x Kit's, swingPath <= 0.35 x Kit's with <= 1 direction change, hopsY = 0.
//   node tools/e2e-camera.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = process.env.CM_ROOT ? path.resolve(process.env.CM_ROOT) : path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); let checks = 0; const MIN_CHECKS = 6; // vacuous-truth guard (tools/lint.mjs test-guard)
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://localhost:${server.address().port}/index.html?play&test&zone=4-2&art=1`);
await page.waitForFunction(() => window.__game && window.__tick, null, { timeout: 60000 });
const r = await page.evaluate(() => {
  const g = __game, p = g.player, W = 480, k = (c, d) => window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c }));
  const ahead = () => g.cam.x + W - p.x, behind = () => p.x - g.cam.x;
  let died = false;
  const setup = (x) => { __resetZone('restart'); g.enemies.length = 0; g.lesson = null; g.moveLesson = null; g.readyT = 0; g.respawnFreeze = 0; p.x = x; p.y = 480; p.vx = 0; p.facing = 1; g.camS = null; __tick(90); };
  const tick = () => { __tick(1); if (g.state === 'dead') died = true; };
  // a path: camera px travelled, Kit px travelled, peak camera px/s, camera direction changes
  const track = (frames, keys) => { let cp = 0, kp = 0, peak = 0, rev = 0, dir = 0, cx = g.cam.x, kx = p.x;
    for (let f = 0; f < frames; f++) { keys(f); tick(); const v = (g.cam.x - cx) * 60; cp += Math.abs(g.cam.x - cx); kp += Math.abs(p.x - kx); peak = Math.max(peak, Math.abs(v));
      const d = Math.abs(v) > 5 ? Math.sign(v) : 0; if (d && dir && d !== dir) rev++; if (d) dir = d; cx = g.cam.x; kx = p.x; }
    return { cp, kp, peak, rev }; };
  setup(300);
  const a0 = ahead(), c0 = g.cam.x; let minAhead = 1e9, aheadRun = null;
  k('KeyD', true);
  for (let f = 1; f <= 78; f++) { tick(); const a = ahead(); minAhead = Math.min(minAhead, a); if (f === 72) aheadRun = Math.round(a); }
  k('KeyD', false);
  const x0 = g.cam.x, moved = Math.round(x0 - c0); let last = g.cam.x, settleT = null;
  for (let f = 1; f <= 180; f++) { tick(); const v = Math.abs(g.cam.x - last) * 60; last = g.cam.x; if (settleT == null && f > 3 && v < 3) settleT = +(f / 60).toFixed(2); }
  const drift = Math.round(Math.abs(g.cam.x - x0));
  setup(400); let rollAhead = 1e9;
  k('KeyD', true); k('KeyS', true); tick(); k('KeyS', false);
  for (let f = 0; f < 30; f++) { tick(); rollAhead = Math.min(rollAhead, ahead()); } k('KeyD', false);
  setup(500); let turnBehind = 1e9;
  const T = track(156, (f) => { if (f === 0) k('KeyD', true); if (f === 48) { k('KeyD', false); k('KeyA', true); } if (f === 96) k('KeyA', false); if (f >= 48) turnBehind = Math.min(turnBehind, behind()); });
  setup(560);
  const S = track(150, (f) => { const i = Math.floor(f / 15); if (f % 15 === 0) { k('KeyD', false); k('KeyA', false); if (i < 6) k(i % 2 ? 'KeyA' : 'KeyD', true); } });
  setup(500); const y0 = g.cam.y; let hopsY = 0, ly = y0;
  for (let f = 0; f < 180; f++) { k('Space', f % 60 < 20); tick(); hopsY += Math.abs(g.cam.y - ly); ly = g.cam.y; } k('Space', false);
  return { standAhead: Math.round(a0), aheadRun, minAhead: Math.round(minAhead), settleT, drift, moved, rollAhead: Math.round(rollAhead),
    turnPeak: Math.round(T.peak), turnPath: +(T.cp / T.kp).toFixed(2), turnBehind: Math.round(turnBehind), swingPath: Math.round(S.cp), swingRev: S.rev, swingKit: Math.round(S.kp), hopsY: Math.round(hopsY), died };
});
await browser.close(); server.close();
console.log(JSON.stringify(r));
{ // the gate always runs (tools/test.mjs reads PASS lines)
  const RUN = 180, chk = (ok, msg) => { checks++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) process.exitCode = 1; };
  chk(r.aheadRun >= 260 && r.minAhead >= 200 && r.rollAhead >= 195 && r.moved >= 150, `the camera keeps up: picture ahead while running ${r.aheadRun} (>= 260), never under ${r.minAhead} (>= 200), roll ${r.rollAhead} (>= 195, the faster roll), camera travelled ${r.moved} px (>= 150, not pinned to an edge)`);
  chk(r.settleT != null && r.settleT <= 0.6 && r.drift <= 60, `it stops when Kit stops: settles in ${r.settleT} s (<= 0.6) moving ${r.drift} px (<= 60)`);
  chk(r.turnPeak <= 1.5 * RUN && r.turnPath <= 1.3, `a turn doesn't whip the view: peak ${r.turnPeak} px/s (<= ${1.5 * RUN}, Kit runs ${RUN}), camera path ${r.turnPath} x Kit's (<= 1.3)`);
  // Dec 5 movement pass (5nhqso): instant run and turns, so a 0.25 s step now carries Kit 45 px; the camera path is
  // judged against Kit's own (was 41 of 234 px = 0.18x before it, 81 of 259 = 0.31x after) and reversals stay at 0-1
  chk(r.swingPath <= 0.35 * r.swingKit && r.swingRev <= 1, `fighting on the spot holds still: camera moved ${r.swingPath} px (<= 0.35 x Kit's ${r.swingKit}), ${r.swingRev} direction changes (<= 1)`);
  chk(r.hopsY === 0, `jumps on the spot don't bob the camera: ${r.hopsY} px vertical (0)`);
  chk(!r.died && !errors.length, errors.length ? 'page errors ' + errors.slice(0, 2) : `Kit alive, no page errors`);
}
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); process.exitCode = 1; }
