// Corridors (Justin, Dec 4, stage 2): "the black boxes are basically corridors, enemies can come downstairs and upstairs
// from corridors if they're alerted and they insta aggro". A corridor is a dark doorway in a building's back wall that
// links two storeys. A man who is fighting (alerted) and whose target stands on another storey walks to the nearest
// corridor on his floor whose other end is nearer Kit's height, ducks in, and steps out of the linked one TRAVEL s later
// already fighting and never giving up. Men who haven't noticed Kit just patrol as usual.
// Defs live in the zone's props: { kind: 'corridor', id, x, y, to } (x = doorway centre, y = the floor top it stands on,
// to = the id of the other end). props.js draws them; this file only moves men through them.
import { sign } from '../engine/core.js';

export const CORR = { TRAVEL: 0.7, REACH: 4, STOREY: 40, SAME: 12 };

export function updateCorridors(props, enemies, p, dt, events, zoneId) {
  const list = props ? props.list.filter((q) => q.kind === 'corridor') : [];
  if (!list.length) return;
  const byId = Object.fromEntries(list.map((c) => [c.id, c]));
  for (const e of enemies) {
    if (e.dead || e.kind === 'turret' || (zoneId && e.zone !== zoneId)) continue;
    if (e.inCorr) { // inside the building's guts: parked off the map until he steps out
      e.inCorr.t -= dt;
      if (e.inCorr.t > 0) continue;
      const c = e.inCorr.to;
      Object.assign(e, { x: c.x, y: c.y, vx: 0, vy: 0, state: 'fight', act: 'chase', actT: 0, farT: 0, timer: 0, aim: null,
        facing: sign(p.x - c.x) || 1, goTo: null, hunt: true, hidden: false, inCorr: null });
      c.flash = 0.35;
      events.push({ type: 'spark', x: c.x, y: c.y - 12 });
      continue;
    }
    e.goTo = null;
    if (e.state !== 'fight' || e.air || p.caught) continue;
    const kitDy = Math.abs(p.y - e.y);
    if (kitDy < CORR.STOREY) continue;
    let best = null, bd = Infinity;
    for (const c of list) {
      const o = byId[c.to];
      if (!o || Math.abs(c.y - e.y) > CORR.SAME || Math.abs(o.y - p.y) >= kitDy - CORR.SAME) continue;
      const d = Math.abs(c.x - e.x);
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) continue;
    if (bd <= CORR.REACH) {
      e.inCorr = { to: byId[best.to], t: CORR.TRAVEL }; e.hidden = true; best.flash = 0.35;
      e.x = -9999; e.y = -9999; e.vx = 0; e.vy = 0; e.aim = null; e.act = null;
    } else e.goTo = best.x;
  }
}
