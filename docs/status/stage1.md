# Stage 1 (Gom Market) status

## 2026-12-04: wide rebuild from Justin's drawings (m4, m5, m6)

What changed
- Each section is now one wide room the camera follows: m4 150x45 tiles, m5 150x40, m6 132x48 (was about one screen each).
  Justin's beat order and set pieces stay: market street with stall canopies, the gate tower's jammed shutter with live
  arcs under it (roll through), the climb up pallets, scaffold, car park deck, tower walkway, billboard catwalk and car
  park roof (1-1); two routes over or through the market tower, the tenement fire escape, the right block's roof (1-2);
  the canal bank, two transformer cages on columns of arcs, the pump house, the hanging wall and the wall-hop shaft (1-3).
- More thugs, placed with intent: 8 in 1-1, 7 plus a wall laser in 1-2, 7 plus a wall laser in 1-3 (22 counted). First
  enemy is at least 90 px from every entry. Both lasers are mustKill, so the gate stays shut until they are cut.
- Every climb is a plain jump of 4 tiles or less (Kit jumps 6). Arc columns narrowed to 3 tiles at the gate and 4 in the
  cages so a human-timed roll (pressed up to four tiles early) still carries Kit through.
- Hand-built art in src/game/rooms/district-m.js (buildM4, buildM5, buildM6) with new painters (catwalk, stall canopy, box
  truck, pallets, scaffold, billboard, parked car, chain link, transformer cage, roof top), arcs drawn as jagged bolts with
  their own blue light. dressFallback now uses the market theme.

Checks (all run on this branch)
- node tools/check-floors.mjs 1: 0 errors, 3 warnings (the rooms are wider than 1.5 screens, which is the point).
- node tools/check-reach.mjs 1 --nowall and node tools/check-reach.mjs 1: all 36 platforms reachable, every exit reached.
- node tools/stage-maps.mjs: stage 1 unreachable 0.
- tools/e2e-solve.mjs: 10 new stage-1 checks (rolls through the gate and cage arcs with a walk control, jump-slash on
  both wall lasers, the laser holds the 1-2 gate, the 1-3 wall-hop shaft clears the stage). See the hand-off for totals.

Retrospective
- Slow: snap.mjs's cam param does nothing in zone mode; I lost a round finding that out. Use &x=&y= to place Kit.
- Slow: the first roll bot failed because 6-tile arcs left a 5-frame window. The level, not the bot, was wrong. A
  "human slack" roll check (press early, still survive) should be standard for every hazard a player rolls through.
- e2e-solve's baseline already failed its own "vacuous run" floor (11 checks < 20) before this work; the new stage-1
  checks lift it over the floor, but the floor should count per-stage checks, not a global total.
- check-floors flood fill flies over an open room top, so a room with an open sky over the play area needs an unseen lid
  row; worth a note in DISTRICT-BUILD.md.

## 2026-12-04 (later): Justin's review fixes

- 1-1: 16 more tiles of open street between the box truck and the gate's live arcs (room now 166x45), dressed as a
  noodle bar, a teal sign, a second streetlight and bikes. Every floor right of the gate (street, car park deck, tower
  walkway, car park roof) now holds three thugs (15 in the room, was 8).
- 1-2: the billboard walkway moved east (35..47) so there is a clear 6 tile gap from the fire escape; still an easy
  jump (a 4 tile climb carries Kit about 10 tiles across).
- 1-3: a service gantry (row 26, 11..98) under the street lip fills the empty top, reachable from the start ledge,
  with a thug on it and a fire-escape ladder (100..105) back up from the canal floor.
- Checks: check-floors 0 errors; check-reach --nowall and full: all 41 platforms and exits; e2e-solve 21/21 (1-1 roll
  bots moved with the gate), e2e-zones 25/25; stage map unreachable 0.
