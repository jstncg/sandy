# ??? (the Ronin) finale: status

## Dec 4 ~07:00Z: Round 2, more pressure and an ~8 s finale cinematic (branch `claude/project-thread-j6xkw8`)

Justin: "it feels like I'm just running around in circles... the timing feels a little too easy... shave time off
everything... the shift is way too long, basically 1.5 s... make the mash pretty hard". SLOWER untouched (the
integrator's boss2 branch owns it).

| His Sandevistan | Tell before | Window before | Tell now | Window now |
|---|---|---|---|---|
| Round 1 | 0.5 s | 0.8 s | 0.42 s | 0.5 s |
| Round 2 | 0.5 s | 0.72 s | 0.4 s | 0.47 s |
| Round 3 | 0.5 s | 0.66 s | 0.38 s | 0.45 s |
| Round 4 | 0.5 s | 0.6 s | 0.37 s | 0.44 s |
| Round 5 | 0.5 s | 0.55 s | 0.36 s | 0.42 s |
| Finale round | 0.36 s | 0.42 s | 0.36 s | 0.42 s |

- Downtime: gaps between his Sandevistans 4-6.5 s -> 2-3.6 s (varied), first one 3.2 -> 1.5 s, intro 1.1 -> 0.6 s,
  daze 1.4 -> 0.9 s, shove 0.35 -> 0.2 s, his longest walk in 3.2 -> 2.0 s, Kit's meter refill here 5.5 -> 2.8 s, his
  walk in the slow brisker (his run x 0.4).
- Finale: the round plays as normal to the daze; Kit's next swing within 64 px freezes time with a flash and the screen
  goes black and white except him (renderer `uMono`, `frame.mono`; actor-mask pixels keep colour, Kit's mask is off).
  He walks in front of Kit (1.5 s), holds face to face (0.5 s), walks round behind (1.9 s) with his trail, twirls
  (0.8 s), winds up very slowly (1.5 s), then PRESS SHIFT for 1.5 s (a press up to 0.25 s early counts). About 7.7 s
  freeze to the end of the prompt.
- The mash is real now: a mouse icon with the left button lighting per click (no word). Each click +0.06; his pressure
  steps 7.5, 5, 4, 9.5, 6, 8.5 clicks/s over 5.5 s. Measured threshold about 5.6 clicks/s: 5/s dies near 4.9 s, 7.5/s
  ends around 0.7. Missing Shift or losing the mash kills Kit; the retry starts straight at the cinematic (0.7 s beat).
- Fixed on the way: the render call's comment had swallowed `rainTime` and `hitFlash` (rain ran on real time in the
  slow, hit flashes never reached the shader). The freeze trigger ignored the swing that dazed him.

## Dec 4 ~03:00-04:00Z: Justin's timed-Sandevistan fight and the frozen finale (branch `claude/project-thread-j6xkw8`)

Files: `src/game/ronin.js`, Ronin-only blocks in `src/main.js` (finale step, finale HUD, event handlers, the restart
call), `tools/e2e-ronin.mjs`.

- **Speed (Justin: "the ronin will always be just like 10% slower").** Every movement number is read from Kit's
  (`tuning.js`) times 0.9: run, acceleration, walk, jump speed, max fall, wall kick (both axes), roll, and his slide and
  air dash (matched to Kit's fastest move, the roll). Gravity is Kit's x 0.81, so his jump at 0.9x speed reaches Kit's
  height (48.9 px both) and he is 10% slower through the whole arc. His vault is capped at the roll speed. A retune of
  Kit carries over. His cuts (the slash lunge, the Sandevistan strike) are attacks with a tell, not travel, and keep
  their own numbers. e2e checks the ratios and measures it in game (Kit 160 px/s, him 144).
- **Rounds 1-5.** He can only be hurt in a timed Sandevistan. Matched: he walks at Kit at a normal pace (Kit walk x 0.9)
  while the world crawls. Kit's first cut knocks him back, dazed for 1.4 s (no damage); a parry of his strike does the
  same. A cut while he's dazed lands the hit, and he shoves Kit off at once (Kit's slow snaps off). Letting go of Shift
  mid-round gets Kit cut (0.3 s grace). Windows: 0.8, 0.72, 0.66, 0.6, 0.55 s after the tell starts.
- **Finale (one hit from done).** The bar has 6 units: 5 rounds take 5, and he walks away with the last sliver ("another
  time"). Tighter: a 0.36 s tell, a 0.42 s window. Kit's swing within 64 px freezes time (Kit mid-swing, rain, the
  meter); he walks round behind Kit over 1.6 s leaving a trail, raises his blade, then PRESS SHIFT in the middle of the
  screen with a time-left line, 4.5 s (a press during the 0.5 s raise counts too). Missed: he cuts Kit; the retry
  starts at the finale, not from round 1 (my call, since the prompt is meant to be forgiving). Shift: Kit turns into his
  cut, blades lock (0.5 s), then 5 s of mashing with the clash bar at the top and the Sandevistan bar showing ??? and
  not draining. Then both are thrown apart, his line, he leaves, the game ends.
- **The mash is fake (Justin).** The bar follows a fixed script (hard, easier, winning, much harder, back and forth,
  then Kit's push) if Kit mashes about 7 clicks/s; slower mashing sits up to 0.3 under it, never under 0.06. It always
  ends at 5 s with Kit throwing him off, so a hopeless non-masher sees the bar pinned low with MASH LEFT CLICK
  flashing, and still wins.
- Tests at the pushed head: `tools/e2e-ronin.mjs` 28/28, `tools/e2e-menu.mjs` 11/11, `tools/zone-smoke.mjs` all 20 zones OK (built bundle).
- Shots: `/mnt/project-files/small-change-maps/ronin/` (walk in the slow, daze, hit and shove, the freeze, PRESS SHIFT, the mash winning and losing, his line).
