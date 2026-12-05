// Audio settings. Title SETTINGS and the pause
// menu's SETTINGS both show master / music / sound-effect sliders and MUTE ALL; keys and the pointer move a slider; the
// mix and mute reach the audio engine; the values survive a reload. Title SETTINGS also has QUALITY (art x3 / x1).
// Usage: node tools/e2e-settings.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let fails = 0, checks = 0; const MIN_CHECKS = 11; // vacuous-truth guard (tools/lint.mjs test-guard)
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const ctx = await browser.newContext(); const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(base + 'index.html?test&art=1');
await page.waitForFunction(() => window.__game && window.__step && window.__menuItems, null, { timeout: 60000 });
// music and sound default to 0.5 (were 1); a saved choice is kept
const vol0 = await page.evaluate(() => ({ music: __game.settings.music, sfx: __game.settings.sfx, mix: __audio().debug() }));
await page.evaluate(() => localStorage.setItem('small-change-settings', JSON.stringify({ music: 0.9, sfx: 0.7 }))); await page.reload();
await page.waitForFunction(() => window.__game && window.__step && window.__menuItems, null, { timeout: 60000 });
const vol1 = await page.evaluate(() => ({ music: __game.settings.music, sfx: __game.settings.sfx }));
await page.evaluate(() => localStorage.removeItem('small-change-settings')); await page.reload();
await page.waitForFunction(() => window.__game && window.__step && window.__menuItems, null, { timeout: 60000 });
check('music and sound start at half (0.5), and a volume the player saved is kept', vol0.music === 0.5 && vol0.sfx === 0.5 && vol1.music === 0.9 && vol1.sfx === 0.7, { vol0, vol1 });
const k = (c) => page.evaluate((c) => { window.dispatchEvent(new KeyboardEvent('keydown', { code: c })); __step(1); window.dispatchEvent(new KeyboardEvent('keyup', { code: c })); __step(1); }, c);
// title: SETTINGS page
const t = await page.evaluate(() => { const g = __game; g.menu = { page: 'settings', sel: 0 }; __step(2); return { ids: __menuItems().map((i) => i.id), sliders: __menuItems().filter((i) => i.slider).map((i) => i.id), master: g.settings.master }; });
check('title SETTINGS has master, music and sound sliders and MUTE ALL', ['master', 'music', 'sfx'].every((x) => t.sliders.includes(x)) && t.ids.includes('mute'), t);
await k('KeyA'); await k('KeyA');
const a = await page.evaluate(() => ({ master: __game.settings.master, vol: __audio().debug().volume }));
check('A twice on MASTER lowers it by 0.2 and the engine volume follows', Math.abs(a.master - (t.master - 0.2)) < 0.01 && Math.abs(a.vol - a.master) < 0.01, { before: t.master, ...a });
// pointer: press on the music bar near its left end
const d = await page.evaluate(() => {
  const g = __game; g.menu.sel = 1; __step(1);
  const canvas = document.querySelector('canvas'), r = canvas.getBoundingClientRect();
  return { r: { x: r.x, y: r.y, w: r.width, h: r.height } };
});
// row geometry from the game: settings rows are 240 wide, centred, from y 76, 19 apart; the bar starts 122 px in
const sx = (x) => d.r.x + x / 480 * d.r.w, sy = (y) => d.r.y + y / 270 * d.r.h, rowX = (480 - 240) / 2;
await page.mouse.move(sx(rowX + 122 + 76 * 0.25), sy(76 + 19 + 7)); await page.mouse.down(); await page.evaluate(() => __step(2));
await page.mouse.move(sx(rowX + 122 + 76 * 0.75), sy(76 + 19 + 7)); await page.evaluate(() => __step(2)); await page.mouse.up(); await page.evaluate(() => __step(1));
const mu = await page.evaluate(() => __game.settings.music);
check('dragging on the MUSIC bar sets music to where the pointer is (about 75%)', Math.abs(mu - 0.75) <= 0.06, { music: mu });
await page.evaluate(() => { __game.menu.sel = __menuItems().findIndex((i) => i.id === 'mute'); __step(1); });
await k('Enter');
const m = await page.evaluate(() => ({ mute: __game.settings.mute, engine: __audio().debug().muted }));
check('MUTE ALL mutes the audio engine', m.mute === true && m.engine === true, m);
await k('Enter'); // unmute again
// persists across a reload (test builds read saved settings too)
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('small-change-settings') || '{}'));
check('settings are saved', Math.abs(saved.music - mu) < 0.01 && saved.mute === false && Math.abs(saved.master - a.master) < 0.01, saved);
// pause menu: SETTINGS opens the same page, Esc goes back to the pause menu, not to the game
await page.goto(base + 'index.html?play&test&zone=1-1&art=1');
await page.waitForFunction(() => window.__game && window.__step, null, { timeout: 60000 });
const p = await page.evaluate(() => {
  const g = __game, kk = (c) => { window.dispatchEvent(new KeyboardEvent('keydown', { code: c })); __step(1); window.dispatchEvent(new KeyboardEvent('keyup', { code: c })); __step(1); };
  const kept = { music: g.settings.music };
  kk('Escape'); const paused = g.paused;
  g.pauseSel = 1; kk('Enter'); const page1 = g.menu && g.menu.page, inPause = !!(g.menu && g.menu.inPause), rows = __menuItems().map((i) => i.id);
  kk('Escape'); const back = { paused: g.paused, menu: g.menu };
  return { kept, paused, page1, inPause, rows, back };
});
check('the saved music level is back after a reload', Math.abs(p.kept.music - mu) < 0.01, p.kept);
check('pause > SETTINGS opens the audio settings; Esc returns to the pause menu', p.paused && p.page1 === 'settings' && p.inPause && p.rows.includes('master') && p.rows.includes('mute') && p.back.paused === true && p.back.menu === null, p);
// QUALITY: a title-only row; LOW saved = the game loads at art x1, HIGH = art x3. Real loop (no
// &test, which always runs art 1), so the saved choice is what decides.
await page.goto(base + 'index.html?test&art=1');
await page.waitForFunction(() => window.__game && window.__menuItems, null, { timeout: 60000 });
const qRows = await page.evaluate(() => { __game.menu = { page: 'settings', sel: 0 }; const t = __menuItems().map((i) => i.id); window.__q1 = __menuItems().find((i) => i.id === 'quality').s; __game.menu = { page: 'settings', sel: 0, inPause: true }; return { title: t, pause: __menuItems().map((i) => i.id) }; });
const lowLabel = await page.evaluate(() => window.__q1);
check('title SETTINGS has QUALITY; the pause menu does not (it reloads the page)', qRows.title.includes('quality') && !qRows.pause.includes('quality'), qRows);
const artAt = async (q) => { await page.evaluate((q) => localStorage.setItem('sandy-quality', q), q); await page.goto(base + 'index.html?play'); await page.waitForFunction(() => window.__game && window.__art, null, { timeout: 120000 }); return page.evaluate(() => window.__art); };
const lo = await artAt('low'), hi = await artAt('high'), auto = await artAt('auto-low');
check('QUALITY LOW loads at art x1 and HIGH at art x3', lo === 1 && hi === 3, { lo, hi });
// HD is the default and LOW POWER is the player's choice: the game's old
// auto-low (dropping a slow device to x1 by itself) is ignored, and with nothing saved the game is HD
await page.evaluate(() => localStorage.removeItem('sandy-quality')); await page.goto(base + 'index.html?play'); await page.waitForFunction(() => window.__game && window.__art, null, { timeout: 120000 });
const dflt = await page.evaluate(() => window.__art);
check('HD by default, an old auto-low is ignored, and at art x1 the row reads LOW POWER', dflt === 3 && auto === 3 && /QUALITY\s+LOW POWER$/.test(lowLabel), { dflt, auto, lowLabel });
await page.evaluate(() => localStorage.removeItem('sandy-quality'));
check('no page errors', errors.length === 0, errors.slice(0, 3));
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close(); process.exitCode = fails ? 1 : 0;
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); process.exitCode = 1; }
