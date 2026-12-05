// Dev tool: bundle src/ into one self-contained dist/index.html (no runtime libraries).
// Each ES module is inlined as text; at load time a tiny loader turns them into blob: modules in dependency order.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
await import('./blockouts-to-js.mjs'); // docs/blockouts/*.txt -> src/game/rooms/blockouts.js
const mods = new Map(); // abs path -> { src, deps }
const IMPORT = /(import\s[^'"]*?from\s*|import\s*)['"](\.{1,2}\/[^'"]+)['"]/g;
function load(abs) {
  if (mods.has(abs)) return;
  const src = fs.readFileSync(abs, 'utf8');
  const deps = [];
  const rewritten = src.replace(IMPORT, (m, pre, spec) => {
    const dep = path.resolve(path.dirname(abs), spec);
    deps.push(dep);
    return `${pre}"@@${path.relative(root, dep)}@@"`;
  });
  mods.set(abs, { src: rewritten, deps });
  deps.forEach(load);
}
const entry = path.join(root, 'src/main.js');
load(entry);
// topological order: deps first
const order = []; const seen = new Set();
(function visit(a) { if (seen.has(a)) return; seen.add(a); mods.get(a).deps.forEach(visit); order.push(a); })(entry);
// Flatten each module into a function scope; imports become destructuring from earlier modules' exports.
// Plain inline script, no blob: or dynamic import, so it runs under strict page sandboxes.
let body = '';
for (const a of order) {
  const name = path.relative(root, a);
  const names = [];
  let src = mods.get(a).src
    .replace(/^import\s*\{([^}]*)\}\s*from\s*"@@([^@]+)@@";?/gm, (m, list, dep) =>
      `const {${list.replace(/\s+as\s+/g, ': ')}} = __m[${JSON.stringify(dep)}];`)
    .replace(/^import\s*\*\s*as\s+([A-Za-z_$][\w$]*)\s*from\s*"@@([^@]+)@@";?/gm, (m, n, dep) => `const ${n} = __m[${JSON.stringify(dep)}];`)
    .replace(/^export\s*\{([^}]*)\};?/gm, (m, list) => { for (const k of list.split(',').map((x) => x.trim()).filter(Boolean)) names.push(k); return ''; })
    .replace(/^export function\s+([A-Za-z_$][\w$]*)/gm, (m, n) => { names.push(n); return 'function ' + n; })
    .replace(/^export const\s+(.*)$/gm, (m, rest) => {
      const code = rest.replace(/\/\/.*$/, '');
      // names declared at the top level of the line only: a default parameter inside an arrow's (...) is not an export
      // (Dec 5: `export const f = (h, g = 1) =>` exported g, and the bundle died with "g is not defined")
      let depth = 0, top = '';
      for (const ch of code) { if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) depth--; else if (depth === 0) top += ch; }
      for (const k of top.matchAll(/(?:^|,)\s*([A-Za-z_$][\w$]*)\s*=/g)) names.push(k[1]);
      return 'const ' + rest;
    });
  if (/^\s*(import|export)\b/m.test(src)) throw new Error('unsupported import/export form in ' + name);
  body += `__m[${JSON.stringify(name)}] = (() => {\n${src}\nreturn { ${names.join(', ')} };\n})();\n`;
}
const loader = `\n'use strict';\n{\nconst __m = {};\ntry {\n${body.replace(/<\/script/g, '<\\/script')}\n} catch (e) { document.body.insertAdjacentHTML('beforeend', '<pre style="color:#f88;padding:16px">' + String(e && e.stack || e).replace(/[<&]/g, '') + '</pre>'); throw e; }\n}`;
// Build stamp (daily review, Dec 5): commit + build time in the page, so tools/deploy.sh can prove the live site
// serves this exact build (on Dec 4 a deploy line never went live and nobody noticed for an hour).
const sha = (() => { try { return execSync('git rev-parse --short HEAD', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() + (execSync('git status --porcelain --untracked-files=no', { cwd: root }).toString().trim() ? '-dirty' : ''); } catch (e) { return 'nogit'; } })();
const stamp = sha + '@' + new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const html = `<meta charset="utf-8">
<meta name="sandy-build" content="${stamp}">
<title>Sandy</title>
<meta name="description" content="Can you survive the night? Sandy is a fast neon action platformer: slow time, clear the room, race the global leaderboard. Free in your browser.">
<meta property="og:title" content="Sandy">
<meta property="og:description" content="Can you survive the night? Free in your browser.">
<meta property="og:type" content="website">
<meta property="og:url" content="https://sandy.ryulabs.co/">
<meta property="og:image" content="https://sandy.ryulabs.co/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="claude:viewport-fit-sides" content="cover">
<style>
  html, body { margin: 0; height: 100%; background: #050409; overflow: hidden; color-scheme: dark; }
  canvas { display: block; width: 100%; height: 100%; image-rendering: pixelated; outline: none; cursor: none; }
</style>
<canvas id="game" tabindex="0"></canvas>
<script>${loader}</script>
`;
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), html);
console.log('dist/index.html', (html.length / 1024).toFixed(1) + ' KB,', order.length, 'modules');
// link preview image for the meta tags above
fs.copyFileSync(path.join(root, 'docs/media/sandevistan.png'), path.join(root, 'dist/og.png'));
// real music (Dec 4): music/main.mp3, boss.mp3 and ronin.mp3 ship next to the page (fetched at runtime; the synth loop
// plays if one is missing)
for (const name of ['main', 'boss', 'ronin']) {
  const src = path.join(root, `music/${name}.mp3`);
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.join(root, 'dist/music'), { recursive: true });
  fs.copyFileSync(src, path.join(root, `dist/music/${name}.mp3`));
  console.log(`dist/music/${name}.mp3`, (fs.statSync(src).size / 1048576).toFixed(1) + ' MB');
}
// recorded sound effects (Dec 4): sfx/*.mp3 ship next to the page (fetched at runtime; the synth versions play if one
// is missing). Sources and licences: sfx/SOURCES.md
{
  const dir = path.join(root, 'sfx');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.mp3')) : [];
  if (files.length) fs.mkdirSync(path.join(root, 'dist/sfx'), { recursive: true });
  let bytes = 0;
  for (const f of files) { fs.copyFileSync(path.join(dir, f), path.join(root, 'dist/sfx', f)); bytes += fs.statSync(path.join(dir, f)).size; }
  console.log(`dist/sfx/ ${files.length} files,`, (bytes / 1024).toFixed(0) + ' KB');
}
