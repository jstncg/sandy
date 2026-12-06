// tools/verify-live.mjs passes only when Pages has built this commit and the live page is this repo's index.html.
// Serves a fake "live site" locally and stands in for the Pages build API. Usage: node tools/check-verify-live.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { execFile, execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let fails = 0, checks = 0; const MIN_CHECKS = 6; // vacuous-truth guard (tools/lint.mjs test-guard)
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail ?? '')}`); };
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root }).toString().trim();
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
let body = index;
const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(body); }).listen(0);
const url = `http://127.0.0.1:${server.address().port}/`;
// async, so this process's server keeps answering while the checker runs
const run = (b) => new Promise((r) => execFile('node', [path.join(root, 'tools/verify-live.mjs'), url, '--tries', '2', '--wait', '50'], { cwd: root, env: { ...process.env, PAGES_BUILD_JSON: JSON.stringify(b) } }, (e, out) => r({ code: e ? e.code : 0, out })));
let r = await run({ commit: sha, status: 'built' });
check('this commit built and served passes', r.code === 0 && /LIVE/.test(r.out), r);
r = await run({ commit: 'abc1234def', status: 'built' });
check('Pages still on an older commit fails loudly', r.code === 1 && /NOT LIVE/.test(r.out), r);
r = await run({ commit: sha, status: 'building' });
check('a build still running is not live', r.code === 1, r.code);
r = await run({ commit: sha, status: 'errored' });
check('a failed Pages build fails', r.code === 1 && /errored/.test(r.out), r.code);
body = '<html>an old page</html>';
r = await run({ commit: sha, status: 'built' });
check('a live page that is not this index.html fails', r.code === 1 && /differs/.test(r.out), r.code);
const deploy = fs.readFileSync(path.join(root, 'tools/deploy.sh'), 'utf8');
check('tools/deploy.sh checks the live game before deploying the API, and no longer pushes gh-pages', /node tools\/verify-live\.mjs[^\n]*\n[^]*wrangler@4 deploy/.test(deploy) && !/gh-pages/.test(deploy.replace(/^#.*$/gm, '')), '');
server.close();
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); fails++; }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
