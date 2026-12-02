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
  async 'pickpocket from behind works and stays quiet'(S) {
    // enforcer 0 patrols right from x=300; Kit sneaks up behind holding E
    await S.set(() => { __game.player.x = 270; });
    await S.down('Shift'); await S.down('ArrowRight'); await S.down('e');
    let got = false, prompt = false;
    for (let i = 0; i < 180 && !got; i++) {
      await S.step(2);
      const st = await S.g(() => ({ c: __game.coins, t: !!__game.player.stealTarget }));
      prompt = prompt || st.t; got = st.c > 0;
    }
    await S.up('e'); await S.up('ArrowRight'); await S.up('Shift');
    const e = await S.g(() => ({ loot: __game.enemies[0].loot, state: __game.enemies[0].state, coins: __game.coins }));
    return { pass: got && prompt && e.loot === 0 && e.state !== 'chase', detail: { prompt, ...e } };
  },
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
    await S.set(() => { __game.player.x = 420; __game.enemies[0].x = 330; __game.enemies[0].facing = 1; });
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
  async 'shadow plus sneaking lets you pass close behind a guard'(S) {
    // enforcer 2 stands at 1150 facing left (-1); Kit approaches from his back (right side) in the dark
    await S.set(() => { __game.player.x = 1250; const e = __game.enemies[2]; e.turnEvery = 0; e.turnT = 0; e.face = -1; e.facing = -1; });
    await S.down('Shift'); await S.down('ArrowLeft');
    let worst = 0;
    for (let i = 0; i < 70; i++) { await S.step(2); worst = Math.max(worst, await S.g(() => __game.enemies[2].sus)); }
    await S.up('ArrowLeft'); await S.up('Shift');
    const st = await S.g(() => ({ e: __game.enemies[2].state, x: __game.player.x, vis: __game.player.visibility }));
    return { pass: st.e === 'patrol' && worst < 0.5, detail: { ...st, worstSus: worst } };
  },
  async 'running through a puddle makes noise; sneaking through it does not'(S) {
    // puddle 960..1080, enforcer 2 at 1150 facing left would hear it
    await S.set(() => { __game.player.x = 940; const e = __game.enemies[2]; e.turnEvery = 0; e.facing = 1; e.face = 1; e.x = e.x0 = 1085; });
    await S.down('Shift'); await S.down('ArrowRight'); await S.secs(1.6); await S.up('ArrowRight'); await S.up('Shift');
    const quiet = await S.g(() => __game.enemies[2].state);
    await S.set(() => { __game.player.x = 940; });
    await S.down('ArrowRight'); await S.secs(0.9); await S.up('ArrowRight');
    const loud = await S.g(() => ({ s: __game.enemies[2].state, sus: __game.enemies[2].sus }));
    return { pass: quiet === 'patrol' && (loud.s !== 'patrol' || loud.sus > 0.2), detail: { quiet, loud } };
  },
  async 'hiding behind a tarp makes Kit hidden'(S) {
    await S.set(() => { __game.player.x = 607; __game.player.y = 224; });
    await S.step(10);
    const st = await S.g(() => ({ hidden: __game.player.hidden }));
    return { pass: st.hidden, detail: st };
  },
  async 'boots unlock slide, slide fits under the gate, exit leaves the market'(S) {
    await S.set(() => { __game.player.x = 1300; __game.player.y = 224; });
    await S.down('ArrowRight'); await S.secs(1.2);
    const blocked = await S.g(() => __game.player.x);
    await S.up('ArrowRight');
    await S.set(() => { __game.player.x = 860; __game.player.y = 150; });
    await S.step(20);
    const has = await S.g(() => __game.player.abilities.slide);
    await S.set(() => { __game.player.x = 1300; __game.player.y = 224; });
    await S.down('ArrowRight'); await S.step(8); await S.press('s'); await S.secs(1.5); await S.up('ArrowRight');
    const end = await S.g(() => ({ x: __game.player.x, state: __game.state, room: __game.room.id, msg: __game.msg }));
    return { pass: blocked < 1330 && has && (end.x > 1360 || end.room !== 'market' || end.state === 'door'), detail: { blocked, has, end } };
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
