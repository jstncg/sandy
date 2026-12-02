// Loads every Kowseo room at each entry, checks it builds, the player stands on ground, exits lead to real rooms,
// and screenshots the arrival. Usage: PW=... node tools/world-smoke.mjs <outDir>
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/world'); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ids = fs.readdirSync(path.join(root, 'docs/blockouts')).map((f) => f.replace('.txt', '')).sort();
let fails = 0;
for (const id of ids) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + `?play&test&all&room=${id}`);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room).catch((e) => errors.push(String(e)));
  const info = await page.evaluate(async () => {
    const R = await import('/src/game/rooms/index.js');
    const g = window.__game, r = g.room;
    const entries = Object.keys(r.entries);
    const bad = r.exits.filter((e) => e.to !== 'end' && (!R.ROOMS[e.to] || !(R.ROOMS[e.to]().entries[e.entry]))).map((e) => e.digit + '->' + e.to + ':' + e.entry);
    window.__step(40);
    return { w: r.w, h: r.h, entries, exits: r.exits.length, bad, grounded: g.player.grounded, y: g.player.y, caught: g.state };
  }).catch((e) => ({ err: String(e) }));
  await page.screenshot({ path: path.join(out, id + '.png') });
  const ok = !errors.length && !info.err && info.bad && !info.bad.length && info.grounded;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${JSON.stringify({ ...info, errors })}`);
  await page.close();
}
// every entry of every room: arrive there, stand 1 s; must be on ground, not inside a wall, not bounced to another room, not dead
for (const id of ids) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + `?play&test&all&room=${id}`);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  const entries = await page.evaluate(() => Object.keys(__game.room.entries));
  for (const en of entries) {
    await page.goto(base + `?play&test&all&room=${id}&entry=${en}`);
    await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
    const r = await page.evaluate(async () => {
      const W = await import('/src/game/world.js');
      __game.enemies.length = 0; window.__step(60);
      const p = __game.player;
      return { room: __game.room.id, grounded: p.grounded, inWall: W.overlapsSolid(__game.room, p.x, p.y - 1, p.w, p.h - 2), state: __game.state, deaths: __game.deaths || 0, x: Math.round(p.x), y: Math.round(p.y) };
    });
    const ok = r.room === id && r.grounded && !r.inWall && r.state === 'play' && !r.deaths && !errors.length;
    if (!ok) fails++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  arrive ${id}:${en}  ${JSON.stringify(r)}`);
  }
  await page.close();
}
await browser.close(); server.close();
process.exit(fails ? 1 : 0);
