// Dev tool: one clean layout PNG per stage (floor), for Justin to redesign over (Dec 4).
// Each room the floor uses is cropped to its zones and drawn on a tile grid with labels every 5 tiles:
// walls/floors, one-way catwalks, zone boxes, start points, exits, gates, enemies, items, and a red outline on any
// platform a plain jump (no wall jump, no slash) can't reach today (from tools/check-reach.mjs --nowall).
// Usage: node tools/stage-maps.mjs <outDir> [scale]
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const outDir = path.resolve(process.argv[2] || 'stage-maps'), S = Number(process.argv[3] || 3);
fs.mkdirSync(outDir, { recursive: true });
const log = console.log; console.log = console.warn = () => {};
const { ROOMS } = await import(path.join(root, 'src/game/rooms/index.js'));
const { SOLID, ONEWAY } = await import(path.join(root, 'src/game/world.js'));
const { T } = await import(path.join(root, 'src/game/tuning.js'));
const { createPlayer, updatePlayer } = await import(path.join(root, 'src/game/player.js'));
console.log = log;

// Kit's real jump height (held jump, standing), measured with the real controller on a flat floor
function jumpHeight() {
  const room = ROOMS.m1(); let f = 0;
  const p = createPlayer(44, 328), inp = { left: () => false, right: () => false, down: () => false, up: () => false,
    jumpPressed: () => f === 0, jumpHeld: () => f < 60, slashPressed: () => false, rollPressed: () => false, walkHeld: () => false,
    slowHeld: () => false, aim: () => ({ x: 1, y: 0 }), mouse: { x: 0, y: 0 } };
  let top = p.y; const y0 = p.y;
  for (; f < 90; f++) { updatePlayer(p, inp, room, 1 / 60, [], null); top = Math.min(top, p.y); }
  return Math.round(y0 - top);
}
const JUMP_PX = jumpHeight();

const tmp = path.join(os.tmpdir(), 'reach-' + process.pid + '.json');
try { execFileSync('node', [path.join(root, 'tools/check-reach.mjs'), '--nowall', '--json', tmp], { stdio: 'ignore' }); } catch {}
const reach = fs.existsSync(tmp) ? JSON.parse(fs.readFileSync(tmp, 'utf8')) : {};

const floorDir = path.join(root, 'src/game/floors');
// OVERLAY=<file.json> draws a design plan over the maps: { roomId: { notes: [..], items: [ {t:'pocket'|'beat'|'cut'|'add'|'new'|'line', ...} ] } }
// (tile coords; see drawOverlay below). Used for the Dec 4 slow-time level proposal.
const OVERLAY = process.env.OVERLAY ? JSON.parse(fs.readFileSync(process.env.OVERLAY, 'utf8')) : null;
const files = fs.readdirSync(floorDir).filter((f) => /^floor\d+\.js$/.test(f)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)));
const pages = [];
for (const f of files) {
  const { FLOOR } = await import(path.join(floorDir, f));
  const rooms = [];
  for (const z of FLOOR.zones) {
    if (!ROOMS[z.room]) continue;
    let r = rooms.find((q) => q.id === z.room);
    if (!r) {
      console.log = console.warn = () => {}; const room = ROOMS[z.room](); console.log = log;
      r = { id: z.room, name: room.name || z.room, tw: room.tw, th: room.th, tiles: Array.from(room.tiles), hazards: (room.hazards || []).map((h) => ({ x: h.x, y: h.y, w: h.w, h: h.h, arc: !!h.arc, fence: !!h.fence })), zones: [], x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
      rooms.push(r);
    }
    r.x0 = Math.min(r.x0, z.box.x0); r.y0 = Math.min(r.y0, z.box.y0); r.x1 = Math.max(r.x1, z.box.x1); r.y1 = Math.max(r.y1, z.box.y1);
    r.zones.push({ id: z.id, box: z.box, entry: z.entry, next: z.next || null, gate: z.gate || null, boss: !!z.boss, ronin: !!z.ronin,
      enemies: (z.enemies || []).map((e) => ({ k: e.kind, x: e.x, y: e.y, face: e.face })),
      items: (z.items || []).map((i) => ({ k: i.kind, x: i.x, y: i.y })),
      props: (z.props || []).map((q) => ({ k: q.kind, x: q.x ?? (q.tx * 8), y: q.y ?? (q.ty * 8), w: q.w ?? 8, h: q.h ?? ((q.th || 1) * 8) })),
      missing: reach[z.id]?.missing || [] });
  }
  for (const r of rooms) { // pad 2 tiles, snap to tiles, clamp to the room
    r.x0 = Math.max(0, Math.floor(r.x0 / 8) - 2); r.y0 = Math.max(0, Math.floor(r.y0 / 8) - 2);
    r.x1 = Math.min(r.tw, Math.ceil(r.x1 / 8) + 2); r.y1 = Math.min(r.th, Math.ceil(r.y1 / 8) + 2);
  }
  for (const r of rooms) r.ov = OVERLAY ? OVERLAY[r.id] || null : null;
  pages.push({ id: FLOOR.id, name: FLOOR.name, sub: FLOOR.sub, rooms });
}

const html = `<!doctype html><html><body style="margin:0;background:#0b0d12"><canvas id="c"></canvas><script>
const SOLID=${SOLID}, ONEWAY=${ONEWAY}, S=${S}, JUMP=${JUMP_PX}, RUN=${T.RUN};
const KIND={thug:['T','#ff5a5a'],gunman:['G','#ff9a3c'],shotgunner:['SG','#ffb000'],brute:['B','#d14bff'],parry:['P','#ff4fa3'],turret:['TU','#ff7070'],lookout:['L','#ff9a3c']};
const OC = { sandy: '#59ff9b', env: '#ffb347', quiet: '#7fd4ff', brawl: '#ff4060', note: '#e8ecf4' };
function drawOverlay(g, ov, ox, oy, PAD, ny) {
  const X = (t) => ox + t * 8 * S, Y = (t) => oy + t * 8 * S;
  for (const it of ov.items || []) {
    const c = OC[it.c] || it.c || '#fff';
    g.save();
    if (it.t === 'pocket') {
      g.fillStyle = c + '14'; g.fillRect(X(it.x0), Y(it.y0), (it.x1 - it.x0) * 8 * S, (it.y1 - it.y0) * 8 * S);
      g.setLineDash([10, 6]); g.strokeStyle = c; g.lineWidth = 3; g.strokeRect(X(it.x0), Y(it.y0), (it.x1 - it.x0) * 8 * S, (it.y1 - it.y0) * 8 * S); g.setLineDash([]);
      if (it.label) { g.font = 'bold 15px monospace'; const w = g.measureText(it.label).width; g.fillStyle = 'rgba(11,13,18,.85)'; g.fillRect(X(it.x0) + 4, Y(it.y0) + 4, w + 10, 20); g.fillStyle = c; g.fillText(it.label, X(it.x0) + 9, Y(it.y0) + 19); }
    } else if (it.t === 'new') {
      const x = X(it.x0), y = Y(it.y0), w = (it.x1 - it.x0) * 8 * S, h = (it.y1 - it.y0) * 8 * S;
      g.fillStyle = c + '55'; g.fillRect(x, y, w, h); g.strokeStyle = c; g.lineWidth = 3; g.strokeRect(x, y, w, h);
      g.beginPath(); g.rect(x, y, w, h); g.clip(); g.lineWidth = 2; for (let k = -h; k < w; k += 10) { g.moveTo(x + k, y + h); g.lineTo(x + k + h, y); } g.stroke(); g.restore(); g.save();
      if (it.label) { g.font = 'bold 14px monospace'; const tw = g.measureText(it.label).width; const ly = it.below ? y + h + 18 : y - 6; g.fillStyle = 'rgba(11,13,18,.85)'; g.fillRect(x - 2, ly - 14, tw + 6, 18); g.fillStyle = c; g.fillText(it.label, x + 1, ly); }
    } else if (it.t === 'cut') {
      const x = X(it.x), y = Y(it.y) - 11 * S; g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.beginPath(); g.moveTo(x - 14, y - 14); g.lineTo(x + 14, y + 14); g.moveTo(x + 14, y - 14); g.lineTo(x - 14, y + 14); g.stroke();
    } else if (it.t === 'add') {
      const x = X(it.x), y = Y(it.y); g.strokeStyle = c; g.lineWidth = 3; g.setLineDash([5, 3]); g.strokeRect(x - 4 * S, y - 22 * S, 8 * S, 22 * S); g.setLineDash([]);
      g.fillStyle = c; g.font = 'bold ' + (5 * S) + 'px monospace'; g.textAlign = 'center'; g.fillText(it.k || 'T', x, y - 9 * S); g.textAlign = 'left';
      if (it.face) { g.beginPath(); g.moveTo(x + it.face * 7 * S, y - 16 * S); g.lineTo(x + it.face * 4 * S, y - 19 * S); g.lineTo(x + it.face * 4 * S, y - 13 * S); g.fill(); }
    } else if (it.t === 'line') {
      g.strokeStyle = c; g.lineWidth = 3; g.setLineDash(it.dash === false ? [] : [8, 6]); g.beginPath(); it.pts.forEach(([a, b], i) => i ? g.lineTo(X(a), Y(b)) : g.moveTo(X(a), Y(b))); g.stroke(); g.setLineDash([]);
      const [a, b] = it.pts[it.pts.length - 2], [cx, cy] = it.pts[it.pts.length - 1], ang = Math.atan2(Y(cy) - Y(b), X(cx) - X(a));
      g.fillStyle = c; g.beginPath(); g.moveTo(X(cx), Y(cy)); g.lineTo(X(cx) - 14 * Math.cos(ang - 0.4), Y(cy) - 14 * Math.sin(ang - 0.4)); g.lineTo(X(cx) - 14 * Math.cos(ang + 0.4), Y(cy) - 14 * Math.sin(ang + 0.4)); g.fill();
    } else if (it.t === 'beat') {
      const x = X(it.x), y = Y(it.y); g.font = 'bold 18px monospace'; const w = Math.max(34, g.measureText(it.id).width + 16);
      g.fillStyle = c; g.beginPath(); g.roundRect(x - w / 2, y - 15, w, 30, 15); g.fill(); g.strokeStyle = '#0b0d12'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#0b0d12'; g.textAlign = 'center'; g.fillText(it.id, x, y + 6); g.textAlign = 'left';
    }
    g.restore();
  }
  g.font = '17px monospace';
  (ov.notes || []).forEach((n, i) => { const m = /^([A-Z]+\d*[a-z]?)\s/.exec(n); const k = m && ov.kinds && ov.kinds[m[1]]; g.fillStyle = k ? OC[k] : OC.note; g.fillText(n, PAD, ny + i * 24); });
}
window.draw = (pg) => {
  const c = document.getElementById('c'), g = c.getContext('2d');
  const PAD = 40, HEAD = pg.rooms.some((r) => r.ov) ? 190 : 150, GAP = 70;
  const W = Math.max(1100, ...pg.rooms.map((r) => (r.x1 - r.x0) * 8 * S)) + PAD * 2;
  const NL = (r) => r.ov && r.ov.notes ? r.ov.notes.length * 24 + 16 : 0;
  const H = HEAD + pg.rooms.reduce((a, r) => a + (r.y1 - r.y0) * 8 * S + GAP + 40 + NL(r), 0) + PAD;
  c.width = W; c.height = H; g.fillStyle = '#0b0d12'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#e8ecf4'; g.font = 'bold 34px monospace'; g.fillText('STAGE ' + pg.id + '  ' + pg.name, PAD, 50);
  g.font = '18px monospace'; g.fillStyle = '#9aa3b5'; g.fillText(pg.sub + '   ·   1 tile = 8 px   ·   grid labels are tile numbers (x across, y down)', PAD, 80);
  // legend
  let lx = PAD; const ly = 112; g.font = '16px monospace';
  const sw = (fill, label, stroke) => { g.fillStyle = fill; g.fillRect(lx, ly - 13, 18, 16); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 3; g.strokeRect(lx, ly - 13, 18, 16); } g.fillStyle = '#c9d1e0'; g.fillText(label, lx + 24, ly); lx += 30 + g.measureText(label).width + 18; };
  sw('#5b6475', 'wall/floor'); sw('#35e0ff', 'one-way catwalk'); sw('rgba(90,255,140,.9)', 'start'); sw('rgba(255,220,60,.5)', 'exit'); sw('rgba(170,110,255,.55)', 'gate');
  sw('rgba(80,150,255,.6)', 'live arcs / wires (roll through arcs)'); sw('#ff5a5a', 'enemy (T thug, TU wall laser, G gunman, B brute)'); sw('transparent', 'plain jump can\\'t reach', '#ff2d55');
  if (pg.rooms.some((r) => r.ov)) {
    let x2 = PAD; const y2 = 150; g.font = 'bold 16px monospace';
    const lg = (c, label) => { g.fillStyle = c; g.beginPath(); g.roundRect(x2, y2 - 14, 26, 18, 9); g.fill(); g.fillStyle = c; g.fillText(label, x2 + 32, y2); x2 += 46 + g.measureText(label).width; };
    g.fillStyle = '#e8ecf4'; g.fillText('PLAN:', x2, y2); x2 += 62;
    lg(OC.sandy, 'S = slow-time puzzle'); lg(OC.env, 'E = environment kill'); lg(OC.quiet, 'Q = quiet opener'); lg(OC.brawl, 'B = set-piece brawl');
    g.fillStyle = '#c9d1e0'; g.font = '16px monospace'; g.fillText('dashed box = pocket (an alarm stays inside it)   hatched = new prop or wall   X = man removed   dashed man = man added or moved', PAD, y2 + 26);
  }
  let y = HEAD;
  for (const r of pg.rooms) {
    const ox = PAD - r.x0 * 8 * S, oy = y + 40 - r.y0 * 8 * S, rw = (r.x1 - r.x0) * 8 * S, rh = (r.y1 - r.y0) * 8 * S;
    g.fillStyle = '#e8ecf4'; g.font = 'bold 20px monospace'; g.fillText('room ' + r.id + (r.name && r.name !== r.id ? '  (' + r.name + ')' : '') + '   tiles x ' + r.x0 + '..' + r.x1 + ', y ' + r.y0 + '..' + r.y1, PAD, y + 26);
    g.save(); g.beginPath(); g.rect(PAD, y + 40, rw, rh); g.clip();
    g.fillStyle = '#12151d'; g.fillRect(PAD, y + 40, rw, rh);
    // grid
    for (let tx = r.x0; tx <= r.x1; tx++) { g.strokeStyle = tx % 5 ? 'rgba(255,255,255,.035)' : 'rgba(255,255,255,.11)'; g.lineWidth = 1; g.beginPath(); g.moveTo(ox + tx * 8 * S + .5, y + 40); g.lineTo(ox + tx * 8 * S + .5, y + 40 + rh); g.stroke(); }
    for (let ty = r.y0; ty <= r.y1; ty++) { g.strokeStyle = ty % 5 ? 'rgba(255,255,255,.035)' : 'rgba(255,255,255,.11)'; g.beginPath(); g.moveTo(PAD, oy + ty * 8 * S + .5); g.lineTo(PAD + rw, oy + ty * 8 * S + .5); g.stroke(); }
    // zone boxes (under the tiles)
    for (const z of r.zones) { g.fillStyle = 'rgba(80,120,255,.05)'; g.fillRect(ox + z.box.x0 * S, oy + z.box.y0 * S, (z.box.x1 - z.box.x0) * S, (z.box.y1 - z.box.y0) * S); }
    // tiles
    for (let ty = r.y0; ty < r.y1; ty++) for (let tx = r.x0; tx < r.x1; tx++) {
      const t = r.tiles[ty * r.tw + tx], px = ox + tx * 8 * S, py = oy + ty * 8 * S;
      if (t === SOLID) { g.fillStyle = '#5b6475'; g.fillRect(px, py, 8 * S, 8 * S); const up = r.tiles[(ty - 1) * r.tw + tx]; if (ty > 0 && up !== SOLID) { g.fillStyle = '#9aa6bd'; g.fillRect(px, py, 8 * S, Math.max(2, S)); } }
      else if (t === ONEWAY) { g.fillStyle = '#35e0ff'; g.fillRect(px, py, 8 * S, Math.max(3, S * 1.5)); }
    }
    // hazards: live floor wires (blue line) and live arcs (blue zigzag block: only a roll gets through)
    for (const h of r.hazards) {
      const hx = ox + h.x * S, hy = oy + h.y * S;
      if (h.arc) { g.fillStyle = h.fence ? 'rgba(80,150,255,.7)' : 'rgba(80,150,255,.35)'; g.fillRect(hx, hy, h.w * S, h.h * S); g.strokeStyle = h.fence ? '#ffd84a' : '#7fb8ff'; g.lineWidth = 2; g.beginPath(); for (let k = 0; k <= 4; k++) g.lineTo(hx + (k % 2 ? h.w * S * 0.75 : h.w * S * 0.25), hy + k * h.h * S / 4); g.stroke(); }
      else { g.fillStyle = '#5aa0ff'; g.fillRect(hx, hy, h.w * S, Math.max(3, S)); }
    }
    // zones on top
    for (const z of r.zones) {
      const bx = ox + z.box.x0 * S, by = oy + z.box.y0 * S, bw = (z.box.x1 - z.box.x0) * S, bh = (z.box.y1 - z.box.y0) * S;
      g.setLineDash([10, 6]); g.strokeStyle = 'rgba(140,170,255,.75)'; g.lineWidth = 2; g.strokeRect(bx + 1, by + 1, bw - 2, bh - 2); g.setLineDash([]);
      g.fillStyle = 'rgba(11,13,18,.8)'; g.fillRect(bx + 4, by + 4, 120, 28); g.fillStyle = '#b8c8ff'; g.font = 'bold 20px monospace';
      g.fillText(z.id + (z.boss ? ' BOSS' : z.ronin ? ' RONIN' : ''), bx + 10, by + 25);
      if (z.gate) { g.fillStyle = 'rgba(170,110,255,.45)'; g.fillRect(ox + z.gate.tx * 8 * S, oy + z.gate.ty * 8 * S, z.gate.tw * 8 * S, z.gate.th * 8 * S); }
      if (z.next) { g.fillStyle = 'rgba(255,220,60,.35)'; g.fillRect(ox + z.next.x0 * S, oy + z.next.y0 * S, (z.next.x1 - z.next.x0) * S, (z.next.y1 - z.next.y0) * S); g.fillStyle = '#ffdc3c'; g.font = 'bold 14px monospace'; g.fillText('EXIT ' + z.id, ox + z.next.x0 * S + 2, oy + z.next.y0 * S + 16); }
      for (const q of z.props) { // doors: light bar (slash to open); corridors: black doorway; switch: orange box
        let x = q.x, y = q.y, w = Math.max(q.w, 4), h = Math.min(q.h, 30), fill = null, label = q.k;
        if (q.k === 'door') { h = q.h; fill = '#b8c4d8'; }
        else if (q.k === 'corridor') { x = q.x - 6; y = q.y - 22; w = 12; h = 22; fill = '#000000'; }
        else if (q.k === 'breaker') { x = q.x - 5; y = q.y - 6; w = 10; h = 12; fill = '#ff9a2a'; label = 'SWITCH'; }
        if (fill) { g.fillStyle = fill; g.fillRect(ox + x * S, oy + y * S, w * S, h * S); }
        g.strokeStyle = '#8fa0b8'; g.lineWidth = 2; g.strokeRect(ox + x * S, oy + y * S, w * S, h * S);
        g.fillStyle = q.k === 'breaker' ? '#ffb060' : '#c9d1e0'; g.font = '13px monospace'; g.fillText(label, ox + x * S, oy + y * S - 4);
      }
      for (const it of z.items) { g.fillStyle = '#7dffb0'; g.beginPath(); g.arc(ox + it.x * S, oy + it.y * S - 4 * S, 3 * S, 0, 7); g.fill(); g.fillStyle = '#d8ffe8'; g.font = '13px monospace'; g.fillText(it.k, ox + it.x * S + 8, oy + it.y * S - 10); }
      for (const e of z.enemies) {
        const [l, col] = KIND[e.k] || [e.k.slice(0, 2).toUpperCase(), '#ff5a5a'], ex = ox + e.x * S, ey = oy + e.y * S;
        g.fillStyle = col; g.fillRect(ex - 4 * S, ey - 22 * S, 8 * S, 22 * S); g.fillStyle = '#0b0d12'; g.font = 'bold ' + (5 * S) + 'px monospace'; g.textAlign = 'center'; g.fillText(l, ex, ey - 9 * S); g.textAlign = 'left';
        if (e.face) { g.fillStyle = col; g.beginPath(); g.moveTo(ex + e.face * 7 * S, ey - 16 * S); g.lineTo(ex + e.face * 4 * S, ey - 19 * S); g.lineTo(ex + e.face * 4 * S, ey - 13 * S); g.fill(); }
      }
      // start + Kit's size and jump height beside him
      const sx = ox + z.entry.x * S, sy = oy + z.entry.y * S;
      g.fillStyle = 'rgba(90,255,140,.9)'; g.fillRect(sx - 3 * S, sy - 14 * S, 6 * S, 14 * S);
      g.strokeStyle = 'rgba(90,255,140,.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(sx + 6 * S, sy); g.lineTo(sx + 6 * S, sy - JUMP * S); g.moveTo(sx + 3 * S, sy - JUMP * S); g.lineTo(sx + 9 * S, sy - JUMP * S); g.stroke();
      g.fillStyle = '#5aff8c'; g.font = 'bold 14px monospace'; g.fillText('START ' + z.id, sx - 3 * S, sy + 16); g.fillText('jump ' + JUMP + 'px', sx + 8 * S, sy - JUMP * S + 4);
      for (const m of z.missing) { g.strokeStyle = '#ff2d55'; g.lineWidth = 4; g.strokeRect(ox + m.x0 * S - 2, oy + m.y * S - 3, (m.x1 - m.x0) * S + 4, 8 * S + 6); }
    }
    g.restore();
    // tile number labels
    g.fillStyle = '#7f8aa0'; g.font = '13px monospace';
    for (let tx = Math.ceil(r.x0 / 5) * 5; tx <= r.x1; tx += 5) g.fillText(String(tx), ox + tx * 8 * S + 2, y + 40 + rh + 16);
    for (let ty = Math.ceil(r.y0 / 5) * 5; ty < r.y1; ty += 5) { g.fillStyle = 'rgba(11,13,18,.7)'; g.fillRect(PAD + 2, oy + ty * 8 * S + 2, 30, 15); g.fillStyle = '#7f8aa0'; g.fillText(String(ty), PAD + 4, oy + ty * 8 * S + 14); }
    if (r.ov) drawOverlay(g, r.ov, ox, oy, PAD, y + 40 + rh + 30);
    y += rh + GAP + 40 + NL(r);
  }
  return [W, H];
};
</script></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html);
for (const pg of pages) {
  const [W, H] = await page.evaluate((p) => window.draw(p), pg);
  await page.setViewportSize({ width: Math.min(W, 16000), height: Math.min(H, 16000) });
  const file = path.join(outDir, `stage-${pg.id}-${pg.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`);
  await (await page.$('#c')).screenshot({ path: file });
  log(file, W + 'x' + H, pg.rooms.map((r) => r.id).join(','), 'unreachable:', pg.rooms.reduce((a, r) => a + r.zones.reduce((b, z) => b + z.missing.length, 0), 0));
}
await browser.close();
log('Kit jump height (held, real controller):', JUMP_PX, 'px');
