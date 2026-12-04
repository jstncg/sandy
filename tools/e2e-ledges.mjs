// Standable surfaces read at a glance (Justin, Dec 4 pm: "make it SUPER obvious what users can use for platforms").
// Every zone of every stage: each tile top Kit can stand on (a solid or one-way tile with open air above it) carries
// the bright lip in the room art, at both art scales, and the open wall right under a ledge is darkened. Tiles as the
// room loads: gates and doors that close later are drawn as gates and doors.
// Usage: node tools/e2e-ledges.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0; const MIN_CHECKS = 15; // vacuous-truth guard (tools/lint.mjs test-guard)
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const { FLOORS } = await import(root + '/src/game/floors/index.js');
const zones = FLOORS.filter(Boolean).flatMap((f) => f.zones.map((z) => z.id));
const errors = [];
const probe = () => {
  const r = __game.room, L = r.play, s = L.s || 1, bw = L.bw || L.w, A = L.albedo, T = 8;
  const tl = r.bakedTiles || r.tiles; // as loaded: a closed gate or door is its own art, not a ledge
  const t = (x, y) => (x < 0 || y < 0 || x >= r.tw || y >= r.th ? 1 : tl[y * r.tw + x]);
  let tops = 0, lit = 0, shadowed = 0, under = 0; const miss = [];
  for (let ty = 1; ty < r.th; ty++) for (let tx = 0; tx < r.tw; tx++) {
    const c = t(tx, ty); if ((c !== 1 && c !== 2) || t(tx, ty - 1) !== 0) continue;
    tops++;
    let ok = true; // every art px across the tile's top world px row is near-white
    for (let X = tx * T * s; X < (tx + 1) * T * s && ok; X++) for (let v = 0; v < s; v++) { const i = ((ty * T * s + v) * bw + X) * 4; if (A[i] < 225 || A[i + 1] < 225 || A[i + 2] < 225) ok = false; }
    if (ok) lit++; else if (miss.length < 4) miss.push([tx, ty]);
  }
  // a darkened band right under every overhang that has open air below: its first px row is at most half as bright as
  // the same wall 14 px further down
  for (let ty = 0; ty < r.th - 3; ty++) for (let tx = 0; tx < r.tw; tx++) {
    const c = t(tx, ty); if ((c !== 1 && c !== 2) || t(tx, ty + 1) !== 0 || t(tx, ty + 2) !== 0 || t(tx, ty + 3) !== 0) continue;
    const lum = (y) => { const i = ((y * s) * bw + (tx * T + 4) * s) * 4; return A[i] + A[i + 1] + A[i + 2]; };
    const near = lum((ty + 1) * T), far = lum((ty + 1) * T + 20);
    if (far < 30) continue; // the wall there is black anyway
    under++; if (near <= far * 0.5) shadowed++;
  }
  return { tops, lit, miss, standTops: r.standTops, under, shadowed };
};
for (const zone of zones) {
  const page = await browser.newPage(); page.on('pageerror', (e) => errors.push(zone + ': ' + e.message));
  await page.goto(`${base}index.html?play&test&zone=${zone}&art=${zone === '1-1' || zone === '4-1' ? 3 : 1}`);
  await page.waitForFunction(() => window.__game && window.__game.room && window.__game.room.play, null, { timeout: 60000 });
  const r = await page.evaluate(probe);
  check(`${zone}: every standable top carries the lip (${r.lit}/${r.tops}), shadow under ledges ${r.shadowed}/${r.under}`, r.tops > 0 && r.lit === r.tops && r.standTops === r.tops && r.shadowed >= r.under * 0.9, r);
  await page.close();
}
check('no page errors', errors.length === 0, errors.slice(0, 3));
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close(); process.exitCode = fails ? 1 : 0;
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); process.exitCode = 1; }
