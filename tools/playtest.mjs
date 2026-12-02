// Deterministic playthrough tests. Each scenario loads the game in ?test mode (no real-time loop), holds keys,
// advances exact frames with __step(n), and asserts explicit game state. Usage: node tools/playtest.mjs [filter]
// Needs: export PW=/opt/node-tools/node_modules/playwright/index.js (or a local playwright).
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const shots = process.env.SHOTS || path.join(root, 'test-results');
fs.mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function session(query) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base + '?play&test&' + query);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  const S = {
    page, errors,
    step: (n) => page.evaluate((k) => window.__step(k), n),
    secs: (s) => page.evaluate((k) => window.__step(k), Math.round(s * 60)),
    down: (k) => page.keyboard.down(k), up: (k) => page.keyboard.up(k),
    press: async (k) => { await page.keyboard.down(k); await S.step(1); await page.keyboard.up(k); },
    g: (fn) => page.evaluate(fn),
    set: (fn) => page.evaluate(fn),
    shot: (name) => page.screenshot({ path: path.join(shots, name + '.png') }),
  };
  return S;
}
const near = (a, b, d) => Math.abs(a - b) <= d;

const scenarios = {
  async 'pickpocket from the front is impossible'(S) {
    // enforcer 0 walks right toward Kit standing in front of him
    await S.set(() => { __game.player.x = 330; });
    await S.down('e');
    let sawPrompt = false;
    for (let i = 0; i < 20; i++) { await S.step(1); sawPrompt = sawPrompt || await S.g(() => !!__game.player.stealTarget); }
    await S.up('e');
    return { pass: !sawPrompt && (await S.g(() => __game.coins)) === 0, detail: { sawPrompt } };
  },
  async 'standing in the streetlight gets you spotted, chased, caught, and sent back'(S) {
    await S.set(() => { __game.player.x = 500; __game.enemies[0].x = 420; __game.enemies[0].facing = 1; });
    const seq = [];
    for (let i = 0; i < 360; i++) {
      await S.step(2);
      const st = await S.g(() => `${__game.state}:${__game.enemies[0].state}`);
      if (seq[seq.length - 1] !== st) seq.push(st);
      if (st.startsWith('play') && seq.some((s) => s.startsWith('caught'))) break;
    }
    const p = await S.g(() => ({ x: __game.player.x, state: __game.state }));
    const pass = seq.some((s) => s.endsWith('suspicious') || s.endsWith('chase')) && seq.some((s) => s.startsWith('caught')) && p.state === 'play' && near(p.x, 60, 2);
    return { pass, detail: { seq, respawnX: p.x } };
  },
  async 'hiding behind a tarp makes Kit hidden'(S) {
    await S.set(() => { __game.player.x = 607; __game.player.y = 224; });
    await S.step(10);
    const st = await S.g(() => ({ hidden: __game.player.hidden }));
    return { pass: st.hidden, detail: st };
  },
  async 'UX: low gate says too low without boots, dash under with boots'(S) {
    await S.set(() => { __game.player.x = 1310; __game.player.y = 224; __game.player.abilities.dash = false; });
    await S.down('ArrowRight'); await S.secs(0.6);
    const before = await S.g(() => __game.prompts.map((q) => q.id));
    await S.set(() => { __game.player.abilities.dash = true; }); await S.step(2);
    const after = await S.g(() => __game.prompts.map((q) => q.id));
    await S.shot('ux-slide'); await S.up('ArrowRight');
    return { pass: before.includes('slide-locked') && after.includes('slide'), detail: { before, after } };
  },
  async 'UX: wall jump prompt appears when pressed against a wall in the air'(S) {
    await S.set(() => { const p = __game.player; p.abilities.walljump = true; p.x = 1316; p.y = 110; p.vy = 0; });
    await S.down('ArrowRight');
    let ids = [];
    for (let i = 0; i < 40 && !ids.includes('walljump'); i++) { await S.step(1); ids = await S.g(() => __game.prompts.map((q) => q.id)); }
    await S.down('Space'); await S.step(2); await S.up('Space');
    const jumped = await S.g(() => ({ vx: __game.player.vx, vy: __game.player.vy, used: __game.used.walljump || 0 }));
    await S.up('ArrowRight');
    return { pass: ids.includes('walljump') && jumped.vy < 0 && jumped.vx < 0 && jumped.used === 1, detail: { ids, jumped } };
  },
  async '[roofs] UX: hovering a reachable sign shows the grapple prompt and a hot crosshair'(S) {
    await S.set(() => { __game.player.abilities.grapple = true; __game.player.x = 320; });
    await S.step(200);
    const c = await S.g(() => ({ cam: __game.cam, s: __game.room.grapplePoints[0] }));
    await S.page.mouse.move((c.s.x + 6 - c.cam.x) * 2, (c.s.y + 19 - c.cam.y) * 2);
    await S.step(3);
    const st = await S.g(() => ({ ids: __game.prompts.map((q) => q.id), aim: !!__game.player.aimTarget, mouseAim: __game.player.mouseAimT > 0 }));
    await S.shot('ux-grapple');
    return { pass: st.ids.includes('grapple') && st.aim && st.mouseAim, detail: st };
  },
  async 'UX: guards lose you after you break line of sight, then search and go back'(S) {
    // enforcer 0 already chasing; Kit runs away into the dark; lookout moved out of the way
    await S.set(() => {
      const L = __game.enemies[1]; L.x = L.x0 = 1400; L.patrol = null;
      const e = __game.enemies[0]; e.x = 400; e.state = 'chase'; e.sus = 1; e.lostT = 0; e.lastSeen = { x: 470, y: 224 }; e.facing = 1;
      __game.player.x = 470; __game.player.y = 224;
    });
    await S.down('ArrowRight');
    const seq = []; let meter = false;
    for (let i = 0; i < 600; i++) {
      await S.step(2);
      const st = await S.g(() => ({ s: __game.enemies[0].state, lost: __game.enemies[0].lostT, game: __game.state, pop: __game.popups.map((q) => q.s) }));
      if (st.s === 'chase' && st.lost > 0.3) meter = true;
      if (seq[seq.length - 1] !== st.s) seq.push(st.s);
      if (st.pop.includes('LOST YOU') && !seq.includes('popup')) seq.push('popup');
      if (i === 120) await S.up('ArrowRight');
      if (st.game === 'caught' || seq.includes('patrol') && seq.length > 3) break;
    }
    await S.up('ArrowRight');
    const g = await S.g(() => __game.state);
    return { pass: g === 'play' && meter && seq.includes('popup') && seq.includes('search') && (seq.includes('return') || seq.includes('patrol')), detail: { seq, meter, g } };
  },
  async 'UX: H pauses with the controls screen, H again resumes'(S) {
    const t0 = await S.g(() => __game.time);
    await S.press('KeyH');
    await S.step(30);
    const p1 = await S.g(() => ({ paused: __game.paused, t: __game.time }));
    await S.shot('ux-paused');
    await S.press('KeyH'); await S.step(30);
    const p2 = await S.g(() => ({ paused: __game.paused, t: __game.time }));
    return { pass: p1.paused && Math.abs(p1.t - t0) < 0.05 && !p2.paused && p2.t > p1.t + 0.3, detail: { t0, p1, p2 } };
  },
};

const filter = process.argv[2] || '';
let fails = 0;
for (const [name, fn] of Object.entries(scenarios)) {
  if (filter && !name.includes(filter)) continue;
  const room = name.match(/^\[(\w+)\]/)?.[1];
  const S = await session(room ? `room=${room}` : '');
  let r;
  try { r = await fn(S); } catch (e) { r = { pass: false, detail: String(e) }; }
  if (S.errors.length) { r.pass = false; r.detail = { ...r.detail, errors: S.errors.slice(0, 3) }; }
  if (!r.pass) fails++;
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(r.detail)}`);
  await S.page.close();
}
await browser.close(); server.close();
process.exit(fails ? 1 : 0);
