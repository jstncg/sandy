// Real-machine frame times (run on a Mac with a real GPU, not in the cloud): opens the game in a visible Chrome window
// in real time (no ?test), clears 1-1 of enemies, and runs Kit back and forth with jumps for SECS seconds at 1x, then
// the same with Shift held (meter kept full, so the Sandevistan trail grows), then once more at 1x. It reads the game's
// own frame meter (window.__perf.frameTimes, the ?fps numbers) and times mouse events to the next drawn frame.
//   node tools/fps-run.mjs [root=.] [label]     env: THR=4 (Chrome CPU throttle)  SECS=6  CH=chrome (Playwright channel)
// root can be a checkout (serves index.html + src/) or a built dist/ folder. Prints one JSON line per phase.
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(process.argv[2] || '.'), label = process.argv[3] || path.basename(root);
const SECS = +(process.env.SECS || 6), THR = +(process.env.THR || 1);
const types = { '.js': 'text/javascript', '.html': 'text/html', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const browser = await chromium.launch({ headless: !!process.env.HEADLESS, channel: process.env.CH === 'none' ? undefined : process.env.CH || 'chrome', args: ['--window-size=1440,900', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const page = await browser.newPage({ viewport: null });
if (THR > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: THR });
const t0 = Date.now();
await page.goto(`http://localhost:${server.address().port}/index.html?play&fps&zone=1-1`);
await page.waitForFunction(() => window.__game && window.__game.player && window.__perf && window.__perf.frameTimes.length > 5, null, { timeout: 120000 });
const loadMs = Date.now() - t0;
const gl = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const d = g && g.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown'; });
await page.evaluate(() => {
  const g = window.__game;
  setInterval(() => { g.enemies.length = 0; g.bullets && (g.bullets.length = 0); g.slow.meter = 1; if (g.player.caught) g.player.caught = false; }, 50);
  // mouse event -> next frame drawn: the latency of anything drawn in the frame (the old crosshair, the aim line)
  window.__lat = []; let pend = null;
  addEventListener('mousemove', (e) => { if (pend == null) pend = performance.now(); }, true);
  const tick = () => { if (pend != null) { const t = pend; pend = null; requestAnimationFrame(() => window.__lat.push(performance.now() - t)); } requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
const box = await page.evaluate(() => { const r = document.getElementById('game').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.move(box.x + box.w * 0.6, box.y + box.h * 0.4);
await page.mouse.click(box.x + box.w * 0.6, box.y + box.h * 0.4); // focus (a slash at nothing)
const q = (a, pc) => { const v = [...a].sort((x, y) => x - y); return v.length ? +v[Math.min(v.length - 1, Math.floor((v.length - 1) * pc))].toFixed(1) : null; };
async function phase(name, slow) {
  await page.evaluate(() => { window.__perf.frameTimes.length = 0; window.__lat.length = 0; });
  if (slow) await page.keyboard.down('Shift');
  const end = Date.now() + SECS * 1000; let i = 0, right = true;
  while (Date.now() < end) {
    if (i % 25 === 0) { await page.keyboard.up(right ? 'KeyA' : 'KeyD'); await page.keyboard.down(right ? 'KeyD' : 'KeyA'); right = !right; }
    if (i % 12 === 0) await page.keyboard.press('KeyW');
    const a = (i % 40) / 40 * Math.PI * 2;
    await page.mouse.move(box.x + box.w * (0.5 + 0.25 * Math.cos(a)), box.y + box.h * (0.45 + 0.2 * Math.sin(a)));
    await new Promise((r) => setTimeout(r, 40)); i++;
  }
  const r = await page.evaluate(() => ({ ft: window.__perf.frameTimes.slice(), lat: window.__lat.slice(), trail: window.__game.player.ghosts.length, slowOn: window.__game.slow.on }));
  await page.keyboard.up('KeyA'); await page.keyboard.up('KeyD'); if (slow) await page.keyboard.up('Shift');
  const ft = r.ft.slice(3);
  console.log(JSON.stringify({ label, phase: name, thr: THR, frames: ft.length, p50: q(ft, 0.5), p95: q(ft, 0.95), max: q(ft, 1), over18: ft.filter((x) => x > 18.2).length,
    over33: ft.filter((x) => x > 33.4).length, latP50: q(r.lat, 0.5), latP95: q(r.lat, 0.95), trailAtEnd: r.trail, gpu: gl, loadMs }));
}
await phase('1x', false);
await phase('slow', true);
await phase('1x-after', false);
await browser.close(); server.close();
