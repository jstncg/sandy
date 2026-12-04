# Sound effect sources

Every recording here is **CC0 1.0** (public domain, no attribution required, fine in a commercial game). Each licence
was checked on its Freesound page on Dec 4, 2026 (the page links `creativecommons.org/publicdomain/zero/1.0/`).
Nothing was bought. Files were pulled from Freesound's HQ previews through Aside on the MacBook Air, then trimmed,
high-passed, normalised to about -14 dBFS over the loudest 100 ms (peaks under -1 dBFS) and encoded mono MP3 96 kbps.

| File | Freesound sound | Author | Trim (s) |
| --- | --- | --- | --- |
| blade-air-1.mp3 | [Sword Swing 1](https://freesound.org/people/Nomagician/sounds/840716/) | Nomagician | 0.05-0.62 |
| blade-air-2.mp3 | [Sword Swing 3](https://freesound.org/people/Nomagician/sounds/840717/) | Nomagician | 0.05-0.62 |
| blade-air-3.mp3 | [Clean fast Swoosh](https://freesound.org/people/Danjocross/sounds/507466/) | Danjocross | 0.22-0.85 |
| blade-ring-1.mp3 | [sword slash](https://freesound.org/people/ethanchase7744/sounds/441666/) | ethanchase7744 | 0.01-0.95 |
| blade-ring-2.mp3 | [Unsheathed blade](https://freesound.org/people/deleted_user_2906614/sounds/320521/) | deleted_user_2906614 | 0-1.1 |
| blade-ring-3.mp3 | [Metallic Whoosh](https://freesound.org/people/MissCellany/sounds/240640/) | MissCellany | 0-0.34 |
| gun-1.mp3 | [Pistol Shot](https://freesound.org/people/LeMudCrab/sounds/163456/) | LeMudCrab | 0-0.46 |
| gun-2.mp3 | [A Generic 9mm Handgun being shot once](https://freesound.org/people/ser%C3%B8ut%C5%8Dnin--depriv%C9%99d/sounds/883069/) | serøutōnin--deprivəd | 0-0.9 |
| gun-3.mp3 | [Machine Gun 002 - single shot](https://freesound.org/people/pgi/sounds/212607/) | pgi | 0-0.85 |
| shotgun-1.mp3 | [Shotgun Shot](https://freesound.org/people/LeMudCrab/sounds/163455/) | LeMudCrab | 0-0.65 |
| shotgun-2.mp3 | [A SPAS 12 Shotgun being shot once](https://freesound.org/people/ser%C3%B8ut%C5%8Dnin--depriv%C9%99d/sounds/882375/) | serøutōnin--deprivəd | 0-1.3 |
| flesh-1.mp3 | [Sword stab 2](https://freesound.org/people/ihitokage/sounds/395373/) | ihitokage | 0.19-0.6 |
| flesh-2.mp3 | [Large Swede Stab with Whoosh](https://freesound.org/people/minituffy/sounds/385966/) | minituffy | 0.22-0.62 |
| wet-1.mp3 | [Wet Splat 2](https://freesound.org/people/nebulasnails/sounds/495117/) | nebulasnails | 0-0.5 |
| wet-2.mp3 | [Wet Splat 1](https://freesound.org/people/nebulasnails/sounds/495118/) | nebulasnails | 0.04-0.62 |
| wet-3.mp3 | [Gib sound](https://freesound.org/people/RoozyDB/sounds/504629/) | RoozyDB | 0-0.47 |
| squirt-1.mp3 | [death_blood_splatter](https://freesound.org/people/minian89/sounds/195954/) | minian89 | 0-1.09 |
| squirt-2.mp3 | [swing_blood_splatter](https://freesound.org/people/minian89/sounds/195952/) | minian89 | 0-0.42 |
| squirt-3.mp3 | [Blood Spatter_Squelch_Near_Mono](https://freesound.org/people/_stubb/sounds/406582/) | _stubb | 0-0.97 |

## How they are used (`src/game/audio.js`)

- **Slash:** a random `blade-air` take (steel through air) plus a quieter `blade-ring` take 15 ms later, pitch jittered.
- **Gunshot:** a random `gun` take, or `shotgun` when the shoot event has `pellets`, with a small synth thump under it.
- **Kill:** a `flesh` take (the blade going in), then a `wet` splat and a `squirt` spray. `splat()` and the player's
  `death()` use the wet and squirt layers too.
- **Glitch** (replay skipping a Sandevistan stretch) is procedural, not a file.
- If a file is missing or hasn't loaded, the old procedural sound plays.

To swap a take, replace the file under the same name and add a row here. `node tools/sfx-check.mjs out.webm` measures
every sound against the music and records a listen clip (`--synth` for the old sounds).
