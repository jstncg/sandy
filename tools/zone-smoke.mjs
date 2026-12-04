// Dev tool: load every zone of every floor (?play&test&art=3&zone=<id>), run 2 s, and report page errors, Kit's state and
// whether Kit stands on something. Fails if any zone errors or kills Kit within its 1 s safe entry.
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const { FLOORS } = await import(path.join(root, 'src/game/floors/index.js'));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0, n = 0;
{ // the shipped single-file bundle must build and boot too (a bundler break once hid for 4 commits)
  const { execSync } = await import('node:child_process');
  try { execSync('node tools/build.mjs', { cwd: root, stdio: 'pipe' }); } catch (e) { console.log('BAD  bundle build: ' + String(e.stderr || e.message).split('\n').find((l) => /Error/.test(l))); bad++; }
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}dist/index.html?play&test&art=3&zone=1-1`);
  const ok = await page.waitForFunction(() => window.__game && window.__game.zone, null, { timeout: 8000 }).then(() => true, () => false);
  if (!ok || errors.length) { bad++; console.log('BAD  bundle boot: ' + errors.slice(0, 2).join(' | ')); } else console.log('ok   bundle (dist/index.html) builds and boots');
  await page.close();
}
for (const f of FLOORS) for (const z of f.zones) {
  n++;
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}?play&test&art=3&zone=${z.id}`);
  try {
    await page.waitForFunction(() => window.__step && window.__game && window.__game.zone, null, { timeout: 8000 });
    const r = await page.evaluate(() => { const g = __game; __step(60); const a = { zone: g.zone.id, room: g.roomId, state: g.state, grounded: g.player.grounded, deaths: g.floor.deaths, enemies: g.enemies.filter((e) => e.zone === g.zone.id && !e.dead).length }; __step(60); a.deaths2 = g.floor.deaths; return a; });
    const ok = !errors.length && r.zone === z.id && r.deaths === 0 && r.deaths2 === 0; // idle Kit survives 2 s at every spawn
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'BAD '} ${z.id} ${JSON.stringify(r)} ${errors.slice(0, 2).join(' | ')}`);
    if (process.env.SHOTS) { await page.evaluate(() => { __game.titleCard = null; __game.msgT = 0; __step(2); }); await page.screenshot({ path: path.join(process.env.SHOTS, z.id + '.png') }); } // SHOTS=<dir>: one frame per zone for a contact sheet
  } catch (e) { bad++; console.log(`BAD  ${z.id} did not load: ${e.message.split('\n')[0]} ${errors.slice(0, 2).join(' | ')}`); }
  await page.close();
}
console.log(bad ? `${bad} of ${n} zones BAD` : `ALL ${n} ZONES OK`);
await browser.close(); server.close(); process.exit(bad ? 1 : 0);
