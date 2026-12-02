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
await browser.close(); server.close();
process.exit(fails ? 1 : 0);
