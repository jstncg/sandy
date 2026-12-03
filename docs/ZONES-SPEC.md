# Zones spec (Dec 3): the contract every builder works against

Source of the design: `/mnt/project-files/another-game/katana-zero-study.md` (sections 13 to 16; cite rec numbers).
Read it before you start. Maps: `/mnt/project-files/another-game/world-dec3/map-plan.png`.
Current code: branch `claude/project-thread-rfynv3`. Combat test: `node tools/e2e-combat.mjs` (must stay ALL PASS).

The game becomes **5 floors of small restart zones** (Katana Zero rooms). Rooms keep their art; a zone is a rectangle
inside a room. Kit dies -> only the zone restarts, identically. Every enemy in the zone down -> the zone's gate opens.

## 1. Floor data (owner: level designers) `src/game/floors/floor<N>.js`

```js
export const FLOOR = {
  id: 1, name: 'GOM MARKET', sub: 'LEARN THE BLADE',
  zones: [{
    id: '1-1', room: 'm1',                 // a ROOMS id (src/game/rooms/index.js); 'boss' is the arena (section 5)
    box: { x0, y0, x1, y1 },               // world px in that room. Camera is clamped inside it (if smaller than
                                           // 480x270 the camera centres on it). Aim for at most ~1 screen.
    entry: { x, y },                       // Kit's feet on (re)start. On a floor tile's top surface (y = tile row * 8).
    gate: { tx, ty, tw, th },              // TILE coords. Solid while any counted enemy lives, then opens (teal).
                                           // Omit on a zone with no enemies (breather).
    next: { x0, y0, x1, y1 },              // trigger rect (px): Kit enters it -> next zone (or next room / floor end).
                                           // Put it just past the gate.
    enemies: [{ kind, x, y, face: 1 | -1, patrol: [x0, x1] | null, turnEvery: s | 0 }],
    items: [{ kind: 'bottle' | 'brick' | 'knife', x, y }],
    props: [ /* section 3 */ ],
    prompt: 'SLASH THE BULLET BACK',       // optional, shown once on first entry, keep it under 40 chars
    meter: 1,                              // optional: meter pre-filled to full on every (re)start
  }],
};
```

- Enemy `x, y` = feet, on a floor top (y multiple of 8, the tile row of the floor * 8). Enemy kinds: `thug`,
  `gunman`, `brute`, `shotgunner`, `turret`, `parry`. A `turret` sits on a wall or ceiling (x, y = its mount point)
  and does not count for clear-all.
- Zones of one floor run in order. Consecutive zones in the same room hand over without a fade; a zone in a different
  room loads that room (short fade). After the last zone: the floor results card, then the next floor.
- Room exits (`room.exits`) are ignored while a floor is running. Gates and `next` rects are the only way on.
- Coordinates: `node tools/room-ascii.mjs <roomId> [x0 y0 x1 y1]` prints the room with px rulers (level designers
  write this tool first if it doesn't exist; ~40 lines).
- Targets per zone, floors 1 to 4: study section 15 tables. Per Celeste: safe intro, first test, harder test, combo,
  set piece; one breather zone per floor; one new thing per zone.
- Deterministic: no `populate()` extras on floors. What the data says is what spawns, every attempt.

## 2. Engine (owner: engine builder) `src/main.js`, `src/game/zones.js`

- `?floor=N&zone=N-M` starts there (also with `?test`). Default start: floor 1 zone 1-1. `?room=` still works for the
  old free-roam (no zones).
- Zone start / restart: Kit at `entry`, enemies re-created from defs, items and props reset, bullets cleared, meter
  full (or `meter`), `p.graceT = 1.0` (safe entry, rec 4). Restart after a death: 0.3 s green rewind glitch, then
  control (rec 27). Under 0.3 s from death to control. No "DEAD" pause beyond that.
- Only the current zone's enemies update and can hurt Kit. Enemies of cleared zones stay down (bodies stay, rec 26).
- Clear-all: when every counted enemy is dead the gate opens: its tiles go EMPTY, a teal flash + "CLEAR" pop, sound.
  Gate tiles are written as SOLID into `room.tiles` while closed (so player and enemy collision need no change).
- Meter (rec 10): +0.2 per kill (1 s of 5), 0.05 cost per activation, engages on the frame Shift goes down.
- Kill feel (rec 25): hit-stop 0.05 s on a kill, small shake. Settings on the pause screen (Esc / H): 1 = screen
  shake on/off, 2 = hit-pause on/off, saved in localStorage (wrapped in try/catch).
- Fairness (rec 6): when a gunman, shotgunner or turret dies, its bullets in flight vanish.
- Floor results card: floor name, clear time, deaths, "PRESS SPACE". Floor title card on floor start.
- HUD: zone id small top right ("1-3"), enemies left as small pips.
- Teal (`[90, 230, 220]`) is reserved for gates, exits and "go here" (rec 24). Guide lamps stay warm.
- Integration of props (section 3) and the boss (section 5): import their modules and call their API from `update`,
  `render`, `allLights`, the slash code and the zone reset. If a module isn't there yet, the stub must exist so the
  game runs.

## 3. Props (owner: enemies+props builder) `src/game/props.js`

```js
createProps(defs, room) -> state            // defs = zone.props
resetProps(state)                           // back to the zone-start state
updateProps(state, ctx, dt, events)         // ctx = { room, player, enemies, bullets, wtime }
slashProps(state, hitFn, dx, dy, events)    // called once per active slash; hitFn(x, y, r) as in player.slashHit
losBlocked(state, x0, y0, x1, y1) -> bool   // steam blocks sight and aim lines
drawProps(state, dyn, cam, t)               // dyn layer (same API as drawLanterns in main.js)
propLights(state, cam) -> lights[]          // same shape as allLights entries
```
Events it may push: `{ type: 'killPlayer', by }`, `{ type: 'propKill', e, dx, dy }` (main calls killEnemy),
`{ type: 'noise', x, y, r }` (main calls hearNoise on zone enemies), `{ type: 'spark', x, y }`.

Prop kinds (study recs 19 to 23):
- `door` `{ tx, ty, th, face }`: a tile-aligned shop door or shutter, SOLID while closed (write `room.tiles`). A slash
  flings it open in the slash direction; enemies within 40 px on the far side die (`propKill`); noise r 140.
- `breaker` `{ x, y, links: [ids] }`: slash it to switch off every linked `cable`, `zap` and `turret` (by id).
- `cable` `{ id, x0, y0, x1, y1 }`: a live hanging cable. Touching it kills anyone. A slash cuts it: the loose end
  falls; if it lands in a `puddle` that puddle is live for 1.0 s and kills everyone standing in it.
- `zap` `{ id, x0, x1, y }`: a live floor strip (like the old hazards) that kills enemies too; a breaker turns it off.
- `puddle` `{ x0, x1, y }`.
- `sign` `{ x, y, w, h }`: a neon sign on a bracket. Slash the bracket: it drops and kills enemies below it.
- `steam` `{ x, y, w, h, on: s, off: s }`: food-stall steam; blocks sight while on.

## 4. Enemies (owner: enemies+props builder) `src/game/enemies.js`

Tells (rec 16), replacing the current numbers: thug wind-up 0.3 s, brute 0.6 s, gunman visible aim line 0.4 s then a
fast bullet, shotgunner 0.5 s pump then a 5-pellet spread. Notice stays fast (0.12 s).
- `shotgunner`: pellets kill Kit; a slash does NOT deflect pellets (rec 12); roll through.
- `turret` `{ id }`: fixed mount, red laser line 0.6 s, one shot, 2.0 s cooldown. Its shot is deflectable but a
  deflected bullet doesn't kill turrets. A breaker linked to its id switches it off. Not counted for clear-all.
- `parry`: a frontal slash while he isn't recovering is parried: Kit is knocked back 30 px and staggered 0.35 s (not
  killed). Dies to a slash from behind, during his recover, or to a throw.
- `brute`: blocks frontal slashes the same way (shield). A thrown item makes him turn toward where it came from and
  stagger 0.6 s; his back is open. Slash from behind kills.
- Export `slashBlockedBy(e, p) -> 'parry' | 'block' | null` for main's slash code, and `countsForClear(e)`.
- Deterministic: an enemy's patrol phase comes from its def (`turnEvery`, position), never from Math.random or a
  frame-dependent seed.

## 5. Boss (owner: boss builder) `src/game/boss.js`, `src/game/rooms/boss-arena.js`

Study section 16, "the Collector": 9 hits in 3 phases plus a throw finisher; each phase is a checkpoint.
- `boss-arena.js` exports `buildBossArena()` returning a room object of the same shape as other rooms (tiles, rows,
  w, h, lights, far/mid/play layers painted like the district builders do; one screen 60x34 tiles; side walls ~20
  tiles; two one-way ledges at mid height; doors on each side; a lantern on each wall; rain through a broken
  skylight; one hard red sign). Register it as `boss` in `src/game/rooms/index.js`.
- `boss.js` API:
```js
createBoss(room) -> b
resetBossPhase(b)                            // restart the current phase after Kit dies
updateBoss(b, ctx, dt, events)               // ctx = { room, player, bullets, enemies, wtime, meter }
slashBoss(b, hitFn, dx, dy, player, events)  // frontal slashes are blocked; openings take a hit
drawBoss(b, dyn, cam, t); bossLights(b) -> lights[]; drawBossBar(b, hud)
```
  Events: `bossHit`, `bossPhase`, `bossDead`, `killPlayer`, `spawn` `{ defs: [enemy defs] }` (door waves; main
  creates them), `shake`. The boss checks player-owned bullets in `ctx.bullets` itself (deflected shots), and
  mines/shockwave/laser/charge live inside boss.js.

## 6. Rules for every builder

- Work only in the files you own. If you need a change elsewhere, write it in your hand-back, don't make it.
- No runtime libraries. Plain ES modules. Nothing copies Katana Zero's characters, art or levels.
- Commit on your worktree branch with clear messages, ending with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01TpgywK5snuYEcE946MHFT4`. Don't push.
- Before you hand back, `node tools/e2e-combat.mjs` passes (or say exactly which check fails and why it must).
- Hand back: branch name, commits, what works, what's stubbed, how to see it (URL query), open issues. Short.
