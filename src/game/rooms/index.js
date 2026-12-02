// Room registry. Each entry builds a fresh room object (see market.js for the shape).
import { buildMarket } from './market.js';
import { buildAlley } from './alley.js';
import { buildRoofs } from './roofs.js';
import { buildBackroom } from './backroom.js';
import { KOWSEO } from './kowseo.js';

export const ROOMS = {
  market: buildMarket,
  alley: buildAlley,
  roofs: buildRoofs,
  backroom: buildBackroom,
  ...KOWSEO, // the new connected world: m1 is the start
};
