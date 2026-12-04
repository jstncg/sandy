// HUD layout (Justin, Dec 4 late): "remove the sandevistan text entirely ... the sandy bar should always be at the top.
// the boss at the bottom so it doesnt confuse users", and "in the top right corner, it should say x enemies left" with
// no way on until they're all down. Reads the HUD layer's pixels in both boss fights and a street section, and saves
// screenshots. Usage: node tools/e2e-hud.mjs [outdir]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/hud'); fs.mkdirSync(out, { recursive: true });
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0; const MIN_CHECKS = 8; // vacuous-truth guard (tools/lint.mjs test-guard)
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const errors = [];
async function open(q) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '?play&test&' + q);
  await page.waitForFunction(() => window.__game && window.__step && window.__hud);
  await page.evaluate(() => {
    // rows of the HUD layer holding a colour (within 6 per channel), as [min, max]
    window.__rowsOf = (c) => { const L = __hud, A = L.albedo; let lo = 999, hi = -1; for (let y = 0; y < L.bh; y++) for (let x = 0; x < L.bw; x++) { const i = (y * L.bw + x) * 4; if (A[i + 3] > 0 && Math.abs(A[i] - c[0]) < 7 && Math.abs(A[i + 1] - c[1]) < 7 && Math.abs(A[i + 2] - c[2]) < 7) { lo = Math.min(lo, y); hi = Math.max(hi, y); } } return hi < 0 ? null : [lo, hi]; };
  });
  return page;
}
const GREEN = [80, 225, 115], RED_BAR = [230, 50, 60], AQ_BAR = [70, 210, 240];

// the Collector
const pc = await open('zone=5-1');
const c = await pc.evaluate(() => { const g = __game; g.player.invuln = 99; let f = 0; while (f++ < 300 && g.boss.state === 'enter') __step(1); __step(30); return { state: g.boss.state, meter: __rowsOf([80, 225, 115]), bar: __rowsOf([230, 50, 60]) }; });
await pc.screenshot({ path: path.join(out, 'collector-hud.png') });
check('Collector: the Sandevistan bar sits at the top', !!c.meter && c.meter[1] < 30, c);
check('Collector: his HP bar sits at the bottom, below the arena floor (y 240)', !!c.bar && c.bar[0] >= 240, c);
await pc.close();

// the ??? (Ronin)
const pr = await open('secret');
const r = await pr.evaluate(() => { const g = __game; g.player.invuln = 99; __step(90); return { state: g.ronin.state, meter: __rowsOf([80, 225, 115]), bar: __rowsOf([70, 210, 240]) }; });
await pr.screenshot({ path: path.join(out, 'ronin-hud.png') });
check('???: the Sandevistan bar sits at the top', !!r.meter && r.meter[1] < 30, r);
check('???: his HP bar sits at the bottom, below the arena floor (y 240)', !!r.bar && r.bar[0] >= 240, r);
await pr.close();

// a street section: the counter, and no way on while anyone stands
const ps = await open('zone=1-2');
await ps.evaluate(() => {
  const g = __game, p = g.player, z = g.zone.def; p.invuln = 99; g.readyT = 0; __step(5);
  window.__s0 = { n0: __enemiesLeft(), counted: g.enemies.filter((e) => e.zone === z.id && (e.kind !== 'turret' || e.mustKill) && !e.dead).length, label: __rowsOf([255, 120, 130]) };
});
await ps.screenshot({ path: path.join(out, 'street-counter.png') });
const s = await ps.evaluate(() => {
  const g = __game, p = g.player, z = g.zone.def, { n0, counted, label } = __s0;
  p.x = (z.next.x0 + z.next.x1) / 2; p.y = z.next.y1 - 1; p.vx = 0; p.vy = 0; __step(3); // walk into the exit with men left
  const stayed = g.zone.def.id === z.id;
  for (const e of g.enemies) if (e.zone === z.id) e.dead = true; __step(3);
  return { n0, counted, label, stayed, after: __enemiesLeft(), cleared: g.zone.cleared };
});
check('a street section shows how many men are left, top right', s.n0 === s.counted && s.n0 > 0 && !!s.label && s.label[1] < 24, s);
check('its exit does nothing while men are left', s.stayed, s);
check('the counter goes away once they are all down, and the way opens', s.after === 0 && s.cleared, s);
await ps.close();
// 2-2 used to be free (no clear needed)
const p22 = await open('zone=2-2');
const t = await p22.evaluate(() => { const g = __game, p = g.player, z = g.zone.def; p.invuln = 99; g.readyT = 0; __step(5); p.x = (z.next.x0 + z.next.x1) / 2; p.y = z.next.y1 - 1; __step(3); return { left: __enemiesLeft(), stayed: g.zone.def.id === z.id }; });
check('2-2 holds its exit until every man is down too', t.left > 0 && t.stayed, t);
await p22.close();

check('no page errors', errors.length === 0, errors.slice(0, 3));
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); fails++; }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close(); process.exitCode = fails ? 1 : 0;
