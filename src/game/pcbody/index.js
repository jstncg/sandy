// @ts-check
// Native pixelcore actor bodies (Kit and the street gang), loaded by src/px/bridge.js only under ?px=1&pcbody=1.
//   createKitBody()      → { step(p, dt), draw(r, x, y), boxes() }      Kit (the player object, read only)
//   createEnemyBodies()  → { step(enemies, dt), draw(r, e, x, y) → bool, boxes() }   one body per enemy object
//   ACTOR_RAMPS          every ramp the bodies use: pass them to buildPalette({ ramps }) with the stage's own
// x, y = feet in ART world px (world px × 3). Bodies read the game objects and never write to them.
export { createKitBody, KIT } from './kit.js';
export { createEnemyBodies } from './enemies.js';
export { RAMPS as ACTOR_RAMPS, A as ACTOR_ART, actorLitRamps, actorKeyRamps } from './common.js';
import { KEY } from './common.js';
/** the albedo ramps of the key materials only (full ramps; actorKeyRamps() gives the compact tones) */
export const ACTOR_KEY_RAMPS = KEY.map((k) => k.ramp);

import { createKitBody as makeKit } from './kit.js';
import { createEnemyBodies as makeGang } from './enemies.js';
import { A } from './common.js';

/** @type {any} */ let KITB = null;
/** @type {any} */ let GANG = null;
const DRAWN = new Set(), LIVE = /** @type {any[]} */ ([]);
/**
 * The bridge's one call (src/px/bridge.js, once per rendered frame after the lights): step and draw Kit and the gang
 * at their feet (x·3, y·3). Kit steps by the frame dt (he keeps real time in slow time, as in the game); the gang by
 * dt × game.slow.k (world time). Returns the Set of game objects drawn here: main.js leaves them out of the legacy
 * sprite buffer. Kit's death pieces (game.kitDeath) and the turrets stay legacy.
 * @param {any} r renderer (inside begin / end) @param {any} game window.__game, read only @param {number} dt seconds
 */
export function drawActorsPx(r, game, dt) {
  if (!KITB) { KITB = makeKit(); GANG = makeGang({ lights: false }); }   // the game adds the enemies' lights itself
  DRAWN.clear(); LIVE.length = 0;
  const wk = game.slow && typeof game.slow.k === 'number' ? game.slow.k : 1, frozen = !!game.paused || game.hitstop > 0;
  for (const e of game.enemies || []) if (!e.hidden) LIVE.push(e);
  GANG.step(LIVE, frozen ? 0 : dt * wk);
  for (const e of LIVE) if (GANG.draw(r, e, e.x * A, e.y * A)) DRAWN.add(e);
  const p = game.player;
  if (p && game.state !== 'title' && !game.kitDeath) {
    KITB.step(p, frozen ? 0 : dt);
    KITB.draw(r, p.x * A, p.y * A, p);
    DRAWN.add(p);
  }
  return DRAWN;
}
