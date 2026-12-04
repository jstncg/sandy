# Stage 3 (Skyline) status

## 2026-12-04 03:00-04:20 UTC: rebuilt from Justin's drawings at real scale (k4, k5, k6)

- What: each section is one room 2.2 to 2.7 screens wide (k4 150x46, k5 160x48, k6 130x60 tiles), his beat order
  and set pieces kept, camera follows Kit. Plans live in `K_PLANS` (`src/game/rooms/district-k.js`);
  `node tools/blockouts-k.mjs` writes `docs/blockouts/k4-k6.txt` from them, and the art is painted from the same
  pieces, so collision and art can't drift.
- Spacing: every climb is a plain jump of 4 tiles or less, gaps 4 to 7 tiles. Big height changes in his drawings got
  steps that fit the world (the tower's and the right building's fire escapes, a sign bracket up to the elevated line).
  No wall hops needed.
- Enemies: 10 / 11 / 12 counted (was 7 / 9 / 8) plus his two wall lasers in 3-3. Shotgunners and brutes added
  (stage 3 ramp), gunmen on high spots (the water tank, a gantry, the right ledge, the sign box).
- Art (replaces the `rooftop` fallback): k4 stair-head door, deep gap, water tank on stilts, billboard deck, tower with
  fire escape and a tall magenta sign, street arcade with a kiosk under the overhang. k5 substation roof with blown-out
  skylights over live bus bars, machine rooms, gantries hung from an elevated line, a dead billboard deck, an amber
  sign bracket, the line with catenary masts out through a station portal. k6 chimney towers and scaffold decks over
  fogged drops, a fire escape, a huge magenta sign box (catwalk on top), an amber hanging sign, a skybridge to the
  exit door.
- Checks: check-floors 3: 0 errors (3 warnings: boxes wider than 1.5 screens, intended). check-reach 3 --nowall and
  with all moves: 34/34 platforms, exits reached. e2e-zones 25/25. e2e-solve 20/20, 9 new stage 3 bots (backstab
  the street brute, deflect the tank gunman, the start gap and an electric pit and the stack drops kill, the plain
  jump chain up to the line, roll through the skybridge shotgunner at two timings, both lasers cuttable).
- Map and shots: `/mnt/project-files/small-change-maps/stage-3/`.
