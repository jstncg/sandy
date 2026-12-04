# Stage 2: The Stacks (s5-s7)

## Dec 4, 2026: rebuilt wide, from Justin's drawings

What changed
- Three new rooms, each 150 tiles wide (2.5 screens): s5 "Back Door" 150x36, s6 "Switch" 150x46, s7 "Climb Out"
  150x48. Blockouts in `docs/blockouts/s5.txt`..`s7.txt`; `src/game/rooms/blockouts.js` regenerated.
- `src/game/floors/floor2.js`: 2-1 (14 men, 3 gunmen, back door, 3 slashable doors, 2 corridor pairs), 2-2 (14 men,
  live arcs under the deck, switch house breaker kills the electric wall, free zone), 2-3 (17 men, 2 lasers, fire
  escape up to the skybridge, exit top right). First enemy is 90+ px from every entry. 45 counted enemies.
- Every climb is a plain jump of 4 tiles or less (Kit's held jump is 6). No zone needs wall jumps.
- Art (`district-s.js`, `dressStage2`): per-room painted interiors (back hall, stairwell, workshop, shrine lobby,
  gambling den, office; factory with crane, transformer bank, switch house, trench; flats corridor, loading bay, fire
  escapes, roof, tank, vertical neon, glazed skybridge). Fluorescent tubes, bulbs and lanterns push real lights;
  window glass lets the rain show through; the fence's lights die when the switch is cut.

Checks (all run Dec 4, ~03:30Z)
- `node tools/check-floors.mjs 2`: 0 errors, 3 warnings (box over 1.5 screens, expected for wide stages).
- `node tools/check-reach.mjs 2 --nowall`: ALL 29 PLATFORMS REACHABLE. `node tools/check-reach.mjs 2`: same, all exits
  reached.
- `tools/e2e-zones.mjs`: ALL PASS (25). `tools/e2e-solve.mjs`: ALL PASS (20), 9 of them new stage 2 bots: back door
  kill, shot deflection off the gantry gunman, corridor run, roll through arcs (plus a walk-in control), switch and
  wall, laser slash, balcony-to-skybridge running jump, gate holds then opens.
- Map: `node tools/stage-maps.mjs <dir> 2`. Shots: project files `small-change-maps/stage2/`.

Lessons
- `ev(fn, a)` in e2e-solve passes ONE argument to the page. A second argument is silently dropped, so a bot that
  branches on it runs the same case twice (my roll bot "failed" because it never rolled). Pass an array.
- `&cam=` does not move the camera in test mode; place Kit with `&x=&y=` for shots.
- Paint anything that must sit in front of building sections (the roof tank) after `sectionSolids`, or it vanishes.

## Dec 4, 2026 (later): lighting polish

Measured with `node tools/light-meter.mjs <dir> 2-1 2-2 2-3` + `python3 tools/light-meter.py <dir>` (mean luminance
0-255, min spot, dark share under 18). Target: every section mean 20+, no spot under 12.

| section | before mean / min / dark% | after mean / min / dark% |
|---|---|---|
| 2-1 | 21.8 / 14.2 / 63.3 | 23.8 / 20.0 / 58.0 |
| 2-2 | 15.4 / 11.8 / 75.8 | 24.3 / 18.3 / 60.6 |
| 2-3 | 14.9 / 9.1 / 79.1 | 24.6 / 20.3 / 59.7 |

- Root cause first: a frame has 24 light slots, and lights a room hook returns are appended after enemy lights, guide
  lamps and Kit's rim light, so they were cut. In the darkest spots only 1-2 of 5-8 visible practicals rendered.
  Stage 2 now refreshes `room.lights` (which the frame takes first) from its hook with the 12 practicals nearest the
  view. That alone took 2-1 to 23.8 and 2-3 to 20.5.
- New practicals: s6 sodium high-bays on the crane rail, street glow through the factory windows, a red neon over the
  switch house; s7 lit kitchen windows and red door-god lamps along the flats corridor. Ambient unchanged.
- Checks after: check-floors 2 0 errors; check-reach 2 both modes all 29 reachable, exits reached; e2e-solve ALL PASS
  (50); e2e-zones ALL PASS (27).
- Lesson: before adding lights, count how many of the room's lights actually reach the renderer.
