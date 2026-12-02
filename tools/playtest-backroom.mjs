// Critic playthrough of the backroom with real key input. node play.mjs <root> <outDir> [variant]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW);
const root = path.resolve(process.argv[2]), out = path.resolve(process.argv[3]); const variant = process.argv[4] || 'hide';
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://localhost:${server.address().port}/?play&test&room=backroom&entry=vent`);
await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
await page.evaluate(() => { Object.assign(__game.player.abilities, { slide: true, walljump: true, grapple: true }); });
const step = (n) => page.evaluate((k) => window.__step(k), n);
const st = () => page.evaluate(() => ({ t: +__game.time.toFixed(2), state: __game.state, ended: __game.ended, msg: __game.msg, coins: __game.coins,
  p: { x: Math.round(__game.player.x), y: Math.round(__game.player.y), g: __game.player.grounded, vis: +(__game.player.visibility || 0).toFixed(2), hid: __game.player.hidden },
  e: __game.enemies.map((e) => `${e.kind[0]}${Math.round(e.x)}${e.facing > 0 ? '>' : '<'}${e.state}${e.seeing ? '!' : ''}${e.sus.toFixed(1)}`),
  hk: { taken: __game.room.hooks.state.taken, alarm: __game.room.hooks.state.alarm, prog: +__game.room.hooks.state.progress.toFixed(2) } }));
const kb = page.keyboard; const log = []; let caughtCount = 0, lastState = 'play';
const watch = async () => { const s = await st(); if (s.state === 'caught' && lastState !== 'caught') { caughtCount++; log.push('CAUGHT ' + JSON.stringify(s)); } lastState = s.state; return s; };
const shot = (n) => page.screenshot({ path: path.join(out, n + '.png') });
async function until(fn, max, every = 5) { for (let i = 0; i < max; i += every) { await step(every); const s = await watch(); if (fn(s)) return s; } return null; }

await step(120); let s = await watch(); log.push('landed ' + JSON.stringify(s));
await shot('p1-loft');
// B: wait for the patrol enforcer to walk away (facing left, x<720)
s = await until((s) => /^e\d+<patrol/.test(s.e[1]) && parseInt(s.e[1].slice(1)) < 720, 1800);
log.push('drop window ' + JSON.stringify(s));
const goTo = async (x) => { const k = x < (await st()).p.x ? 'ArrowLeft' : 'ArrowRight'; await kb.down(k); await until((s) => Math.abs(s.p.x - x) < 3, 300, 1); await kb.up(k); };
const drop = async () => { await kb.down('ArrowDown'); await kb.down('Space'); await step(3); await kb.up('Space'); await kb.up('ArrowDown'); await step(30); };
await goTo(846); await step(5);
for (let i = 0; i < 4; i++) { s = await watch(); if (s.p.y >= 192) break; await drop(); }
s = await watch(); log.push('down to ' + JSON.stringify(s.p));
await kb.down('ShiftLeft');
await goTo(821); await kb.up('ShiftLeft'); await step(5);
s = await watch(); log.push('at safe ' + JSON.stringify(s));
await kb.down('KeyE'); await step(40); await shot('p2-cracking'); s = await until((s) => s.hk.taken, 300, 2); await kb.up('KeyE');
log.push('cracked ' + JSON.stringify(s)); await step(20); await shot('p3-alarm');
if (variant === 'run') {
  // the naive player: hear 'OUT THE BACK DOOR' and run left
  await kb.down('ArrowLeft'); s = await until((s) => s.ended || s.state === 'caught', 900, 5); await kb.up('ArrowLeft');
  log.push('naive run ' + JSON.stringify(s));
} else {
  await kb.down('ArrowRight');
  for (let i = 0; i < 8; i++) { await kb.down('Space'); await step(14); await kb.up('Space'); await step(16); s = await watch(); if (s.p.y <= 145 && s.p.g) break; }
  await kb.up('ArrowRight'); log.push('perched ' + JSON.stringify(s));
  await kb.down('ArrowLeft'); await until((s) => s.p.x < 800, 60, 1); await kb.up('ArrowLeft');
  await step(30); await shot('p4-perch');
  let m = 0; s = await until((s) => { if (++m % 12 === 0) log.push('  wait ' + JSON.stringify(s)); return s.e.every((x) => !/chase/.test(x)); }, 1800, 10); log.push('lost them ' + JSON.stringify(s));
  // wait for search to end so they walk home, then go
  s = await until((s) => s.e.every((x) => !/search|chase/.test(x)), 600, 10); log.push('returning ' + JSON.stringify(s));
  await kb.down('ArrowLeft'); let n = 0;
  s = await until((s) => { if (++n % 12 === 0) log.push('  run ' + JSON.stringify(s)); return s.ended || s.state === 'caught'; }, 1200, 5);
  await shot('p5-run'); await kb.up('ArrowLeft'); log.push('end of run ' + JSON.stringify(s));
}
await step(60); s = await watch(); await shot('p6-final'); log.push('final ' + JSON.stringify(s));
console.log(log.join('\n')); console.log('caught', caughtCount, 'errors', JSON.stringify(errors));
await browser.close(); server.close();
