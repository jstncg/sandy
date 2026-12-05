// tools/verify-live.mjs passes only when the live page carries this build's stamp.
// Serves a fake "live site" locally: once with the fresh dist/index.html, once with an older stamp.
// Usage: node tools/check-verify-live.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { execFile, execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let fails = 0, checks = 0;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail ?? '')}`); };
execFileSync('node', [path.join(root, 'tools/build.mjs')], { cwd: root });
const fresh = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8');
const stamp = (fresh.match(/<meta name="sandy-build" content="([^"]+)">/) || [])[1];
check('the build writes a stamp with the commit and build time', /^[0-9a-f]{7,}(-dirty)?@\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(stamp || '') || /^nogit@/.test(stamp || ''), stamp);
let body = fresh;
const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(body); }).listen(0);
const url = `http://127.0.0.1:${server.address().port}/`;
// async, so this process's server keeps answering while the checker runs
const runAsync = () => new Promise((r) => execFile('node', [path.join(root, 'tools/verify-live.mjs'), url, '--tries', '2', '--wait', '50'], { cwd: root }, (e, out) => r({ code: e ? e.code : 0, out })));
let r = await runAsync();
check('the live page with this build passes', r.code === 0 && /LIVE/.test(r.out), r);
body = fresh.replace(stamp, 'abc1234@2026-12-04T21:26:00Z');
r = await runAsync();
check('a live page still on an older build fails loudly', r.code === 1 && /NOT LIVE/.test(r.out), r);
body = '<html>no stamp</html>';
r = await runAsync();
check('a live page with no stamp fails', r.code === 1, r.code);
check('tools/deploy.sh runs the live check after publishing to GitHub Pages', /push -qf https:\/\/github\.com\/jstncg\/sandy gh-pages\nnode tools\/verify-live\.mjs/.test(fs.readFileSync(path.join(root, 'tools/deploy.sh'), 'utf8')), '');
server.close();
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
