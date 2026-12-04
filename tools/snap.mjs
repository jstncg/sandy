// One quick screenshot of the running game (960x540, 2x): node tools/snap.mjs <out.png> '<query>' [frames]. Query example:
// 'play&zone=2-1&cam=0,0' (zone start, camera frozen at a world point) or 'play&room=s1'. Adds &test&art=3 (step-driven).
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const [out, q, fr] = process.argv.slice(2);
const page = await b.newPage({ viewport: { width: +(process.env.VW || 960), height: +(process.env.VH || 540) } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`http://localhost:${server.address().port}/?${q}&test&art=3`);
await page.waitForFunction(() => window.__step && window.__game && window.__game.room, null, { timeout: 30000 });
await page.evaluate((n) => { __step(n); }, +(fr || 40));
await page.screenshot({ path: out });
await b.close(); server.close();
