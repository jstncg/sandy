// Crowd meter (Dec 4, Justin: "later levels are just everyone surrounding you and mashing left click"). Dev tool, real
// game, step-driven, deterministic. For every zone of floors 1-4 it measures two things:
//   1. Crowd per opener. For each man (turrets aside) Kit is put 40 px in front of him on his floor, untouchable and
//      standing still, so that man notices. One second in, that man is killed the way a slash kills (witnesses wake,
//      aggroAll). For 5 s it counts the men ENGAGING Kit at once: alive, alerted, and either a melee man on Kit's storey
//      within 100 px or a gunman with a clear line inside his range. The section's numbers: how many openers end in a
//      fight with 3+ engaging at once, the mean and worst peak, and how many men get pulled into the fight at all.
//   2. Approachable from behind. For each man, the spot 26 px behind him on his floor (inside slash range, 30), with
//      Kit Ctrl-walking: can Kit stand there without any man in the zone seeing him (sees(), the real check)? That is
//      the room the game gives for a quiet opener.
// It is a proxy for a player who opens on each man in turn and stands his ground, not a playtest.
//   node tools/crowd-meter.mjs [floor] [--json out.json]
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.js': 'text/javascript', '.mp3': 'audio/mpeg', '.html': 'text/html' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const args = process.argv.slice(2), ji = args.indexOf('--json');
const jsonOut = ji >= 0 ? args[ji + 1] : null;
const floors = args[0] && !args[0].startsWith('--') ? [+args[0]] : [1, 2, 3, 4];
const all = [];
for (const F of floors) {
  const page = await b.newPage({ viewport: { width: 480, height: 270 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${base}?play&test&zone=${F}-1`);
  await page.waitForFunction(() => window.__game && window.__tick && window.__enterZone && window.__game.floor, null, { timeout: 30000 });
  const zones = await page.evaluate(() => window.__game.floor.def.zones.length);
  for (let zi = 0; zi < zones; zi++) {
    const r = await page.evaluate(async (zi) => {
      const g = window.__game, E = await import('/src/game/enemies.js'), W = await import('/src/game/world.js');
      window.__enterZone(zi); window.__tick(2);
      const z = g.zone, zid = z.id;
      const men0 = g.enemies.filter((e) => e.zone === zid && e.kind !== 'turret');
      const GUNK = { gunman: 1, shotgunner: 1 };
      const engaged = (e, p) => {
        if (e.dead || e.hidden || e.kind === 'turret' || e.zone !== zid || (e.state !== 'fight' && e.state !== 'notice')) return false;
        if (GUNK[e.kind]) return Math.hypot(p.x - e.x, p.y - e.y) < E.ENEMY_KINDS[e.kind].range && E.clearLine(g.room, e.x, e.y - 22, p.x, p.y - 8);
        return Math.abs(p.y - e.y) < 26 && Math.abs(p.x - e.x) < 100;
      };
      const openers = [];
      for (let i = 0; i < men0.length; i++) {
        window.__resetZone('restart'); window.__tick(2);
        const men = g.enemies.filter((e) => e.zone === zid && e.kind !== 'turret');
        const o = men[i]; if (!o) continue;
        const p = g.player, kx = o.x + o.facing * 40, ky = o.y;
        const kit = { x: kx, y: ky, w: 6, h: 14 };
        if (W.overlapsSolid && W.overlapsSolid(g.room, kx - 3, ky - 14, 6, 13)) { openers.push({ kind: o.kind, x: Math.round(o.x), y: Math.round(o.y), skip: 'wall' }); continue; }
        let peak = 0; const pulled = new Set(); let killed = false;
        for (let f = 0; f < 300; f++) {
          p.x = kx; p.y = ky; p.vx = 0; p.vy = 0; p.invuln = 1e9; p.caught = false; p.graceT = 0;
          if (f === 30 && o.state === 'patrol') { o.state = 'notice'; o.timer = 0.07; o.facing = Math.sign(kx - o.x) || o.facing; } // make sure the opener notices
          if (f === 60 && !o.dead) { const evs = []; E.killEnemy(o, o.facing * -1, 0, evs, { cut: true }); E.aggroAll(g.enemies, o, p, evs, zid, g.room); killed = true; }
          window.__tick(1);
          let n = 0;
          for (const e of g.enemies) { if (e.zone === zid && !e.dead && e !== o && (e.state === 'fight' || e.state === 'notice')) pulled.add(e); if (e !== o && engaged(e, p)) n++; }
          if (f < 60 && engaged(o, p)) n++;
          peak = Math.max(peak, n);
        }
        openers.push({ kind: o.kind, x: Math.round(o.x), y: Math.round(o.y), peak, pulled: pulled.size, killed });
      }
      // approachable from behind: a spot 16 px behind each man, unseen by every man in the zone (start poses)
      window.__resetZone('restart'); window.__tick(2);
      const men = g.enemies.filter((e) => e.zone === zid && !e.dead);
      let back = 0; const seenBy = [];
      for (const o of men) {
        if (o.kind === 'turret') continue;
        const spot = { x: o.x - o.facing * 26, y: o.y, caught: false, sneaking: true };
        const who = men.filter((e) => e.kind !== 'turret' && E.sees(e, spot, g.room));
        if (!who.length) back++; else seenBy.push(who.length);
      }
      window.__resetZone('restart');
      return { zone: zid, men: men0.length, openers, back };
    }, zi);
    const ok = r.openers.filter((o) => !o.skip);
    const crowd3 = ok.filter((o) => o.peak >= 3).length;
    const mean = ok.length ? ok.reduce((s, o) => s + o.peak, 0) / ok.length : 0;
    const worst = ok.reduce((m, o) => Math.max(m, o.peak), 0);
    const pulled = ok.length ? ok.reduce((s, o) => s + o.pulled, 0) / ok.length : 0;
    const row = { zone: r.zone, men: r.men, measured: ok.length, crowd3, meanPeak: +mean.toFixed(2), worstPeak: worst, meanPulled: +pulled.toFixed(1), backOK: r.back, openers: r.openers };
    all.push(row);
    console.log(`${r.zone.padEnd(5)} men ${String(r.men).padStart(2)}  openers->3+ engaging ${String(crowd3).padStart(2)}/${ok.length}  mean peak ${mean.toFixed(2)}  worst ${worst}  pulled in ${pulled.toFixed(1)}  quiet back approach ${r.back}/${r.men}`);
  }
  if (errs.length) console.log('page errors', errs.slice(0, 2));
  await page.close();
}
const tot = all.reduce((a, r) => ({ c: a.c + r.crowd3, n: a.n + r.measured, back: a.back + r.backOK, men: a.men + r.men }), { c: 0, n: 0, back: 0, men: 0 });
console.log(`TOTAL openers ending in 3+ engaging: ${tot.c}/${tot.n}; quiet back approach ${tot.back}/${tot.men}`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(all, null, 1));
await b.close(); server.close();
