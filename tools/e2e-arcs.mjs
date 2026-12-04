// Arc roll check (Dec 4 cold play: a fresh player died 5+ times rolling through 1-1's arcs with "the same timing"; a
// roll from the spawn ended 3 px inside the far edge). For every live arc strip ('z' tiles, arc hazards) in floors 1-4
// that Kit can stand beside, roll at it from standing at every distance 2..64 px before its near edge, both ways where
// there is floor: every roll must come out alive on the far side. Control: walking into it still kills.
//   node tools/e2e-arcs.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0; const MIN_CHECKS = 4; // vacuous-truth guard (tools/lint.mjs test-guard)
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const page = await browser.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
const zones = ['1-1', '1-2', '1-3', '2-1', '2-2', '2-3', '3-1', '3-2', '3-3', '4-1', '4-2', '4-3'];
let strips = 0;
for (const zone of zones) {
  await page.goto(base + `index.html?play&test&deadwait&zone=${zone}`);
  await page.waitForFunction(() => window.__game && window.__step, null, { timeout: 30000 });
  const r = await page.evaluate(() => {
    const g = __game, room = g.room, TILE = 8, k = (c, d) => window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c }));
    // merge arc tiles into strips by floor row
    const arcs = room.hazards.filter((z) => z.arc && !z.fence && !z.off), rows = new Map();
    for (const z of arcs) { const key = z.x / TILE + ',' + (z.y / TILE); rows.set(key, z); }
    const strips = [];
    for (const z of arcs) {
      const tx = z.x / TILE, ty = z.y / TILE;
      if (rows.has((tx - 1) + ',' + ty) || rows.has(tx + ',' + (ty + 1))) continue; // start of a strip, its bottom row
      let b = tx; while (rows.has((b + 1) + ',' + ty)) b++;
      strips.push({ x0: tx * TILE, x1: (b + 1) * TILE, floor: (ty + 1) * TILE });
    }
    const out = [];
    for (const s of strips) {
      for (const dir of [1, -1]) {
        const edge = dir > 0 ? s.x0 : s.x1, res = [];
        for (let d = 2; d <= 64; d += 2) {
          __resetZone('restart'); g.state = 'play'; g.enemies.length = 0; g.lesson = null; g.readyT = 0; g.respawnFreeze = 0;
          const p = g.player; p.x = edge - dir * (d + p.w / 2); p.y = s.floor; p.vx = 0; p.vy = 0; p.facing = dir; p.caught = false;
          __tick(3);
          if (!p.grounded || Math.abs(p.y - s.floor) > 1 || p.caught) { res.push('skip'); continue; } // no floor to stand on here
          k(dir > 0 ? 'KeyD' : 'KeyA', true); k('KeyS', true); __tick(1); k('KeyS', false); k(dir > 0 ? 'KeyD' : 'KeyA', false);
          // judged until Kit is clear of the strip (what he rolls off onto beyond it is another test's business)
          const clear = () => (dir > 0 ? p.x - p.w / 2 >= s.x1 : p.x + p.w / 2 <= s.x0);
          let dead = false, past = false; for (let i = 0; i < 70 && !dead && !past; i++) { __tick(1); dead = !!p.caught || g.state === 'dead'; past = clear(); }
          res.push(dead ? 'D' + d : past ? 'ok' : 'short' + d);
        }
        out.push({ strip: s, dir, res });
      }
    }
    // control: walk into the first strip from the left
    let walkDies = null;
    if (strips.length) {
      const s = strips[0]; __resetZone('restart'); g.state = 'play'; g.enemies.length = 0; g.lesson = null; g.readyT = 0; g.respawnFreeze = 0;
      const p = g.player; p.x = s.x0 - 20; p.y = s.floor; p.vx = 0; __tick(3);
      if (p.grounded) { k('KeyD', true); let dead = false; for (let i = 0; i < 60 && !dead; i++) { __tick(1); dead = !!p.caught; } k('KeyD', false); walkDies = dead; }
    }
    return { out, walkDies };
  });
  for (const o of r.out) {
    const tried = o.res.filter((x) => x !== 'skip');
    if (!tried.length) continue;
    strips++;
    const bad = tried.filter((x) => x !== 'ok');
    check(`${zone} arcs x ${o.strip.x0}-${o.strip.x1} rolling ${o.dir > 0 ? 'east' : 'west'}: every standing roll from 2-64 px out gets through`, bad.length === 0, { tried: tried.length, bad: bad.slice(0, 8) });
  }
  if (r.walkDies != null) check(`${zone} walking into the arcs still kills`, r.walkDies === true, {});
}
check('found arc strips to test', strips >= 2, { strips });
check('no page errors', errors.length === 0, errors.slice(0, 3));
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close(); process.exitCode = fails ? 1 : 0;
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); process.exitCode = 1; }
