// New enemies and zone props (ZONES-SPEC sections 3 and 4). Step-driven (?test) on m1's flat start floor.
// Props are wired into the running game through room.hooks (main's existing hook API), so main.js needs no change:
// the hook calls updateProps / slashProps / drawProps / propLights and turns propKill and noise events into kills
// and hearNoise. Guarded slashes (parry, brute) are checked through enemies.slashEnemies, the call main's slash
// code should use. Usage: PW=... node tools/e2e-props.mjs <outDir>
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/props'); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
let checks = 0; // vacuous-truth guard: a run that checks less than MIN_CHECKS things is a failure, not a green
const MIN_CHECKS = 24;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };

const HELPERS = async () => {
  window.E = await import('/src/game/enemies.js');
  window.PR = await import('/src/game/props.js');
  window.PL = await import('/src/game/player.js');
  window.__key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  window.__aim = (wx, wy) => {
    const c = document.getElementById('game'), r = c.getBoundingClientRect(), g = __game;
    const cx = r.left + (wx - g.cam.x) / 480 * r.width, cy = r.top + (wy - g.cam.y) / 270 * r.height;
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: cx, clientY: cy, bubbles: true }));
    return { cx, cy };
  };
  window.__click = (button, wx, wy) => {
    const { cx, cy } = __aim(wx, wy), c = document.getElementById('game');
    c.dispatchEvent(new MouseEvent('mousedown', { clientX: cx, clientY: cy, button, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: cx, clientY: cy, button, bubbles: true }));
  };
  window.__arena = () => { const g = __game; g.enemies.length = 0; g.bullets.length = 0; g.items.length = 0; __step(30); g.player.graceT = 0; return g.player; };
  window.__spawn = (defs) => { const es = defs.map(E.createEnemy); __game.enemies.push(...es); return es; };
  // props through the room hook API; window.__log collects prop events
  window.__props = (defs) => {
    const g = __game, room = g.room, st = PR.createProps(defs, room);
    window.__log = [];
    room.hooks = {
      update(api, dt, events) {
        const p = g.player, wdt = dt * g.slow.k;
        if (PL.slashActive(p)) PR.slashProps(st, (x, y, r) => PL.slashHit(p, x, y, r || 0), p.slash.dx, p.slash.dy, events);
        const ev = [];
        PR.updateProps(st, { room, player: p, enemies: g.enemies, bullets: g.bullets, wtime: g.wtime }, wdt, ev);
        for (const x of ev) {
          __log.push({ type: x.type, by: x.by });
          if (x.type === 'propKill') E.killEnemy(x.e, x.dx, x.dy, events);
          else if (x.type === 'noise') for (const e of g.enemies) E.hearNoise(e, x.x, x.y, x.r);
          else events.push(x);
        }
      },
      drawDyn(api, dyn, cam) { PR.drawProps(st, dyn, cam, g.time); },
      lights() { return PR.propLights(st, g.cam); },
    };
    return st;
  };
  // a slash built by hand (for guard checks through slashEnemies, the call main should make)
  window.__slashAt = (dx, dy) => {
    const g = __game, p = g.player, n = Math.hypot(dx, dy);
    p.slash = { t: 0, dur: 0.18, dx: dx / n, dy: dy / n, hit: new Set(), flip: false };
    const ev = []; E.slashEnemies(g.enemies, p, (x, y, r) => PL.slashHit(p, x, y, r || 0), g.room, ev);
    return ev.map((e) => e.type);
  };
};
async function open(q = 'room=m1') {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?play&test&' + q);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  await page.evaluate(HELPERS);
  return { page, errors, ev: (fn, a) => page.evaluate(fn, a) };
}
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });

{ // 1. shotgunner: pumps, fires a 5-pellet fan that kills Kit; a slash does not send pellets back
  const { page, errors, ev } = await open();
  const r = await ev(() => {
    const p = __arena(), g = __game;
    const [e] = __spawn([{ kind: 'shotgunner', x: p.x + 90, y: p.y, face: -1, turnEvery: 0 }]);
    let pumpSeen = false, pellets = 0, died = false, by = null;
    for (let i = 0; i < 240 && !died; i++) {
      __step(1); pumpSeen = pumpSeen || (e.act === 'aim' && e.pump > 0.3);
      pellets = Math.max(pellets, g.bullets.filter((b) => b.kind === 'pellet' && b.from === e).length);
      died = g.state === 'caught';
    }
    return { pumpSeen, pellets, died };
  });
  check('shotgunner pumps, then fires 5 pellets that kill Kit', r.pumpSeen && r.pellets === 5 && r.died, r);
  await shot(page, '1-shotgunner.png');
  const r2 = await ev(() => {
    const p = __arena(), g = __game; g.state = 'play'; p.caught = false; __step(70); p.graceT = 0;
    for (let k = -1; k <= 1; k++) g.bullets.push({ x: p.x + 34, y: p.y - 8 + k * 2, vx: -200, vy: 0, owner: 'enemy', t: 0, kind: 'pellet', life: 1 });
    __click(0, p.x + 40, p.y - 8);
    let back = false, died = false;
    for (let i = 0; i < 30 && !died; i++) { __step(1); back = back || g.bullets.some((b) => b.owner === 'player'); died = g.state === 'caught'; }
    const direct = E.deflectBullets([{ x: 0, y: 0, vx: -1, vy: 0, owner: 'enemy', kind: 'pellet' }], () => true, 1, 0, []);
    return { back, died, direct };
  });
  check('a slash does not deflect pellets (Kit dies)', !r2.back && r2.died && r2.direct === 0, r2);
  check('no page errors (shotgunner)', !errors.length, errors.slice(0, 3));
  await page.close();
}
{ // 2. parry thug: frontal slash parried (Kit pushed ~30 px, staggered, alive); from behind he dies (cut in two)
  const { page, errors, ev } = await open();
  const r = await ev(() => {
    const p = __arena(), g = __game;
    const [e] = __spawn([{ kind: 'parry', x: p.x + 16, y: p.y, face: -1, turnEvery: 0 }]);
    const x0 = p.x, evs = __slashAt(1, 0);
    const pushed = Math.round(x0 - p.x), freeze = +Math.max(g.staggerT || 0, p.staggerT || 0).toFixed(2); // stagger (no input), not a midair freeze
    __step(2);
    return { evs, alive: !e.dead, pushed, freeze, state: g.state, act: e.act };
  });
  check('parry thug parries a frontal slash: Kit knocked back ~30 px and staggered, not killed', r.evs.includes('parry') && r.alive && r.pushed >= 24 && r.freeze >= 0.3 && r.state === 'play', r);
  await shot(page, '2-parry.png');
  const r2 = await ev(() => {
    const p = __arena(), g = __game;
    const [e] = __spawn([{ kind: 'parry', x: p.x + 16, y: p.y, face: 1, turnEvery: 0 }]); // back to Kit
    const evs = __slashAt(1, 0);
    const bleed = [], upY0 = e.upper ? e.upper.y : null;
    for (let i = 0; i < 40; i++) { const out = []; E.updateEnemy(e, p, g.room, 1 / 60, out, 0, []); bleed.push(...out.filter((x) => x.type === 'bleed')); }
    return { evs, dead: !!e.dead, cut: !!e.cut, upperMoved: e.upper ? Math.round(Math.hypot(e.upper.x - e.x, e.upper.y - upY0)) : 0, bleeds: bleed.length };
  });
  check('parry thug dies to a slash from behind, cut in two, bleeding', r2.dead && r2.cut && r2.upperMoved > 10 && r2.bleeds >= 10, r2);
  await ev(() => __step(6));
  await shot(page, '2b-cut.png');
  const r3 = await ev(() => {
    const p = __arena(), g = __game;
    const [e] = __spawn([{ kind: 'parry', x: p.x + 60, y: p.y, face: -1, turnEvery: 0 }]);
    g.bullets.push({ x: p.x + 20, y: p.y - 14, vx: 340, vy: 0, owner: 'player', kind: 'throw', item: 'knife', t: 0 });
    for (let i = 0; i < 20 && !e.dead; i++) __step(1);
    return { dead: !!e.dead, cut: !!e.cut };
  });
  check('parry thug dies to a throw (whole, not cut)', r3.dead && !r3.cut, r3);
  check('no page errors (parry)', !errors.length, errors.slice(0, 3));
  await page.close();
}
{ // 3. brute: blocks from the front, always; a thrown item staggers him but his front stays guarded (Justin, Dec 3)
  const { page, errors, ev } = await open();
  const r = await ev(() => {
    const p = __arena(), g = __game;
    const [e] = __spawn([{ kind: 'brute', x: p.x + 18, y: p.y, face: -1, turnEvery: 0 }]);
    const x0 = p.x, evs = __slashAt(1, 0), pushed = Math.round(x0 - p.x);
    const back = E.slashBlockedBy(e, { x: e.x + 10, y: e.y }); // from behind
    return { evs, alive: !e.dead, pushed, back };
  });
  check('brute blocks a frontal slash (Kit pushed back, brute alive); his back is open', r.evs.includes('block') && r.alive && r.pushed >= 24 && r.back === null, r);
  const r2 = await ev(() => {
    const p = __arena(), g = __game; p.graceT = 5;
    const [e] = __spawn([{ kind: 'brute', x: p.x + 70, y: p.y, face: -1, turnEvery: 0 }]);
    g.bullets.push({ x: p.x + 30, y: p.y - 14, vx: 340, vy: 0, owner: 'player', kind: 'throw', item: 'brick', t: 0 });
    let stag = 0; for (let i = 0; i < 20; i++) { __step(1); stag = Math.max(stag, e.staggerT); }
    const alive = !e.dead;
    const front = E.slashBlockedBy(e, { x: e.x + e.facing * 15, y: e.y }), back = E.slashBlockedBy(e, { x: e.x - e.facing * 15, y: e.y });
    return { alive, stag: +stag.toFixed(2), front, back, dead: !!e.dead };
  });
  check('a thrown item staggers the brute ~0.6 s, his front still blocks, his back is open', r2.alive && r2.stag >= 0.5 && r2.front === 'block' && r2.back === null, r2);
  await ev(() => __step(4));
  await shot(page, '3-brute.png');
  check('no page errors (brute)', !errors.length, errors.slice(0, 3));
  await page.close();
}
{ // 4. turret: laser, one shot, 2 s cooldown; a breaker disables it; doesn't count for clear
  const { page, errors, ev } = await open();
  const r = await ev(() => {
    const p = __arena(), g = __game; p.invuln = 99; // let it fire past Kit
    const [t] = __spawn([{ kind: 'turret', id: 't1', mount: 'wall', x: p.x + 130, y: p.y - 14, face: -1 }]);
    let aimed = 0, firstShot = -1, shots = 0, lastShot = -1, minGap = 999; const seen = new Set();
    for (let i = 0; i < 150; i++) { // 2.5 s
      __step(1); if (t.aim) aimed++;
      for (const b of g.bullets) if (b.from === t && !seen.has(b)) { seen.add(b); shots++; if (firstShot < 0) firstShot = i; if (lastShot >= 0) minGap = Math.min(minGap, i - lastShot); lastShot = i; }
    }
    return { aimedFrames: aimed, firstShot, shots, minGap, counts: E.countsForClear(t) };
  });
  check('turret lasers before it fires (a glint first), one shot at a time, then cools down (shots >= 1.2 s apart; Dec 4 late: 1.1 s cooldown)', r.aimedFrames >= 16 && r.firstShot >= 24 && r.shots >= 1 && r.shots <= 2 && (r.shots === 1 || r.minGap >= 72) && r.counts === false, r);
  await shot(page, '4-turret.png');
  const r2 = await ev(() => {
    const p = __game.player, g = __game, t = g.enemies[0];
    __props([{ kind: 'breaker', x: p.x + 16, y: p.y - 10, links: ['t1'] }]);
    __click(0, p.x + 30, p.y - 10); __step(3);
    const disabled = t.disabled;
    const n0 = g.bullets.filter((b) => b.from === t).length; let aimed = 0, fired = 0; const seen = new Set(g.bullets);
    for (let i = 0; i < 200; i++) { __step(1); if (t.aim) aimed++; for (const b of g.bullets) if (b.from === t && !seen.has(b)) { seen.add(b); fired++; } }
    return { disabled, aimed, fired };
  });
  check('slashing the breaker disables the linked turret (no laser, no shots)', r2.disabled && r2.aimed === 0 && r2.fired === 0, r2);
  await shot(page, '4b-breaker.png');
  check('no page errors (turret)', !errors.length, errors.slice(0, 3));
  await page.close();
}
{ // 4c. a bullet Kit deflects into a wall gun blows it apart, same as a slash (Justin, Dec 4)
  const { page, errors, ev } = await open();
  const r = await ev(() => {
    const p = __arena(), g = __game; p.invuln = 99;
    const [t] = __spawn([{ kind: 'turret', id: 't2', mount: 'wall', x: p.x + 130, y: p.y - 14, face: -1 }]);
    const tx = t.x, ty = t.y - t.h / 2, x0 = p.x + 20, y0 = p.y - 10, n = Math.hypot(tx - x0, ty - y0);
    let down = 0; const was = g.kills;
    g.bullets.push({ x: x0, y: y0, px: x0, py: y0, vx: (tx - x0) / n * 600, vy: (ty - y0) / n * 600, owner: 'player', t: 0, kind: 'bullet', deflected: true });
    for (let i = 0; i < 40 && !t.dead; i++) __step(1);
    return { dead: t.dead, kills: g.kills - was };
  });
  check('a deflected bullet that hits a wall gun destroys it and counts as a kill', r.dead && r.kills === 1, r);
  check('no page errors (turret deflect)', !errors.length, errors.slice(0, 3));
  await page.close();
}
{ // 5. door: solid while shut; a slash flings it open and kills the enemy behind it
  const { page, errors, ev } = await open();
  const r = await ev(() => {
    const p = __arena(), g = __game, room = g.room;
    const tx = Math.floor((p.x + 14) / 8), ty = Math.floor(p.y / 8) - 4;
    const [e] = __spawn([{ kind: 'thug', x: tx * 8 + 4 + 24, y: p.y, face: 1, turnEvery: 0 }]);
    const st = __props([{ kind: 'door', tx, ty, th: 4, face: -1 }]);
    __step(2);
    const solid = room.tiles[(ty + 1) * room.tw + tx] === 1;
    __click(0, tx * 8 + 4, p.y - 10);
    for (let i = 0; i < 20 && !e.dead; i++) __step(1);
    __step(4);
    return { solid, open: st.list[0].open, nowEmpty: room.tiles[(ty + 1) * room.tw + tx] === 0, dead: !!e.dead, cut: !!e.cut, by: __log.filter((x) => x.type === 'propKill').map((x) => x.by)[0] };
  });
  check('a shut door is solid; slashing it flings it open and kills the enemy behind it', r.solid && r.open && r.nowEmpty && r.dead && r.by === 'door', r);
  await shot(page, '5-door.png');
  const r2 = await ev(() => { const g = __game, st = PR.createProps([{ kind: 'door', tx: 10, ty: 37, th: 3 }], g.room); const before = g.room.tiles[38 * g.room.tw + 10]; st.list[0].open = true; PR.resetProps(st); return { solidAfterReset: g.room.tiles[38 * g.room.tw + 10] === 1, before }; });
  check('resetProps shuts doors again', r2.solidAfterReset, r2);
  check('no page errors (door)', !errors.length, errors.slice(0, 3));
  await page.close();
}
{ // 6. cable: live cable cut, its end falls into a puddle, the puddle goes live and kills the enemy standing in it
  const { page, errors, ev } = await open();
  const r = await ev(() => {
    const p = __arena(), g = __game;
    const px = p.x, py = p.y;
    // m1 start: a one-way ledge at y 288 over x 24..104, so the cable hangs to its right. The enemy stands in the
    // far end of the puddle, out of reach of the swinging strand itself.
    p.graceT = 99;
    const [e] = __spawn([{ kind: 'thug', x: px + 50, y: py, face: 1, turnEvery: 0 }]);
    const st = __props([
      { kind: 'cable', id: 'c1', x0: px + 66, y0: py - 50, x1: px + 126, y1: py - 50 },
      { kind: 'puddle', x0: px + 40, x1: px + 130, y: py },
    ]);
    __step(10);
    const aliveBefore = !e.dead;
    const cable = st.list[0], puddle = st.list[1];
    // cut near the left anchor (a hand-placed hit: Kit can't reach that high from the floor in this arena)
    const q = { x: px + 66 + 60 * 0.1, y: py - 50 + (4 + 6) * 4 * 0.1 * 0.9 };
    const evs = []; PR.slashProps(st, (x, y, r) => Math.hypot(x - q.x, y - q.y) < 3 + r, 1, 0, evs);
    let live = 0;
    for (let i = 0; i < 240 && !e.dead; i++) { __step(1); live = Math.max(live, puddle.liveT); }
    return { aliveBefore, cut: !!cable.cutAt, puddleWentLive: live > 0.5, dead: !!e.dead, kitOk: g.state === 'play', by: __log.filter((x) => x.type === 'propKill').map((x) => x.by) };
  });
  check('a cut live cable falls into a puddle; the live puddle kills the enemy in it', r.aliveBefore && r.cut && r.puddleWentLive && r.dead && r.by.includes('puddle') && r.kitOk, r);
  await shot(page, '6-cable.png');
  const r2 = await ev(() => {
    const p = __arena(), g = __game; p.graceT = 0;
    __props([{ kind: 'cable', id: 'c2', x0: p.x + 30, y0: p.y - 20, x1: p.x + 60, y1: p.y - 20 }]);
    __key('ArrowRight', true); let died = false; for (let i = 0; i < 60 && !died; i++) { __step(1); died = g.state === 'caught'; } __key('ArrowRight', false);
    return { died };
  });
  check('walking into a live cable kills Kit', r2.died, r2);
  check('no page errors (cable)', !errors.length, errors.slice(0, 3));
  await page.close();
}
{ // 7. steam blocks a gunman's sight and aim; without steam he aims
  const res = {};
  for (const withSteam of [false, true]) {
    const { page, errors, ev } = await open();
    res[withSteam ? 'steam' : 'clear'] = await ev((withSteam) => {
      const p = __arena(), g = __game;
      const [e] = __spawn([{ kind: 'gunman', x: p.x + 130, y: p.y, face: -1, turnEvery: 0 }]);
      if (withSteam) __props([{ kind: 'steam', x: p.x + 50, y: p.y - 48, w: 22, h: 48, on: 99, off: 1 }]);
      let aimed = 0, shots = 0; const seen = new Set();
      for (let i = 0; i < 120; i++) { __step(1); if (e.aim) aimed++; for (const b of g.bullets) if (b.from === e && !seen.has(b)) { seen.add(b); shots++; } }
      return { aimed, shots, state: e.state, died: g.state === 'caught' };
    }, withSteam);
    if (withSteam) await shot(page, '7-steam.png');
    if (errors.length) res.errors = errors.slice(0, 3);
    await page.close();
  }
  check('steam blocks a gunman: he never sees or aims through it (control: he does)', res.clear.aimed > 0 && res.steam.aimed === 0 && res.steam.shots === 0 && res.steam.state === 'patrol' && !res.errors, res);
}
{ // 8. sign: slash the bracket, it drops on the enemy under it
  const { page, errors, ev } = await open();
  const r = await ev(() => {
    const p = __arena(), g = __game;
    p.graceT = 99; // he must not notice Kit and walk off
    const [e] = __spawn([{ kind: 'thug', x: p.x + 80, y: p.y, face: 1, turnEvery: 0 }]);
    const st = __props([{ kind: 'sign', x: p.x + 70, y: p.y - 60, w: 20, h: 9, color: 'pink' }]);
    __step(2);
    PR.slashProps(st, (x, y, r) => Math.hypot(x - (p.x + 80), y - (p.y - 64)) < 3 + r, 0, -1, []);
    for (let i = 0; i < 60 && !e.dead; i++) __step(1);
    __step(20);
    return { dead: !!e.dead, landed: st.list[0].rest, by: __log.filter((x) => x.type === 'propKill').map((x) => x.by)[0] };
  });
  check('a sign cut from its bracket drops and kills the enemy below', r.dead && r.landed && r.by === 'sign', r);
  await shot(page, '8-sign.png');
  check('no page errors (sign)', !errors.length, errors.slice(0, 3));
  await page.close();
}
{ // 9. a look at every new thing at once (screenshot only)
  const { page, ev } = await open();
  await ev(() => {
    const p = __arena(), g = __game; p.graceT = 99;
    __spawn([
      { kind: 'shotgunner', x: p.x + 60, y: p.y, face: -1, turnEvery: 0 },
      { kind: 'parry', x: p.x + 100, y: p.y, face: -1, turnEvery: 0 },
      { kind: 'brute', x: p.x + 140, y: p.y, face: -1, turnEvery: 0 },
      { kind: 'turret', id: 't', mount: 'wall', x: 216, y: p.y - 22, face: -1 },
    ]);
    const tx = Math.floor((p.x + 24) / 8);
    __props([
      { kind: 'door', tx, ty: Math.floor(p.y / 8) - 4, th: 4 },
      { kind: 'breaker', x: p.x + 8, y: p.y - 26, links: ['t'] },
      { kind: 'cable', id: 'c', x0: p.x + 30, y0: p.y - 70, x1: p.x + 160, y1: p.y - 64 },
      { kind: 'puddle', x0: p.x + 70, x1: p.x + 120, y: p.y },
      { kind: 'zap', id: 'z', x0: p.x + 150, x1: p.x + 166, y: p.y },
      { kind: 'sign', x: p.x + 84, y: p.y - 48, w: 22, h: 9, color: 'amber' },
      { kind: 'steam', x: p.x + 40, y: p.y - 40, w: 14, h: 40, on: 99, off: 1 },
    ]);
    __step(20);
  });
  await shot(page, '9-all.png');
  await page.close();
}
{ // 10. key glyphs (Dec 4, stage 1 teaching): an S and a SHIFT keycap draw until Kit first rolls / uses the Sandevistan,
  // then fade out over 0.3 s and stay gone, even after the zone's props reset
  const { page, errors, ev } = await open();
  const r = await ev(() => {
    const p = __arena(), g = __game; p.graceT = 99;
    for (const k of Object.keys(g.used)) delete g.used[k];
    const st = __props([{ kind: 'glyph', x: p.x + 30, y: p.y, key: 'S' }, { kind: 'glyph', x: p.x + 60, y: p.y, key: 'SHIFT' }]);
    const drawn = () => { const n = [0, 0]; for (let i = 0; i < 2; i++) { const one = { ...st, list: [st.list[i]] }; PR.drawProps(one, { px: () => n[i]++, aux: () => {} }, g.cam, g.wtime); } return n; };
    __step(5);
    const before = drawn(), a0 = st.list.map((q) => q.a);
    __key('KeyS', true); __step(2); __key('KeyS', false); __step(Math.ceil(0.35 * 60));
    const afterRoll = drawn(), usedRoll = g.used.roll || 0;
    __step(40); // let the roll and its cooldown finish
    __key('ShiftLeft', true); __step(3); __key('ShiftLeft', false); __step(Math.ceil(0.35 / 0.2 * 60));
    const afterSlow = drawn(), usedSlow = g.used.slow || 0;
    PR.resetProps(st); __step(2);
    const afterReset = drawn();
    return { before, a0, afterRoll, usedRoll, afterSlow, usedSlow, afterReset };
  });
  check('key glyphs: both draw before use, S gone after a roll while SHIFT stays, SHIFT gone after the Sandevistan',
    r.before[0] > 20 && r.before[1] > 20 && r.a0[0] === 1 && r.usedRoll > 0 && r.afterRoll[0] === 0 && r.afterRoll[1] > 20 && r.usedSlow > 0 && r.afterSlow[1] === 0, r);
  check('key glyphs stay gone after the zone resets', r.afterReset[0] === 0 && r.afterReset[1] === 0, r.afterReset);
  await shot(page, '10-glyph.png');
  check('no page errors (glyph)', !errors.length, errors.slice(0, 3));
  await page.close();
}
await browser.close(); server.close();
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  vacuous run: only ${checks} of ${MIN_CHECKS} checks ran`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
