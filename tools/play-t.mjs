// Cold-play driver for the Triad Tower: plays a room from its arrival entry with real Playwright keyboard and mouse,
// driven by a plain script of inputs, and saves screenshots. Deterministic (the game steps 60 frames per second of
// script time), so a script can be replayed and extended. Usage:
//   PW=... node tools/play-t.mjs <room> <entry> <script.txt> <outDir>
// Script lines:  down <Key> | up <Key> | wait <frames> | tap <Key> <frames> | click <screenX> <screenY> (960x540)
//                | shot <name> | # comment.   Keys: ArrowLeft ArrowRight ArrowUp ArrowDown Space ShiftLeft KeyF
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const [room, entry, scriptFile, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.goto(`http://localhost:${server.address().port}/?play&test&room=${room}&entry=${entry}`);
await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
const step = (n) => page.evaluate((k) => { for (let i = 0; i < k; i++) window.__step(1); }, n);
for (const raw of fs.readFileSync(scriptFile, 'utf8').split('\n')) {
  const [cmd, a, b] = raw.trim().split(/\s+/);
  if (!cmd || cmd.startsWith('#')) continue;
  if (cmd === 'down') await page.keyboard.down(a);
  else if (cmd === 'up') await page.keyboard.up(a);
  else if (cmd === 'wait') await step(+a);
  else if (cmd === 'tap') { await page.keyboard.down(a); await step(+b || 4); await page.keyboard.up(a); }
  else if (cmd === 'click') { await page.mouse.move(+a, +b); await step(1); await page.mouse.down(); await step(3); await page.mouse.up(); }
  else if (cmd === 'shot') await page.screenshot({ path: path.join(outDir, a + '.png') });
}
await page.screenshot({ path: path.join(outDir, 'final.png') });
console.log('room now:', await page.evaluate(() => __game.room.name || __game.room.id), await page.evaluate(() => (__game.ended ? '(game ended)' : '')));
await browser.close(); server.close();
