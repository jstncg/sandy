// Speedrun leaderboard checks (Justin, Dec 4: usernames, a global leaderboard every time, "just a timer for speed").
// 1. names: the word filter and the name rules (src/game/names.js), no browser.
// 2. game UI with made-up boards (?scoresmock): the sign-up box takes typed keys (the menu under it doesn't move), a
//    stage start opens a run, a stage clear lands on the stage's fastest board.
// 3. the real Worker (worker/index.js) under `wrangler dev` with a throwaway local D1: the light guards, then the
//    built game on the same origin signs up through its box and gets a stage time onto the board.
// Usage: node tools/e2e-scores.mjs [outDir]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { nameProblem } from '../src/game/names.js';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/scores'); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const MIN_CHECKS = 36;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail ?? '')}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 1. names ----------
const bad = ['SH1TTT', 'xxfuuckxx', 'N1GGA', 'FAAGGOT', 'ASS', 'p0rn', 'ADMIN', 'ab', '1234', 'hello world', 'KITKITKITKITKIT'];
const good = ['KITFAN', 'PASS', 'GRAPE', 'PEACOCK', 'BOB', 'BACON', 'CLASSIC', 'RACCOON', 'NEONRAT9'];
check('the filter blocks swears, slurs, look-alikes, short, all-digit, reserved, spaces and too-long names', bad.every((n) => nameProblem(n)), bad.filter((n) => !nameProblem(n)));
check('ordinary names that contain a blocked word pass', good.every((n) => !nameProblem(n)), good.filter((n) => nameProblem(n)).map((n) => n + ': ' + nameProblem(n)));

// ---------- 2. game UI, made-up boards ----------
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
const press = (code) => page.evaluate((c) => { window.dispatchEvent(new KeyboardEvent('keydown', { code: c })); __step(1); window.dispatchEvent(new KeyboardEvent('keyup', { code: c })); __step(1); }, code);
await page.goto(base + 'index.html?test&saves&scoresmock&signup');
await page.evaluate(() => localStorage.clear());
await page.goto(base + 'index.html?test&saves&scoresmock&signup');
await page.waitForFunction(() => window.__game && window.__step);
await page.evaluate(() => __step(5));
let st = await page.evaluate(() => ({ entry: !!__scores.S.entry, sel: __game.menu && __game.menu.sel }));
check('a player with no name sees the sign-up box on the title', st.entry, st);
await page.keyboard.type('kit s'); await page.evaluate(() => __step(2));
st = await page.evaluate(() => ({ text: __scores.S.entry.text, sel: __game.menu.sel }));
check('typed letters go into the box upper-cased (no space), and S does not move the menu under it', st.text === 'KITS' && st.sel === 1, st);
for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');
await page.keyboard.type('SH1TKIT'); await page.keyboard.press('Enter'); await page.evaluate(() => __step(2));
st = await page.evaluate(() => ({ err: __scores.S.entry && __scores.S.entry.err, me: __scores.S.me }));
check('a filtered name is refused in the box with a reason', st.err === 'PICK ANOTHER NAME' && !st.me, st);
for (let i = 0; i < 7; i++) await page.keyboard.press('Backspace');
await page.keyboard.type('KITFAN'); await page.keyboard.press('Enter'); await page.evaluate(() => __step(2)); await sleep(50); await page.evaluate(() => __step(2));
st = await page.evaluate(() => ({ entry: !!__scores.S.entry, me: __scores.S.me && __scores.S.me.name, saved: JSON.parse(localStorage.getItem('sandy-player') || 'null'), items: __menuItems().map((i) => i.s) }));
check('a good name signs up, is saved, closes the box and shows in the menu', !st.entry && st.me === 'KITFAN' && st.saved && st.saved.name === 'KITFAN' && st.items.includes('NAME: KITFAN'), st);
await page.screenshot({ path: path.join(out, 'title.png') });
await page.reload(); await page.waitForFunction(() => window.__game && window.__step); await page.evaluate(() => __step(5));
st = await page.evaluate(() => ({ entry: !!__scores.S.entry, me: __scores.S.me && __scores.S.me.name }));
check('next launch remembers the name and does not ask again', !st.entry && st.me === 'KITFAN', st);
await page.evaluate(() => { const g = __game; g.menu = { page: 'levels', sel: 0 }; g.menu.sel = __menuItems().findIndex((i) => i.id === 'floor' && i.n === 1); }); await press('Enter'); // stage 1 from Level Select (NEW GAME starts the untimed training, e2e-training) await page.evaluate(() => __step(60)); await sleep(30);
st = await page.evaluate(() => ({ state: __game.state, run: __scores.S.run }));
check('starting a stage opens a run for it', st.state === 'play' && st.run && st.run.stage === 1 && st.run.id === 'mock', st);
await page.evaluate(() => { __game.floor.t = 83.4; __step(1); });
await page.screenshot({ path: path.join(out, 'play.png') });
// stage clear the real way: past the last zone, advanceZone writes the results card and calls finishRun
await page.evaluate(() => { const fl = __game.floor; fl.t = 141.3; __advanceZone(fl.def.zones.length); });
await sleep(30); await page.evaluate(() => __step(2));
st = await page.evaluate(() => ({ state: __game.state, last: __scores.S.last, me: __scores.S.stage[1] && __scores.S.stage[1].me, n: __scores.S.stage[1].time.length }));
check('a cleared stage sends its time (only its time) and lands on that stage board', st.state === 'results' && st.last && st.last.state === 'sent' && Math.round(st.last.timeMs) === 141300 && !('score' in st.last) && st.me && st.me.rank === 11 && st.me.time === 141300, st);
await page.evaluate(() => { const fl = __game.floor; __game.state = 'play'; fl.t = 50.2; __scores.startRun(1); }); await sleep(30);
await page.evaluate(() => { __advanceZone(__game.floor.def.zones.length); }); await sleep(30); await page.evaluate(() => __step(2));
st = await page.evaluate(() => ({ me: __scores.S.stage[1].me, top: __scores.S.stage[1].time[0] }));
check('a faster run goes to the top of the fastest board', st.me && st.me.rank === 1 && st.top.name === 'KITFAN' && st.top.time === 50200, st);
await page.screenshot({ path: path.join(out, 'results.png') });
// the LEADERBOARD page (Justin, Dec 5): a click on the title's full-run panel expands into every board
await page.evaluate(() => { __game.state = 'title'; __game.menu = null; __step(3); });
st = await page.evaluate(() => ({ items: __menuItems().map((i) => i.id) }));
check('the main menu has a LEADERBOARD item', st.items.includes('board'), st);
await page.evaluate(() => {
  const c = document.getElementById('game'), r = c.getBoundingClientRect(), o = { clientX: r.left + 300 / 480 * r.width, clientY: r.top + 130 / 270 * r.height, button: 0, bubbles: true };
  c.dispatchEvent(new MouseEvent('mousemove', o)); __step(1); c.dispatchEvent(new MouseEvent('mousedown', o)); __step(1); window.dispatchEvent(new MouseEvent('mouseup', o)); __step(2);
});
st = await page.evaluate(() => ({ page: __game.menu.page, items: __menuItems().map((i) => i.s) }));
check('clicking the full-run panel opens the LEADERBOARD page: the full run, stages 1-4, the Collector and ??? (the Ronin)', st.page === 'board' && st.items.join() === 'FULL RUN,1 GOM MARKET,2 THE STACKS,3 SKYLINE,4 TRIAD TOWER,THE COLLECTOR,???,BACK', st);
const shown = [];
for (let i = 0; i < 7; i++) { shown.push(await page.evaluate(() => { __step(1); return __game.menu.shown ?? 'run'; })); await press('ArrowDown'); }
check('moving down the list shows each board in turn', shown.join() === 'run,1,2,3,4,5,6', shown);
st = await page.evaluate(() => ({ r1: __scores.record(1), r5: __scores.record(5), top5: __scores.S.stage[5].time[0].time, run: __scores.record('run'), runTop: __scores.S.overall.top[0] }));
check("each row shows that board's record: your 50.2 s on stage 1, the Collector's fastest, the fastest complete run", st.r1 === 50200 && st.r5 === st.top5 && st.run === st.runTop.time && st.runTop.stages === 5, st);
await page.evaluate(() => { __game.menu.sel = 5; __step(2); });
await page.screenshot({ path: path.join(out, 'leaderboard-collector.png') });
await press('Escape');
st = await page.evaluate(() => __game.menu.page);
check('Esc goes back to the main menu', st === 'main', st);
check('no page errors in the UI run', errors.length === 0, errors);
await page.close(); server.close();

// ---------- 3. the real Worker ----------
const port = 8800 + Math.floor(Math.random() * 150);
const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'sandy-d1-'));
spawnSync('node', [path.join(root, 'tools/build.mjs')], { cwd: root });
const wr = spawn('npx', ['--yes', 'wrangler@4', 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', persist, '--log-level', 'warn'], { cwd: root, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let wlog = ''; wr.stdout.on('data', (d) => (wlog += d)); wr.stderr.on('data', (d) => (wlog += d));
const B = `http://127.0.0.1:${port}/api/`;
const api = async (p, body, token) => { const r = await fetch(B + p, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { headers: token ? { 'x-sandy-token': token } : {} }); return { code: r.status, j: await r.json().catch(() => null) }; };
let up = false;
for (let i = 0; i < 90 && !up; i++) { try { up = (await fetch(B + 'board')).ok; } catch (e) { await sleep(1000); } }
check('wrangler dev serves the Worker with a local D1', up, up ? '' : wlog.slice(-600));
if (up) {
  let r = await api('signup', { name: 'KITFAN' });
  const T = r.j && r.j.token;
  check('signup returns a token', r.code === 201 && typeof T === 'string' && T.length === 48, r);
  r = await api('signup', { name: 'kitfan' }); check('a name is unique, any case', r.code === 409, r);
  r = await api('signup', { name: 'SH1T' }); check('the server runs the word filter too', r.code === 400 && r.j.error === 'PICK ANOTHER NAME', r);
  r = await api('signup', { name: 'TOOLONGNAME123' }); check('the server refuses names over 12', r.code === 400, r);
  r = await api('signup', { name: 'RIVAL' }); const T2 = r.j && r.j.token; check('a second player signs up', r.code === 201, r);
  r = await api('start', { token: 'x'.repeat(48), stage: 1 }); check('a made-up token cannot start a run', r.code === 401, r);
  r = await api('start', { token: T, stage: 9 }); check('no run on a stage that does not exist', r.code === 400, r);
  let run = (await api('start', { token: T, stage: 1 })).j.run;
  r = await api('finish', { token: T, run, stage: 1, time: 60000 });
  check('a time longer than the run has existed is refused', r.code === 422 && r.j.error === 'CLOCK MISMATCH', r);
  r = await api('finish', { token: T, run, stage: 1, time: 1000 });
  check('a run can be sent once only', r.code === 409, r);
  run = (await api('start', { token: T, stage: 1 })).j.run;
  r = await api('finish', { token: T2, run, stage: 1, time: 1000 });
  check("one player cannot send another's run", r.code === 400 && r.j.error === 'UNKNOWN RUN', r);
  run = (await api('start', { token: T, stage: 1 })).j.run;
  r = await api('finish', { token: T, run, stage: 1, time: 'fast' });
  check('a time that is not a whole number of ms is refused', r.code === 400 && r.j.error === 'BAD TIME', r);
  const runs = await Promise.all([0, 1, 2].map(() => api('start', { token: T, stage: 1 }).then((x) => x.j.run)));
  const runR = (await api('start', { token: T2, stage: 1 })).j.run;
  const run5 = (await api('start', { token: T2, stage: 5 })).j.run;
  // the game end to end on the same origin
  const gp = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const gerr = []; gp.on('pageerror', (e) => gerr.push(String(e)));
  await gp.goto(`http://127.0.0.1:${port}/?test&saves&signup`);
  await gp.waitForFunction(() => window.__game && window.__step); await gp.evaluate(() => __step(5));
  await gp.keyboard.type('KITFAN'); await gp.keyboard.press('Enter'); await gp.evaluate(() => __step(1)); await sleep(500); await gp.evaluate(() => __step(1));
  let g = await gp.evaluate(() => ({ err: __scores.S.entry && __scores.S.entry.err }));
  check('the game box shows the server refusing a taken name', g.err === 'NAME TAKEN', g);
  for (let i = 0; i < 6; i++) await gp.keyboard.press('Backspace');
  await gp.keyboard.type('NEONRAT'); await gp.keyboard.press('Enter'); await gp.evaluate(() => __step(1)); await sleep(500); await gp.evaluate(() => __step(1));
  g = await gp.evaluate(() => ({ entry: !!__scores.S.entry, me: __scores.S.me && __scores.S.me.name }));
  check('the game signs up through the real Worker', !g.entry && g.me === 'NEONRAT', g);
  await gp.evaluate(() => { const g = __game; g.menu = { page: 'levels', sel: 0 }; g.menu.sel = __menuItems().findIndex((i) => i.id === 'floor' && i.n === 1); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' })); __step(1); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Enter' })); __step(2); });
  await sleep(600);
  g = await gp.evaluate(() => ({ state: __game.state, run: __scores.S.run }));
  check('starting stage 1 in the game opens a run on the server', g.state === 'play' && g.run && /^[0-9a-f]{32}$/.test(g.run.id || ''), g);
  await sleep(6500); // the clock check: wall time on the server must cover the stage time
  r = await api('finish', { token: T, run: runs[0], stage: 1, time: 6200 });
  check('a stage time is recorded and comes back with the board', r.code === 200 && r.j.board.time[0].name === 'KITFAN' && r.j.board.me.rank === 1, r);
  r = await api('finish', { token: T, run: runs[1], stage: 1, time: 6400 });
  check('a slower time keeps the best', r.code === 200 && r.j.board.me.time === 6200, r.j && r.j.board);
  r = await api('finish', { token: T2, run: runR, stage: 1, time: 5000 });
  check('a faster player goes above', r.code === 200 && r.j.board.me.rank === 1 && r.j.board.time[1].name === 'KITFAN', r.j && r.j.board);
  r = await api('finish', { token: T2, run: run5, stage: 5, time: 6000 });
  check('another stage has its own board', r.code === 200 && r.j.board.stage === 5 && r.j.board.time.length === 1, r.j && r.j.board);
  r = await api('board?stage=6', null, T);
  check('the ??? fight has a board of its own (empty so far)', r.code === 200 && r.j.stage === 6 && r.j.time.length === 0, r.j);
  await gp.evaluate(() => { __game.floor.t = 4.1; __advanceZone(__game.floor.def.zones.length); });
  await sleep(800); await gp.evaluate(() => __step(1));
  g = await gp.evaluate(() => ({ state: __game.state, last: __scores.S.last, me: __scores.S.stage[1] && __scores.S.stage[1].me }));
  check('clearing a stage in the game sends its time and gets its rank back', g.state === 'results' && g.last && g.last.state === 'sent' && g.me && g.me.rank === 1 && g.me.name === 'NEONRAT' && g.me.time === 4100, g);
  await gp.screenshot({ path: path.join(out, 'results-live.png') });
  r = await api('board', null, T);
  check('the full-run board ranks most stages first, then total time', r.code === 200 && r.j.top.map((x) => x.name).join() === 'RIVAL,NEONRAT,KITFAN' && r.j.top[0].stages === 2 && r.j.top[0].time === 11000 && r.j.me && r.j.me.rank === 3, r.j);
  // 5 sign-up calls above, 2 from the game: the 11th in the hour from one address is refused
  const codes = []; for (let i = 0; i < 4; i++) codes.push((await api('signup', { name: 'SPAM' + 'ABCD'[i] })).code);
  check('the 11th sign-up from one address in an hour is rate limited', codes.join() === '201,201,201,429', codes);
  await gp.evaluate(() => { __game.state = 'title'; __game.menu = null; __step(2); }); await sleep(400); await gp.evaluate(() => __step(1));
  await gp.screenshot({ path: path.join(out, 'title-live.png') });
  await gp.evaluate(() => { __game.menu.sel = __menuItems().findIndex((i) => i.id === 'board'); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' })); __step(1); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Enter' })); __step(2); });
  await sleep(900); await gp.evaluate(() => __step(1));
  g = await gp.evaluate(() => { const S = __scores.S; return { page: __game.menu.page, s1: S.stage[1] && S.stage[1].time.map((x) => x.name + ':' + x.time), s5: S.stage[5] && S.stage[5].time.map((x) => x.name + ':' + x.time), s6: S.stage[6] && S.stage[6].time.length, me1: S.stage[1] && S.stage[1].me, run: S.overall && S.overall.top.length }; });
  check('the LEADERBOARD page loads every stage board from the server', g.page === 'board' && g.s1 && g.s1[0] === 'NEONRAT:4100' && g.s5 && g.s5.join() === 'RIVAL:6000' && g.s6 === 0 && g.me1 && g.me1.rank === 1 && g.run === 3, g);
  await gp.evaluate(() => { __game.menu.sel = 5; __step(2); });
  await gp.screenshot({ path: path.join(out, 'leaderboard-live.png') });
  check('no page errors against the real Worker', gerr.length === 0, gerr);
  await gp.close();
}
wr.kill('SIGTERM');
await browser.close();
fs.rmSync(persist, { recursive: true, force: true });
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  only ${checks} checks ran (< ${MIN_CHECKS})`); }
console.log(fails ? `${fails} FAILED` : 'all scoreboard checks passed');
process.exit(fails ? 1 : 0);
