// Room registry. Each entry builds a fresh room object (see market.js for the shape).
import { buildMarket } from './market.js';
import { buildAlley } from './alley.js';
import { buildRoofs } from './roofs.js';
import { buildBackroom } from './backroom.js';
import { KOWSEO } from './kowseo.js';
import { buildBossArena } from './boss-arena.js';
import { buildSewer } from './sewer.js';

export const ROOMS = {
  market: buildMarket,
  alley: buildAlley,
  roofs: buildRoofs,
  backroom: buildBackroom,
  ...KOWSEO, // the new connected world: m1 is the start
  boss: buildBossArena, // floor 5: the Collector's arena (boss.js runs the fight)
  sewer: buildSewer, // floor 6: the Ronin's sewer (ronin.js runs the fight)
};
