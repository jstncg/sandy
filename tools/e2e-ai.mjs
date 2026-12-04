// Enemy AI sweep (Dec 4, Justin: "the enemies are literally jumping right off to chase me", "enemies should never kill
// themselves", "enemies shouldn't be insta aggroed just cause i kill one person above", "gun guys on other floors that
// are aggroed should run towards me"). Every zone of every floor, real game, step-driven:
//   - Kit (untouchable, standing still) is placed on up to 5 floor runs spread over the zone; every man is alerted and
//     hunts for 8 s. No man may die (Kit never attacks, so any death is a self-kill: arc, pit, live strip, fall), and
//     no man may fall more than 10 px except on a planned drop (nav.js, after a pause at the edge).
//   A crossfire kill (a man hit by another man's shot at Kit, Dec 4 slow-time pass) is the game working, so it is counted apart.
//   - Gunmen who start on another storey than Kit, where nav.js finds a reachable spot with a clear shot: how many get
//     a clear shot (or fire) within 8 s (>= 80%).
//   - Line of sight: a kill seen through no wall or floor wakes only the witnesses; a man on the floor below (no line
//     of sight) stays on patrol; a man with a clear view wakes.
//   node tools/e2e-ai.mjs [floor]
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.js': 'text/javascript', '.mp3': 'audio/mpeg', '.html': 'text/html' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, n = 0;
const check = (name, ok, info) => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(info)}`); };
const floors = process.argv[2] ? [+process.argv[2]] : [1, 2, 3, 4, 5, 6];
const total = { selfKills: [], falls: [], drops: 0, gunHunts: 0, gunFired: 0, runs: 0 };
for (const F of floors) {
  const page = await b.newPage({ viewport: { width: 480, height: 270 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${base}?play&test&zone=${F}-1`);
  if (process.env.AIDBG) await page.evaluate(() => { window.__aiDebug = true; });
  await page.waitForFunction(() => window.__game && window.__step && window.__enterZone && window.__game.floor, null, { timeout: 30000 });
  const zones = await page.evaluate(() => window.__game.floor.def.zones.length);
  for (let zi = 0; zi < zones; zi++) {
    const r = await page.evaluate(async (zi) => {
      const g = window.__game, E = await import('/src/game/enemies.js'); window.__enterZone(zi); window.__step(2);
      const z = g.zone, box = z.def.box || { x0: 0, y0: 0, x1: 1e9, y1: 1e9 }, nav = g.nav;
      const runs = (nav ? nav.runs : []).filter((r) => r.x1 - r.x0 >= 24 && r.x0 + 8 >= box.x0 && r.x1 - 8 <= box.x1 && r.y > box.y0 && r.y <= box.y1);
      // up to 5 Kit spots: spread over storeys and across the width
      runs.sort((a, b) => a.y - b.y || a.x0 - b.x0);
      const pick = [];
      for (let k = 0; k < 5 && runs.length; k++) pick.push(runs[Math.floor(k * (runs.length - 1) / 4)]);
      const spots = [...new Set(pick)].map((r) => ({ x: (r.x0 + r.x1) / 2, y: r.y }));
      const out = { zone: z.id, spots: spots.length, selfKills: [], falls: [], drops: 0, gunHunts: 0, gunFired: 0 };
      const t0 = performance.now();
      for (const s of spots) {
        window.__resetZone('restart'); window.__tick(30);
        // Kit standing past a door means he came through it: doors start open, so a gunman's 8 s isn't spent pounding one
        for (const q of (g.props && g.props.list) || []) if (q.kind === 'door' && !q.open) { q.open = true; for (let j = 0; j < q.th; j++) g.room.tiles[(q.ty + j) * g.room.tw + q.tx] = 0; }
        const p = g.player; p.x = s.x; p.y = s.y; p.vx = 0; p.vy = 0; p.invuln = 1e9; p.graceT = 0;
        const men = g.enemies.filter((e) => !e.dead && e.kind !== 'turret' && e.zone === z.id);
        for (const e of men) { e.state = 'fight'; e.act = e.kind === 'gunman' || e.kind === 'shotgunner' ? 'move' : 'chase'; e.hunt = true; e.farT = 0; }
        const T = new Map(men.map((e) => [e, { gy: e.y, airMax: e.y, planned: false, wasAir: false }]));
        p.x = s.x; p.y = s.y;
        const guns = men.filter((e) => (e.kind === 'gunman' || e.kind === 'shotgunner') && Math.abs(e.y - s.y) > 40 && E.shotReachable(g.nav, e, p, g.room)); // only men who have a spot to reach
        const fired = new Set(); const seen = new Set(g.bullets);
        for (let f = 0; f < 480; f++) {
          p.x = s.x; p.y = s.y; p.vx = 0; p.vy = 0; p.invuln = 1e9; p.caught = false;
          window.__tick(1);
          for (const bl of g.bullets) if (!seen.has(bl)) { seen.add(bl); if (bl.from) fired.add(bl.from); }
          for (const e of men) {
            const t = T.get(e);
            if (e.dead) { if (!t.dead) { t.dead = true; if (e.styleTag === 'CROSSFIRE') { out.crossfire = (out.crossfire || 0) + 1; continue; } out.selfKills.push({ zone: z.id, kind: e.kind, x: Math.round(e.x), y: Math.round(e.y), tag: e.styleTag, kit: [s.x, s.y] }); } continue; }
            if (e.hidden) { t.wasAir = false; t.gy = null; continue; }
            if (e.air) { t.wasAir = true; t.airMax = Math.max(t.airMax, e.y); if (e.navJump) t.planned = true; }
            else {
              if (t.wasAir && t.gy != null && e.y - t.gy > 10) { if (t.planned) out.drops++; else out.falls.push({ zone: z.id, kind: e.kind, from: Math.round(t.gy), to: Math.round(e.y), x: Math.round(e.x), kit: [s.x, s.y] }); }
              t.wasAir = false; t.planned = false; t.gy = e.y;
            }
          }
        }
        const shot = (e) => !e.dead && !e.hidden && Math.hypot(p.x - e.x, p.y - e.y) < 260 && E.clearLine(g.room, e.x, e.y - 22, p.x, p.y - 8);
        out.gunHunts += guns.length; out.gunFired += guns.filter((e) => fired.has(e) || shot(e)).length;
        if (window.__aiDebug) out.gunDbg = (out.gunDbg || []).concat(guns.filter((e) => !(fired.has(e) || shot(e))).map((e) => ({ k: e.kind, x: Math.round(e.x), y: Math.round(e.y), goTo: e.goTo, link: e.navLink && e.navLink.kind, act: e.act, st: e.state, kit: [s.x, s.y] })));
      }
      out.ms = Math.round(performance.now() - t0);
      return out;
    }, zi);
    total.selfKills.push(...r.selfKills); total.falls.push(...r.falls); total.drops += r.drops; total.gunHunts += r.gunHunts; total.gunFired += r.gunFired; total.runs += r.spots;
    if (r.gunDbg) console.log(JSON.stringify(r.gunDbg.slice(0, 8)));
    console.log(`  ${r.zone}: ${r.spots} Kit spots, self-kills ${r.selfKills.length}, crossfire ${r.crossfire || 0}, ledge falls ${r.falls.length}, planned drops ${r.drops}, gunmen on another storey fired ${r.gunFired}/${r.gunHunts} (${r.ms} ms)`);
  }
  check(`floor ${F}: no page errors`, !errs.length, errs.slice(0, 2));
  await page.close();
}
check('no enemy ever kills himself (arcs, pits, live strips, falls) in any zone', total.selfKills.length === 0, total.selfKills.slice(0, 6));
check('no enemy walks, slides or hops off a ledge while chasing (planned drops only)', total.falls.length === 0, { falls: total.falls.length, drops: total.drops, first: total.falls.slice(0, 6) });
const rate = total.gunHunts ? total.gunFired / total.gunHunts : 1;
check('alerted gunmen on another storey reach a spot with a clear shot within 8 s (>= 80% of those with a reachable spot)', rate >= 0.8, { fired: total.gunFired, of: total.gunHunts, rate: +rate.toFixed(2) });

// line of sight: a kill on the storey above doesn't wake the floor below; a man who sees it does
{
  const page = await b.newPage({ viewport: { width: 480, height: 270 } });
  await page.goto(`${base}?play&test&zone=1-1`);
  await page.waitForFunction(() => window.__game && window.__step && window.__game.nav, null, { timeout: 30000 });
  const r = await page.evaluate(async () => {
    const g = window.__game, E = await import('/src/game/enemies.js'), room = g.room, nav = g.nav;
    // two storeys: a run with a solid floor between it and a run straight below
    let up = null, down = null;
    for (const a of nav.runs) for (const c of nav.runs) {
      if (up || c.y - a.y < 40 || c.y - a.y > 120) continue;
      const x = Math.max(a.x0, c.x0) + 16; if (x > Math.min(a.x1, c.x1) - 16) continue;
      if (E.clearLine(room, x, a.y - 15, x, c.y - 15)) continue; // a real floor between
      up = { x, y: a.y }; down = { x, y: c.y };
    }
    if (!up) return { skip: true };
    const mk = (d) => E.createEnemy({ kind: 'thug', ...d, zone: g.zone.id, face: 1, turnEvery: 0 });
    const victim = mk(up), below = mk({ x: down.x + 20, y: down.y }), beside = mk({ x: up.x - 60, y: up.y });
    for (const e of [victim, below, beside]) { e.facing = 1; e.zone = g.zone.id; }
    beside.facing = 1; // looking at the victim
    const evs = [], list = [victim, below, beside];
    E.killEnemy(victim, 1, 0, evs);
    E.aggroAll(list, victim, { x: up.x + 20, y: up.y }, evs, g.zone.id, room);
    return { up, down, below: below.state, beside: beside.state };
  });
  if (!r.skip) {
    check('a kill on the storey above does not wake the man on the floor below (no line of sight)', r.below === 'patrol', r);
    check('a man on the same storey who sees the kill wakes up', r.beside === 'notice', r);
  } else check('found a two-storey spot in 1-1 for the line-of-sight check', false, r);
  await page.close();
}
await b.close(); server.close();
console.log(fails ? `FAILED ${fails}/${n}` : `ALL PASS (${n} checks)`);
process.exit(fails ? 1 : 0);
