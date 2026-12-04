// Room registry. Each entry builds a fresh room object (see market.js for the shape).
import { buildMarket } from './market.js';
import { buildAlley } from './alley.js';
import { buildRoofs } from './roofs.js';
import { buildBackroom } from './backroom.js';
import { KOWSEO } from './kowseo.js';
import { buildBossArena } from './boss-arena.js';
import { buildSewer } from './sewer.js';
import { paletteFor } from '../palettes/index.js';

// Look-only light lift (Dec 4, Justin: the art should show): stages 3, 4 and the sewer were the darkest rooms in
// tools/light-meter (means 20-28 vs 30-45 on stages 1-2), so their key lights and ambient render brighter. Gameplay
// light (world.lightLevel, enemy sight) is unchanged.
const LIFT = { k: [1.42, 1.4], t: [1.3, 1.3], sewer: [1.35, 1.4] };
const lifted = (id, build) => (...a) => { const r = build(...a), L = LIFT[id] || LIFT[id[0]]; if (L && /^(k|t)\d|^sewer$/.test(id)) { r.keyK = L[0]; r.ambK = L[1]; } r.palette = paletteFor(id); return r; };

export const ROOMS = {
  market: buildMarket,
  alley: buildAlley,
  roofs: buildRoofs,
  backroom: buildBackroom,
  ...Object.fromEntries(Object.entries(KOWSEO).map(([id, b]) => [id, lifted(id, b)])), // the new connected world: m1 is the start
  boss: lifted('boss', buildBossArena), // floor 5: the Collector's arena (boss.js runs the fight)
  sewer: lifted('sewer', buildSewer), // floor 6: the Ronin's sewer (ronin.js runs the fight)
};
