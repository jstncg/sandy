# World: Small Change (movement-first rewrite, Dec 2 2026)

Replaces the 4-room stealth slice in `docs/world.md`. Kowseo is now one connected night city that Kit crosses at
speed: run, jump, wall jump, then Dash Boots, Grip Gloves and the Kite Hook. Stealth is a light layer: guards are
moving obstacles you avoid, dash past, or swipe from behind; being caught only happens in a chase.

- 4 districts, 14 rooms, about 196 screens of floor plan in total (1 screen = 60 x 34 tiles, 1 tile = 8 px).
- Every room has a strict ASCII blockout in `docs/blockouts/<id>.txt` (legend: `#` solid, `=` one-way, `.` air, `^` hazard,
  `S` neon grapple point, `P` start, `C` checkpoint, `E` enforcer, `L` lookout, `B`/`G`/`H` Dash Boots / Grip Gloves /
  Kite Hook, `$` coin bag, `~` puddle, `0-9` exits, `D` ability door). Footers list each challenge with coordinates and the move that solves it.
- `node tools/blockout-check.mjs` checks format, links and reachability for every room. It passes for all 14.
- Maps for Justin: `/mnt/project-files/another-game/world/world-map.png` and one per district
  (`gom-market.png`, `the-stacks.png`, `skyline.png`, `triad-tower.png`). Room positions in the map are computed so
  linked exits meet.
- All jumps are designed against `docs/MOVEMENT.md`. Design limits used (and enforced by the checker): plain jump 5 up
  / 9-wide gap; jump + wall jump off one wall + up-dash tops out near 13 up; jump + air dash crosses 17; Grip Gloves
  reach about 19 up a smooth wall (jump to it, climb 9, climb-jump). So climb gates are 17-row smooth faces, dash gates
  are 1-tile shutter gaps, 10+ up ledges or 11-17 gaps, grapple gates are open sky with only neon signs.

## Ability order and the doors each one opens

| # | Ability | Found in | New gates it opens on the critical path | Earlier door it opens (shortcut back) |
|---|---|---|---|---|
| 0 | run, jump, wall jump | start | light well in m1, fish-shop shaft in m2 | none |
| 1 | **Dash Boots** | m2 Night Stalls, fish-shop roof (144,13) | half-closed shutter in m2 (ground dash), long gaps in s2/s3 | m1 cracked drain grate (D, seen at the start) -> m3 Gutter Run -> s1: the street loop between the gate and the Stacks |
| 2 | **Grip Gloves** | s3 Boiler Court, flue top (15,13) | s2 canyon head wall (17-row steps), s4 tank tower, k1 tall roofs | m2 Hwa tower face (seen in the first room after the start) -> roof door to s1: rooftop shortcut market <-> Stacks |
| 3 | **Kite Hook** | k2 Sign Forest, far west roof (30,91) | the sign line back across k2, crane yard, tower face | s4 rooftop signs (seen on the first Crown visit) -> t1 tower base: shortcut tower <-> Stacks; s2 bonus sign coin |

## Districts and rooms

Guard key: E enforcer (big umbrella guy, patrols), L lookout (flashlight). Each room keeps to 1-3 key lights.

### Gom Market (street level, magenta and sodium)
| Room | Size | Mood / key lights | Movement idea | Guards | Pickups | Checkpoints | Exits |
|---|---|---|---|---|---|---|---|
| m1 Gom Market Gate (start) | 180x45 (3 x 1.3 screens) | one magenta sign over the arcade, one sodium streetlight cone at the grate | run, jump, the first wall-jump light well (5 wide) up to the arcade roofs; the cracked grate you can't break yet | E x2 on the street | 3 coins | 85,40; 165,40 | 1 -> m2:1; 2 grate [dash] -> m3:1 |
| m2 Night Stalls | 220x52 | bulb-lit stalls, fish-tank glow in the fish shop, lookout flashlight | awning hopping over a lookout, hall roof climb, wall-jump shaft to the **Dash Boots**, first ground dash under a shutter; the Hwa tower face you can't climb yet | E x3, L x1 | Dash Boots, 4 coins | 58,47; 152,47 | 1 -> m1:1; 2 -> s1:1; 3 roof [climb] -> s1:4 |
| m3 Gutter Run | 240x40 | dark storm drain, one teal work lamp, sparking cable | speed run: 3 drain pipes to ground-dash under, 2 sewage pits (11 and 13 wide) to jump + dash, wall-jump shafts at both ends | L x1 | 3 coins | 12,36; 226,36 | 1 -> m1:2; 2 -> s1:2 |

### The Stacks (vertical tower-block canyon, teal fish-shop glow and laundry shadows)
| Room | Size | Mood / key lights | Movement idea | Guards | Pickups | Checkpoints | Exits |
|---|---|---|---|---|---|---|---|
| s1 Stacks Foot | 120x68 (2 x 2 screens) | one teal sign at street level, lit windows high up | 8-hop fire-escape zig-zag, then an 80-row wall-jump canyon between two towers | E x1, L x1 | 3 coins | 90,63 | 1 -> m2:2; 2 grate -> m3:2; 3 -> s2:1; 4 roof door -> m2:3 |
| s2 Laundry Canyon | 80x136 (1.3 x 4 screens) | a single sodium lamp at the bottom, moonlit laundry at the top | climb up: laundry-line hops (some 7 up = jump + up-dash), a chimney wall-jump, the long drying balcony; the 17-row stepped head wall needs Grip Gloves | E x1, L x1 | 4 coins (1 needs the Kite Hook) | 25,131; 20,69 | 1 -> s1:3; 2 -> s3:1; 3 [climb] -> s4:1 |
| s3 Boiler Court | 150x68 | orange boiler glow from below, steam haze | dash-jump boiler to boiler over a scalding floor (gaps 8-13), flue chimney to the **Grip Gloves**; the way back uses the boilers as climbing walls | L x1 | Grip Gloves, 3 coins | 140,50; 20,62 | 1 -> s2:2 (dead end, by design) |
| s4 Stacks Crown | 100x60 | rooftop shanties, one red Triad neon far above | 3-stage water-tank climb to the crane yard; open sky with 3 neon signs = the grapple door to the Triad Tower | E x1 | 2 coins | 60,55 | 1 -> s2:3; 2 -> k1:1; 3 [grapple] -> t1:3; 4 -> k3:2 |

### Skyline (rooftops, water tanks, a neon sign forest, cranes; amber and magenta)
| Room | Size | Mood / key lights | Movement idea | Guards | Pickups | Checkpoints | Exits |
|---|---|---|---|---|---|---|---|
| k1 Tank Roofs | 220x56 (3.7 x 1.6 screens) | moon behind haze, one amber rooftop lamp, live wires glowing below | roof-to-roof westward: 10 and 14-wide gaps (jump + dash), water tank on stilts, stepped climb, antenna-mast mid-gap climb, wall-jump chimney up | E x2, L x1 | 3 coins | 148,51; 205,50 | 1 -> s4:2; 2 -> k2:1 |
| k2 Sign Forest | 200x96 (3.3 x 2.8 screens) | a forest of magenta and teal signs, wire roof below | go west the hard way (climb + dash across 5 sign-pole stumps over live wire), take the **Kite Hook**, come back east high on an 8-sign grapple line | E x1, L x1 | Kite Hook, 2 coins | 45,91; 180,91 | 1 -> k1:2; 2 -> k3:1 |
| k3 Crane Yard | 240x68 (4 x 2 screens) | two crane work lights, hook lamps | climb crane tower A, run jib A, drop to jib B past an enforcer, swing hook lamps; stepped gangway up to the tower | E x1, L x1 | 3 coins | 8,30; 230,31 | 1 -> k2:2; 2 -> s4:4; 3 -> t1:1 |

### Triad Tower (red and jade neon, interior lamps; the heist and the escape)
| Room | Size | Mood / key lights | Movement idea | Guards | Pickups | Checkpoints | Exits |
|---|---|---|---|---|---|---|---|
| t1 Tower Face | 90x136 (1.5 x 4 screens) | huge red Triad sign on the facade, one broken flickering tube | 80-row slot between a billboard frame and the tower (wall-jump or climb; a broken live tube forces a side switch), then a 3-sign grapple chain to the roof | E x1, L x1 | 3 coins | 8,98; 30,131 | 1 -> k3:3; 2 -> t2:1; 3 -> s4:3 |
| t2 Tower Stairs | 120x90 | green exit signs, one lamp per floor | four guarded floors with switching stairs, then an empty lift shaft to wall-jump up | E x3, L x1 | 4 coins | 8,78; 30,24 | 1 -> t1:2; 2 -> t3:1 |
| t3 Jade Hall (heist) | 160x45 | green mahjong lamps, jade dragon neon | table hopping under a lookout balcony, climb the safe cabinet, take the red envelope (135,11): alarm | E x2, L x1 | red envelope (marked $ at 135,11), 1 coin | 8,31 | 1 -> t2:2; 2 hatch -> t4:1 |
| t4 Chute Escape | 100x136 | red alarm strobes only | the chase: down and back and forth through 4 slabs, wires to jump + dash over, a fallen shutter to ground dash under | E x2 (chasing), L x1 | 4 coins | 12,41; 90,113 | 1 -> t3:2; 2 -> end (out onto the street, ending) |

## Critical path (about 12 to 14 minutes for a new player)

1. m1 Gom Market Gate: run east, slip the enforcers, try the light well (about 1 min).
2. m2 Night Stalls: awnings, hall roof, fish-shop shaft, **Dash Boots**, dash under the shutter (1.5 min).
3. s1 Stacks Foot: fire escapes or straight up the canyon wall-jump (1 min).
4. s2 Laundry Canyon lower half to the drying balcony (1 min).
5. s3 Boiler Court: boiler dash-hops to the **Grip Gloves**, climb back (1.5 min).
6. s2 upper half: climb the head wall (0.5 min).
7. s4 Stacks Crown -> west into k1 Tank Roofs (1.5 min).
8. k2 Sign Forest: west over the stumps, **Kite Hook**, grapple line east (2 min).
9. k3 Crane Yard to the tower gangway (1 min).
10. t1 Tower Face -> t2 Tower Stairs -> t3 Jade Hall heist -> t4 Chute Escape -> ending (2.5 min).

Optional: Gutter Run (dash), Hwa tower roof route (climb), tower-to-Crown sign shortcut (hook), crane-to-Crown drop,
and 44 coin bags.

## Loops and shortcuts
- m1 grate -> m3 Gutter Run -> s1 (dash). Seen at the start, opened after the boots.
- m2 Hwa tower roof <-> s1 west roof door (climb). Seen in m2, opened after the gloves; from s1 it is a drop-down.
- s4 rooftop signs <-> t1 tower base (grapple). Seen on the first Crown visit, opened after the hook.
- k3 stacks-roof hole -> s4 Crown (a drop that closes the Skyline loop: s4 -> k1 -> k2 -> k3 -> s4).

## Notes for the builders
- The checker models dash refills on ground and hook only. `docs/MOVEMENT.md` says the dash also refills on a wall;
  with that rule an up-dash, re-grab, up-dash loop climbs any wall and the climb gates leak. Recommend refilling on a
  wall jump, not on wall contact (or not at all), and re-measuring.
- Climb gates assume a climb-jump off the top of the stamina bar. If the build has no climb-jump, cut the 17-row
  faces to 15 (still above the 13 a player gets without the gloves).
- Guards are placed as start points; patrol ranges are the builders' call. Never place one where it blocks the only
  landing of a forced jump (the checker ignores guards).
- Blockouts are generated by a script kept outside the repo; edit the `.txt` files directly from now on and rerun the
  checker.
