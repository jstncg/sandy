// STUB (engine builder). The boss builder replaces this file; keep the API (docs/ZONES-SPEC.md section 5).
// main.js: a zone whose room is 'boss' gets game.boss = createBoss(room) on first entry. A null boss (this stub)
// means the zone clears on its enemies alone. On Kit's death main calls resetBossPhase(b) (not createBoss), removes
// enemies the boss spawned and re-creates the zone's own enemy defs. The zone counts as cleared once b.dead is true
// (or a 'bossDead' event arrives) and every counted enemy is down.
// updateBoss(b, { room, player, bullets, enemies, wtime, meter }, worldDt, events) every play frame.
// slashBoss(b, hitFn, dx, dy, player, events) on every frame a slash is active (same hitFn object per slash).
// Events main handles: bossHit { x, y }, bossPhase { n, msg? }, bossDead, killPlayer, spawn { defs }, shake { amount }.
export function createBoss(room) { return null; }
export function resetBossPhase(b) { }
export function updateBoss(b, ctx, dt, events) { }
export function slashBoss(b, hitFn, dx, dy, player, events) { }
export function drawBoss(b, dyn, cam, t) { }
export function bossLights(b) { return []; }
export function drawBossBar(b, hud) { }
