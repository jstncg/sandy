// Slow-time frame cost check (Justin, Dec 4: "people are saying the mouse is laggy in slow mo ... fix all latency
// issues so this runs on lower end devices"). Step-driven, art x3 (the live look), 1-1's street with the enemies gone.
// Kit runs back and forth and jumps with Shift held (meter kept full) until his Sandevistan trail is long, then the
// same is done at 1x. It reads game.paintMs: the main-thread ms the frame spends drawing its layers in JS before the
// GPU part (the GPU side is measured on a real machine with ?fps, not under SwiftShader). Prints JSON, then gates:
//   trail      the trail really grew (>= 150 afterimages), so the slow run measured what players see
//   ghostCost  paint ms the trail adds (same frame, trail on vs off) <= 1.5x the frame without it
//              (each afterimage used to rebuild Kit's whole rig every frame: 71 of them added 15 ms to an 8 ms frame;
//              Dec 4 after the fix, 234 add about 3 ms to 2.3 ms on the cloud box)
//   slowVs1x   slow-time paint p95 <= 3x the 1x paint p95
//   tape       the replay tape stores no afterimages (it used to copy every one of them every step)
//   cursor     the crosshair is the system cursor (a CSS cursor image), so it moves with the hand at any frame rate
//   node tools/e2e-perf.mjs            THR=4 node tools/e2e-perf.mjs  (Chrome CPU throttle, numbers only)
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = process.env.CM_ROOT ? path.resolve(process.env.CM_ROOT) : path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const thr = +(process.env.THR || 1);
if (thr > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: thr });
let checks = 0; const MIN_CHECKS = 5; // vacuous-truth guard (tools/lint.mjs test-guard)
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://localhost:${server.address().port}/index.html?play&test&zone=1-1&art=3`);
await page.waitForFunction(() => window.__game && window.__step, null, { timeout: 60000 });
await page.mouse.move(700, 200);
const r = await page.evaluate(() => {
  const g = __game, p = g.player, k = (c, d) => window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c }));
  const q = (a, pc) => { const v = [...a].sort((x, y) => x - y); return +v[Math.floor((v.length - 1) * pc)].toFixed(2); };
  const setup = () => { __resetZone('restart'); g.enemies.length = 0; if (g.room.hazards) g.room.hazards.length = 0; g.readyT = 0; g.respawnFreeze = 0; p.x = 150; p.y = 328; p.vx = 0; p.facing = 1; g.camS = null; __tick(60); };
  const run = (slow, frames) => {
    setup(); const ms = [];
    if (slow) k('ShiftLeft', true);
    for (let f = 0; f < frames; f++) {
      if (f % 40 === 0) k('KeyW', true); if (f % 40 === 20) k('KeyW', false);
      const right = Math.floor(f / 50) % 2 === 0; k('KeyD', right); k('KeyA', !right);
      g.slow.meter = 1;
      __step(1); ms.push(g.paintMs);
    }
    return ms.slice(-200);
  };
  const slowMs = run(true, 700);
  const trail = p.ghosts.length, slowOn = g.slow.on && !p.caught && g.state === 'play';
  const same = (n) => { const a = []; for (let i = 0; i < n; i++) { __step(0); a.push(g.paintMs); } return q(a, 0.5); };
  const withTrail = same(30); const gh = p.ghosts; p.ghosts = []; const noTrail = same(30); p.ghosts = gh;
  const tapeGhosts = g.rec && g.rec.frames.length ? Math.max(...g.rec.frames.slice(-60).map((f) => (f.p.ghosts || []).length)) : -1;
  const cursor = document.getElementById('game').style.cursor || '';
  k('KeyD', false); k('KeyA', false); k('KeyW', false); k('ShiftLeft', false);
  const oneMs = run(false, 300);
  k('KeyD', false); k('KeyA', false); k('KeyW', false);
  return { trail, slowOn, slowP50: q(slowMs, 0.5), slowP95: q(slowMs, 0.95), oneP50: q(oneMs, 0.5), oneP95: q(oneMs, 0.95),
    withTrail, noTrail, tapeGhosts, tapeFrames: g.rec ? g.rec.frames.length : 0, cursorIsImage: /url\(/.test(cursor) };
});
await browser.close(); server.close();
console.log(JSON.stringify({ thr, ...r }));
if (thr === 1) {
  const gate = (ok, msg) => { checks++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) process.exitCode = 1; };
  gate(r.trail >= 150 && r.slowOn, `the slow run grew a long trail: ${r.trail} afterimages (>= 150), slow on ${r.slowOn}`);
  gate(r.withTrail - r.noTrail <= 1.5 * r.noTrail, `the trail adds ${(r.withTrail - r.noTrail).toFixed(2)} ms to a ${r.noTrail} ms paint (<= 1.5x)`);
  gate(r.slowP95 <= 3 * r.oneP95, `slow-time paint p95 ${r.slowP95} ms vs 1x ${r.oneP95} ms (<= 3x)`);
  gate(r.tapeFrames > 0 && r.tapeGhosts === 0, `the replay tape stores no afterimages (most in a frame: ${r.tapeGhosts}, ${r.tapeFrames} frames)`);
  gate(r.cursorIsImage && !errors.length, `the crosshair is the system cursor (${r.cursorIsImage}); page errors: ${errors.length ? errors.slice(0, 2) : 'none'}`);
}
if (thr === 1 && checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); process.exitCode = 1; }
