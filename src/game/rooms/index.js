// Room registry. Each entry builds a fresh room object (see market.js for the shape).
import { buildMarket } from './market.js';
import { buildBackroom } from './backroom.js';

export const ROOMS = {
  market: buildMarket,
  backroom: buildBackroom,
};
