// Collector pace meter (Dec 4, Justin: "the lock-in is faster and the missile itself shoots faster... the jumps to be
// faster... the time difference between attacks to be much faster"). Real game, step-driven: per phase, Kit hovers
// (untouchable) for 25 s while the Collector runs his list. Prints JSON per phase:
//   cadenceMean / cadenceMin: time between attack starts (s); shortestTell: shortest wind-up seen (s); lockOn: mean
//   lock-on time before a missile launch (s); missileTop: top missile speed (px/s); jump: crouch + flight of a leap,
//   drop or hop (s); counts: attack starts by kind.
//   node tools/boss-meter.mjs
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.js': 'text/javascript', '.html': 'text/html' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const out = [];
for (const ph of (process.env.PHASES || "0,1,2").split(",").map(Number)) {
  const page = await b.newPage({ viewport: { width: 480, height: 270 } });
  await page.goto(`http://localhost:${server.address().port}/?play&test&zone=5-1`);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.boss);
  const r = await page.evaluate((ph) => {
    const g = __game, B = g.boss, p = g.player, dt = 1 / 60;
    let f = 0; while (f++ < 900 && B.state === 'enter') __step(1);
    B.phase = ph; B.hits = ph * 3; B.ai = 0; B.state = 'idle'; B.gapT = 0.5; B.waveSent = true;
    const START = new Set(['volley', 'chargeTell', 'missilesTell', 'minesTell', 'stompTell', 'sweepWalk', 'leapTell']);
    const TELL = new Set(['chargeTell', 'missilesTell', 'minesTell', 'stompTell', 'leapTell']);
    const AIR = new Set(['leap', 'drop', 'hop']);
    let prev = B.state, t = 0, lockOn = -1, nMiss = 0, tellT0 = -1, jumpT0 = -1, top = 0;
    const starts = [], tells = [], locks = [], jumps = [], counts = {}, deaths0 = g.floor.deaths;
    for (let i = 0; i < 60 * 25; i++) {
      p.x = 150; p.y = B.ar.floorY - 34; p.vx = 0; p.vy = 0; p.invuln = 1e9; p.graceT = 0; p.caught = false;
      if (g.enemies.length) g.enemies.length = 0;
      __step(1); t += dt;
      const s = B.state;
      if (s !== prev) {
        if (START.has(s)) { starts.push(t); counts[s] = (counts[s] || 0) + 1; }
        if (TELL.has(prev) && tellT0 >= 0) tells.push(t - tellT0);
        if (TELL.has(s)) tellT0 = t;
        if (s === 'leapTell') jumpT0 = t;
        if (AIR.has(prev) && !AIR.has(s) && jumpT0 >= 0) { jumps.push(t - jumpT0); jumpT0 = -1; }
        if (s === 'volley') tells.push(B.aimT);
        prev = s;
      }
      if (B.lock && lockOn < 0) lockOn = t;
      if (B.missiles.length > nMiss && lockOn >= 0) { locks.push(t - lockOn); lockOn = -1; }
      if (!B.lock) lockOn = -1;
      nMiss = B.missiles.length;
      for (const m of B.missiles) if (m.state === 'fly') top = Math.max(top, Math.hypot(m.vx, m.vy));
      if (B.phase !== ph || B.state === 'dead') break;
    }
    const gaps = starts.slice(1).map((v, i) => v - starts[i]);
    const r2 = (v) => Math.round(v * 100) / 100, mean = (a) => (a.length ? r2(a.reduce((x, v) => x + v, 0) / a.length) : null);
    return { phase: ph + 1, attacks: starts.length, cadenceMean: mean(gaps), cadenceMin: r2(Math.min(...gaps)),
      shortestTell: r2(Math.min(...tells.filter((v) => v > 0))), lockOn: mean(locks), missileTop: Math.round(top), jump: mean(jumps), counts, deaths: g.floor.deaths - deaths0 };
  }, ph);
  out.push(r); console.log(JSON.stringify(r));
  await page.close();
}
await b.close(); server.close();
