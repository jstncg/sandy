// Zone props (ZONES-SPEC section 3, study recs 19 to 23): the rainy city as a weapon.
//   door    { tx, ty, th, face }        a metal shop shutter, tile-aligned, th tiles tall. SOLID in room.tiles while
//                                       closed. A slash flings it open along the slash; the flying panel kills enemies
//                                       within 40 px on the far side (propKill); noise r 140.
//   breaker { x, y, links: [ids] }      a big wall lever (box centre x, y; Justin Dec 4: "make it like a huge lever thats
//                                       super obvious"): a 14x18 box, a 14 px handle with a pulsing red knob and glow, and
//                                       a live wire with light running along it to every fence tile / turret it controls.
//                                       Thrown: the handle drops, the glow and the wire go dead. Slash it: every linked
//                                       cable / zap goes dead and every linked turret (enemy def id) is disabled.
//   cable   { id, x0, y0, x1, y1 }      a live cable sagging between two anchors. Touching it kills anyone. A slash
//                                       cuts it: both ends swing down; a live end that lands in a puddle makes that
//                                       puddle live for 1.0 s, killing everyone standing in it.
//   zap     { id, x0, x1, y }           a live floor strip on the floor top y; kills Kit and enemies standing on it.
//   puddle  { x0, x1, y }               rain water on the floor top y.
//   sign    { x, y, w, h, color? }      a neon sign, box top-left x, y, hung from a bracket just above it. Slash the
//                                       bracket (or the sign): it drops and kills enemies it lands on. noise r 160.
//   corridor { id, x, y, to }          a dark doorway in the back wall (centre x, floor top y) linked to corridor `to`;
//                                       alerted men use it to change storeys (corridors.js). Drawn behind everyone.
//   steam   { x, y, w, h, on, off, phase? }  food-stall steam, rect top-left x, y. On for `on` s, off for `off` s
//                                       (phase = start offset, s). Blocks sight and aim lines while on.
//   beam    { x0, y0, x1, y1, on, off, phase?, warn? }  a security laser between two emitters (Dec 4 slow-time pass).
//                                       Live for `on` s, dark for `off` s (phase = start offset); kills Kit (even in a
//                                       roll) and anyone in it. The gaps are meant to be too short to use at normal
//                                       speed (0.15 s = 0.75 s in slow time). Enemies treat a beam as always live.
//   shutter { tx, ty, th, alarm, delay?, close?, opens? }  an alarm shutter: open until an enemy with the same
//                                       `alarm` name notices Kit (main calls alarmProps), then after `delay` s it rolls
//                                       down over `close` s (crushes whoever is under its edge) and is SOLID. It rolls
//                                       back up once every man whose def `pocket` is listed in `opens` is dead.
//   glyph   { x, y, key: 'S'|'SHIFT' }  a small pulsing keycap (centre x, bottom y), no words: teaches a move by the
//                                       spot it's needed. Drawn until Kit first uses that move (game.used.roll for S,
//                                       game.used.slow for SHIFT, via setPropsUsed), then fades out over 0.3 s and
//                                       stays gone for the run (a zone restart doesn't bring it back).
// Everything runs on WORLD dt (updateProps), so time slow slows it. Deterministic: no Math.random.
// createProps installs room.propLos (steam) and room.propHazard (live zaps / puddles) for enemies.js.
import { TILE, sign, clamp, hash2 } from '../engine/core.js';
import { solidAtPx, tileAt, SOLID, ONEWAY, EMPTY } from './world.js';

const W = 480, H = 270;
const DOOR_KILL = 40, DOOR_HOLD = 4, DOOR_NOISE = 140, SIGN_NOISE = 160, PUDDLE_LIVE = 1.0, GRAV = 700;
const SIGN_COLORS = [[255, 70, 190], [255, 170, 60], [255, 64, 80], [190, 110, 255]]; // never teal (rec 24)

// Which moves Kit has used this run (main's game.used, the same object for the whole run): glyphs read it.
let USED = {};
export function setPropsUsed(used) { USED = used || {}; }
const GLYPH_MOVE = { S: 'roll', SHIFT: 'slow' };
const glyphUsed = (p) => (USED[GLYPH_MOVE[p.key] || p.key] || 0) > 0;
const GLYPH_FADE = 0.3;

// ---------------------------------------------------------------------------------------------------------------
// Lifecycle
export function createProps(defs, room) {
  const state = { room, defs: defs || [], list: [], cut: new Set(), t: 0 };
  room.propLos = (x0, y0, x1, y1) => losBlocked(state, x0, y0, x1, y1);
  room.propHazard = (x, y, pad = 0) => hazardAt(state, x, y, pad);
  resetProps(state);
  return state;
}

export function resetProps(state) {
  const room = state.room;
  for (const z of room.hazards || []) if (z.fence) z.off = false; // electric walls come back on with a restart
  // reopen tiles of doors from the previous run first (a door def may move between resets in tests)
  for (const p of state.list) if (p.kind === 'door' || p.kind === 'shutter') setDoorTiles(room, p, EMPTY);
  state.cut = new Set(); state.t = 0;
  state.list = state.defs.map((d, i) => build(d, i));
  for (const p of state.list) if (p.kind === 'door') setDoorTiles(room, p, SOLID);
  room.propLos = (x0, y0, x1, y1) => losBlocked(state, x0, y0, x1, y1);
  room.propHazard = (x, y, pad = 0) => hazardAt(state, x, y, pad);
}

function build(d, i) {
  const p = { ...d, idx: i };
  switch (d.kind) {
    case 'door': Object.assign(p, { th: d.th || 3, face: d.face || 1, open: false, panel: null, killT: 0, dir: 0 }); break;
    case 'breaker': Object.assign(p, { on: true, flick: 0 }); break;
    case 'cable': Object.assign(p, { live: true, cutAt: null, strands: [] }); break;
    case 'zap': Object.assign(p, { live: true }); break;
    case 'glyph': p.key = d.key === 'SHIFT' ? 'SHIFT' : 'S'; p.a = glyphUsed(p) ? 0 : 1; break; // already used: never shows
    case 'corridor': Object.assign(p, { flash: 0 }); break;
    case 'beam': Object.assign(p, { on: d.on ?? 0.9, off: d.off ?? 0.15, phase: d.phase || 0, warn: d.warn ?? 0.1, live: true, lit: 1 }); break;
    case 'shutter': Object.assign(p, { th: d.th || 4, delay: d.delay ?? 0, close: d.close ?? 0.45, frac: 0, mode: 'open', wait: 0, opens: d.opens || [] }); break;
    case 'puddle': Object.assign(p, { liveT: 0 }); break;
    case 'sign': Object.assign(p, { hanging: true, dy: 0, vy: 0, rest: false, brokenT: 0, col: colorOf(d) }); break;
    case 'steam': { // starts already at its phase's density, so a zone restart is identical from frame one
      Object.assign(p, { on: d.on ?? 1.5, off: d.off ?? 1.5, phase: d.phase || 0 });
      const cyc = p.on + p.off; p.dens = ((p.phase % cyc) + cyc) % cyc < p.on ? 1 : 0;
      break;
    }
    default: break;
  }
  return p;
}
function colorOf(d) {
  if (Array.isArray(d.color)) return d.color;
  const named = { pink: SIGN_COLORS[0], amber: SIGN_COLORS[1], red: SIGN_COLORS[2], violet: SIGN_COLORS[3] };
  return named[d.color] || SIGN_COLORS[Math.floor(hash2(d.x | 0, d.y | 0) * SIGN_COLORS.length)];
}
function setDoorTiles(room, p, v) {
  for (let j = 0; j < p.th; j++) {
    const tx = p.tx, ty = p.ty + j;
    if (tx < 0 || ty < 0 || tx >= room.tw || ty >= room.th) continue;
    room.tiles[ty * room.tw + tx] = v;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Geometry helpers
const floorAt = (room, x, y) => { const t = tileAt(room, Math.floor(x / TILE), Math.floor(y / TILE)); return t === SOLID || t === ONEWAY; };
export function cablePoint(p, t) {
  const len = Math.hypot(p.x1 - p.x0, p.y1 - p.y0), sag = 4 + len * 0.1;
  return { x: p.x0 + (p.x1 - p.x0) * t, y: p.y0 + (p.y1 - p.y0) * t + sag * 4 * t * (1 - t) };
}
// Points along whatever is live and touchable of a cable (whole, or its two hanging strands).
function cableSamples(p) {
  const out = [];
  if (!p.cutAt) {
    const n = Math.max(4, Math.ceil(Math.hypot(p.x1 - p.x0, p.y1 - p.y0) / 3));
    for (let k = 0; k <= n; k++) out.push(cablePoint(p, k / n));
  } else for (const s of p.strands) {
    const n = Math.max(2, Math.ceil(s.len / 3));
    for (let k = 1; k <= n; k++) out.push(strandPoint(s, k / n));
  }
  return out;
}
function strandPoint(s, t) { // a hanging strand: anchor to tip, with a little slack sag when the tip is near
  const d = Math.hypot(s.x - s.ax, s.y - s.ay), slack = Math.max(0, s.len - d) * 0.5;
  return { x: s.ax + (s.x - s.ax) * t, y: s.ay + (s.y - s.ay) * t + slack * 4 * t * (1 - t) };
}
const inBody = (e, x, y, pad = 1) => x > e.x - e.w / 2 - pad && x < e.x + e.w / 2 + pad && y > e.y - e.h - pad && y < e.y + pad;
const inKit = (pl, x, y) => x > pl.x - 3.5 && x < pl.x + 3.5 && y > pl.y - 14 && y < pl.y + 0.5;
const standsOn = (a, x0, x1, y) => a.x + (a.w || 6) / 2 > x0 && a.x - (a.w || 6) / 2 < x1 && Math.abs(a.y - y) <= 2;
const alive = (e) => !e.dead && e.kind !== 'turret';

function segRect(x0, y0, x1, y1, rx0, ry0, rx1, ry1) { // Liang-Barsky
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  for (const [pp, q] of [[-dx, x0 - rx0], [dx, rx1 - x0], [-dy, y0 - ry0], [dy, ry1 - y0]]) {
    if (pp === 0) { if (q < 0) return false; continue; }
    const r = q / pp;
    if (pp < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Sight and hazards (installed on the room for enemies.js)
export function losBlocked(state, x0, y0, x1, y1) {
  for (const p of state.list) if (p.kind === 'steam' && p.dens > 0.5 && segRect(x0, y0, x1, y1, p.x, p.y, p.x + p.w, p.y + p.h)) return true;
  return false;
}
function hazardAt(state, x, y, pad) {
  for (const p of state.list) {
    if (p.kind === 'zap' && p.live && x >= p.x0 - pad && x <= p.x1 + pad && y >= p.y - 6 - pad && y <= p.y + pad) return true;
    if (p.kind === 'beam' && x >= Math.min(p.x0, p.x1) - 2 - pad && x <= Math.max(p.x0, p.x1) + 2 + pad && y >= Math.min(p.y0, p.y1) - 2 - pad && y <= Math.max(p.y0, p.y1) + 2 + pad) return true; // never walk into a beam, live or not
    if (p.kind === 'cable' && p.live && Math.abs(x - (p.x0 + p.x1) / 2) <= Math.abs(p.x1 - p.x0) / 2 + 40 && cableSamples(p).some((q) => Math.abs(q.x - x) <= pad + 5 && Math.abs(q.y - y) <= pad + 5)) return true; // a live cable or strand: walk short of it
    if (p.kind === 'puddle' && p.liveT > 0 && x >= p.x0 - pad && x <= p.x1 + pad && y >= p.y - 6 - pad && y <= p.y + pad) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// Update. ctx = { room, player, enemies, bullets, wtime }. dt = WORLD dt.
export function updateProps(state, ctx, dt, events) {
  const room = ctx.room || state.room, pl = ctx.player, enemies = ctx.enemies || [];
  state.t += dt;
  const killKit = (by) => { if (pl && !pl.caught && !(pl.graceT > 0)) events.push({ type: 'killPlayer', by }); };
  // breakers: keep linked turrets switched off
  if (state.cut.size) for (const e of enemies) if (e.kind === 'turret' && e.id != null && state.cut.has(e.id)) e.disabled = true;
  for (const p of state.list) {
    switch (p.kind) {
      case 'glyph': if (p.a > 0 && glyphUsed(p)) p.a = Math.max(0, p.a - dt / GLYPH_FADE); break;
      case 'door': {
        if (!p.open) { // alarm men shut behind a door pound on it (shutter shakes, thuds); after DOOR_HOLD s it bursts open
          const dx0 = p.tx * TILE + TILE / 2, top = p.ty * TILE, bot = (p.ty + p.th) * TILE;
          let side = 0;
          for (const e of enemies) if (alive(e) && e.state === 'fight' && Math.abs(e.x - dx0) < 16 && e.y > top && e.y - e.h < bot) side = sign(e.x - dx0) || 1;
          if (!side) { p.bangT = Math.max(0, (p.bangT || 0) - dt); break; }
          p.bangT = (p.bangT || 0) + dt; p.thudT = (p.thudT || 0) - dt;
          if (p.thudT <= 0) { p.thudT = 0.42; events.push({ type: 'doorBang', x: dx0 - side * 5, y: (p.ty + p.th / 2) * TILE }); }
          if (p.bangT > DOOR_HOLD) { // it gives: the panel flies out toward Kit's side, harmless, and they pour through
            p.open = true; p.dir = -side; p.killT = 0;
            setDoorTiles(state.room, p, EMPTY);
            const cy = (p.ty + p.th / 2) * TILE;
            p.panel = { x: dx0, y: cy, vx: p.dir * 160, vy: -90, rot: 0, spin: p.dir * 7, rest: false };
            events.push({ type: 'spark', x: dx0, y: cy }, { type: 'doorBang', x: dx0, y: cy, burst: true });
          }
          break;
        }
        if (!p.panel) break;
        const pn = p.panel;
        if (!pn.rest) {
          pn.vy += GRAV * dt; pn.x += pn.vx * dt; pn.y += pn.vy * dt; pn.rot += pn.spin * dt;
          if (solidAtPx(room, pn.x + sign(pn.vx) * 4, pn.y)) { pn.vx *= -0.3; pn.spin *= -0.5; }
          if (pn.vy > 0 && floorAt(room, pn.x, pn.y + 3)) {
            pn.y = Math.floor((pn.y + 3) / TILE) * TILE - 3;
            if (pn.vy > 120) { pn.vy *= -0.25; pn.vx *= 0.5; } else { pn.vy = 0; pn.vx = 0; pn.rest = true; pn.rot = Math.PI / 2; }
          }
          if (pn.y > room.h + 40) pn.rest = true;
        }
        if (p.killT > 0) { // the panel sweeps the doorway's far side
          p.killT -= dt;
          const dx0 = p.tx * TILE + TILE / 2, top = p.ty * TILE, bot = (p.ty + p.th) * TILE;
          for (const e of enemies) {
            if (!alive(e)) continue;
            const far = (e.x - dx0) * p.dir;
            if (far > 0 && far <= DOOR_KILL + e.w / 2 && e.y > top && e.y - e.h < bot) events.push({ type: 'propKill', e, dx: p.dir, dy: -0.25, by: 'door' });
          }
        }
        break;
      }
      case 'breaker': { // remember where the linked turrets hang, so the wire can run to them
        if (p.flick > 0) p.flick -= dt;
        p.turrets = enemies.filter((e) => e.kind === 'turret' && e.id != null && (p.links || []).includes(e.id)).map((e) => ({ x: e.x0, y: e.y0 }));
        break;
      }
      case 'corridor': if (p.flash > 0) p.flash -= dt; break;
      case 'cable': {
        if (p.cutAt) for (const s of p.strands) stepStrand(s, room, dt, state, p, events);
        if (!p.live) break;
        for (const q of cableSamples(p)) {
          // a hanging live cable is a fixed hazard; once cut, its swinging ends only hurt enemies (Justin, Dec 4 pm: nothing
          // that moves because Kit cut or triggered it may hurt Kit, only static hazards like the arcs)
          if (pl && !p.cutAt && inKit(pl, q.x, q.y)) { killKit('cable'); break; }
        }
        for (const e of enemies) if (alive(e) && cableSamples(p).some((q) => inBody(e, q.x, q.y))) events.push({ type: 'propKill', e, dx: 0, dy: -1, by: 'cable' });
        break;
      }
      case 'zap':
        if (!p.live) break;
        if (pl && !pl.caught && standsOn(pl, p.x0, p.x1, p.y)) killKit('zap');
        for (const e of enemies) if (alive(e) && standsOn(e, p.x0, p.x1, p.y)) events.push({ type: 'propKill', e, dx: 0, dy: -1, by: 'zap' });
        break;
      case 'puddle':
        if (p.liveT <= 0) break;
        p.liveT -= dt;
        // a puddle made live by a cut cable only kills enemies (same rule: a triggered hazard never hurts Kit)
        for (const e of enemies) if (alive(e) && standsOn(e, p.x0, p.x1, p.y)) events.push({ type: 'propKill', e, dx: 0, dy: -1, by: 'puddle' });
        break;
      case 'sign': {
        if (p.hanging) break;
        if (p.brokenT > 0) p.brokenT -= dt;
        if (p.rest) break;
        p.vy += GRAV * dt; p.dy += p.vy * dt;
        const x0 = p.x, x1 = p.x + p.w, y0 = p.y + p.dy, y1 = y0 + p.h;
        for (const e of enemies) if (alive(e) && e.x + e.w / 2 > x0 && e.x - e.w / 2 < x1 && e.y > y0 && e.y - e.h < y1) events.push({ type: 'propKill', e, dx: 0, dy: 1, by: 'sign' });
        let landed = false;
        for (let x = x0 + 1; x < x1; x += 3) if (floorAt(room, x, y1)) landed = true;
        if (landed || y1 > room.h + 20) {
          p.dy = Math.floor(y1 / TILE) * TILE - p.h - p.y; p.vy = 0; p.rest = true; p.brokenT = 0.5;
          events.push({ type: 'noise', x: p.x + p.w / 2, y: y1, r: SIGN_NOISE }, { type: 'spark', x: p.x + p.w / 2, y: y1 - 2 }, { type: 'shake', v: 3 });
        }
        break;
      }
      case 'beam': {
        const cyc = p.on + p.off, ph = ((state.t + p.phase) % cyc + cyc) % cyc;
        p.live = ph < p.on; p.lit = p.live ? 1 : ph > cyc - p.warn ? 0.35 : 0; // a faint flicker just before it comes back
        if (!p.live) break;
        const n = Math.max(2, Math.ceil(Math.hypot(p.x1 - p.x0, p.y1 - p.y0) / 2));
        for (let k = 0; k <= n; k++) {
          const x = p.x0 + (p.x1 - p.x0) * k / n, y = p.y0 + (p.y1 - p.y0) * k / n;
          if (pl && inKit(pl, x, y)) { killKit('beam'); break; }
        }
        for (const e of enemies) if (alive(e)) for (let k = 0; k <= n; k++) if (inBody(e, p.x0 + (p.x1 - p.x0) * k / n, p.y0 + (p.y1 - p.y0) * k / n)) { events.push({ type: 'propKill', e, dx: 0, dy: -1, by: 'beam' }); break; }
        break;
      }
      case 'shutter': {
        const x0 = p.tx * TILE, top = p.ty * TILE, h = p.th * TILE;
        if (p.mode === 'armed') { p.wait -= dt; if (p.wait <= 0) { p.mode = 'closing'; events.push({ type: 'shutter', x: x0 + TILE / 2, y: top }); } }
        if (p.mode === 'closing') {
          p.frac = Math.min(1, p.frac + dt / p.close);
          const edge = top + h * p.frac;
          // it crushes men under it; Kit is pushed out to the side he's nearer instead (a triggered hazard never hurts Kit)
          if (pl && !pl.caught && pl.x + 3 > x0 && pl.x - 3 < x0 + TILE && pl.y > top && pl.y - (pl.h || 14) < edge - 1) { pl.x = pl.x < x0 + TILE / 2 ? x0 - 3.5 : x0 + TILE + 3.5; pl.vx = 0; }
          for (const e of enemies) if (alive(e) && e.x + e.w / 2 > x0 && e.x - e.w / 2 < x0 + TILE && e.y > top && e.y - e.h < edge - 1) events.push({ type: 'propKill', e, dx: 0, dy: 1, by: 'shutter' });
          if (p.frac >= 1) { p.mode = 'closed'; setDoorTiles(room, p, SOLID); events.push({ type: 'noise', x: x0 + TILE / 2, y: top + h, r: 120 }, { type: 'shake', v: 2 }); }
        } else if (p.mode === 'closed' && p.opens.length && !enemies.some((e) => alive(e) && p.opens.includes(e.pocket) && (!pl || Math.sign(e.x - (x0 + TILE / 2)) === Math.sign(pl.x - (x0 + TILE / 2))))) {
          // reopens once the listed men on Kit's side of it are dead: the ones he was sealed in with (no deadlock)
          p.mode = 'opening'; setDoorTiles(room, p, EMPTY);
        } else if (p.mode === 'opening') { p.frac = Math.max(0, p.frac - dt / 0.3); if (p.frac <= 0) p.mode = 'done'; }
        break;
      }
      case 'steam': {
        const cyc = p.on + p.off, ph = ((state.t + p.phase) % cyc + cyc) % cyc;
        const want = ph < p.on ? 1 : 0;
        p.dens = clamp(p.dens + (want ? dt / 0.15 : -dt / 0.25), 0, 1);
        break;
      }
      default: break;
    }
  }
}

function stepStrand(s, room, dt, state, cable, events) {
  if (s.rest) return;
  const vx = (s.x - s.px) * 0.995, vy = (s.y - s.py) * 0.995;
  s.px = s.x; s.py = s.y;
  s.x += vx; s.y += vy + GRAV * dt * dt;
  // rope constraint
  const dx = s.x - s.ax, dy = s.y - s.ay, d = Math.hypot(dx, dy);
  if (d > s.len) { s.x = s.ax + dx / d * s.len; s.y = s.ay + dy / d * s.len; }
  // floor
  if (floorAt(room, s.x, s.y)) { s.y = Math.floor(s.y / TILE) * TILE - 0.5; s.py = s.y; s.px = s.x - (s.x - s.px) * 0.3; s.ground = true; }
  s.t += dt;
  if (s.t > 4 && Math.hypot(s.x - s.px, s.y - s.py) < 0.02) s.rest = true;
  // a live end in a puddle electrifies it (once per strand)
  if (cable.live && !s.dunked) for (const q of state.list) {
    if (q.kind !== 'puddle' || s.x < q.x0 - 1 || s.x > q.x1 + 1 || Math.abs(s.y - q.y) > 3) continue;
    s.dunked = true; q.liveT = PUDDLE_LIVE;
    events.push({ type: 'spark', x: s.x, y: q.y - 1 }, { type: 'noise', x: s.x, y: q.y, r: 120 });
  }
}

// Every man in the zone down (main.js): a breaker marked failsafe throws itself, so a puzzle lever behind a wall can never
// leave Kit locked in once every man is down (e.g. 2-2: the knife spent on the guard instead of the lever).
export function failsafeProps(state) {
  for (const p of state.list) if (p.kind === 'breaker' && p.failsafe && p.on) {
    p.on = false; p.flick = 0.3;
    for (const id of p.links || []) state.cut.add(id);
    for (const q of state.list) if ((q.kind === 'cable' || q.kind === 'zap') && q.id != null && state.cut.has(q.id)) q.live = false;
    for (const z of state.room.hazards || []) if (z.fence && state.cut.has(z.fence)) z.off = true;
  }
}
// An alarm (main.js: an enemy whose def has `alarm: name` noticed Kit): arm every open shutter with that name.
export function alarmProps(state, name, events) {
  let any = false;
  for (const p of state.list) if (p.kind === 'shutter' && p.alarm === name && p.mode === 'open') { p.mode = 'armed'; p.wait = p.delay; any = true; }
  if (any && events) events.push({ type: 'alarm', name });
  return any;
}
// A shot Kit sent back (deflected bullet) or a thrown item, moving from (x0, y0) to (x1, y1) this frame, hits props
// the way a slash does: throws a lever, cuts a cable, drops a sign, flings a shutter door open (Dec 4 slow-time pass).
export function shotProps(state, x0, y0, x1, y1, events) {
  const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1, len = Math.sqrt(L2);
  const hitFn = (px, py, r) => {
    const t = clamp(((px - x0) * dx + (py - y0) * dy) / L2, 0, 1);
    return Math.hypot(x0 + dx * t - px, y0 + dy * t - py) <= r + 1.5;
  };
  return slashProps(state, hitFn, dx / len, dy / len, events);
}

// ---------------------------------------------------------------------------------------------------------------
// Slash: called once per active slash frame. hitFn(x, y, r) as in player.slashHit; dx, dy = slash direction.
// Returns true if it hit any prop (main may use it for feedback).
export function slashProps(state, hitFn, dx, dy, events) {
  let any = false;
  for (const p of state.list) {
    switch (p.kind) {
      case 'door': {
        if (p.open) break;
        const cx = p.tx * TILE + TILE / 2;
        let hit = false;
        for (let j = 0; j < p.th && !hit; j++) hit = hitFn(cx, (p.ty + j) * TILE + TILE / 2, 4);
        if (!hit) break;
        p.open = true; p.dir = sign(dx) || p.face || 1; p.killT = 0.14;
        setDoorTiles(state.room, p, EMPTY);
        const cy = (p.ty + p.th / 2) * TILE;
        p.panel = { x: cx, y: cy, vx: p.dir * 260, vy: -60 + dy * 80, rot: 0, spin: p.dir * 9, rest: false };
        events.push({ type: 'noise', x: cx, y: cy, r: DOOR_NOISE }, { type: 'spark', x: cx + p.dir * 4, y: cy }, { type: 'shake', v: 3 }, { type: 'door', x: cx, y: cy });
        any = true; break;
      }
      case 'breaker': {
        if (!p.on) break;
        { const tp = leverTip(p); if (!(hitFn(p.x, p.y, 10) || hitFn(tp.x, tp.y, 5) || hitFn((p.x + tp.x) / 2, (p.y + 2 + tp.y) / 2, 4))) break; } // the whole big lever is the target
        p.on = false; p.flick = 0.3;
        for (const id of p.links || []) state.cut.add(id);
        for (const q of state.list) if ((q.kind === 'cable' || q.kind === 'zap') && q.id != null && state.cut.has(q.id)) q.live = false;
        for (const z of state.room.hazards || []) if (z.fence && state.cut.has(z.fence)) z.off = true; // an electric wall (Z tiles) dies with its breaker
        events.push({ type: 'spark', x: p.x, y: p.y }, { type: 'breaker', x: p.x, y: p.y });
        any = true; break;
      }
      case 'cable': {
        if (p.cutAt) break;
        const n = Math.max(4, Math.ceil(Math.hypot(p.x1 - p.x0, p.y1 - p.y0) / 3));
        for (let k = 1; k < n; k++) {
          const t = k / n, q = cablePoint(p, t);
          if (!hitFn(q.x, q.y, 2)) continue;
          const total = arcLen(p);
          p.cutAt = { x: q.x, y: q.y, t };
          const mk = (ax, ay, len, kick) => ({ ax, ay, len, x: q.x, y: q.y, px: q.x - kick, py: q.y, t: 0, rest: false, dunked: false });
          p.strands = [mk(p.x0, p.y0, total * t, -sign(dx) * 0.6), mk(p.x1, p.y1, total * (1 - t), -sign(dx) * 0.6)];
          events.push({ type: 'spark', x: q.x, y: q.y }, { type: 'cut', x: q.x, y: q.y });
          any = true; break;
        }
        break;
      }
      case 'sign': {
        if (!p.hanging) break;
        const bx = p.x + p.w / 2, by = p.y - 4;
        if (!(hitFn(bx, by, 5) || hitFn(p.x + 1, by, 3) || hitFn(p.x + p.w - 1, by, 3) || hitFn(bx, p.y + p.h / 2, Math.min(p.w, p.h) / 2))) break;
        p.hanging = false; p.vy = 30;
        events.push({ type: 'spark', x: bx, y: by }, { type: 'snap', x: bx, y: by });
        any = true; break;
      }
      default: break;
    }
  }
  return any;
}
function arcLen(p) {
  let L = 0, a = cablePoint(p, 0);
  for (let k = 1; k <= 20; k++) { const b = cablePoint(p, k / 20); L += Math.hypot(b.x - a.x, b.y - a.y); a = b; }
  return L;
}

// ---------------------------------------------------------------------------------------------------------------
// Draw (dyn layer, same calls as main's drawLanterns: px(x, y, c, a), aux(x, y, 0, emissive), rect)
const C = {
  ink: [8, 7, 12], shut: [66, 70, 82], shutL: [104, 110, 126], shutS: [40, 42, 52], rust: [110, 70, 50], lock: [160, 150, 120],
  box: [86, 88, 96], boxL: [130, 134, 144], boxS: [52, 54, 60], lever: [30, 30, 34], red: [255, 50, 60], dead: [70, 30, 34],
  wire: [14, 14, 18], wireL: [44, 46, 56], spark: [140, 210, 255], sparkHot: [235, 250, 255],
  water: [26, 34, 52], waterL: [70, 90, 120], steam: [196, 190, 184], vent: [40, 40, 46], bracket: [58, 56, 64],
};
export function drawProps(state, D, cam, t) {
  const P = (x, y, c, em = 0, a = 255, keep = false) => {
    x = Math.round(x - cam.x); y = Math.round(y - cam.y);
    if (x < -2 || y < -2 || x > W + 2 || y > H + 2) return;
    D.px(x, y, c, a); if (em) D.aux(x, y, 0, em); if (keep) D.aux(x, y, 1, 150); // keep = hazard colour survives slow time
  };
  // back to front: puddles and zaps (floor), steam last (it covers things)
  for (const p of state.list) if (p.kind === 'puddle') drawPuddle(p, P, t);
  for (const p of state.list) if (p.kind === 'zap') drawZap(p, P, t);
  for (const p of state.list) {
    if (p.kind === 'door') drawDoor(p, P, t);
    else if (p.kind === 'beam') drawBeam(p, P, t);
    else if (p.kind === 'shutter') drawShutter(p, P, t);
    else if (p.kind === 'breaker') { drawLeverWire(state, p, P, t); drawBreaker(p, P, t); }
    else if (p.kind === 'cable') drawCable(p, P, t);
    else if (p.kind === 'sign') drawSign(p, P, t);
  }
  for (const p of state.list) if (p.kind === 'steam') drawSteam(p, P, t);
  for (const p of state.list) if (p.kind === 'glyph' && p.a > 0) drawGlyph(p, P, t);
}

// Key glyph: a little keycap with the key's letters in a 3x5 pixel font, bobbing and pulsing so the eye finds it.
const FONT3 = { S: ['111', '100', '111', '001', '111'], H: ['101', '101', '111', '101', '101'], I: ['111', '010', '010', '010', '111'],
  F: ['111', '100', '110', '100', '100'], T: ['111', '010', '010', '010', '010'] };
function drawGlyph(p, P0, t) {
  // drawn at 2x (Dec 4 cold play: a fresh player never noticed the 11 px keycap)
  const G = 2, P = (x, y, ...r) => { for (let b = 0; b < G; b++) for (let a = 0; a < G; a++) P0(p.x + (x - p.x) * G + a, p.y + (y - p.y) * G + b, ...r); };
  const label = p.key, w = Math.max(11, label.length * 4 + 3), h = 11, x0 = Math.round(p.x - w / 2), tx = x0 + Math.floor((w - label.length * 4 + 1) / 2);
  const pulse = 0.5 + 0.5 * Math.sin(t * 6 + p.idx), y0 = Math.round(p.y - h - 2 - Math.round(pulse * 1.5));
  const a = Math.round(255 * clamp(p.a, 0, 1)), em = Math.round(110 + 120 * pulse);
  const hi = [Math.round(170 + 70 * pulse), Math.round(235 + 20 * pulse), 255], lo = [70, 110, 130], fill = [16, 20, 30], ink = [230, 250, 255];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const edgeT = j === 0 || i === 0, edgeB = j === h - 1 || i === w - 1;
    if ((i === 0 || i === w - 1) && (j === 0 || j === h - 1)) continue; // rounded corners
    P(x0 + i, y0 + j, edgeT ? hi : edgeB ? lo : fill, edgeT ? em : 0, a, true);
  }
  for (let c = 0; c < label.length; c++) {
    const rows = FONT3[label[c]] || FONT3.S;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (rows[j][i] === '1') P(tx + c * 4 + i, y0 + 3 + j, ink, em, a, true);
  }
}

// Corridors sit in the back wall, so main draws them before the people (drawCorridors), not with the other props.
export function drawCorridors(state, D, cam, t) {
  const P = (x, y, c, em = 0) => {
    x = Math.round(x - cam.x); y = Math.round(y - cam.y);
    if (x < -2 || y < -2 || x > W + 2 || y > H + 2) return;
    D.px(x, y, c); if (em) D.aux(x, y, 0, em);
  };
  for (const p of state.list) if (p.kind === 'corridor') drawCorridor(p, P, t);
}
function drawCorridor(p, P, t) {
  const x0 = Math.round(p.x) - 6, y1 = Math.round(p.y), y0 = y1 - 22;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x0 + 12; x++) {
    const edge = x === x0 || x === x0 + 11 || y === y0;
    const depth = Math.min(1, (y - y0) / 22);
    P(x, y, edge ? [92, 94, 110] : [Math.round(6 + 6 * depth), Math.round(6 + 5 * depth), Math.round(10 + 8 * depth)]);
  }
  // a dim lamp over the doorway; it flares when someone comes through
  const lit = p.flash > 0 ? 255 : 110, c = p.flash > 0 ? [255, 120, 120] : [200, 190, 150];
  for (let x = x0 + 3; x < x0 + 9; x++) P(x, y0 - 2, c, lit);
}

function drawDoor(p, P, t) {
  const x0 = p.tx * TILE, y0 = p.ty * TILE, h = p.th * TILE;
  if (!p.open) { // a roll-down shutter: horizontal ribs, a bottom bar with a padlock; it jumps when pounded from behind
    const j = p.thudT > 0.3 ? (Math.round(p.thudT * 50) % 2 ? 1 : -1) : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < TILE; x++) {
      let c = y % 3 === 0 ? C.shutS : y % 3 === 1 ? C.shutL : C.shut;
      if (x === 0 || x === TILE - 1) c = C.ink;
      if ((x * 7 + y * 3) % 23 === 0) c = C.rust;
      if (y >= h - 2) c = y === h - 1 ? C.ink : C.shutS;
      P(x0 + x + j, y0 + y, c);
    }
    P(x0 + 3, y0 + h - 4, C.lock); P(x0 + 4, y0 + h - 4, C.lock); P(x0 + 3, y0 + h - 3, C.lock); P(x0 + 4, y0 + h - 3, [90, 80, 60]);
    for (let x = -1; x <= TILE; x++) P(x0 + x, y0 - 1, C.ink); // housing
    return;
  }
  // flung panel: a bent sheet tumbling, then lying flat
  const pn = p.panel; if (!pn) return;
  const c = Math.cos(pn.rot), s = Math.sin(pn.rot);
  for (let v = -h / 2; v < h / 2; v += 0.5) for (let u = -1.5; u <= 1.5; u += 0.5) {
    const x = pn.x + u * c - v * s, y = pn.y + u * s + v * c;
    P(x, y, Math.round(v) % 3 === 0 ? C.shutS : Math.abs(u) > 1 ? C.ink : C.shut);
  }
  // the empty housing stays
  for (let x = -1; x <= TILE; x++) P(x0 + x, y0 - 1, C.ink);
}

// Security beam: two emitter boxes always shown (red eye lit while live), a hot red line with a soft edge while live,
// a faint dotted guide while dark so the path is readable before it comes back on.
function drawBeam(p, P, t) {
  const n = Math.max(2, Math.ceil(Math.hypot(p.x1 - p.x0, p.y1 - p.y0))), vert = Math.abs(p.x1 - p.x0) < Math.abs(p.y1 - p.y0);
  for (let k = 0; k <= n; k++) {
    const x = p.x0 + (p.x1 - p.x0) * k / n, y = p.y0 + (p.y1 - p.y0) * k / n;
    if (p.lit >= 1) {
      P(x, y, [255, 220, 220], 1);
      P(vert ? x - 1 : x, vert ? y : y - 1, [255, 40, 60], 0.8, 200); P(vert ? x + 1 : x, vert ? y : y + 1, [255, 40, 60], 0.8, 200);
    } else if (p.lit > 0) { if (k % 2 === 0) P(x, y, [255, 60, 80], 0.5, 150); }
    else if (k % 4 === 0) P(x, y, [120, 30, 40], 0, 160);
  }
  for (const [ex, ey] of [[p.x0, p.y0], [p.x1, p.y1]]) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const edge = Math.abs(i) === 2 || Math.abs(j) === 2;
    P(ex + i, ey + j, edge ? C.ink : i === 0 && j === 0 ? (p.lit >= 1 ? [255, 90, 100] : [90, 30, 36]) : C.boxS, i === 0 && j === 0 && p.lit >= 1 ? 1 : 0);
  }
}
// Alarm shutter: a heavy roll-down in a yellow-black striped frame (reads as "this closes"), drawn down to its edge.
function drawShutter(p, P, t) {
  const x0 = p.tx * TILE, y0 = p.ty * TILE, h = p.th * TILE, edge = Math.round(h * p.frac);
  for (let y = -3; y < h; y++) for (const x of [-1, TILE]) P(x0 + x, y0 + y, (Math.floor((y + x) / 3) % 2) ? [230, 180, 40] : C.ink, p.mode === 'armed' || p.mode === 'closing' ? 0.6 : 0);
  for (let y = 0; y < edge; y++) for (let x = 0; x < TILE; x++) {
    let c = y % 3 === 0 ? C.shutS : y % 3 === 1 ? C.shutL : C.shut;
    if (y >= edge - 2) c = y === edge - 1 ? C.ink : [200, 160, 40];
    P(x0 + x, y0 + y, c);
  }
  if (p.mode === 'armed' || p.mode === 'closing') { const on = Math.floor(t * 8) % 2 === 0; for (let x = 1; x < TILE - 1; x++) P(x0 + x, y0 - 4, on ? [255, 60, 40] : [90, 20, 20], on ? 1 : 0); }
}

// The lever's handle: pivot low in the box, up and to the left while the power is on, down and right once thrown.
const LEVER_LEN = 20; // the handle sticks well out of the box, knob and all: it reads as a lever, not a box
function leverTip(p) {
  const a = p.on ? -Math.PI / 2 - 0.3 : Math.PI / 2 - 0.55;
  return { x: p.x + Math.cos(a) * LEVER_LEN, y: p.y + 2 + Math.sin(a) * LEVER_LEN, a };
}
function drawBreaker(p, P, t) {
  const x0 = Math.round(p.x) - 7, y0 = Math.round(p.y) - 9, up = p.on, pulse = 0.5 + 0.5 * Math.sin(t * 6);
  // a black backing board on the wall, so the lever reads on any background (a lit brick wall washed the first one out)
  for (let j = -26; j <= 25; j++) for (let i = -9; i <= 22; i++) {
    const edge = i === -9 || i === 22 || j === -26 || j === 25;
    P(x0 + i, y0 + j, edge ? [40, 38, 48] : [10, 9, 14]);
  }
  // glow halo around the box while live (bright, pulsing, keeps its colour in slow time)
  if (up) {
    const gc = [255, Math.round(120 + 100 * pulse), Math.round(50 + 60 * pulse)]; // a 2 px frame of light, pulsing orange to yellow
    for (let w = 2; w <= 3; w++) {
      for (let i = -w; i <= 13 + w; i++) { P(x0 + i, y0 - w, gc, 255, 255, true); P(x0 + i, y0 + 17 + w, gc, 255, 255, true); }
      for (let j = -w; j <= 17 + w; j++) { P(x0 - w, y0 + j, gc, 255, 255, true); P(x0 + 13 + w, y0 + j, gc, 255, 255, true); }
    }
  }
  // the panel: hazard yellow with black diagonal stripes (lit from inside while live), a dark face plate behind the slot
  for (let j = -1; j <= 18; j++) for (let i = -1; i <= 14; i++) {
    const edge = i < 0 || i > 13 || j < 0 || j > 17, plate = i >= 4 && i <= 10 && j >= 2 && j <= 13;
    const stripe = ((i + j) >> 1) % 2 === 0;
    const yel = up ? [255, 205, 50] : [120, 100, 40];
    const org = up ? [230, 90, 20] : [70, 40, 20];
    P(x0 + i, y0 + j, edge ? C.ink : plate ? [24, 22, 28] : stripe ? yel : org, edge || plate ? 0 : up ? (stripe ? 200 : 150) : 0);
  }
  for (let j = 3; j <= 12; j++) P(x0 + 7, y0 + j, [8, 6, 10]);
  // the handle: a thick 2 px shaft and a 4x4 knob
  const tip = leverTip(p), px = p.x, py = p.y + 2;
  for (let k = 0; k <= LEVER_LEN; k++) {
    const x = px + (tip.x - px) * k / LEVER_LEN, y = py + (tip.y - py) * k / LEVER_LEN;
    P(x, y, up ? [235, 235, 245] : [90, 90, 98], up ? 140 : 0); P(x + 1, y, up ? [170, 170, 185] : [60, 60, 66], up ? 90 : 0);
  }
  const kc = up ? [255, Math.round(20 + 40 * pulse), Math.round(25 + 20 * pulse)] : [60, 40, 44];
  for (let j = -3; j <= 2; j++) for (let i = -3; i <= 2; i++) if (Math.abs(i + 0.5) + Math.abs(j + 0.5) < 4.5) P(tip.x + i, tip.y + j, kc, up ? Math.round(40 + 40 * pulse) : 0, 255, up); // modest glow: it stays red
  P(px, py, C.ink); P(px + 1, py, C.boxL);
  // status light: red blink while live, dead after
  const blink = up && Math.floor(t * 2.5) % 2 === 0;
  for (const [i, j] of [[10, 3], [11, 3], [10, 4], [11, 4]]) P(x0 + i, y0 + j, up ? (blink ? [255, 170, 170] : C.red) : C.dead, up ? 255 : 0, 255, up);
  if (p.flick > 0) for (let k = 0; k < 8; k++) P(x0 + 7 + ((k * 5) % 11) - 5, y0 - 2 - (k % 4) * 2, C.sparkHot, 255);
  if (up) { // a big bobbing chevron so the switch is findable from across the screen
    const by = Math.round(Math.min(y0, tip.y - 3)) - 12 + Math.round(Math.sin(t * 5) * 2);
    for (let r = 0; r < 5; r++) for (let w = 0; w < 2; w++) for (const dx of [-(4 - r) - w, 4 - r + w]) P(x0 + 7 + dx, by + r, [255, 90, 90], 220, 255, true);
  }
}
// The wire from the lever to what it powers: out along the lever's height, then up or down to the target. Live: amber
// with bright pulses running from the lever to the hazard. Thrown: dark and still.
function leverTargets(state, p) {
  const out = [];
  for (const id of p.links || []) {
    const tiles = (state.room.hazards || []).filter((z) => z.fence === id);
    if (tiles.length) { // the fence tile nearest the lever's height
      let best = tiles[0];
      for (const z of tiles) if (Math.abs(z.y + z.h / 2 - p.y) + Math.abs(z.x - p.x) * 0.01 < Math.abs(best.y + best.h / 2 - p.y) + Math.abs(best.x - p.x) * 0.01) best = z;
      out.push({ x: best.x + (p.x < best.x ? 0 : best.w), y: best.y + best.h / 2 });
    }
  }
  for (const q of p.turrets || []) out.push(q);
  return out;
}
function drawLeverWire(state, p, P, t) {
  const live = p.on;
  for (const q of leverTargets(state, p)) {
    const sx = p.x + (q.x > p.x ? 8 : -8), sy = Math.round(p.y);
    const pts = [];
    const hx = Math.round(q.x), n1 = Math.abs(hx - sx), n2 = Math.abs(Math.round(q.y) - sy);
    for (let i = 0; i <= n1; i++) pts.push([sx + Math.sign(hx - sx) * i, sy]);
    for (let j = 1; j <= n2; j++) pts.push([hx, sy + Math.sign(q.y - sy) * j]);
    pts.forEach(([x, y], k) => {
      if (!live) { P(x, y, [38, 36, 42]); return; }
      const run = ((k - t * 90) % 14 + 14) % 14; // light running toward the hazard
      const hot = run < 3;
      P(x, y, hot ? [255, 240, 170] : [200, 130, 40], hot ? 255 : 120, 255, true);
      P(x, y + 1, [60, 40, 20]);
    });
    if (live) for (const [i, j] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) P(q.x + i, q.y + j, [255, 230, 150], 255, 255, true); // the hot end
  }
}

function drawCable(p, P, t) {
  const live = p.live;
  // live: a 2 px electric core that glows and keeps its colour in slow time (fresh player: a 1 px grey line read as rain)
  const hum = 0.75 + 0.25 * Math.sin(t * 18);
  const dot = (q, k) => {
    if (live) {
      const flick = (Math.floor(t * 24) + k) % 5 === 0;
      P(q.x, q.y, flick ? [255, 250, 190] : [255, 210, 60].map((v) => Math.round(v * hum)), flick ? 200 : 130, 255, true);
      P(q.x - 1, q.y, [255, 150, 20], 70, 220, true); P(q.x + 1, q.y, [255, 150, 20], 70, 220, true);
      if ((Math.floor(t * 12) * 13 + k * 7) % 23 === 0) { const d = (k % 2 ? 1 : -1) * (2 + (k % 3)); P(q.x + d, q.y - 1, [255, 240, 160], 160, 255, true); P(q.x + d * 1.5, q.y - 2, [255, 210, 80], 90, 220, true); }
    } else { P(q.x, q.y, C.wire); P(q.x, q.y - 1, C.wireL, 0, 120); }
    if (live && (Math.floor(t * 20) + k * 7) % 41 === 0) { P(q.x, q.y, C.sparkHot, 255); P(q.x + 1, q.y - 1, C.spark, 220); P(q.x - 1, q.y + 1, C.spark, 200); }
  };
  if (!p.cutAt) {
    const n = Math.max(4, Math.ceil(Math.hypot(p.x1 - p.x0, p.y1 - p.y0)));
    for (let k = 0; k <= n; k++) dot(cablePoint(p, k / n), k);
    // a travelling blue spark so the cable reads as live from across the screen
    if (live) {
      const q = cablePoint(p, (t * 0.7 + p.idx * 0.37) % 1);
      P(q.x, q.y, C.sparkHot, 255); P(q.x, q.y - 1, C.spark, 200); P(q.x + 1, q.y, C.spark, 200); P(q.x - 1, q.y, C.spark, 200);
    }
  } else for (const s of p.strands) {
    const n = Math.max(2, Math.ceil(s.len));
    for (let k = 0; k <= n; k++) dot(strandPoint(s, k / n), k);
    if (live) { // the cut end fizzes
      const f = Math.floor(t * 30) % 3;
      P(s.x, s.y, C.sparkHot, 255); P(s.x + (f - 1), s.y - 1, C.spark, 230); P(s.x - (f - 1), s.y + 1, C.spark, 200);
    }
  }
  // anchors (insulators)
  for (const [x, y] of [[p.x0, p.y0], [p.x1, p.y1]]) { P(x, y, [150, 140, 120]); P(x, y - 1, [90, 84, 70]); }
}

function drawZap(p, P, t) {
  for (let x = p.x0; x <= p.x1; x++) {
    P(x, p.y - 1, p.live ? [40, 70, 110] : [34, 36, 44]);
    if (!p.live) continue;
    const k = (x * 13 + Math.floor(t * 24) * 7) % 11;
    if (k < 3) { P(x, p.y - 2 - (k === 0 ? 1 : 0), k === 0 ? C.sparkHot : C.spark, 230); }
    else P(x, p.y - 1, [70, 140, 220], 120);
  }
}

function drawPuddle(p, P, t) {
  const live = p.liveT > 0;
  for (let x = p.x0; x <= p.x1; x++) {
    const ripple = Math.sin(x * 0.7 + t * 3) > 0.85;
    P(x, p.y - 1, live ? [90, 180, 255] : ripple ? C.waterL : C.water, live ? 200 : 0, live ? 255 : 220);
    if (live && (x * 7 + Math.floor(t * 30) * 5) % 9 < 2) P(x, p.y - 2 - ((x + Math.floor(t * 30)) % 3), C.sparkHot, 255);
  }
}

function drawSign(p, P, t) {
  const x0 = Math.round(p.x), y0 = Math.round(p.y + p.dy), w = p.w, h = p.h;
  // bracket (stays on the wall)
  const by = Math.round(p.y) - 4;
  for (let x = x0 - 1; x <= x0 + w; x++) P(x, by, C.bracket);
  for (let y = by - 4; y < by; y++) P(x0 + Math.round(w / 2), y, C.bracket);
  if (p.hanging) for (const cx of [x0 + 1, x0 + w - 2]) for (let y = by + 1; y < y0; y++) P(cx, y, (y & 1) ? C.bracket : C.ink);
  const lit = p.hanging || (p.brokenT > 0 && Math.floor(t * 25) % 3 === 0);
  const col = p.col, dim = [Math.round(col[0] * 0.25), Math.round(col[1] * 0.25), Math.round(col[2] * 0.25)];
  // box: dark frame, tube glyphs inside (our own made-up shop glyphs, from the sign's position hash)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const edge = i === 0 || j === 0 || i === w - 1 || j === h - 1;
    if (edge) { P(x0 + i, y0 + j, lit ? dim : C.ink); continue; }
    const gi = Math.floor((i - 1) / 4), gx = (i - 1) % 4, gy = j - 1;
    const g = hash2((p.x | 0) + gi * 31, (p.y | 0) + 7);
    let on = false;
    if (gx < 3 && gy >= 0 && gy < h - 2) {
      const mid = Math.floor((h - 2) / 2);
      on = (g < 0.5 && gx === 1) || (g >= 0.25 && gy === mid) || (g > 0.6 && gy === 0) || (g < 0.3 && gy === h - 3) || (g > 0.8 && gx === 0);
    }
    if (p.rest && (i + j) % 5 === 0) on = false; // smashed
    P(x0 + i, y0 + j, on ? (lit ? col : dim) : [16, 14, 20], on && lit ? 230 : 0);
  }
}

function drawSteam(p, P, t) {
  // the vent grate at the bottom
  for (let x = p.x + 1; x < p.x + p.w - 1; x++) P(x, p.y + p.h - 1, (x & 1) ? C.vent : C.ink);
  if (p.dens <= 0.02) return;
  const n = Math.round(p.w * p.h / 9);
  for (let i = 0; i < n; i++) {
    const r1 = hash2(i * 13 + (p.x | 0), 5), r2 = hash2(i * 7, 11 + (p.y | 0)), r3 = hash2(i, 23);
    const rise = ((t * (14 + r3 * 18) + r2 * p.h) % p.h);
    const y = p.y + p.h - 1 - rise, k = rise / p.h;
    const x = p.x + r1 * p.w + Math.sin(t * 1.7 + i) * 2 * k;
    const a = Math.round(p.dens * (1 - k * 0.5) * (150 + r3 * 90));
    const sz = 1 + (k > 0.3 ? 1 : 0) + (k > 0.7 ? 1 : 0);
    // faintly self-lit so it reads in a dark street (it catches the stall lights in the fiction)
    for (let dy = 0; dy < sz; dy++) for (let dx = 0; dx < sz + 1; dx++) P(x + dx, y + dy, C.steam, Math.round(70 * p.dens), Math.min(255, a));
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Lights (world space, same shape as main's allLights entries). Only what is near the screen.
export function propLights(state, cam) {
  const out = [];
  const near = (x, y) => !cam || (x > cam.x - 60 && x < cam.x + W + 60 && y > cam.y - 60 && y < cam.y + H + 60);
  for (const p of state.list) {
    if (p.kind === 'sign') {
      const lit = p.hanging || (p.brokenT > 0 && Math.floor(state.t * 25) % 3 === 0);
      const x = p.x + p.w / 2, y = p.y + p.dy + p.h / 2;
      if (lit && near(x, y)) { const c = p.col; out.push({ x, y, radius: Math.max(p.w, p.h) + 34, r: c[0] / 140, g: c[1] / 140, b: c[2] / 140, haze: 0.8, shadow: false }); }
    } else if (p.kind === 'beam' && p.lit >= 1 && near((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2)) {
      const L = Math.hypot(p.x1 - p.x0, p.y1 - p.y0), k = Math.max(1, Math.round(L / 40));
      for (let i = 0; i < k; i++) { const f = (i + 0.5) / k; out.push({ x: p.x0 + (p.x1 - p.x0) * f, y: p.y0 + (p.y1 - p.y0) * f, radius: 26, r: 1.4, g: 0.15, b: 0.2, haze: 0.4, shadow: false }); }
    } else if (p.kind === 'breaker' && p.on && near(p.x, p.y)) {
      const pulse = 0.7 + 0.3 * Math.sin(state.t * 5);
      out.push({ x: p.x, y: p.y + 2, radius: 12, r: 1.2 * pulse, g: 0.25 * pulse, b: 0.1, haze: 0, shadow: false, flash: true }); // only a touch of spill: the lever is lit from inside, so it outshines the wall instead of lighting it up
    } else if (p.kind === 'puddle' && p.liveT > 0 && near((p.x0 + p.x1) / 2, p.y)) {
      out.push({ x: (p.x0 + p.x1) / 2, y: p.y - 4, radius: (p.x1 - p.x0) / 2 + 30, r: 0.6, g: 1.4, b: 2.4, haze: 1.0, shadow: false, flash: true });
    } else if (p.kind === 'zap' && p.live && near((p.x0 + p.x1) / 2, p.y)) {
      out.push({ x: (p.x0 + p.x1) / 2, y: p.y - 4, radius: (p.x1 - p.x0) / 2 + 16, r: 0.3, g: 0.7, b: 1.4, haze: 0.5, shadow: false });
    } else if (p.kind === 'cable' && p.live && !p.cutAt) { // the whole live cable throws a cold glow on what's around it
      for (const k of [0.25, 0.75]) { const q = cablePoint(p, k); if (near(q.x, q.y)) out.push({ x: q.x, y: q.y, radius: 22, r: 1.4, g: 0.9, b: 0.2, haze: 0.7, shadow: false, flash: true }); }
    } else if (p.kind === 'cable' && p.live && p.cutAt) {
      for (const s of p.strands) if (near(s.x, s.y)) out.push({ x: s.x, y: s.y, radius: 18, r: 0.6, g: 1.2, b: 2.0, haze: 0.6, shadow: false, flash: true });
    }
  }
  return out;
}
