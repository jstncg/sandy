// Dev tool: draws an overview map of the world as one PNG, rooms grouped into floors.
// Usage: node tools/world-map.mjs <out.png> [plan.json]
// plan.json: { "title": "...", "floors": [{ "name": "...", "goal": "...", "rooms": ["m1","m2"] }], "cut": ["m3"] }
// Without a plan it draws every room in district order.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'world-map.png');
const { ROOMS } = await import(path.join(root, 'src/game/rooms/index.js'));
const { populate, populateItems } = await import(path.join(root, 'src/game/enemies.js'));

function roomSeed(room) { let h = 7; for (const c of String(room.name || '') + room.w + 'x' + room.h) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
function kindOf(e) { return e.kind === 'gunman' || e.kind === 'lookout' ? 'gunman' : e.kind === 'brute' ? 'brute' : 'thug'; }

const ids = ['m1', 'm2', 'm3', 's1', 's2', 's3', 's4', 'k1', 'k2', 'k3', 't1', 't2', 't3', 't4'];
const plan = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8'))
  : { title: 'Small Change: whole world today', floors: [
    { name: 'Gom Market', rooms: ['m1', 'm2', 'm3'] }, { name: 'The Stacks', rooms: ['s1', 's2', 's3', 's4'] },
    { name: 'Skyline', rooms: ['k1', 'k2', 'k3'] }, { name: 'Triad Tower', rooms: ['t1', 't2', 't3', 't4'] }] };

const log = console.log; console.log = () => {}; // district builders print dressing notes
const data = {};
for (const id of ids) {
  if (!ROOMS[id]) continue;
  const room = ROOMS[id]();
  const seed = roomSeed(room);
  const enemies = [...room.enemies, ...populate(room, seed)].map((e) => ({ x: e.x, y: e.y, k: kindOf(e) }));
  const items = [...(room.items || []), ...populateItems(room, seed + 1)].map((i) => ({ x: i.x, y: i.y }));
  data[id] = {
    id, name: room.name, w: room.w, h: room.h, rows: room.rows, enemies, items,
    lanterns: (room.grapplePoints || []).map((g) => ({ x: g.x + (g.w || 0) / 2, y: g.y + (g.h || 0) / 2 })),
    exits: (room.exits || []).map((e) => ({ x: (e.x0 + e.x1) / 2, y: (e.y0 + e.y1) / 2, to: e.to })),
    start: room.start, checkpoints: room.checkpoints || [],
  };
}
console.log = log;

const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#0b0d14">
<canvas id="c"></canvas><script>
const D = ${JSON.stringify(data)}, P = ${JSON.stringify(plan)};
const S = 0.42, PAD = 28, GAP = 26, HEAD = 46;
const c = document.getElementById('c'), g = c.getContext('2d');
// layout: one row per floor, rooms side by side
let W = 0, H = 70; const rows = [];
for (const f of P.floors) {
  const rs = f.rooms.map((id) => D[id] || { id, w: f.boss ? 1280 : 640, h: f.boss ? 540 : 360, sketch: true, name: f.sketchName || id, notes: f.notes });
  const w = rs.reduce((s, r) => s + r.w * S + GAP, -GAP), h = Math.max(...rs.map((r) => r.h * S));
  rows.push({ f, rs, y: H }); W = Math.max(W, w); H += HEAD + h + 34;
}
if (P.cut && P.cut.length) { rows.push({ cut: true, y: H }); H += 60; }
c.width = W + PAD * 2 + 250; c.height = H + 20;
g.fillStyle = '#0b0d14'; g.fillRect(0, 0, c.width, c.height);
g.fillStyle = '#e8ecf4'; g.font = 'bold 26px Helvetica, Arial'; g.fillText(P.title, PAD, 42);
const col = { thug: '#ff4d5e', gunman: '#ffb03b', brute: '#c77dff' };
// concept sketch of the boss arena (not built yet): walls to wall-jump, a raised weak point, mines, shockwave
function bossSketch(r, x0, y0) {
  const w = r.w * S, h = r.h * S, t = 8 * S;
  g.fillStyle = '#5a6380'; g.fillRect(x0, y0 + h - 3 * t, w, 3 * t); g.fillRect(x0, y0, 3 * t, h); g.fillRect(x0 + w - 3 * t, y0, 3 * t, h); g.fillRect(x0, y0, w, 2 * t);
  for (const px of [0.3, 0.7]) { g.fillRect(x0 + w * px - 2 * t, y0 + h * 0.42, 4 * t, 2 * t); }
  g.fillStyle = '#ff4d5e'; g.fillRect(x0 + w / 2 - 14, y0 + h - 3 * t - 34, 28, 34);
  g.strokeStyle = '#ffe14d'; g.lineWidth = 2; g.beginPath(); g.arc(x0 + w / 2, y0 + h - 3 * t - 38, 7, 0, 7); g.stroke();
  g.fillStyle = '#ffe14d'; for (const mx of [0.18, 0.27, 0.62, 0.74, 0.83]) g.fillRect(x0 + w * mx, y0 + h - 3 * t - 3, 6, 3);
  g.strokeStyle = 'rgba(255,77,94,0.7)'; g.setLineDash([5, 4]); g.beginPath(); g.ellipse(x0 + w / 2, y0 + h - 3 * t, w * 0.32, 22, 0, Math.PI, 0); g.stroke(); g.setLineDash([]);
  g.strokeStyle = '#ffb03b'; g.beginPath(); g.moveTo(x0 + w / 2 - 10, y0 + h - 3 * t - 24); g.lineTo(x0 + w * 0.12, y0 + h * 0.3); g.stroke();
  g.fillStyle = '#5dff8a'; g.beginPath(); g.arc(x0 + 5 * t, y0 + h - 3 * t - 5, 4.5, 0, 7); g.fill();
  g.fillStyle = '#c9cfdd'; g.font = '12px Helvetica, Arial';
  const notes = r.notes || [];
  notes.forEach((n, i) => g.fillText(n, x0 + 4 * t, y0 + 3 * t + 14 + i * 15));
}
function drawRoom(r, x0, y0) {
  g.fillStyle = '#141826'; g.fillRect(x0, y0, r.w * S, r.h * S);
  if (r.sketch) { bossSketch(r, x0, y0); return; }
  const t = 8 * S;
  r.rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '#') { g.fillStyle = '#5a6380'; g.fillRect(x0 + i * t, y0 + j * t, t + 0.3, t + 0.3); }
    else if (ch === '=') { g.fillStyle = '#8b93ad'; g.fillRect(x0 + i * t, y0 + j * t, t + 0.3, 1.2); }
    else if (ch === '^') { g.fillStyle = '#ff2fb4'; g.fillRect(x0 + i * t, y0 + j * t + t * 0.5, t + 0.3, t * 0.5); }
  } });
  for (const l of r.lanterns) { g.strokeStyle = '#ff5fd2'; g.lineWidth = 1.5; g.beginPath(); g.arc(x0 + l.x * S, y0 + l.y * S, 4, 0, 7); g.stroke(); }
  for (const i of r.items) { g.fillStyle = '#7fe3ff'; g.fillRect(x0 + i.x * S - 2, y0 + i.y * S - 4, 4, 4); }
  for (const e of r.enemies) { g.fillStyle = col[e.k]; g.fillRect(x0 + e.x * S - 2.5, y0 + e.y * S - 9, 5, 9); }
  for (const cp of r.checkpoints) { g.fillStyle = '#ffffff'; g.fillRect(x0 + cp.x * S, y0 + cp.y * S - 10, 1.5, 10); g.fillRect(x0 + cp.x * S, y0 + cp.y * S - 10, 5, 3); }
  if (r.start) { g.fillStyle = '#5dff8a'; g.beginPath(); g.arc(x0 + r.start.x * S, y0 + r.start.y * S - 5, 4.5, 0, 7); g.fill(); }
  g.font = '11px Helvetica, Arial'; g.fillStyle = '#5ee6ff';
  for (const e of r.exits) g.fillText('> ' + e.to, Math.min(x0 + e.x * S - 8, x0 + r.w * S - 34), y0 + e.y * S - 2);
}
for (const row of rows) {
  if (row.cut) { g.fillStyle = '#8a90a2'; g.font = '16px Helvetica, Arial'; g.fillText('Cut from the route: ' + P.cut.map((id) => (D[id] ? D[id].name : id)).join(', '), PAD, row.y + 28); continue; }
  const { f, rs } = row;
  const n = rs.reduce((s, r) => s + (r.enemies ? r.enemies.length : 0), 0);
  g.fillStyle = '#e8ecf4'; g.font = 'bold 19px Helvetica, Arial'; g.fillText(f.name, PAD, row.y + 22);
  g.fillStyle = '#9aa3bb'; g.font = '14px Helvetica, Arial';
  g.fillText((f.goal ? f.goal + '   ' : '') + (n ? n + ' enemies now' : '') + (f.target ? '   target ' + f.target : ''), PAD, row.y + 40);
  let x = PAD;
  for (const r of rs) {
    drawRoom(r, x, row.y + HEAD);
    g.fillStyle = '#c9cfdd'; g.font = '12px Helvetica, Arial';
    g.fillText(r.id + '  ' + r.name + (r.enemies ? '  (' + r.enemies.length + ')' : ''), x, row.y + HEAD + r.h * S + 15);
    x += r.w * S + GAP;
  }
}
// legend
const lx = W + PAD * 2 + 10; let ly = 80; g.font = '13px Helvetica, Arial';
const leg = [['#5dff8a', 'start'], ['#ff4d5e', 'thug'], ['#ffb03b', 'gunman'], ['#c77dff', 'brute'], ['#7fe3ff', 'bottle / knife / brick'], ['#ff5fd2', 'lantern (refills lunge)'], ['#ff2fb4', 'zap floor'], ['#ffffff', 'checkpoint'], ['#5ee6ff', 'exit']];
for (const [cc, t] of leg) { g.fillStyle = cc; g.fillRect(lx, ly - 10, 10, 10); g.fillStyle = '#c9cfdd'; g.fillText(t, lx + 16, ly); ly += 20; }
</script>`;

const page = await (await chromium.launch()).newPage({ viewport: { width: 400, height: 300 } });
await page.setContent(html);
const size = await page.evaluate(() => ({ w: document.getElementById('c').width, h: document.getElementById('c').height }));
await page.setViewportSize({ width: size.w, height: size.h });
await page.locator('#c').screenshot({ path: out });
console.log(`wrote ${out} (${size.w}x${size.h}), rooms ${Object.keys(data).length}, enemies ${Object.values(data).reduce((s, r) => s + r.enemies.length, 0)}`);
process.exit(0);
