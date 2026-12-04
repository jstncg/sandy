// Pits are death (Justin, Dec 4: "there are holes in between buildings. falling in is supposed to kill you. you arent
// supposed to fall into those holes and be able to stand on stuff"). For every PIT and HAZARD landing that
// tools/check-pits.mjs finds in every zone of every stage, the real game drops Kit into it from the edge he would fall
// off (every enemy cleared, no grace) and checks he dies within 2 s. Also checks the static finder found no SUMP (a pit
// with a floor in it). Usage: PW=... node tools/e2e-pits.mjs
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
let fails = 0, checks = 0; const MIN_CHECKS = 15;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };

let spots;
try { spots = JSON.parse(execFileSync('node', [path.join(root, 'tools/check-pits.mjs'), '--json'], { encoding: 'utf8' })); check('static: no pit has a floor in it (check-pits SUMP 0)', true, {}); }
catch (e) { spots = JSON.parse(e.stdout); check('static: no pit has a floor in it (check-pits SUMP 0)', false, spots.filter((o) => o.kind === 'SUMP')); }
const deadly = spots.filter((o) => o.kind === 'PIT' || o.kind === 'HAZARD');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const byZone = {};
for (const o of deadly) (byZone[o.zone] = byZone[o.zone] || []).push(o);
for (const [zone, list] of Object.entries(byZone)) {
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}?play&test&zone=${zone}`);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.zone);
  for (const s of list) {
    const r = await page.evaluate((s) => {
      const g = __game; __step(2);
      for (const q of g.enemies) if (q.kind !== 'turret') { q.dead = true; q.x = -999; } else q.disabled = true;
      g.bullets.length = 0;
      const p = g.player, d0 = g.floor.deaths;
      // he has just stepped off the edge into the hole's first column, no input. Wall slides are switched off for the
      // test (a narrow hole's walls slow the fall, which is the wall slide doing its job, not a floor)
      p.x = s.x; p.y = s.y + 2; p.vx = 0; p.vy = 40; p.graceT = 0; p.invuln = 0; p.caught = false; p.abilities.walljump = false;
      const lim = 120;
      let f = 0, low = p.y, stood = 0;
      for (; f < lim && g.floor.deaths === d0 && !p.caught; f++) { __step(1); low = Math.max(low, p.y); if (p.grounded) stood++; }
      return { f, lim, died: p.caught || g.floor.deaths > d0, stood, y: Math.round(p.y), low: Math.round(low), h: g.room.h, x: Math.round(p.x) };
    }, s);
    check(`${zone}: a fall into the ${s.kind === 'PIT' ? 'gap' : 'hazard'} at column ${s.col} (from row ${s.fromRow}) kills Kit within ${r.lim / 60} s, never standing`, r.died && r.f <= r.lim && r.stood === 0, { ...r, secs: +(r.f / 60).toFixed(2) });
    await page.evaluate(() => { const g = __game; g.player.abilities.walljump = true; for (let i = 0; i < 400 && g.state !== 'play'; i++) __step(1); for (let i = 0; i < 400 && g.player.caught; i++) __step(1); });
  }
  check(`no page errors (${zone})`, errors.length === 0, errors.slice(0, 3));
  await page.close();
}
await browser.close(); server.close();
console.log(`\n${checks} checks, ${fails} failed`);
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); process.exit(1); }
process.exit(fails ? 1 : 0);
