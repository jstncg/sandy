# Stage 4 (Triad Tower) and the boss drop-in: status

## Dec 4, 2026: rebuild from Justin's three stage 4 drawings, plus the boss entrance

Branch `claude/project-thread-7ilomp`.

**Layout.** Geometry lives in one place, `src/game/rooms/t-geo.js`. `node tools/blockouts-t.mjs` writes
`docs/blockouts/t5.txt`, `t6.txt` and `t7.txt` from it, then `node tools/blockouts-to-js.mjs` bakes them. Each drawing is one
room, 2-2.5 screens wide:
- 4-1 Annex Climb (t5, 150x64 tiles). The street, the arcade shutter with a brute behind it, a parry thug at the foot
  of the light-well, three wall-hop flights (setbacks B and A, then the roof), the sign gantry and the neighbour's roof,
  the flat annex roof with live arcs off a dead sign mast, and the service door into the tower. `wallHop: true`.
- 4-2 Counting House (t6, 160x64). Four storeys zig-zagging up: the basement (cash cage, garage, shutter + brute),
  storey 1 (offices, shutter), the jade counting hall (mezzanine gunman, safes, live arcs to roll), the atrium and fire
  stairs, the top-floor office, the fire door out top right. Corridors link the storeys.
- 4-3 Pagoda Roofs (t7, 170x56). The den block roof (live arcs), the gambling den inside it (shotgunner, brute, parry),
  the scaffold, the street, the pagoda sign tower, the live pit in the alley, the stepped roofs, the stair hut door out.
- 46 enemies, every kind including parry thugs. Every plain climb is 4 tiles or less.

**Art.** Hand-built `dressT5`, `dressT6`, `dressT7` in `src/game/rooms/district-t.js`, painting from the same `t-geo.js`
pieces (no fallback themes). New shared bits: `shopT`, `parapet`, `railing`, `antenna`, `dish`, `fireEscapeT`,
`billboardT`, `newsstand`, `safeStack`, `countingTable`, `sedan`, and a live-arc hazard look (`drawArc`, a crawling
blue-white bolt curtain) that rooms pick per hazard through `hazardStyle(z)`.

**Boss drop-in (5-1).** 5-0 is gone. Kit starts on a skylight grate at the top of a shaft, the grate gives way after
0.75 s and he lands mid-floor (x 240) at about 1.7 s. The Collector then walks out of the freight door on the right to
his mark and the fight starts (about 3.5 s in). He can't be hit during the walk-in. After a death only the drop plays:
he is already on his mark. Files: `floor5.js`, `boss-arena.js` (grate, shaft, freight door, chain steps),
`boss.js` (the `enter` state only), `tools/e2e-boss.mjs` (3 new checks).

**Checks run (cloud).** `check-floors 4`: 0 errors (3 box-size warnings, expected for 2+ screen rooms). `check-floors 5`:
0 errors. `check-reach 4 --nowall` and `check-reach 4`: all 44 platforms, exits reached. `check-reach 5 --nowall`: 6/6.
`e2e-zones`: all 25 pass. `e2e-boss`: all pass. `e2e-solve`: 21/21 pass. The old 4-x bots pointed at zones that no
longer exist; 16 new stage 4 bots replace them (parry rolls at two timings in each section, three shutters into the man
behind, live arcs rolled in 4-1, 4-2 and 4-3 with a walk-in control each, the 4-3 pit). Before this the suite had fallen
under its 20-check floor because the stage 1-3 bots are switched off.

**Known gaps.**
- t6's interiors read darker than t3 Jade Hall; a brightness pass on the basement and storey 1 would help.
- The 5-1 charge bot now stands Kit near the left wall before baiting the charge. From the new mid-floor landing, the
  run back to a stunned Collector after rolling his charge is long, so players will want to bait near a wall.

## Dec 4, 2026 (later): polish pass, light and the finale's difficulty

**Light** (`tools/light-meter.mjs` + `.py`, 12 camera spots per room, mean luminance 0-255; target mean 20+, no spot
under 12):

| room | mean before | mean after | darkest spot before | darkest spot after |
|---|---|---|---|---|
| 4-1 t5 | 12.4 | 20.8 | 6.2 | 14.5 |
| 4-2 t6 | 17.0 | 26.8 | 9.5 | 17.8 |
| 4-3 t7 | 25.0 | 25.0 | 15.9 | 15.9 |

Done with practical lights, not ambient: lit flats on the annex, the neighbour and the tenements across the street; two
neon boards on the annex face; a hotel neon box on the far roof; a lantern string across the light-well; paper-screen
windows and sconces in the counting hall; office sconces and an open lit door on storey 1; stair lamps and the street's
glow through the back door. New `bakeLights` bakes a soft spill around every listed light into the paint (tint plus
emissive falloff). The renderer only keeps 23 dynamic lights minus the enemies, so in 4-2 (19 men) most lamps lit nothing
before. Spill-only lights (`baked: true`) stay out of the dynamic list.

**Difficulty** (`tools/difficulty.mjs`): 4-3 rose from 26 to 31.5, now above 4-2's 31. The top board thug is now a parry
thug, the mid-board thug a shotgunner, and the last block's first thug a brute with his back turned.
