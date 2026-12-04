# Sound effects + "Sandy" title (Dec 4, 2026)

Thread "Make realistic blade, gun and gore sounds". Branch `claude/project-thread-tea23w` from `claude/project-thread-rfynv3` 2236a00.

- **Title:** the game is now "Sandy" (title screen in `main.js`, end screen in `rooms/backroom.js`, `<title>` in
  `index.html` and `tools/build.mjs`, the world-map title). The audio prefs key stays `smallchange.audio` so saved
  volume survives.
- **Recorded SFX:** 19 CC0 Freesound takes in `sfx/` (sources, licences and trims in `sfx/SOURCES.md`), copied to
  `dist/sfx/` by `tools/build.mjs` (168 KB total). Slash = steel whoosh + blade ring; gunshot = pistol takes, shotgun
  takes when the event has `pellets`; kill = blade going in + wet splat + squirt; splat and death use the wet layers.
  Procedural fallback while loading or if a file is missing.
- **main.js (two one-line edits, for the integrator):** the title string, and `audio.gunshot(ev)` in the `shoot`
  handler so shotgunners get shotgun takes.
- **New:** `audio.glitch(d)` for the replay skipping a Sandevistan stretch (procedural CRT/tape skip, not slowed).
- **Replay hook:** every one-shot except `slowIn`/`slowOut` calls `audio.onSfx(name, args, ctxTime)` when set; the
  replay re-fires with `audio[name](...args)` (clear `onSfx` while re-firing). List in `audio.sfxNames`.
- **Measured** (`node tools/sfx-check.mjs`, headless Chromium, peak 23 ms RMS over the main track's RMS): slash
  +7 dB (was +4.4), pistol +6.7 to +8.5 (was +8), shotgun +6.7 (was +7.2), kill +8.3 (was +3.5), splat +4.2 (same),
  glitch +2.9. Peaks sit at the master limiter, so guns can't go much louder without ducking the music.
- **Tests:** `e2e-combat` 20/20 pass; `zone-smoke` ALL 20 ZONES OK (built bundle). Listen clip:
  `/mnt/project-files/small-change-maps/sfx/sandy-sfx-before-after.mp3` (old synth, a gap, then the new set).
- **Unverified:** nobody has listened yet; the takes were picked from download counts, spectrograms and envelopes.
