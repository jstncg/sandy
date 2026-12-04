// Hazard rule (Justin, Dec 4 pm, twice): only the blue electric arcs hurt Kit. The second pass removed the live wire
// strips, hanging cables, puddles and the red beams from every level; an alarm shutter rolling down pushes Kit out. Also: Down on a thin ledge drops through
// (S or the down arrow standing still, or S+Space). Usage: node tools/e2e-hazards.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0; const MIN_CHECKS = 6; // vacuous-truth guard (tools/lint.mjs test-guard)
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const errors = [];
const open = async (zone) => { const page = await browser.newPage(); page.on('pageerror', (e) => errors.push(String(e))); await page.goto(base + `index.html?play&test&deadwait&zone=${zone}&art=1`); await page.waitForFunction(() => window.__game && window.__tick, null, { timeout: 60000 }); return page; };
const prep = `const g = __game, p = g.player; const fresh = () => { __resetZone('restart'); g.state = 'play'; g.enemies.length = 0; g.lesson = null; g.readyT = 0; g.respawnFreeze = 0; g.revealT = 0; g.titleCard = null; p.invuln = 0; p.graceT = 0; p.idleGrace = 0; p.vx = 0; p.vy = 0; p.rollCD = 0; p.dropThrough = 0; p.buffer = 0; };`;
{ // Justin, Dec 4 pm: "i dont want no enviornemtnal hazards aside from the normal blue electric thing". Every zone of
  // every stage: the only things that hurt Kit are the small blue arcs (z). No big electric walls (Z) or levers (Justin,
  // Dec 4 pm: "way too hard"), no live wire strips (^), no hanging cables, no live puddles, no zap strips, no red beams.
  const { ROOMS } = await import(root + '/src/game/rooms/index.js');
  const { FLOORS } = await import(root + '/src/game/floors/index.js');
  const bad = [], seen = [];
  for (const f of FLOORS) if (f) for (const z of f.zones) {
    const r = ROOMS[z.room](); seen.push(z.id);
    for (const h of r.hazards || []) if (!h.arc || h.fence) bad.push(`${z.id} ${h.fence ? 'electric wall' : 'wire strip'} at ${h.x},${h.y}`);
    for (const q of [...(r.props || []), ...(z.props || [])]) if (['cable', 'zap', 'beam', 'puddle', 'breaker'].includes(q.kind)) bad.push(`${z.id} ${q.kind}`);
  }
  check('every zone: no hazard but the small blue arcs (no electric walls, levers, wires, cables, puddles, zap strips, beams)', seen.length >= 14 && !bad.length, { zones: seen.length, bad: bad.slice(0, 6) });
}
{ // 2-3: an alarm shutter rolling down pushes Kit out, alive
  const page = await open('2-3');
  const r = await page.evaluate(new Function(prep + `
    fresh(); const s = g.props.list.find((q) => q.kind === 'shutter'); const x0 = s.tx * 8;
    p.x = x0 + 4; p.y = (s.ty + s.th) * 8; s.mode = 'closing'; s.frac = 0;
    let dead = false; for (let f = 0; f < 60 && !dead; f++) { __tick(1); dead = g.state === 'dead' || !!p.caught; }
    return { dead, mode: s.mode, kitX: Math.round(p.x), x0, outside: p.x + 3 <= x0 || p.x - 3 >= x0 + 8 };
  `));
  check('an alarm shutter rolling down on Kit pushes him out to the side, alive', !r.dead && r.outside && (r.mode === 'closed' || r.mode === 'opening' || r.mode === 'open'), r);
  await page.close();
}
{ // drop through a thin (one-way) ledge: S standing still, the down arrow, and S+Space
  const page = await open('1-1');
  const r = await page.evaluate(new Function(prep + `
    const room = g.room, T = 8; let spot = null;
    for (let ty = 2; ty < room.th - 6 && !spot; ty++) for (let tx = 4; tx < room.tw - 4 && !spot; tx++) {
      if (room.tiles[ty * room.tw + tx] !== 2 || room.tiles[ty * room.tw + tx + 1] !== 2) continue; // ONEWAY tile pair
      let clear = true; for (let k = 1; k <= 3; k++) if (room.tiles[(ty - k) * room.tw + tx] || room.tiles[(ty + k) * room.tw + tx]) clear = false;
      if (clear) spot = { x: tx * T + 8, y: ty * T };
    }
    if (!spot) return { spot: null };
    const k = (c, d) => window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c }));
    const tryKeys = (keys) => { fresh(); __tick(30); p.x = spot.x; p.y = spot.y; __tick(4); const y0 = p.y, on = p.grounded; for (const c of keys) k(c, true); __tick(2); for (const c of keys) k(c, false); __tick(20); return { on, fell: p.y - y0 }; };
    const sSpace = tryKeys(['KeyS', 'Space']); return { spot, sSpace, s: tryKeys(['KeyS']), arrow: tryKeys(['ArrowDown']) };
  `));
  check('found a thin ledge to drop through', !!r.spot, r);
  if (r.spot) for (const w of ['s', 'arrow', 'sSpace']) check(`standing on a thin ledge, ${w === 's' ? 'S' : w === 'arrow' ? 'the down arrow' : 'S+Space'} drops Kit through it`, r[w].on && r[w].fell > 8, r[w]);
  await page.close();
}
check('no page errors', errors.length === 0, errors.slice(0, 3));
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close(); process.exitCode = fails ? 1 : 0;
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); process.exitCode = 1; }
