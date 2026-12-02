// node run.mjs <query> <js-file-with-async-fn> [shotDir]
// Serves the worktree, loads the game, evaluates an async function from a file in the page, prints its result.
// The page can call window.__shot(name) to save a screenshot into shotDir.
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW);
const root = process.env.ROOT;
const [query, jsFile, shotDir] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
await page.exposeFunction('__shot', async (name) => { await page.screenshot({ path: path.join(shotDir, name + '.png') }); return true; });
await page.goto(`http://localhost:${server.address().port}/${query}`);
await page.waitForTimeout(800);
const src = fs.readFileSync(jsFile, 'utf8');
const r = await page.evaluate(`(${src})()`);
console.log(JSON.stringify(r, null, 1));
await browser.close(); server.close();
