// Main menu checks (Justin, Dec 3): Continue / New Game / Level Select (only stages you can reach) / Settings / Controls,
// Esc backs out of a page and never opens the pause overlay on the title, Quit to Menu lands here with Continue on,
// the secret fight shows up once the ending was seen. Step-driven (?test&saves), real DOM keys. Usage: node tools/e2e-menu.mjs [outDir]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/menu'); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0;
const MIN_CHECKS = 10;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript(() => {
  window.__press = (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code })); __step(1); window.dispatchEvent(new KeyboardEvent('keyup', { code })); __step(1); };
  window.__menu = () => { const g = __game, m = g.menu; return m && { page: m.page, sel: m.sel, state: g.state, paused: !!g.paused }; };
});
const load = async (store) => {
  await page.goto(base + 'index.html?test&saves');
  await page.evaluate((s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, store);
  await page.goto(base + 'index.html?test&saves');
  await page.waitForFunction(() => window.__game && window.__step);
  await page.evaluate(() => __step(10));
};
const items = () => page.evaluate(() => __menuItems().map((i) => ({ id: i.id, s: i.s, off: !!i.off })));

// fresh player
await load({});
let m = await page.evaluate(() => __menu());
let it = await items();
check('a fresh start opens the main menu with Continue greyed out and New Game picked', m && m.state === 'title' && m.page === 'main' && it[0].id === 'continue' && it[0].off && it[m.sel].id === 'new', { m, it: it.map((i) => i.s + (i.off ? '(off)' : '')) });
await page.screenshot({ path: path.join(out, 'menu-main.png') });
await page.evaluate(() => __press('Escape'));
m = await page.evaluate(() => __menu());
check('Esc on the title does not open the pause overlay', !m.paused && m.page === 'main', m);
await page.evaluate(() => { __press('ArrowDown'); __press('Enter'); });
m = await page.evaluate(() => __menu()); it = await items();
const floors = it.filter((i) => i.id === 'floor');
check('Level Select: only stage 1 is open on a fresh save, no secret fight', m.page === 'levels' && floors.length >= 3 && !floors[0].off && floors.slice(1).every((f) => f.off) && !it.some((i) => i.id === 'secret'), { page: m.page, it: it.map((i) => i.s + (i.off ? '(off)' : '')) });
await page.evaluate(() => __press('Escape'));
m = await page.evaluate(() => __menu());
check('Esc backs out to the main menu', m.page === 'main' && !m.paused, m);
// settings: music slider down 3 steps, saved
await page.evaluate(() => { __press('ArrowDown'); __press('ArrowDown'); __press('Enter'); });
m = await page.evaluate(() => __menu());
const before = await page.evaluate(() => __game.settings.music);
await page.evaluate(() => { __press('ArrowDown'); __press('ArrowLeft'); __press('ArrowLeft'); __press('ArrowLeft'); });
const after = await page.evaluate(() => ({ music: __game.settings.music, saved: JSON.parse(localStorage.getItem('small-change-settings') || 'null') }));
await page.screenshot({ path: path.join(out, 'menu-settings.png') });
check('Settings: the music slider steps by 10% and is saved', m.page === 'settings' && Math.abs(after.music - (before - 0.3)) < 1e-6 && after.saved && Math.abs(after.saved.music - after.music) < 1e-6, { page: m.page, before, after });
await page.evaluate(() => __press('Escape'));
// new game
await page.evaluate(() => { const g = __game; g.menu.sel = 1; __press('Enter'); __step(5); });
const ng = await page.evaluate(() => ({ state: __game.state, floor: __game.floor && __game.floor.n, saved: localStorage.getItem('small-change-floor') }));
check('New Game starts stage 1 and saves it', ng.state === 'play' && ng.floor === 1 && ng.saved === '1', ng);
// pause -> quit to menu
await page.evaluate(() => { __press('Escape'); });
const paused = await page.evaluate(() => __game.paused);
await page.evaluate(() => { __press('ArrowDown'); __press('ArrowDown'); __press('Enter'); __step(3); });
m = await page.evaluate(() => __menu()); it = await items();
check('Quit to Menu lands on the main menu with Continue on', paused && m && m.state === 'title' && m.page === 'main' && !it[0].off && m.sel === 0 && !m.paused, { paused, m, cont: it[0] });
// later save: stages 1-2 beaten, ending seen
await load({ 'small-change-progress': JSON.stringify({ beaten: [1, 2], endSeen: true, ronin: false }), 'small-change-floor': '3' });
await page.evaluate(() => { __game.menu.sel = 2; __press('Enter'); });
it = await items();
const fl = it.filter((i) => i.id === 'floor');
check('Level Select opens every beaten stage plus the next one, and the secret fight after the ending', !fl[0].off && !fl[1].off && !fl[2].off && (fl.length < 4 || fl[3].off) && it.some((i) => i.id === 'secret'), it.map((i) => i.s + (i.off ? '(off)' : '')));
await page.screenshot({ path: path.join(out, 'menu-levels.png') });
await page.evaluate(() => { const g = __game; g.menu.sel = __menuItems().findIndex((i) => i.id === 'secret'); __press('Enter'); __step(5); });
const sec = await page.evaluate(() => ({ state: __game.state, ronin: !!__game.ronin, boss: !!__game.boss, n: __game.floor.n }));
check('THE RONIN starts the secret fight', sec.state === 'play' && sec.ronin && !sec.boss && sec.n === 99, sec);
await load({ 'small-change-floor': '3' });
await page.evaluate(() => { __game.menu.sel = 0; __press('Enter'); __step(5); });
const cont = await page.evaluate(() => ({ state: __game.state, n: __game.floor.n }));
check('Continue resumes the saved stage', cont.state === 'play' && cont.n === 3, cont);
check('no page errors', errors.length === 0, errors);
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  only ${checks} checks ran (< ${MIN_CHECKS})`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close(); process.exitCode = fails ? 1 : 0;
