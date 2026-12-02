// The connected world of Kowseo (docs/WORLD.md): 14 rooms baked from docs/blockouts/*.txt and dressed per district.
// District builders replace dressDistrict(...) for their rooms with richer art (see docs/DISTRICT-BUILD.md).
import { BLOCKOUTS } from './blockouts.js';
import { bakeBlockout } from '../blockout.js';
import { dressRoom } from './dress.js';
import { dress as dressM } from './district-m.js';
import { dress as dressS } from './district-s.js';
import { dress as dressK } from './district-k.js';
import { dress as dressT } from './district-t.js';

const THEME = { m: 'market', s: 'stacks', k: 'skyline', t: 'tower' };
// per-district art overrides register here: DRESS.s = (room) => { ...; return room; }
export const DRESS = { m: dressM, s: dressS, k: dressK, t: dressT };

// The exit on the main route out of each room (docs/WORLD.md critical path, all moves unlocked). The game points
// a soft chevron at it when it is off screen.
export const NEXT = { m1: '1', m2: '2', m3: '2', s1: '3', s2: '3', s3: '1', s4: '2', k1: '2', k2: '2', k3: '3', t1: '2', t2: '2', t3: '2', t4: '2' };

export function buildKowseoRoom(id) {
  const room = bakeBlockout(BLOCKOUTS[id]);
  room.next = NEXT[id];
  const d = id[0];
  if (DRESS[d]) return DRESS[d](room, id);
  return dressRoom(room, THEME[d], { seed: id.charCodeAt(1) * 13 + id.charCodeAt(0) });
}
export const KOWSEO = Object.fromEntries(Object.keys(BLOCKOUTS).map((id) => [id, () => buildKowseoRoom(id)]));
