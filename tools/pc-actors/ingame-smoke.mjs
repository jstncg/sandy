// In-game smoke for the native bodies: the real game under ?px=1&pcbody=1 (zone 1-1), waits until the bridge has
// drawn Kit and the gang natively (window.__pxNative), then reports page errors, what was drawn, and a screenshot.
// Slow on cloud software WebGL (pass extra params such as nopasses=all to get a frame at all); a look, not a test.
//   node tools/pc-actors/ingame-smoke.mjs [--params "zone=1-1&nopasses=all"] [--out shot.png] [--wait 240]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') || p.endsWith('.mjs') ? 'text/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const t0 = Date.now();
await page.goto(base + `index.html?play&px=1&pcbody=1&${arg('--params', 'zone=1-1')}`);
let got = null;
try {
  await page.waitForFunction(() => window.__pxNative && window.__pxNative.size > 0, null, { timeout: Number(arg('--wait', 240)) * 1000, polling: 1000 });
  got = await page.evaluate(() => ({ drawn: [...window.__pxNative].map((o) => o.kind || (o === window.__game.player ? 'kit' : '?')), enemies: window.__game.enemies.map((e) => e.kind) }));
} catch (e) { got = { timeout: String(e).slice(0, 120) }; }
const out = arg('--out', null);
if (out) await page.screenshot({ path: out });
console.log(JSON.stringify({ seconds: Math.round((Date.now() - t0) / 1000), ...got, errors: errors.slice(0, 8) }, null, 1));
await browser.close(); server.close();
process.exit(errors.length || !got || got.timeout ? 1 : 0);
