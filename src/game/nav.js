// Enemy navigation (Justin, Dec 4: "gun enemies should run towards me and not just look up", "enemy pathing should be
// smarter, gun guys on other floors that are aggroed should run towards me", "they can use doors as they please",
// and "the enemies are literally jumping right off to chase me", "enemies should never kill themselves").
//
// A graph built once per room from its tiles, so it holds in every stage with no per-level data:
// - a RUN is a stretch of floor a man can stand on (floor tile, a body's height of open space above, no hazard).
//   Shut doors count as open floor: a man who walks into one pounds it until it bursts (props.js).
// - LINKS join runs: 'hop' (a step or short gap up to HOP_RISE higher, or a gap of up to HOP_GAP at the same level),
//   'drop' (off a run's end onto a run below, at most MAX_DROP down, a clear fall with no hazard in it or under it),
//   and 'corr' (the stage 2 corridors, from the zone's props).
// Alerted men plan a path over it (Dijkstra, cheap: a zone has a few dozen runs) to Kit's run (melee) or to the
// nearest spot with a clear shot at Kit (guns), and enemies.js walks it. A drop is deliberate: he stops at the edge,
// looks, then steps off. Nothing else ever carries a man off a ledge (footingOK in enemies.js).
import { TILE } from '../engine/core.js';
import { tileAt, SOLID, ONEWAY } from './world.js';
import { cablePoint } from './props.js';

export const NAV = { BODY: 4, HOP_RISE: 32, HOP_GAP: 24, MAX_DROP: 120, COST_HOP: 30, COST_DROP: 40, COST_CORR: 140, REPLAN: 0.35 };

const isFloor = (t) => t === SOLID || t === ONEWAY;

function hazardRect(room, x0, y0, x1, y1, extra) {
  for (const h of room.hazards || []) if (!h.off && x1 > h.x && x0 < h.x + h.w && y1 > h.y && y0 < h.y + h.h) return true;
  for (const z of extra) if (x1 > z.x0 && x0 < z.x1 && y1 > z.y0 && y0 < z.y1) return true;
  return false;
}

// Live zap strips and puddles that can go live are hazards for planning (props.js state, read once at build).
function propHazards(props) {
  const out = [];
  for (const p of (props && props.list) || []) {
    if (p.kind === 'zap' || p.kind === 'puddle') out.push({ x0: p.x0, x1: p.x1, y0: p.y - 8, y1: p.y + 1 });
    // a live cable kills on touch: small boxes along it, so men neither stand in it nor drop through it (Dec 4)
    if (p.kind === 'cable') for (let k = 0; k <= 12; k++) { const q = cablePoint(p, k / 12); out.push({ x0: q.x - 4, x1: q.x + 4, y0: q.y - 4, y1: q.y + 4 }); }
  }
  return out;
}

export function buildNav(room, props) {
  const doors = new Set();
  for (const p of (props && props.list) || []) if (p.kind === 'door') for (let j = 0; j < p.th; j++) doors.add(p.tx + ',' + (p.ty + j));
  const tile = (tx, ty) => (doors.has(tx + ',' + ty) ? 0 : tileAt(room, tx, ty));
  const extra = propHazards(props);
  const stand = (tx, ty) => { // can a man stand on top of floor tile (tx, ty)?
    if (tx < 0 || tx >= room.tw || ty <= 0 || !isFloor(tile(tx, ty))) return false;
    for (let k = 1; k <= NAV.BODY; k++) if (tile(tx, ty - k) === SOLID) return false;
    return !hazardRect(room, tx * TILE, (ty - NAV.BODY) * TILE, (tx + 1) * TILE, ty * TILE + 2, extra);
  };
  const runs = [], runAtTile = new Map();
  for (let ty = 1; ty < room.th; ty++) {
    let tx = 0;
    while (tx < room.tw) {
      if (!stand(tx, ty)) { tx++; continue; }
      const a = tx;
      while (tx + 1 < room.tw && stand(tx + 1, ty)) tx++;
      const r = { id: runs.length, ty, a, b: tx, y: ty * TILE, x0: a * TILE, x1: (tx + 1) * TILE, links: [] };
      runs.push(r);
      for (let k = a; k <= tx; k++) runAtTile.set(k + ',' + ty, r);
      tx++;
    }
  }
  const nav = { runs, runAtTile, room, built: true };
  const link = (from, to, kind, x, extraCost, dir) => from.links.push({ to, kind, x, cost: extraCost, dir });
  for (const r of runs) {
    for (const dir of [-1, 1]) {
      const edgeTx = dir < 0 ? r.a : r.b, edgeX = dir < 0 ? r.x0 + 4 : r.x1 - 4;
      // hops: a run up to HOP_RISE higher (or level) starting within HOP_GAP of this end, on that side
      for (const o of runs) {
        if (o === r) continue;
        const rise = r.y - o.y;
        if (rise < -2 || rise > NAV.HOP_RISE) continue;
        const near = dir > 0 ? o.x0 - r.x1 : r.x0 - o.x1; // the gap between this end and o's near end
        if (near < -TILE * 2 || near > NAV.HOP_GAP) continue;
        if (rise <= 2 && near <= 0) continue; // overlapping level runs are the same floor
        // head room for the whole arc: every column from this end to o's near tile is open from a body above o's top
        // (plus a tile for the apex) down to this run's floor, apart from o's own floor tile
        const farTx = dir > 0 ? o.a : o.b;
        let clear = true;
        for (let tx = edgeTx; clear && tx !== farTx + dir; tx += dir) {
          for (let ty = Math.min(r.ty, o.ty) - NAV.BODY - 1; ty < r.ty && clear; ty++) {
            if (tx === farTx && ty === o.ty) continue;
            if (tile(tx, ty) === SOLID) clear = false;
          }
          if (Math.abs(tx - edgeTx) > 6) clear = false;
        }
        if (clear) link(r, o, 'hop', edgeX, NAV.COST_HOP + rise, dir);
      }
      // drops: step off this end; the column beyond must be open air, the fall clear, the landing a run
      const ctx = edgeTx + dir;
      if (ctx < 0 || ctx >= room.tw || isFloor(tile(ctx, r.ty))) continue;
      let landed = null;
      for (let ty = r.ty + 1; ty < room.th && (ty - r.ty) * TILE <= NAV.MAX_DROP; ty++) {
        const t = tile(ctx, ty);
        if (t === SOLID || t === ONEWAY) { landed = runAtTile.get(ctx + ',' + ty) || null; break; }
      }
      if (!landed) continue;
      // the column he falls through (a body wide) and the patch he lands on must be free of hazards
      const fx0 = Math.min(ctx, ctx + dir) * TILE, fx1 = (Math.max(ctx, ctx + dir) + 1) * TILE;
      if (hazardRect(room, fx0, (r.ty - NAV.BODY) * TILE, fx1, landed.y + 2, extra)) continue;
      link(r, landed, 'drop', edgeX, NAV.COST_DROP + (landed.y - r.y) * 0.2, dir);
    }
  }
  // corridors (props.js 'corridor' defs: x = doorway centre, y = the floor top it stands on, to = the other end's id)
  const corr = ((props && props.list) || []).filter((q) => q.kind === 'corridor');
  const byId = Object.fromEntries(corr.map((c) => [c.id, c]));
  for (const c of corr) {
    const o = byId[c.to];
    if (!o) continue;
    const a = runAt(nav, c.x, c.y), b = runAt(nav, o.x, o.y);
    if (a && b && a !== b) a.links.push({ to: b, kind: 'corr', x: c.x, cost: NAV.COST_CORR, corr: c, exitX: o.x });
  }
  return nav;
}

// The run whose top a pair of feet at (x, y) stand on (y = feet), or null.
export function runAt(nav, x, y, slack = 3) {
  const ty = Math.round(y / TILE);
  if (Math.abs(ty * TILE - y) > slack) return null;
  for (const r of nav.runs) if (r.ty === ty && x >= r.x0 - 4 && x <= r.x1 + 4) return r;
  return null;
}
// The run under a point (Kit in the air): the first run below within 200 px whose span holds x.
export function runBelow(nav, x, y) {
  let best = null;
  for (const r of nav.runs) if (r.y >= y - 3 && r.y - y < 200 && x >= r.x0 - 4 && x <= r.x1 + 4 && (!best || r.y < best.y)) best = r;
  return best;
}

// Dijkstra from (run, x). goal(run) -> null or { x, cost } (the best spot on that run and the cost to stand there from
// the run's entry point). Returns { cost, links: [{ link, entryX }...], goalX } or null.
export function plan(nav, start, x, goal, maxCost = 3000, avoid = null) {
  const dist = new Map([[start, 0]]), at = new Map([[start, x]]), prev = new Map();
  const open = [start];
  let best = null;
  while (open.length) {
    open.sort((a, b) => dist.get(a) - dist.get(b));
    const r = open.shift(), d = dist.get(r), rx = at.get(r);
    if (best && d >= best.cost) break;
    const g = goal(r, rx);
    if (g && (!best || d + g.cost < best.cost)) best = { cost: d + g.cost, run: r, goalX: g.x };
    for (const l of r.links) {
      if (avoid && avoid.has(l)) continue; // a link this man just failed
      const landX = l.kind === 'corr' ? l.exitX : l.kind === 'drop' ? l.x + l.dir * 10 : l.dir > 0 ? Math.max(l.to.x0 + 6, Math.min(l.to.x1 - 6, l.x + 14)) : Math.min(l.to.x1 - 6, Math.max(l.to.x0 + 6, l.x - 14));
      const nd = d + Math.abs(rx - l.x) + l.cost;
      if (nd > maxCost || (dist.has(l.to) && dist.get(l.to) <= nd)) continue;
      dist.set(l.to, nd); at.set(l.to, landX); prev.set(l.to, { from: r, link: l });
      if (!open.includes(l.to)) open.push(l.to);
    }
  }
  if (!best) return null;
  const links = [];
  for (let r = best.run; prev.has(r); r = prev.get(r).from) links.unshift(prev.get(r).link);
  return { cost: best.cost, links, goalX: best.goalX, run: best.run };
}
