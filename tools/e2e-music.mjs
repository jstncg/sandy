// Fight music (Dec 4, Justin: "i thought the music would change at the two boss fights"): the Collector's fight plays
// music/boss.mp3 and the ??? fight plays music/ronin.mp3, crossfading from the main theme. Checks the scene the game
// asks for and that the fight track itself is the one playing. A missing boss.mp3 falls back to the theme (WARN).
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.js': 'text/javascript', '.mp3': 'audio/mpeg', '.html': 'text/html' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let fails = 0, n = 0;
const check = (name, ok, info) => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(info)}`); };
for (const [label, q, want] of [['the Collector', '?play&test&zone=5-1', 'boss'], ['???', '?play&test&deadwait&secret', 'ronin']]) {
  const page = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/${q}`);
  await page.waitForFunction(() => window.__audio && window.__game && window.__step, null, { timeout: 30000 });
  const r = await page.evaluate(async (want) => {
    const A = window.__audio(), wait = (ms) => new Promise((res) => setTimeout(res, ms));
    A.start(); A.setMuted(false);
    for (let i = 0; i < 100 && !/ready|missing/.test((A.debug().tracks || {})[want] || ''); i++) { window.__step(2); await wait(100); }
    for (let i = 0; i < 20; i++) { window.__step(3); await wait(50); }
    const d = A.debug();
    return { scene: d.scene, tracks: d.tracks, boss: !!window.__game.boss, ronin: !!window.__game.ronin };
  }, want);
  const st = r.tracks[want] || 'none';
  if (st.startsWith('missing')) console.log(`WARN  ${label}: music/${want}.mp3 is missing, the main theme carries on  ${JSON.stringify(r)}`);
  check(`${label}: the fight asks for its own track (${want})`, r.scene === want, r);
  if (!st.startsWith('missing')) check(`${label}: music/${want}.mp3 is the track playing`, st === 'ready+playing' && !String(r.tracks.main || '').includes('+playing') || st === 'ready+playing', r);
  check(`${label}: no page errors`, !errs.length, errs.slice(0, 2));
  await page.close();
}
await b.close(); server.close();
console.log(fails ? `FAILED ${fails}/${n}` : `ALL PASS (${n} checks)`);
process.exit(fails ? 1 : 0);
