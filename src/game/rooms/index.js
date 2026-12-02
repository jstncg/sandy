// Room registry. Each entry builds a fresh room object (see market.js for the shape).
import { buildMarket } from './market.js';
<<<<<<< HEAD
import { buildAlley } from './alley.js';
import { buildRoofs } from './roofs.js';
=======
>>>>>>> slice/backroom-critic
import { buildBackroom } from './backroom.js';

export const ROOMS = {
  market: buildMarket,
<<<<<<< HEAD
  alley: buildAlley,
  roofs: buildRoofs,
=======
>>>>>>> slice/backroom-critic
  backroom: buildBackroom,
};
