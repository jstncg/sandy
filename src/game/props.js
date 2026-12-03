// STUB (engine builder). The enemies+props builder replaces this file; keep the API (docs/ZONES-SPEC.md section 3).
// main.js calls:
//   createProps(zone.props, room) on zone start, resetProps(state) on a zone restart,
//   updateProps(state, { room, player, enemies, bullets, wtime }, worldDt, events) every play frame,
//   slashProps(state, hitFn, dx, dy, events) on every frame a slash is active. hitFn is the SAME function object for
//     the whole slash (cached on player.slash.hitFn), so dedupe per slash with a WeakSet of hitFn if you need to.
//   losBlocked(state, x0, y0, x1, y1): main exposes it as room.losBlocked(x0, y0, x1, y1) and game.losBlocked for
//     enemies.js to call in its sight / aim checks.
//   drawProps(state, dyn, cam, t) after enemies, propLights(state, cam) inside allLights().
// Events handled by main: killPlayer, propKill { e, dx, dy }, noise { x, y, r }, spark { x, y }.
export function createProps(defs, room) { return { defs: defs || [], room, list: [] }; }
export function resetProps(state) { }
export function updateProps(state, ctx, dt, events) { }
export function slashProps(state, hitFn, dx, dy, events) { }
export function losBlocked(state, x0, y0, x1, y1) { return false; }
export function drawProps(state, dyn, cam, t) { }
export function propLights(state, cam) { return []; }
