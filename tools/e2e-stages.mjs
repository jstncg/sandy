// Stage-end flow on the BUILT bundle (dist/index.html), the path players hit and ?test runs skip: for every floor,
// clear each zone (enemies down, walk into the next rect; the Collector's death for the boss floor), let the stage
// replay play (Space skips once input unlocks), and check the next stage (or the sewers, or the end card) starts
// with no page errors. Added Dec 3 after a crash on every stage end (game.zone was null right after nextZone()).
// Usage: node tools/build.mjs && node tools/e2e-stages.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
if (!fs.existsSync(path.join(root, 'dist/index.html'))) { console.log('FAIL  no dist/index.html: run node tools/build.mjs first'); process.exit(1); }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
for (const n of [1, 2, 3, 4, 5]) {
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/dist/index.html?play&test&replays&zone=${n}-${n === 5 ? 0 : 1}`);
  await page.waitForFunction(() => window.__game && window.__step && __game.zone);
  const r = await page.evaluate(() => {
    // Justin, Dec 4 (Katana Zero): each section's replay plays the moment its exit is reached, then the next section
    const g = __game, n0 = g.floor.n, seen = []; let replays = 0;
    const press = (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code })); __step(1); window.dispatchEvent(new KeyboardEvent('keyup', { code })); };
    const sitThrough = () => { // let a replay run, then switch it off
      if (g.state !== 'replay' && !g.sceneReplay) return; replays++;
      for (let i = 0; i < 1500 && (g.state === 'replay' || g.sceneReplay); i++) { __step(1); if (i % 100 === 99) press('Space'); }
    };
    for (let k = 0; k < 40 && g.state === 'play'; k++) {
      const z = g.zone; if (!z) break; seen.push(z.id);
      __step(25); // a real section takes longer than the 20 frames a replay needs
      for (const e of g.enemies) if (e.zone === z.id) e.dead = true;
      if (g.boss && !g.boss.dead) { g.boss.dead = true; g.bossEndT = 0.05; }
      __step(3);
      const nx = z.def.next; if (nx) { const p = g.player; p.x = (nx.x0 + nx.x1) / 2; p.y = nx.y1 - 2; p.vx = 0; p.vy = 0; }
      for (let i = 0; i < 90 && g.zone === z && g.state === 'play' && !g.sceneReplay; i++) __step(1);
      sitThrough();
      for (let i = 0; i < 90 && g.state === 'door'; i++) __step(1);
    }
    for (let i = 0; i < 1500 && g.state !== 'play' && g.state !== 'end'; i++) { __step(1); if (i % 100 === 99) press('Space'); }
    for (let i = 0; i < 60; i++) __step(1);
    return { from: n0, zones: new Set(seen).size, replays, state: g.state, floor: g.floor && g.floor.n, room: g.room && g.room.id };
  });
  const want = n === 5 ? { state: 'end', floor: 5 } : { state: 'play', floor: n + 1 }; // the Collector ends on the thanks card (FIGHT ??? is a choice there, Dec 4)
  check(`stage ${n}: every section plays its replay at its exit, then ${n === 5 ? 'the thanks card' : 'stage ' + (n + 1)} starts, no errors`, r.replays >= r.zones - (n === 5 ? 1 : 0) && r.replays >= 1 && r.state === want.state && r.floor === want.floor && (!want.room || r.room === want.room) && !errors.length, { ...r, errors: errors.slice(0, 2) });
  await page.close();
}
await browser.close(); server.close();
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
