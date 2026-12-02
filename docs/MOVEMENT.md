# Movement metrics (locked Dec 2, 2026)

Level design uses these numbers. They come from `src/game/tuning.js`; if tuning changes, update this file and
re-check every room with the playtest tool. 1 tile = 8 px. The screen is 480 x 270 px = 60 x 34 tiles.

Feel target: fast, tight, forgiving, like the best precision platformers (coyote time, jump buffering, an 8-way dash
with a tiny hit-pause, a floaty apex, momentum you keep). We copy principles only, never another game's art, characters or levels.

| Move | Number | In tiles | Notes |
|---|---|---|---|
| Run speed | 128 px/s | 16 t/s | reaches full speed in about 0.1 s |
| Full jump height | ~42 px | 5 t | tap = short hop (about 2 t) |
| Running jump distance (flat) | ~80 px | 10 t | gap of 8 t is comfortable, 10 t is a stretch |
| Coyote time / jump buffer | 0.11 s / 0.13 s | | jump just after leaving a ledge still works |
| Dash (Dash Boots) | 260 px/s for 0.15 s | ~5 t during, ~7 t with carry | 8 directions, 1 in the air; refills on ground and on hooking a sign (NOT on walls, so climb gates hold) |
| Up-dash after a full jump | | ~9 t total height | the main vertical gate once Kit has the boots |
| Jump out of a ground dash | keeps dash speed | ~14 t gap | the long-jump trick |
| Ground dash height | 6 px | under 1-tile-high gaps | replaces the old slide |
| Wall slide | max 42 px/s fall | | push into the wall |
| Wall jump | 140 out, 255 up | ~4 t up per hop between walls 4 to 8 t apart | available from the start |
| Wall climb (Grip Gloves) | 48 px/s up, 1.6 s stamina | ~9 t, ~17 t with climb-jumps | hold up into the wall; Space while climbing jumps straight up (costs stamina); refills on the ground |
| Grapple (Kite Hook) | range 160 px | 20 t | click near a sign: nearest reachable one bites; Space lets go with a boost |
| Max fall | 300 px/s | | |

Ability order (gates): start with run, jump, wall jump. Then Dash Boots, then Grip Gloves, then Kite Hook.
