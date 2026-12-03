// Secret boss checks (the Ronin, Justin's Dec 3 spec): the time slow has a short tell and lands him behind Kit,
// frontal slashes clash, he can be cut only while recovering from a swing and only once per opening, a cut in Kit's
// slow time throws Kit back and snaps the slow off, his cut kills Kit and a death restarts the fight, the 5th cut ->
// his line -> he runs off -> the end card. Step-driven (?play&test&deadwait&secret), real DOM input.
// (Old header, boss checks: the Collector, Justin's Dec 3 redesign): phases after 3 hits each, frontal slashes and deflected bullets
// blocked, phase 1 = cut his back after a wall-slam charge, phases 2-3 = slash his homing missiles back into him
// (faster than bullets, fired one at a time), the charge skids short of the wall from phase 2, mines pop on a slash, the stomp shockwave kills a grounded
// Kit but not one on a wall, he leaps onto a catwalk and drops back with a shockwave, the 9th hit blows him apart. Step-driven (?test&room=boss), real DOM input.
// Also saves 2 screenshots per phase (readability in the dark). Usage: PW=... node tools/e2e-boss.mjs [outDir]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/ronin'); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
let checks = 0; // vacuous-truth guard: a run that checks less than MIN_CHECKS things is a failure, not a green
const MIN_CHECKS = 9;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };


const HELPERS = () => {
  window.__key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  window.__aim = (wx, wy) => {
    const c = document.getElementById('game'), r = c.getBoundingClientRect(), g = __game;
    const cx = r.left + (wx - g.cam.x) / 480 * r.width, cy = r.top + (wy - g.cam.y) / 270 * r.height;
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: cx, clientY: cy, bubbles: true }));
    return { cx, cy };
  };
  window.__click = (wx, wy) => {
    const { cx, cy } = __aim(wx, wy), c = document.getElementById('game');
    c.dispatchEvent(new MouseEvent('mousedown', { clientX: cx, clientY: cy, button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: cx, clientY: cy, button: 0, bubbles: true }));
  };
  // Kit on the floor at x facing the Ronin, who stands at rx doing nothing
  window.__setup = (x, rx) => {
    const g = __game, p = g.player, r = g.ronin;
    p.x = x; p.y = r.ar.floorY; p.vx = 0; p.vy = 0; p.graceT = 0; p.idleGrace = 0; p.invuln = 0; p.slashCD = 0; p.slash = null; p.facing = Math.sign(rx - x) || 1;
    r.x = rx; r.y = r.ar.floorY; r.vx = 0; r.vy = 0; r.grounded = true; r.state = 'idle'; r.t = 0; r.gapT = 999; r.ghosts = []; r.facing = Math.sign(x - rx) || -1;
    g.slow.on = false; g.slow.lock = false; g.slow.meter = 1; g.respawnFreeze = 0;
    __step(2); r.gapT = 999; return { p, r, g };
  };
  window.__opening = () => { const r = __game.ronin; r.state = 'recover'; r.t = 0; r.recoverT = 0.36; r.opened = false; r.vx = 0; };
  window.__cut = (r) => { const p = __game.player, h0 = r.hits; __click(r.x, r.y - 16); for (let i = 0; i < 10; i++) __step(1); return r.hits - h0; };
};

async function open() {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?play&test&deadwait&secret');
  await page.waitForFunction(() => window.__step && window.__game && window.__game.ronin);
  await page.evaluate(HELPERS);
  await page.evaluate(() => __step(5));
  return { page, errors, ev: (fn, a) => page.evaluate(fn, a) };
}
const shot = (page, name) => page.screenshot({ path: path.join(out, name + '.png') });
const { page, errors, ev } = await open();

const r0 = await ev(() => { const g = __game; return { room: g.room.id, boss: !!g.boss, ronin: g.ronin.state, hits: g.ronin.hits, floor: g.floor.secret }; });
check('the secret fight loads: the Ronin in the arena, no Collector', /boss/.test(r0.room) && !r0.boss && r0.hits === 0 && r0.floor === true, r0);

const sl = await ev(() => {
  const { p, r } = __setup(200, 330); p.facing = 1;
  r.plan = 2; r.gapT = 0; // PLAN[2] = 'slow'
  let tellFrames = 0, sawTell = false;
  for (let i = 0; i < 30 && r.state !== 'slow'; i++) { __step(1); if (r.state === 'slowTell') { sawTell = true; tellFrames++; } }
  for (let i = 0; i < 40 && r.state === 'slow'; i++) __step(1);
  return { sawTell, tellSecs: +(tellFrames / 60).toFixed(2), state: r.state, behind: Math.sign(r.x - p.x) === -p.facing, dist: Math.round(Math.abs(r.x - p.x)) };
});
check('his time slow has a short tell (<= 0.2 s) and lands him behind Kit', sl.sawTell && sl.tellSecs <= 0.2 && sl.behind && sl.dist < 40, sl);
await ev(() => { const { r } = __setup(200, 330); r.plan = 2; r.gapT = 0; for (let i = 0; i < 12 && r.state !== 'slow'; i++) __step(1); __step(3); });
await shot(page, 'ronin-slow');

const cl = await ev(() => { const { p, r, g } = __setup(300, 318); const x0 = p.x; const d = __cut(r); return { d, state: r.state, pushed: Math.round(x0 - p.x), alive: g.state === 'play' }; });
check('a frontal slash clashes on his blade (no hit, Kit shoved back)', cl.d === 0 && cl.pushed > 4 && cl.alive, cl);

const op = await ev(() => {
  const { p, r } = __setup(300, 318); __opening(); const a = __cut(r), st = r.state;
  r.state = 'recover'; r.t = 0; r.recoverT = 0.36; // the same opening again (opened stays true)
  p.slashCD = 0; p.x = r.x - 18; __step(2); const b = __cut(r);
  return { first: a, state: st, second: b, hits: r.hits };
});
check('a cut while he recovers is a hit, and only one per opening', op.first === 1 && op.state === 'hurt' && op.second === 0 && op.hits === 1, op);
await shot(page, 'ronin-hit');

const sh = await ev(() => {
  const { p, r, g } = __setup(300, 318); __key('ShiftLeft', true); __step(3); const on0 = g.slow.on;
  __opening(); __click(r.x, r.y - 16); let vx = 0; for (let i = 0; i < 6; i++) { __step(1); vx = Math.max(vx, Math.abs(p.vx)); }
  const res = { on0, onAfter: g.slow.on, lock: g.slow.lock, vx: Math.round(vx), hits: r.hits };
  __key('ShiftLeft', false); __step(2); return res;
});
check("a cut in Kit's slow time throws Kit back hard and snaps the slow off", sh.on0 && !sh.onAfter && sh.lock && sh.vx >= 250 && sh.hits === 2, sh);

const kill = await ev(() => {
  const { p, r, g } = __setup(240, 300); r.plan = 0; r.gapT = 0; // 'rush'
  const n = (() => { for (let i = 0; i < 120; i++) { if (g.state === 'dead') return i; __step(1); } return -1; })();
  return { died: n >= 0, frames: n, by: g.kitDeath && g.kitDeath.cause };
});
check('his cut kills Kit (a slice death)', kill.died && (!kill.by || kill.by === 'slice'), kill);
const rs = await ev(() => { const g = __game; __step(30); __click(240, 200); for (let i = 0; i < 200 && g.state !== 'play'; i++) __step(1); __step(2); return { state: g.state, hits: g.ronin.hits, rstate: g.ronin.state }; });
check('after the restart the whole fight starts over (no hits on him)', rs.state === 'play' && rs.hits === 0, rs);

const fin = await ev(() => {
  const g = __game; let { p, r } = __setup(300, 318); r.hits = 4;
  __opening(); const d = __cut(r); const parting = r.state;
  let line = null, left = -1;
  for (let i = 0; i < 60 * 8; i++) { __step(1); if (r.line && !line) line = r.line.s; if (r.gone) { left = i; break; } }
  for (let i = 0; i < 180 && g.state !== 'end'; i++) __step(1);
  return { d, parting, line, left, gone: r.gone, state: g.state };
});
check('the 5th cut: they part, he says his line, runs off, and the game ends', fin.d === 1 && fin.parting === 'parting' && fin.line === 'WE CAN CONTINUE THIS ANOTHER TIME..' && fin.gone && fin.state === 'end', fin);
await shot(page, 'ronin-end');
check('no page errors', !errors.length, errors.slice(0, 3));
await browser.close(); server.close();
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  vacuous run: only ${checks} of ${MIN_CHECKS} checks ran`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
