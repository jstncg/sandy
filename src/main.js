// Sandy (was Small Change): boot, game state, camera, particles, HUD.
import { W, H, ART, startLoop, createInput, clamp, lerp, rng } from './engine/core.js';
import { createRenderer, MAX_LIGHTS } from './engine/renderer.js';
import { createLayer, drawText, drawTextK, textWidth, hex } from './engine/painter.js';
import { ROOMS } from './game/rooms/index.js';
import { createPlayer, updatePlayer, drawPlayer, refillDash, slashHit, slashActive, onOneWayOnly } from './game/player.js';
import { muzzle, createEnemy, resetEnemy, updateEnemy, drawEnemy, enemyLights, killEnemy, updateBullets, alertNearby, aggroAll, setEnemyGlow, hearNoise, deflectBullets, enemyHitBy, populate, populateItems, drawBullets, drawItem, floorRuns, slashEnemies, slashMagnet, stepMagnet, trackBackstab, steerEnemies, coordinate, spotBodies, hearShot } from './game/enemies.js';
import { buildNav } from './game/nav.js';
import { lightLevel, overlapsSolid, lineOfSight, solidAtPx } from './game/world.js';
import { createAudio } from './game/audio.js';
import { createBlood, keepAttempt as bloodKeep, enterRoom as bloodRoom, ghost as bloodGhost, spray as bloodSpray, splat as bloodSplat, updateBlood, drawBlood } from './game/blood.js';
import { T } from './game/tuning.js';
import { updateDoors } from './game/blockout.js';
import { getFloor, zoneIndex, FLOORS, TEAL, counted, aliveCount, closeGate, openGate, gateRect, gateCells, inRect, clampCam, fmtTime, slashBlockedBy } from './game/zones.js';
import { updateCorridors } from './game/corridors.js';
import { createProps, resetProps, updateProps, slashProps, shotProps, alarmProps, failsafeProps, losBlocked, drawProps, drawCorridors, propLights, setPropsUsed } from './game/props.js';
import { createBoss, resetBossPhase, updateBoss, slashBoss, drawBoss, bossLights, drawBossBar } from './game/boss.js';
import { createScores, fmtClock } from './game/scores.js';
import { createRonin, updateRonin, slashRonin, drawRonin, roninLights, drawRoninBar, drawRoninLine, roninSandeOn, roninRealTime, roninFrozen, RONIN } from './game/ronin.js';

const canvas = document.getElementById('game');
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(innerWidth * dpr); canvas.height = Math.floor(innerHeight * dpr);
}
resize(); addEventListener('resize', resize);

const params = new URLSearchParams(location.search);
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();
const dyn = createLayer(W, H, ART), hud = createLayer(W, H, ART); hud.hiText = true; // HUD at art res: its letters are the hi-res font (painter.js drawTextK)
// dyn, but every pixel also marks keep-hue (aux G) so the time-slow green grade leaves it in its own colours
const dynKeep = Object.create(dyn); dynKeep.keepHue = true;
dynKeep.px = (x, y, c, a = 255) => { dyn.px(x, y, c, a); if (a > 120) dyn.aux(x, y, 1, 150); };
dynKeep.rect = (x, y, rw, rh, c, a = 255) => { for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) dynKeep.px(x + i, y + j, c, a); };
const R = rng(99);
const blood = createBlood(); window.__blood = blood;
const scores = createScores(params); window.__scores = scores; // usernames + global leaderboard (src/game/scores.js, worker/index.js)
const ui = { get hud() { return hud; }, drawText, textWidth, bigText: (...a) => bigText(...a), W, H };

const game = {
  state: params.has('play') ? 'play' : 'title', time: 0, room: null, player: null, enemies: [], pickups: [],
  coins: 0, checkpoint: null, coinsAtCheckpoint: 0, cam: { x: 0, y: 0 }, fade: 1, flash: 0, caughtT: 0,
  particles: [], popups: [], lights: [], stepT: 0, msg: null, msgT: 0, ended: false, hints: {}, used: {}, prompts: [], paused: false, showPerf: false,
  // combat: thrown items and bullets, items on the floor, dash-refill lanterns, kills
  bullets: [], items: [], lanterns: [], kills: 0, wtime: 0, hitstop: 0, shake: 0, rings: [], hitRay: null, hitFlash: 0,
  // time slow (Sandevistan): meter 0..1, k = world speed, vis = eased 0..1 for the green grade
  slow: { on: false, meter: 1, k: 1, vis: 0, idle: 0, lock: false },
  // floors of restart zones (src/game/zones.js). floor: { n, def, t, deaths, kills0 }; zone: { idx, id, def, cleared,
  // gateSaved, openT }. Both null in free roam (?room=).
  floor: null, zone: null, roomId: null, props: null, boss: null, rewindT: 0, staggerT: 0, clearPop: 0, results: null,
  settings: loadSettings(),
};
setPropsUsed(game.used); // key glyphs (props.js) disappear once Kit has used their move
window.__game = game; window.__art = ART; // the art scale this load runs at (QUALITY LOW = 1)
window.__audio = () => audio; // test hook: the music scene and track states (e2e-music)
if (params.has('test')) { window.__hud = hud; window.__enemiesLeft = () => enemiesLeft(); window.__menuItems = () => menuItems(); window.__startReplay = (segs) => startReplay(segs); window.__resetZone = (m) => resetZone(m); window.__goOn = (n) => goOnFrom(n); window.__killKit = (ev) => killKit(ev || { type: 'caught', by: 'laser' }); window.__enterZone = (i) => enterZone(i, true); window.__advanceZone = (i) => advanceZone(i); } // test hooks
function loadSettings() {
  const s = { shake: true, hitpause: true, master: 0.8, music: 1, sfx: 1, mute: false };
  try { Object.assign(s, JSON.parse(localStorage.getItem('small-change-settings') || '{}')); } catch (e) { /* storage off */ }
  return s;
}
// Quality (core.js reads it at load): 'high' (HD, the default) or 'low' (LOW POWER), the player's choice only.
function setQuality(q, reload) {
  try { localStorage.setItem('sandy-quality', q); } catch (e) { /* storage off: nothing to keep */ }
  if (reload && !params.has('test')) location.reload();
}
// Dec 5 (Justin): "default should be the hd mode, then users can switch to low power mode if they want". The game no
// longer drops itself to LOW on a slow device (the Dec 4 auto-low); SETTINGS > QUALITY switches HD / LOW POWER.
function saveSettings() { try { localStorage.setItem('small-change-settings', JSON.stringify(game.settings)); } catch (e) { /* storage off */ } }

// Abilities each pickup kind grants, and the line shown when Kit picks it up.
// The connected world starts in m1. Old slice rooms stay reachable with ?room=market etc.
const START_ROOM = 'm1'; // the big world starts in Gom Market
// Every move is available from the start (Justin's call, Dec 2): the world is one big parkour playground.
const START_ABILITIES = { dash: true, walljump: true };
// Time slow tuning (real seconds)
// KILL: +0.2 meter per kill (1 s of 5); COST: 0.05 per activation so tapping isn't free (study rec 10)
const SLOW = { K: 0.2, DRAIN: 3.5, REFILL: 7, DELAY: 0.6, MIN: 0.12, KILL: 0.2, COST: 0.05 };
// Pockets (Dec 4 slow-time pass): a man whose def names a `pocket` of the zone only routes inside that box or the
// pockets it links to; a pocket marked brawl (or no pocket) leaves him free. enemies.js steerEnemies reads e.leash.
function leashOf(z, d) {
  const P = z.pockets, b = P && d.pocket && P[d.pocket];
  if (!b || b.brawl) return null;
  return [b, ...(b.link || []).map((k) => P[k]).filter(Boolean)];
}
const FLOOR_MODE = !params.has('room'); // ?room=<id> keeps the old free roam (no zones)
const REWIND = 0.25; // shortest death -> control (rec 27); a longer try rewinds its tape for up to REWIND_MAX
const REWIND_MAX = 0.7, DEAD_MIN = 0.35; // a click this soon after dying is the fight's click, not a restart
// Hit pause is always on, no setting (Justin, Dec 4: "that should not be an option it should be automatic"): a kill,
// parry or boss hit freezes the world for a beat, the kill that clears a section a little longer. In the Sandevistan the
// freeze is halved, so slow time plus a freeze never reads as sluggish.
const HITSTOP_KILL = 0.06, HITSTOP_PARRY = 0.06, HITSTOP_BOSS = 0.08, HITSTOP_CLEAR = 0.14; // rec 25
const hitPause = (s) => { game.hitstop = Math.max(game.hitstop, game.slow && game.slow.on ? s * 0.5 : s); };
const FAIR_KINDS = new Set(['gunman', 'shotgunner', 'turret']); // their bullets vanish when they die (rec 6)
// While staggered by a parry Kit gets no input.
// Ready gate (Justin, Dec 3): every scene and stage starts with Kit planted for a beat, and a key held across the start
// (still running from the last scene) does nothing until it is let go and pressed again, so nobody walks off on frame 1.
const READY_T = params.has('test') && !params.has('ready') ? 0 : 0.5; // off in step-driven tests unless &ready
const readyHeld = (c) => input.held.has(c) && !(game.readyKeys && game.readyKeys.has(c));
const anyReady = (...cs) => cs.some(readyHeld);
const GATED = Object.assign(Object.create(null), {
  get held() { return input.held; }, get pressed() { return input.pressed; }, get mouse() { return input.mouse; },
  left: () => anyReady('KeyA', 'ArrowLeft'), right: () => anyReady('KeyD', 'ArrowRight'),
  up: () => anyReady('KeyW', 'ArrowUp'), down: () => anyReady('KeyS', 'ArrowDown'),
  jumpHeld: () => anyReady('Space', 'KeyW', 'ArrowUp', 'KeyZ', 'KeyC'), slowHeld: () => anyReady('ShiftLeft', 'ShiftRight'),
  walkHeld: () => anyReady('ControlLeft', 'ControlRight'), interact: () => anyReady('KeyE'),
});
for (const k of ['jumpPressed', 'slashPressed', 'throwPressed', 'rollPressed', 'slidePressed', 'interactPressed', 'endStep']) GATED[k] = (...a) => input[k](...a);
const NOINPUT = new Proxy({}, { get: (t, k) => k === 'mouse' ? { ...input.mouse, clicked: false, rightClicked: false, down: false, rightDown: false } : (k === 'held' || k === 'pressed' || k === 'released') ? new Set() : () => false });
function roomSeed(room) { let h = 7; for (const c of String(room.name || '') + room.w + 'x' + room.h) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
const PICKUPS = {
  boots: { ability: 'dash', name: 'DASH BOOTS', msg: 'DASH BOOTS: SHIFT (OR X) + A DIRECTION TO DASH. DASH UNDER LOW GAPS' },
  gloves: { ability: 'climb', name: 'GRIP GLOVES', msg: 'GRIP GLOVES: HOLD UP AGAINST A WALL TO CLIMB' },
  hook: { ability: 'grapple', name: 'KITE HOOK', msg: 'KITE HOOK: CLICK NEAR A CYAN RING (OR F) TO SWING. SPACE LETS GO' },
};

// Room API handed to a room's optional hooks: { update(api, dt, events), drawDyn(api, dyn, cam), drawHud(api, hud), lights(api) }
const api = {
  get game() { return game; }, get player() { return game.player; }, get room() { return game.room; },
  get input() { return input; }, audio, say: (s, t) => say(s, t), setCheckpoint: (cp) => setCheckpoint(cp),
  splash: (x, y, n) => splash(x, y, n), goTo: (to, entry) => goTo(to, entry), drawText, textWidth, W, H,
};

// opts: { id, floor, at }. floor = true: no room enemies, items or populate() extras (zones spawn their own).
// Standable surfaces read at a glance (Justin, Dec 4 pm: "i want the difference of what users can stand on and what they
// cant stand on to be more obvious ... much darker shadow behind them ... do this for all platforms"). Baked once per
// room into its play layer from the collision tiles, so every floor, ledge and one-way platform in every stage gets it
// with no per-room art and no per-frame cost:
//   - a lit lip along every top Kit can stand on (a solid or one-way tile with open air above): one world px of
//     near-white over the surface, slightly emissive so it reads in the dark, with a dark seam just above it;
//   - a dark shadow on the wall behind every platform: under each overhang (fading over SHADOW_H px) and off each open
//     side (SIDE px), so a walkable shelf stands off the background art.
// Earlier (Dec 3) only one-way ledges got a faint lip (fun checks: 1-6 awnings, 2-2 shutters); now everything does.
// tools/e2e-ledges.mjs checks every standable top in every zone carries the lip.
const LEDGE = { LIP: [245, 250, 255], LIP2: [120, 215, 255], GLOW: 220, GLOW2: 120, SEAM: 0.15, SHADOW_H: 16, SHADOW: 0.92, SIDE: 6, SIDE_K: 0.85, BACK: 0.3 };
function markStandable(room) {
  if (room._lipped || !room.play || !room.tiles) return;
  room._lipped = true;
  const L = room.play, s = L.s || 1, bw = L.bw || L.w, A = L.albedo, X = L.auxBuf, tw = room.tw, th = room.th, T = 8;
  const W0 = L.w, H0 = L.h;
  const tile = (x, y) => (x < 0 || y < 0 || x >= tw || y >= th ? 1 : room.tiles[y * tw + x]);
  const open = (x, y) => tile(x, y) === 0;
  // darkness per world px (0..1), max over every caster, applied once so corners don't double up
  const dark = new Float32Array(W0 * H0);
  const shade = (x, y, k) => { if (x >= 0 && y >= 0 && x < W0 && y < H0 && k > dark[y * W0 + x] && open(x >> 3, y >> 3)) dark[y * W0 + x] = k; };
  for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) if (open(x >> 3, y >> 3)) dark[y * W0 + x] = LEDGE.BACK; // the wall behind sits back
  const tops = [];
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const c = tile(tx, ty);
    if (c !== 1 && c !== 2) continue;
    const x0 = tx * T, y0 = ty * T;
    if (ty > 0 && open(tx, ty - 1)) tops.push([tx, ty]);
    if (open(tx, ty + 1)) for (let j = 0; j < LEDGE.SHADOW_H; j++) {
      const k = LEDGE.SHADOW * (1 - j / LEDGE.SHADOW_H) ** 1.4;
      for (let i = 0; i < T; i++) shade(x0 + i, y0 + T + j, k);
    }
    if (c === 2 || open(tx, ty - 1)) for (const [dx, sx] of [[-1, x0 - 1], [1, x0 + T]]) { // open sides of a ledge
      if (!open(tx + dx, ty)) continue;
      for (let i = 0; i < LEDGE.SIDE; i++) {
        const k = LEDGE.SIDE_K * (1 - i / LEDGE.SIDE) ** 1.4;
        for (let j = 0; j < T; j++) shade(sx + dx * i, y0 + j, k);
      }
    }
  }
  for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
    const k = dark[y * W0 + x];
    if (!k) continue;
    for (let v = 0; v < s; v++) for (let u = 0; u < s; u++) {
      const i = ((y * s + v) * bw + x * s + u) * 4, f = 1 - k;
      A[i] *= f; A[i + 1] *= f; A[i + 2] *= f; A[i + 3] = Math.max(A[i + 3], Math.round(255 * k));
    }
  }
  const put = (Xp, Yp, c, a) => {
    if (Xp < 0 || Yp < 0 || Xp >= bw || Yp >= H0 * s) return;
    const i = (Yp * bw + Xp) * 4, t = a / 255;
    A[i] = A[i] * (1 - t) + c[0] * t; A[i + 1] = A[i + 1] * (1 - t) + c[1] * t; A[i + 2] = A[i + 2] * (1 - t) + c[2] * t; A[i + 3] = 255;
  };
  for (const [tx, ty] of tops) {
    const Y = ty * T * s;
    for (let Xp = tx * T * s; Xp < (tx + 1) * T * s; Xp++) {
      if (Y - 1 >= 0) { const i = ((Y - 1) * bw + Xp) * 4; A[i] *= LEDGE.SEAM; A[i + 1] *= LEDGE.SEAM; A[i + 2] *= LEDGE.SEAM; A[i + 3] = 255; }
      for (let v = 0; v < s; v++) { put(Xp, Y + v, LEDGE.LIP, 255); put(Xp, Y + s + v, LEDGE.LIP2, 190); } // 2 world px: white, then cyan
      for (let v = 0; v < 2 * s; v++) { const i = ((Y + v) * bw + Xp) * 4; const g = v < s ? LEDGE.GLOW : LEDGE.GLOW2; if (X[i] < g) X[i] = g; }
    }
  }
  room.standTops = tops.length; room.bakedTiles = room.tiles.slice(); // gates and doors change tiles later; tests read what was baked
}
function loadRoom(room, entry, opts = {}) {
  const keep = game.player ? game.player.abilities : null;
  markStandable(room);
  game.room = room;
  bloodRoom(blood, room.id || room.name);
  renderer.setRoom(room);
  // steam and other props block sight lines: enemies.js may call room.losBlocked(x0, y0, x1, y1)
  room.losBlocked = (x0, y0, x1, y1) => !!(game.props && losBlocked(game.props, x0, y0, x1, y1));
  const at = opts.at || (entry && room.entries && room.entries[entry]) || room.start;
  game.player = createPlayer(at.x, at.y);
  game.player.abilities = keep || { ...START_ABILITIES };
  game.arrivedVia = entry || null; game.arrivedAt = game.time; game.missQuietT = 0.4; game.exitLock = !!entry; game.arrivalAt = { x: at.x, y: at.y };
  game.ended = false; game.particles = [];
  if (room.district && room.district !== game.district) { game.district = room.district; game.titleCard = { s: room.district, sub: room.name, t: 3.2 }; }
  else if (room.district) game.titleCard = { s: room.name, sub: room.district, t: 2.6 };
  audio.setRoom(opts.id || (game.door ? game.door.to : params.get('room') || START_ROOM), room);
  if (room.hooks && room.hooks.init) room.hooks.init(api);
  const seed = roomSeed(room);
  if (opts.floor) { game.enemies = []; game.items = []; }
  else {
    game.enemies = [...room.enemies, ...populate(room, seed)].map(createEnemy);
    game.items = [...(room.items || []), ...populateItems(room, seed + 1)].map((it) => ({ ...it }));
  }
  game.lanterns = (room.grapplePoints || []).map((g) => ({ x: g.x, y: g.y, cool: 0 }));
  game.guides = guidesFor(room, !!opts.floor);
  // wide zap pits get extra lanterns over them, so a jump plus lunges always carries Kit across
  const runs = [];
  for (const h of [...(room.hazards || [])].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const last = runs[runs.length - 1];
    if (last && last.y === h.y && h.x <= last.x + last.w + 1) last.w = Math.max(last.w, h.x + h.w - last.x); else runs.push({ x: h.x, y: h.y, w: h.w });
  }
  for (const z of runs) if (z.w > 90) for (let x = z.x + 60; x < z.x + z.w - 30; x += 80) {
    const y = z.y - 40;
    if (!overlapsSolid(room, x, y + 6, 8, 12) && !game.lanterns.some((l) => Math.hypot(l.x - x, l.y - y) < 50)) game.lanterns.push({ x, y, cool: 0 });
  }
  game.player.graceT = 2;
  game.bullets = [];
  game.pickups = room.pickups.map((p) => ({ ...p, taken: false }));
  game.checkpoint = (entry && room.entries && room.entries[entry]) || room.checkpoints[0];
  game.coinsAtCheckpoint = game.coins;
  for (const e of game.enemies) e.lootAtCheckpoint = e.loot;
  snapCamera();
}

// Room change: fade out, load the next room at its named entry, fade in. 'end' shows the ending.
function goTo(to, entry) {
  if (game.state !== 'play' || game.floor) return; // on a floor, gates and next rects are the only way on
  if (to === 'end') { game.ended = true; say('KIT GOT AWAY. LOOT: $' + game.coins, 999); return; }
  if (!ROOMS[to]) { game.ended = true; say('TO BE CONTINUED', 999); return; }
  game.state = 'door'; game.doorT = 0.35; game.door = { to, entry };
}

// ---------- floors and zones (docs/ZONES-SPEC.md section 2) ----------
function roomFor(id) {
  if (ROOMS[id]) return id;
  console.warn('zones: room "' + id + '" is not registered yet; using m1');
  return 'm1';
}
// Justin, Dec 4: "when people play new game, all tutorials should be back" and no gore may carry over. Every menu start
// (NEW GAME, CONTINUE, LEVEL SELECT, the ???) and every return to the title builds a fresh run here: the tutorials
// (game.hints, game.used: the deflect lesson, the movement prompts, key glyphs), kills, gore and the fight state all
// go back to a first launch. Settings, the scoreboard name and leaderboard (scores.js, server side) and unlocked Level
// Select (progress) are never touched. tools/e2e-fresh.mjs compares the state after NEW GAME with a first launch.
function freshRun() {
  for (const k of Object.keys(game.hints)) delete game.hints[k]; // cleared in place: props.js holds game.used
  for (const k of Object.keys(game.used)) delete game.used[k];
  game.kills = 0; game.moveLesson = null; game.lesson = null; game.boss = null; game.ronin = null; game.results = null;
  game.replay = null; game.sceneReplay = null; game.tape = null; game.ended = false; game.msg = null; game.msgT = 0;
  game.popups = []; game.prompts = []; game.rings = []; game.whiffs = []; game.flash = 0; game.shake = 0;
  game.roninEndT = 0; game.bossEndT = 0; game.endT = 0;
  game.slow.on = false; game.slow.lock = false; game.slow.k = 1; game.slow.meter = 1; game.slow.vis = 0;
  clearGore();
}
// All gore, in every room: stains, droplets, bodies, Kit's own pieces and loose particles. Called on every death
// (resetZone 'restart'), every new stage (startFloor) and every fresh run.
function clearGore() {
  blood.rooms.clear(); blood.drops = []; blood.attempt = new Map(); blood.stains = null;
  if (game.room) bloodRoom(blood, game.room.id || game.room.name);
  game.enemies = game.enemies.filter((e) => !e.dead);
  game.kitDeath = null; game.deathMark = null; game.particles = [];
}
function startFloor(n, zoneId) {
  const f = getFloor(n);
  if (!f) { endGame(); return; }
  clearGore(); // a new stage starts clean (Justin, Dec 4)
  game.floor = { n, def: f, t: 0, deaths: 0, kills0: game.kills, replays: [], score: 0, zoneScore0: 0, bestCombo: 0 };
  game.results = null; game.ended = false; game.msgT = 0;
  enterZone(zoneId ? zoneIndex(f, zoneId) : 0, true);
  if (audio.prefetchMusic) { if (n >= RONIN_FLOOR - 2) audio.prefetchMusic('boss'); if (n >= RONIN_FLOOR - 1) audio.prefetchMusic('ronin'); } // fight music from the floor before its fight
  game.titleCard = { s: f.name, sub: f.sub || '', t: 3.2, fast: true };
  if (game.state !== 'title' && n !== TRAINING_FLOOR) scores.startRun(n); // the server notes when the stage began (its time check); training is not timed
  if (game.state !== 'title' && (!params.has('test') || params.has('saves'))) try { localStorage.setItem('small-change-floor', String(n)); } catch (e) { /* storage off */ }
}
// The end (Justin, Dec 3): THANKS FOR PLAYING, then back to the menu. Dec 4 (Justin: "after the collector, it should say
// thanks for playing, say exit to main menu, or fight ???"): beating the Collector ends the game on that card with a
// second button into the ??? fight (floor 6, the sewers); after the ??? only the menu button is left.
const END_MENU = { id: 'menu', s: 'EXIT TO MAIN MENU' }, END_RONIN = { id: 'ronin', s: 'FIGHT ???' };
let END_BTNS = [END_MENU];
const RONIN_FLOOR = 6;
const TRAINING_FLOOR = 0; // floor 0, src/game/floors/training.js: NEW GAME starts here
const inTraining = () => !!(game.floor && game.floor.n === TRAINING_FLOOR);
function startSecret() { startFloor(RONIN_FLOOR); game.state = 'play'; game.missQuietT = 0.4; game.roninEndT = 0; game.bossEndT = 0; }
function endBtnRects() { return END_BTNS.map((b, i) => { const w = textWidth(b.s) + 16; return { ...b, x: Math.floor((W - w) / 2), y: 192 + i * 22, w, h: 15 }; }); }
function updateEnd(dt) {
  game.endT = (game.endT || 0) + dt;
  const rs = endBtnRects(), mx = input.mouse.x, my = input.mouse.y;
  game.endHover = rs.findIndex((r) => mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h);
  if (input.pressed.has('KeyW') || input.pressed.has('ArrowUp')) game.endSel = 0;
  if (input.pressed.has('KeyS') || input.pressed.has('ArrowDown')) game.endSel = END_BTNS.length - 1;
  if (game.endHover >= 0) game.endSel = game.endHover;
  const go = game.endT > 0.8 && ((input.mouse.clicked && game.endHover >= 0) || input.jumpPressed() || input.pressed.has('Enter'));
  const pick = go ? END_BTNS[game.endSel || 0].id : null;
  if (pick === 'menu') { game.state = 'title'; freshRun(); startFloor(1); game.endT = 0; game.menu = null; }
  if (pick === 'ronin') { game.endT = 0; game.menu = null; playFrom(() => startSecret()); }
  if (game.endNope > 0) game.endNope -= dt;
}
function drawEnd() {
  const k = clamp((game.endT || 0) / 0.8, 0, 1);
  hud.rect(0, 0, W, H, [6, 4, 10], Math.round(200 * k));
  const t = 'THANKS FOR PLAYING', tw = textWidth(t) * 3;
  bigText(hud, t, Math.floor((W - tw) / 2), 30, 3, [255, 150, 225].map((v) => Math.round(v * k)));
  if (k > 0.5) scores.drawOverall(ui, 160, 54, 160, 8);
  endBtnRects().forEach((r, i) => {
    const sel = (game.endSel || 0) === i, off = false;
    hud.rect(r.x, r.y, r.w, r.h, sel ? [40, 20, 46] : [16, 10, 20], Math.round(230 * k));
    if (sel) { hud.rect(r.x, r.y, r.w, 1, MAG); hud.rect(r.x, r.y + r.h - 1, r.w, 1, MAG); }
    const c = off ? (sel && game.endNope > 0 ? RED : DIM) : sel ? WHITE : [200, 195, 210];
    drawText(hud, r.s, r.x + 8, r.y + 4, c.map((v) => Math.round(v * k)));
  });
  drawCrosshair(null);
}
// The pause menu (Justin, Dec 3): resume, restart the stage (the floor from its start), or quit to the menu.
// In training, RESTART STAGE gives way to SKIP TRAINING (a death already restarts the bay).
const PAUSE_ALL = [{ id: 'resume', s: 'RESUME' }, { id: 'settings', s: 'SETTINGS' }, { id: 'restart', s: 'RESTART STAGE' }, { id: 'quit', s: 'QUIT TO MENU' }];
const PAUSE_TRAINING = PAUSE_ALL.map((b) => (b.id === 'restart' ? { id: 'skip', s: 'SKIP TRAINING' } : b));
const pauseBtns = () => (inTraining() ? PAUSE_TRAINING : PAUSE_ALL);
function pauseBtnRects() { return pauseBtns().map((b, i) => ({ ...b, x: 28, y: 84 + i * 22, w: 128, h: 15 })); }
function updatePause() {
  const rs = pauseBtnRects(), mx = input.mouse.x, my = input.mouse.y, n = rs.length;
  const hov = rs.findIndex((r) => mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h);
  if (game.pauseMx !== mx || game.pauseMy !== my) { if (hov >= 0) game.pauseSel = hov; game.pauseMx = mx; game.pauseMy = my; }
  if (input.pressed.has('KeyW') || input.pressed.has('ArrowUp')) game.pauseSel = ((game.pauseSel || 0) + n - 1) % n;
  if (input.pressed.has('KeyS') || input.pressed.has('ArrowDown')) game.pauseSel = ((game.pauseSel || 0) + 1) % n;
  const go = (input.mouse.clicked && hov >= 0) || input.jumpPressed() || input.pressed.has('Enter');
  if (go) pauseAction(rs[input.mouse.clicked && hov >= 0 ? hov : game.pauseSel || 0].id);
}
function pauseAction(id) {
  if (id === 'settings') { game.menu = { page: 'settings', sel: 0, inPause: true }; return; } // the title's settings page, over the pause
  game.paused = false; game.pauseSel = 0;
  if (id === 'resume') return;
  if (id === 'skip') { game.results = null; startFloor(1); game.state = 'play'; game.missQuietT = 0.4; return; }
  const n = game.floor ? game.floor.n : 1;
  game.replay = null; game.sceneReplay = null; game.tape = null; game.kitDeath = null; game.results = null;
  if (id === 'quit') freshRun();
  startFloor(n);
  game.state = id === 'quit' ? 'title' : 'play';
  if (id === 'quit') game.menu = null; // the main menu
  if (id === 'restart') game.missQuietT = 0.4;
}
function drawPause() {
  hud.rect(20, 60, 144, 122, [8, 7, 12], 225);
  drawText(hud, 'PAUSED', 28, 68, MAG);
  pauseBtnRects().forEach((r, i) => {
    const sel = (game.pauseSel || 0) === i;
    hud.rect(r.x, r.y, r.w, r.h, sel ? [40, 20, 46] : [16, 10, 20], 230);
    if (sel) { hud.rect(r.x, r.y, r.w, 1, MAG); hud.rect(r.x, r.y + r.h - 1, r.w, 1, MAG); }
    drawText(hud, r.s, r.x + 8, r.y + 4, sel ? WHITE : [200, 195, 210]);
  });
}
// ---------- main menu (Justin, Dec 3): continue, new game, level select (beaten stages), settings, controls ----------
const progress = loadRun();
function loadRun() {
  const r = { beaten: [], endSeen: false, ronin: false };
  try { Object.assign(r, JSON.parse(localStorage.getItem('small-change-progress') || '{}')); } catch (e) { /* storage off */ }
  return r;
}
function saveRun() { if (params.has('test') && !params.has('saves')) return; try { localStorage.setItem('small-change-progress', JSON.stringify(progress)); } catch (e) { /* storage off */ } }
function markBeaten(n) { if (!progress.beaten.includes(n)) { progress.beaten.push(n); progress.beaten.sort((a, b) => a - b); saveRun(); } }
function savedFloor() { try { const v = localStorage.getItem('small-change-floor'); return v == null || v === '' || isNaN(+v) ? null : +v; } catch (e) { return null; } } // 0 = training
function applyMix() { const s = game.settings; if (audio.setVolume) audio.setVolume(s.master ?? 0.8); if (audio.setMix) audio.setMix({ music: s.music ?? 1, sfx: s.sfx ?? 1 }); if (audio.setMuted) audio.setMuted(!!s.mute); }
// Audio settings (Justin, Dec 4 pm: "in the settings, make an audio slider and all that"): master, music and sound
// effects sliders plus mute, on the title's SETTINGS page and in the pause menu (SETTINGS), saved in localStorage.
// A slider moves with A/D or the arrows, or by clicking or dragging on its bar.
const SLIDER = { dx: 122, w: 76 }; // the bar inside a settings row (row x + dx, width w)
function menuItems() {
  const m = game.menu || (game.menu = { page: 'main', sel: 0 }), S = game.settings;
  const onoff = (b) => (b ? 'ON' : 'OFF');
  if (m.page === 'levels') {
    // Justin, Dec 3: every stage and the secret fight are open from the start
    const out = [{ id: 'floor', n: TRAINING_FLOOR, s: getFloor(TRAINING_FLOOR).name }, ...FLOORS.map((f, i) => ({ id: 'floor', n: i + 1, s: f.name }))];
    out.push({ id: 'back', s: 'BACK' });
    return out;
  }
  if (m.page === 'settings') return [
    { id: 'master', s: 'MASTER VOLUME', slider: true },
    { id: 'music', s: 'MUSIC', slider: true },
    { id: 'sfx', s: 'SOUND EFFECTS', slider: true },
    { id: 'mute', s: 'MUTE ALL       ' + onoff(S.mute) },
    { id: 'shake', s: 'SCREEN SHAKE   ' + onoff(S.shake) },
    ...(m.inPause ? [] : [{ id: 'fullscreen', s: 'FULLSCREEN     ' + onoff(!!document.fullscreenElement) }]),
    ...(m.inPause ? [] : [{ id: 'quality', s: 'QUALITY        ' + (ART === 1 ? 'LOW POWER' : 'HD') }]), // reloads the page, so title only
    { id: 'back', s: 'BACK' },
  ];
  if (m.page === 'controls') return [{ id: 'back', s: 'BACK' }];
  if (m.page === 'board') return [...BOARDS, { id: 'back', s: 'BACK' }];
  const cont = savedFloor() !== null;
  return [
    { id: 'continue', s: 'CONTINUE', off: !cont },
    { id: 'new', s: 'NEW GAME' },
    { id: 'levels', s: 'LEVEL SELECT' },
    { id: 'settings', s: 'SETTINGS' },
    { id: 'controls', s: 'CONTROLS' },
    { id: 'board', s: 'LEADERBOARD' }, // every stage's board (below)
    { id: 'name', s: scores.S.me ? 'NAME: ' + scores.S.me.name : 'SIGN UP' }, // the scoreboard name (scores.js)
  ];
}
// The LEADERBOARD page (Justin, Dec 5: "you should be able to expand and see more details ... speed per stage and
// speed in total", the Collector and the Ronin each their own board). The list on the left picks a board, with its
// record beside it; the right shows that board's top 10 and where you are. Stage 6 is the Ronin, who the game only
// ever names ???. Open it from the menu or by clicking the full-run panel on the title. The server already keeps a
// best time per player per stage (worker/index.js), so the page only reads: nothing is migrated or reset.
const BOARDS = [{ id: 'show', key: 'run', s: 'FULL RUN', t: 'FASTEST FULL RUN (STAGES 1-5)' },
  ...FLOORS.map((f, i) => { const n = i + 1, name = n === RONIN_FLOOR ? '???' : f.name; return { id: 'show', key: n, s: (n <= 4 ? n + ' ' : '') + name, t: n === RONIN_FLOOR ? '??? (THE RONIN)' : (n <= 4 ? 'STAGE ' + n + ': ' : '') + name }; })];
const BOARD_PANEL = { x: 196, y: 44, w: 264 };
function openBoards() { menuGo('board'); scores.refreshAll(); }
const OVERALL = { x: 240, y: 70, w: 180, rows: 10 }; // the full-run panel on the title; a click on it opens the page
function menuRects(items) {
  const m = game.menu, top = m.page === 'controls' ? 228 : m.page === 'settings' ? 76 : m.page === 'board' ? 54 : 92, w = m.page === 'settings' ? 240 : m.page === 'board' ? 152 : 150;
  const x = m.page === 'board' ? 26 : m.page === 'main' && !m.inPause ? 60 : Math.floor((W - w) / 2); // main page: the leaderboard sits to its right
  return items.map((it, i) => ({ ...it, x, y: top + i * 19, w, h: 15 }));
}
function menuGo(page) { game.menu.page = page; game.menu.sel = page === 'main' ? 0 : 0; if (page === 'main') { const it = menuItems(); game.menu.sel = it[0].off ? 1 : 0; } }
function ensureMenu() { if (!game.menu) { game.menu = { page: 'main', sel: 0 }; menuGo('main'); } }
function playFrom(fn) { audio.start(); applyMix(); freshRun(); game.state = 'play'; fn(); game.missQuietT = 0.4; game.menu = null; if (game.zone && game.zone.def.prompt) say(game.zone.def.prompt, 4); }
function updateMenu() {
  ensureMenu();
  const m = game.menu, items = menuItems(), rs = menuRects(items), n = items.length, mx = input.mouse.x, my = input.mouse.y;
  const hov = rs.findIndex((r) => mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h);
  if (game.menuMx !== mx || game.menuMy !== my) { if (hov >= 0) m.sel = hov; game.menuMx = mx; game.menuMy = my; }
  const step = (d) => { let k = m.sel; for (let i = 0; i < n; i++) { k = (k + d + n) % n; if (!items[k].off) break; } m.sel = k; };
  if (input.pressed.has('KeyW') || input.pressed.has('ArrowUp')) step(-1);
  if (input.pressed.has('KeyS') || input.pressed.has('ArrowDown')) step(1);
  m.sel = clamp(m.sel, 0, n - 1);
  const it = items[m.sel];
  const lr = (input.pressed.has('KeyD') || input.pressed.has('ArrowRight') ? 1 : 0) - (input.pressed.has('KeyA') || input.pressed.has('ArrowLeft') ? 1 : 0);
  if (it.slider && lr) { const S = game.settings; S[it.id] = clamp(Math.round(((S[it.id] ?? 1) + lr * 0.1) * 10) / 10, 0, 1); saveSettings(); audio.start(); applyMix(); if (audio.pickup) audio.pickup(); }
  // click or drag on a slider's bar sets it from the pointer
  if (input.mouse.down && hov >= 0 && items[hov].slider) {
    const r = rs[hov], v = clamp((mx - (r.x + SLIDER.dx)) / SLIDER.w, 0, 1), S = game.settings;
    if (mx >= r.x + SLIDER.dx - 6 && Math.abs((S[r.id] ?? 1) - v) > 0.004) { S[r.id] = Math.round(v * 20) / 20; saveSettings(); audio.start(); applyMix(); }
  }
  if (input.pressed.has('Escape') && m.page !== 'main') { if (m.inPause) { game.menu = null; return; } menuGo('main'); return; }
  if (m.page === 'main' && !m.inPause && input.mouse.clicked && hov < 0 && mx >= OVERALL.x && mx < OVERALL.x + OVERALL.w && my >= OVERALL.y && my < OVERALL.y + 30 + OVERALL.rows * 9 + 24) { openBoards(); return; }
  if (m.page === 'board' && it.key !== undefined) m.shown = it.key; // the board on the right follows the cursor
  const go = (input.mouse.clicked && hov >= 0) || input.pressed.has('Space') || input.pressed.has('Enter') || input.pressed.has('KeyZ') || input.interactPressed(); // not W/Up: those move the cursor
  if (!go || it.off) return;
  const S = game.settings;
  switch (it.id) {
    case 'continue': playFrom(() => startFloor(savedFloor() ?? 1)); break;
    case 'new': try { localStorage.removeItem('small-change-floor'); } catch (e) { /* storage off */ } playFrom(() => startFloor(TRAINING_FLOOR)); break; // Dec 5 (Justin): training first
    case 'levels': case 'settings': case 'controls': menuGo(it.id); break;
    case 'board': openBoards(); break;
    case 'show': break; // picking a board just shows it
    case 'name': scores.openEntry(); break;
    case 'floor': playFrom(() => startFloor(it.n)); break;
    case 'secret': playFrom(() => startSecret()); break;
    case 'back': if (m.inPause) { game.menu = null; return; } menuGo('main'); break;
    case 'shake': S[it.id] = !S[it.id]; saveSettings(); break;
    case 'mute': S.mute = !S.mute; saveSettings(); audio.start(); applyMix(); break;
    case 'quality': setQuality(ART === 1 ? 'high' : 'low', true); break;
    case 'fullscreen': try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) { /* not allowed here */ } break;
    case 'master': case 'music': case 'sfx': break; // set by keys or the pointer above
    default: break;
  }
}
function drawMenu() {
  ensureMenu();
  const m = game.menu, items = menuItems(), rs = menuRects(items);
  const head = { main: '', levels: 'LEVEL SELECT', settings: 'SETTINGS', controls: '', board: 'LEADERBOARD' }[m.page];
  if (m.page === 'controls') drawControls('CONTROLS', 50);
  else hud.rect(rs[0].x - 10, rs[0].y - (head ? 22 : 10), rs[0].w + 20, rs.length * 19 + (head ? 28 : 16), [8, 7, 12], 200);
  if (head) drawText(hud, head, m.page === 'board' ? rs[0].x + Math.floor((rs[0].w - textWidth(head)) / 2) : Math.floor((W - textWidth(head)) / 2), rs[0].y - 16, MAG);
  rs.forEach((r, i) => {
    const sel = m.sel === i;
    hud.rect(r.x, r.y, r.w, r.h, sel ? [40, 20, 46] : [16, 10, 20], 230);
    if (sel) { hud.rect(r.x, r.y, r.w, 1, MAG); hud.rect(r.x, r.y + r.h - 1, r.w, 1, MAG); }
    drawText(hud, r.s, r.x + 8, r.y + 4, r.off ? [70, 66, 80] : sel ? WHITE : [200, 195, 210]);
    if (r.key !== undefined) { const t = scores.record(r.key), s = t == null ? '--' : fmtClock(t); drawText(hud, s, r.x + r.w - 6 - textWidth(s), r.y + 4, sel ? [255, 205, 110] : DIM); }
    if (r.slider) { // a track, its fill and a knob, then the value in percent
      const v = clamp(game.settings[r.id] ?? 1, 0, 1), tx = r.x + SLIDER.dx, ty = r.y + 6, fw = Math.round(v * SLIDER.w), dim = game.settings.mute;
      hud.rect(tx, ty, SLIDER.w, 3, [46, 40, 56]);
      hud.rect(tx, ty, fw, 3, dim ? [110, 100, 120] : sel ? MAG : [190, 120, 200]);
      hud.rect(tx + fw - 1, ty - 3, 3, 9, sel ? WHITE : [220, 215, 230]);
      const pct = Math.round(v * 100) + '%'; drawText(hud, pct, r.x + r.w - 6 - textWidth(pct), r.y + 4, dim ? [110, 100, 120] : sel ? WHITE : [200, 195, 210]);
    }
  });
}
function endGame(offerRonin = false) {
  END_BTNS = offerRonin ? [END_MENU, END_RONIN] : [END_MENU];
  progress.endSeen = true; if (game.floor && game.floor.n === RONIN_FLOOR) progress.ronin = true; saveRun();
  if (game.floor && game.floor.n === RONIN_FLOOR) scores.finishRun(RONIN_FLOOR, { timeMs: game.floor.t * 1000 }); // ??? has no results card
  scores.refreshOverall();
  game.state = 'end'; game.endT = 0; game.endSel = 0; game.results = null; game.msgT = 0;
  if (!params.has('test')) try { localStorage.removeItem('small-change-floor'); } catch (e) { /* storage off */ }
  return;
  if (game.zone) game.zone.cleared = false; // nothing more to walk into
  say('KIT GOT AWAY. LOOT: $' + game.coins, 999);
  if (!params.has('test')) try { localStorage.removeItem('small-change-floor'); } catch (e) { /* storage off */ }
}
// Enter zone i of the current floor. load = load its room fresh (floor start, or a zone in another room).
function enterZone(i, load) {
  const z = game.floor.def.zones[i], rid = roomFor(z.room);
  if (load || game.roomId !== rid) {
    loadRoom(ROOMS[rid](), null, { id: rid, floor: true, at: z.entry });
    game.roomId = rid; game.titleCard = null;
  }
  game.zone = { idx: i, id: z.id, def: z, cleared: false, gateSaved: null, openT: 0 };
  game.clearPop = 0; // the last zone's CLEAR doesn't follow Kit into this one
  game.props = createProps(z.props || [], game.room);
  game.nav = buildNav(game.room, game.props); // enemy routes for this zone (nav.js)
  game.boss = z.room === 'boss' && !z.ronin ? createBoss(game.room) : null;
  game.ronin = z.ronin ? createRonin(game.room) : null;
  resetZone(load ? 'load' : 'enter');
  if (z.prompt && !game.hints['zone:' + z.id]) { game.hints['zone:' + z.id] = true; say(z.prompt, 3.5); }
}
// The deflect lesson (Justin, Dec 4 pm: "can u teach users to deflect bullets"). A zone with `lesson: { kind:
// 'deflect', from, wall }` and one enemy marked `lesson` (1-1: a gunman past the first thug). Once no other man is
// left between Kit and the wall, the gunman aims (his red line) and fires slow shots that can't kill: a hit only
// sparks. A mouse with its left button flashing over Kit says which key, lit hardest as the shot arrives. Kit can't
// walk past `wall` until one of those shots is slashed back; that ends the lesson for good (game.hints). The returned
// shot drops the gunman; if it misses, he stays a harmless target. tools/e2e-lesson.mjs plays it.
const LESSON = { GAP: 1.3, AIM: 0.55, SPEED: 130, START: 0.7 };
function makeLesson(z) {
  const L = z.lesson;
  if (!L) return null;
  return { ...L, e: game.enemies.find((q) => q.zone === z.id && q.lesson) || null, done: !!game.hints['lesson:' + L.kind], on: false, t: LESSON.START, shots: [], fired: 0, hits: 0, deflected: 0 };
}
function lessonGunman(e, p, dt, events) {
  const L = game.lesson;
  e.clock = (e.clock || 0) + dt; e.vx = 0; e.state = 'fight';
  e.facing = p.x < e.x ? -1 : 1;
  const blockers = game.enemies.some((q) => q !== e && !q.dead && q.zone === e.zone && q.x < L.wall + 8 && Math.abs(q.y - e.y) < 40);
  L.on = !blockers && p.x > L.from && Math.abs(p.y - e.y) < 48 && game.state === 'play' && !p.caught;
  if (!L.on) { e.act = 'move'; e.aim = null; e.pump = 0; L.t = Math.max(L.t, LESSON.START); return; }
  if (e.act === 'aim') {
    e.actT -= dt; e.pump = clamp(1 - e.actT / LESSON.AIM, 0, 1);
    const m = muzzle(e), ax = p.x - m.x, ay = p.y - 9 - m.y, n = Math.hypot(ax, ay) || 1;
    if (e.actT > ENEMY_LOCK) e.aimDir = { x: ax / n, y: ay / n };
    e.aim = { x: m.x + e.aimDir.x * Math.min(n, 140), y: m.y + e.aimDir.y * Math.min(n, 140) };
    if (e.actT <= 0) {
      const b = { x: m.x, y: m.y, vx: e.aimDir.x * LESSON.SPEED, vy: e.aimDir.y * LESSON.SPEED, owner: 'enemy', t: 0, kind: 'bullet', px: m.x, py: m.y, from: e, lesson: true };
      game.bullets.push(b); L.shots.push(b); L.fired++;
      e.flashT = 0.09; e.recoil = 0.16; e.act = 'move'; e.aim = null; e.pump = 0; L.t = LESSON.GAP;
      if (audio.gunshot) audio.gunshot({ x: m.x, y: m.y }); // no 'shoot' event: nobody else hears the lesson
    }
    return;
  }
  L.t -= dt;
  if (L.t <= 0 && !game.bullets.some((b) => b.lesson && b.owner === 'enemy')) { e.act = 'aim'; e.actT = LESSON.AIM; e.aimDir = { x: e.facing, y: 0 }; }
}
const ENEMY_LOCK = 0.08; // the gunman's freeze before firing (enemies.js ENEMY_KINDS.gunman.lock)
function updateLesson(p, events) {
  const L = game.lesson;
  if (!L) return;
  L.shots = L.shots.filter((b) => game.bullets.includes(b) || b.deflected);
  if (!L.done && L.shots.some((b) => b.deflected)) {
    L.done = true; L.deflected++; game.hints['lesson:' + L.kind] = true;
    game.flash = Math.max(game.flash, 0.25); game.flashCol = [0.6, 0.9, 1];
  }
  if (!L.done && L.e && L.e.dead) L.done = true; // he went down some other way: never leave the street shut
  if (!L.done && p.x > L.wall) { p.x = L.wall; if (p.vx > 0) p.vx = 0; } // the street ends here until a shot goes back
}
// Over Kit while the lesson runs: the mouse, its left button flashing, brightest as the shot closes in.
function drawLesson(cam) {
  const L = game.lesson, p = game.player;
  if (!L || L.done || !L.on || game.state !== 'play') return;
  const b = L.shots.find((q) => q.owner === 'enemy'), d = b ? Math.abs(b.x - p.x) : 999;
  const near = d < 46, lit = near ? Math.floor(game.time * 16) % 2 === 0 : Math.floor(game.time * 3) % 2 === 0;
  const x = Math.round(p.x - cam.x) - 8, y = Math.round(p.y - cam.y) - 58;
  drawMouse(x, y, lit, near && lit);
  if (b) { const bx = Math.round(b.x - cam.x), by = Math.round(b.y - cam.y); for (let k = -4; k <= 4; k++) { hud.px(bx + k, by - 6, [255, 225, 120], 200); } } // a bar over the shot to slash
}
// Movement lesson (Justin, Dec 4 evening: "how come in the beginning there's no S to roll to teach the user? Or S and
// move forward"). In 1-1, keycaps over Kit name the next basic move until he has done it once: A/D MOVE, SPACE JUMP,
// S + A/D ROLL. Anywhere on floor 1, standing still on a thin platform: S DROP. Each step retires for the run once used
// (game.used). game.moveLesson.step is the live step; tools/e2e-lesson.mjs plays it.
const MOVE_STEPS = [
  { id: 'move', keys: ['A', 'D'], join: '/', text: 'MOVE' },
  { id: 'jump', keys: ['SPACE'], text: 'JUMP' },
  { id: 'roll', keys: ['S', 'A/D'], join: '+', text: 'ROLL' },
];
const DROP_STEP = { id: 'drop', keys: ['S'], text: 'DROP THROUGH' };
function updateMoveLesson(p, events, room) {
  const z = game.floor && game.zone ? game.zone.def : null, U = game.used;
  if (!z || (game.floor.n !== 1 && game.floor.n !== TRAINING_FLOOR)) { game.moveLesson = null; return; }
  const M = game.moveLesson || (game.moveLesson = { x0: p.x, step: null, still: 0 });
  for (const ev of events) if (ev.type === 'jump') U.jump = (U.jump || 0) + 1;
  if (Math.abs(p.x - M.x0) > 24) U.move = U.move || 1;
  if (p.dropThrough > 0) U.drop = U.drop || 1;
  M.still = p.grounded && Math.abs(p.vx) < 1 && onOneWayOnly(room, p) ? M.still + 1 : 0;
  const next = z.id === '1-1' || z.id === '0-1' ? MOVE_STEPS.find((s) => !(U[s.id] > 0)) : null;
  M.step = next ? next.id : (!(U.drop > 0) && M.still > 18 ? 'drop' : null);
}
function drawMoveLesson(cam) {
  const M = game.moveLesson, p = game.player, L = game.lesson;
  if (!M || !M.step || game.state !== 'play' || p.caught || (L && L.on && !L.done)) return; // the deflect mouse has the spot
  const st = M.step === 'drop' ? DROP_STEP : MOVE_STEPS.find((s) => s.id === M.step);
  const parts = [];
  st.keys.forEach((k, i) => { if (i) parts.push({ t: st.join }); parts.push({ k }); });
  parts.push({ t: st.text });
  const widths = parts.map((pt) => (pt.k ? textWidth(pt.k) + 4 : textWidth(pt.t)) + 3);
  const total = widths.reduce((a, b) => a + b, 0) - 3;
  let x = clamp(Math.round(p.x - cam.x - total / 2), 4, W - 4 - total);
  const y = Math.round(p.y - cam.y) - 46 + Math.round(Math.sin(game.time * 4));
  hud.rect(x - 3, y - 2, total + 6, 13, [10, 8, 14], 170);
  parts.forEach((pt, i) => { if (pt.k) keycap(pt.k, x, y); else drawText(hud, pt.t, x, y + 2, WHITE); x += widths[i]; });
}
// mode: 'load' (fresh room: Kit at entry), 'enter' (same room handover: Kit keeps moving), 'restart' (after a death).
function resetZone(mode) {
  const zs = game.zone, z = zs.def, room = game.room, p = game.player;
  // this zone's enemies (and anything the boss spawned) are re-created from the defs; earlier zones' bodies stay
  game.enemies = game.enemies.filter((e) => e.zone !== z.id);
  // wave > 1 enemies wait until the earlier wave is down (the alarm set piece); they burst in then
  zs.pending = (z.enemies || []).filter((d) => (d.wave || 1) > 1);
  for (const d of z.enemies || []) { if ((d.wave || 1) > 1) continue; const e = createEnemy({ ...d }); e.zone = z.id; e.leash = leashOf(z, d); game.enemies.push(e); }
  game.items = (z.items || []).map((it) => ({ ...it }));
  game.bullets = [];
  game.lesson = makeLesson(z);
  game.moveLesson = null; // the movement lesson measures from Kit's spawn
  // Justin, Dec 4: a death resets the section so it looks like nobody has died yet. Every stain, droplet, body, Kit's
  // own pieces and loose particles go.
  if (mode === 'restart') clearGore(); else bloodKeep(blood); // Justin, Dec 4 (later): no gore survives any reset, earlier zones' included
  if (mode === 'restart') { if (game.deathMark) game.deathMark.t = Math.min(game.deathMark.t, 0.9); resetProps(game.props); if (game.boss) game.boss = createBoss(game.room); if (game.ronin) game.ronin = createRonin(game.room, game.ronin); /* Justin, Dec 3: a death restarts the whole fight (the ??? finale restarts at the finale) */ game.floor.score = game.floor.zoneScore0; }
  else game.floor.zoneScore0 = game.floor.score;
  game.combo = { n: 0, t: 0, pop: 0, tag: '' }; game.finisherT = 0;
  if (mode !== 'enter') {
    const keep = p.abilities;
    Object.assign(p, createPlayer(z.entry.x, z.entry.y));
    p.abilities = keep;
  }
  p.held = null; p.graceT = 1.0; // safe entry (rec 4): nobody notices Kit for 1 s, and nothing can kill him
  game.readyT = READY_T; game.readyKeys = READY_T > 0 ? new Set(input.held) : null; p.graceT = Math.max(p.graceT, READY_T); // see READY_T
  p.idleGrace = mode === 'enter' ? 0 : 2.0; // on a spawn or restart an idle Kit stays safe up to 2 s; any input ends it (sharper enemy sight, Dec 3)
  const sl = game.slow;
  if (mode !== 'enter' || z.refill) sl.meter = z.meter ?? 1; // training bays (z.refill) start full; walking into the next zone keeps what's left (Justin, Dec 3: no free refills)
  sl.on = false; sl.lock = false; sl.k = 1; sl.idle = 0;
  game.staggerT = 0; game.hitstop = 0;
  // gate: closed (SOLID tiles) while any counted enemy lives
  if (zs.gateSaved) openGate(room, zs.gateSaved);
  zs.gateSaved = null; zs.cleared = false; zs.openT = 0;
  if (z.gate && counted(game.enemies, z.id).length) zs.gateSaved = closeGate(room, z.gate);
  checkClear(true);
  if (mode !== 'enter') { snapCamera(); game.spawnPulse = 1.4; } // brackets close in on Kit: this is you, go
  recStart(); // only the try that clears the zone makes the replay
}
// Every counted enemy down (and the boss, if any) -> the gate opens with a teal flash and a CLEAR pop.
function checkClear(silent) {
  const zs = game.zone;
  if (!zs || zs.cleared) return;
  if ((!zs.def.free && aliveCount(game.enemies, zs.id) > 0) || (game.boss && !game.boss.dead) || (game.ronin && !game.ronin.gone)) return;
  if (zs.pending && zs.pending.length) { // next wave: alarm flash, they come in already hunting
    for (const d of zs.pending) { const e = createEnemy({ ...d }); e.zone = zs.id; e.state = 'notice'; e.timer = 0.25; e.hunt = true; game.enemies.push(e); }
    zs.pending = []; game.flash = Math.max(game.flash, 0.35); game.flashCol = [1, 0.15, 0.2];  shakeBy(SHAKE.death);
    return;
  }
  zs.cleared = true; game.msgT = 0; // blood is kept only when Kit leaves the zone: a death after CLEAR still wipes it (Dec 4) // a fight hint must not linger over CLEAR
  if (zs.gateSaved) { openGate(game.room, zs.gateSaved); zs.gateSaved = null; zs.openT = 0.4; }
  if (silent) return;
  game.flash = Math.max(game.flash, 0.3); game.flashCol = TEAL.map((v) => v / 255);
  game.clearPop = 1.2; if (audio.clear) audio.clear();
  game.finisherT = 0.75; hitPause(HITSTOP_CLEAR); // the last kill of a zone: a longer freeze, then slow motion
}
// Justin, Dec 3: every cleared scene plays its replay (any key skips). Off in ?test runs unless &replays is set.
// Justin, Dec 3 (later): no per-scene replays; the whole stage plays back once it is cleared (stageReplay below).
// Justin, Dec 4 (Katana Zero again): each section's replay plays the moment its exit is reached, before the next
// section loads. The results screen still offers the whole stage on R; it no longer auto-plays at the end.
const SCENE_REPLAYS = !params.has('test') || params.has('replays');
function nextZone() {
  const f = game.floor.def, i = game.zone.idx + 1, rec = game.rec;
  if (rec && rec.frames.length) game.floor.replays.push(rec);
  game.rec = null;
  if (SCENE_REPLAYS && rec && rec.frames.length > 20) { game.sceneReplay = { rec, i }; return; } // starts next step
  advanceZone(i);
}
// Stage cleared: the stage's clearing runs play back to back, then the next stage (or the ending).
const STAGE_REPLAYS = !params.has('test') || params.has('replays');
function goOnFrom(n) { markBeaten(n); if (n >= RONIN_FLOOR - 1) endGame(n === RONIN_FLOOR - 1); else { startFloor(n + 1); game.state = 'play'; } } // the Collector (floor 5) ends the game; the ??? is a choice on the card
function advanceZone(i) {
  const f = game.floor.def;
  if (i >= f.zones.length && game.floor.n === TRAINING_FLOOR) { startFloor(1); game.state = 'play'; return; } // training goes straight on to stage 1: no card, no time
  if (i >= f.zones.length) {
    game.state = 'results';
    const fl = game.floor, kills = game.kills - fl.kills0;
    game.results = { name: f.name, n: fl.n, time: fl.t, deaths: fl.deaths, kills, score: fl.score, combo: fl.bestCombo, rank: floorRank(fl, kills) };
    scores.finishRun(fl.n, { timeMs: fl.t * 1000 });
    game.slow.on = false; game.slow.vis = 0; game.titleCard = null; game.msgT = 0; game.clearPop = 0;
    if (STAGE_REPLAYS && !SCENE_REPLAYS && hasReplay()) { const n = fl.n; startReplay(null, () => goOnFrom(n)); if (audio.tvOn) audio.tvOn(); }
    return;
  }
  if (roomFor(f.zones[i].room) === game.roomId) enterZone(i, false);
  else { game.state = 'door'; game.doorT = 0.35; game.door = { zone: i }; }
}
// ---------- floor replay (study rec 28) ----------
// Every step of the zone try that clears it is recorded. On the results card R plays the floor back as CCTV footage,
// and every kill, deflect and boss hit freezes on a stylised impact frame: inverted, the screen cut along the slash,
// speed lines bursting from the hit. Nothing in a replay can change the game: it plays snapshots, and its blood is a
// throwaway layer.
const REC_MAX = 60 * 150, REPLAY_SPEED = 1.5, SCENE_REPLAY_SPEED = 2;
// Justin, Dec 3: the replay was too easy to skip by accident and the cut to the next stage felt janky. Now it opens like
// a CRT switching on (a line that opens into the picture, a flashing REPLAY stamp), ignores input for the first beat,
// loops until a click, then the set switches off (picture squeezes to a line, then a dot) and the next stage opens up.
const REPLAY_SPEEDS = [-2, -1, 1, 2, 4]; // J / L step through these (negative = rewind)
const REPLAY_ON = 0.45, REPLAY_LOCK = 1.0, REPLAY_OFF = 0.55, STAGE_REVEAL = 0.4;
function snap(o, d) {
  if (o === null || typeof o !== 'object' || d <= 0 || o instanceof Set || o instanceof Map) return o;
  if (Array.isArray(o)) return o.map((v) => snap(v, d - 1));
  const r = {};
  for (const k in o) { const v = o[k]; if (typeof v !== 'function') r[k] = snap(v, d - 1); }
  return r;
}
function recStart() {
  if (!game.floor || !game.zone) { game.rec = null; return; }
  const zid = game.zone.id;
  game.rec = { zone: zid, room: game.room, props: game.props, guides: game.guides, lanterns: game.lanterns,
    still: game.enemies.filter((e) => e.zone !== zid), frames: [], ev: [], sfx: [] };
}
// Justin, Dec 4: the replay plays every sound effect of the try in sync, except the Sandevistan's. audio.js reports each
// one-shot here (slowIn / slowOut never are); the frame it fired on keeps it, and replayApply plays it again.
const REPLAY_MUTE = new Set(['emptyMeter', 'tvOn', 'tvOff']); // the meter running dry is the Sandevistan's; the TV is the replay's own
audio.onSfx = (name, args) => { const r = game.rec; if (r && game.state === 'play' && !REPLAY_MUTE.has(name) && r.sfx.length < 24) r.sfx.push([name, args]); };
function recEvent(k, x, y, dx, dy) { if (game.rec) game.rec.ev.push({ k, x, y, dx: dx || 0, dy: dy || 0 }); }
function recFrame() {
  const r = game.rec;
  if (!r || !game.zone || r.zone !== game.zone.id) return;
  const zid = r.zone;
  // the tape never shows afterimages (replayApply drops them), so it doesn't copy up to 260 of them a frame
  const P = game.player, gh = P.ghosts; P.ghosts = []; const ps = snap(P, 3); P.ghosts = gh;
  r.frames.push({ p: ps, en: game.enemies.filter((e) => e.zone === zid).map((e) => snap(e, 2)),
    b: game.bullets.map((b) => snap(b, 1)), cam: { x: game.cam.x, y: game.cam.y }, boss: game.boss ? snap(game.boss, 2) : null,
    wt: game.wtime, sv: game.slow.vis, ev: r.ev.length ? r.ev : null, sx: r.sfx.length ? r.sfx : null });
  r.ev = []; r.sfx = [];
  if (r.frames.length > REC_MAX) r.frames.shift();
}
function hasReplay() { return !!(game.floor && game.floor.replays && game.floor.replays.some((s) => s.frames.length)); }
function replayRoom(room, guides, lanterns) {
  if (game.room !== room) { game.room = room; bloodRoom(blood, room.id || room.name); renderer.setRoom(room); }
  game.guides = guides; game.lanterns = lanterns;
}
function startReplay(segs, after) {
  if (!segs && !hasReplay()) return;
  game.replay = { segs: segs || game.floor.replays.filter((s) => s.frames.length), si: 0, fi: 0, acc: 0, hold: 0, holdMax: 0, cuts: 0, t: 0, impact: null,
    after: after || null, sp: REPLAY_SPEEDS.indexOf(1), loops: 0,
    stash: { room: game.room, player: game.player, enemies: game.enemies, bullets: game.bullets, cam: { ...game.cam }, boss: game.boss, props: game.props,
      guides: game.guides, lanterns: game.lanterns, wtime: game.wtime, items: game.items, zone: game.zone } };
  game.state = 'replay'; game.items = []; game.prompts = []; game.popups = []; game.particles = []; game.rings = []; game.zone = null;
  bloodGhost(blood, true);
  replayApply();
}
// One frame forward or back through the segments; false if it hit the very start (rewind stops there)
function replayStep(R, fwd) {
  if (fwd) {
    if (++R.fi >= R.segs[R.si].frames.length) {
      R.fi = 0;
      if (++R.si >= R.segs.length) { R.si = 0; R.loops++; } // loops until a click
      bloodGhost(blood, true); // the next zone's footage starts clean
    }
    return true;
  }
  if (--R.fi < 0) {
    if (R.si > 0 || R.loops > 0) { if (R.si === 0) { R.si = R.segs.length; R.loops--; } R.si--; R.fi = R.segs[R.si].frames.length - 1; bloodGhost(blood, true); }
    else { R.fi = 0; R.sp = REPLAY_SPEEDS.indexOf(1); R.acc = 0; return false; } // back at the start: play on at 1x
  }
  return true;
}
function replaySlowAt(R) { const f = R.segs[R.si].frames[R.fi]; return !!(f && f.p && f.p.slowmo); }
// a cut-out frame's kills still leave their blood (quietly), so the bodies are simply there after the jump
function replayQuietEvents(R) { const f = R.segs[R.si].frames[R.fi]; if (f && f.ev) for (const ev of f.ev) if (ev.k === 'kill') bloodSpray(blood, ev.x, ev.y, ev.dx || 1, ev.dy, 90); }
function replayApply(fwd = true) {
  const R = game.replay, seg = R.segs[R.si], f = seg.frames[R.fi];
  replayRoom(seg.room, seg.guides, seg.lanterns);
  game.props = seg.props;
  game.player = f.p; game.enemies = seg.still.concat(f.en); game.bullets = f.b; game.boss = f.boss;
  game.cam.x = f.cam.x; game.cam.y = f.cam.y; game.wtime = f.wt; game.slow.vis = 0; // the tape never shows the slow
  if (f.p) { f.p.ghosts = []; f.p.slowmo = false; }
  if (f.ev && fwd) for (const ev of f.ev) replayImpact(ev, !!seg.frames.find((q) => q.sx)); // rewinding doesn't spray the blood again
  if (f.sx && fwd) replaySfx(R, f.sx); // forward only: a rewind plays silent
}
function replaySfx(R, list) {
  const hook = audio.onSfx; audio.onSfx = null; // re-fired sounds are never recorded again
  for (const [name, args] of list) { if (typeof audio[name] === 'function') { try { audio[name](...(args || [])); } catch (e) { /* a sound never breaks the replay */ } } (R.heard || (R.heard = [])).push(name); }
  audio.onSfx = hook;
}
function replayImpact(ev, recorded) {
  const R = game.replay, kill = ev.k === 'kill';
  if (kill || ev.k === 'boss') R.cuts++;
  // Justin, Dec 3: no impact frames in the replay (no freeze, no inverted cut frame); the hit plays straight through
  R.hold = R.holdMax = 0; R.impact = null;
  game.rings.push({ x: ev.x, y: ev.y, t: 0.22 });
  if (kill) bloodSpray(blood, ev.x, ev.y, ev.dx || 1, ev.dy, 90);
  sparks(ev.x, ev.y, 14, kill ? [170, 230, 255] : [255, 236, 170]);
  if (recorded) return; // the try's own sounds play from the tape (replaySfx); older tapes without them get a stand-in
  if (kill && audio.kill) audio.kill(); else if (audio.deflect) audio.deflect();
}
function endReplay() {
  const s = game.replay.stash, after = game.replay.after;
  game.replay = null;
  replayRoom(s.room, s.guides, s.lanterns);
  bloodGhost(blood, false);
  Object.assign(game, { player: s.player, enemies: s.enemies, bullets: s.bullets, boss: s.boss, props: s.props, wtime: s.wtime, items: s.items, zone: s.zone });
  game.cam.x = s.cam.x; game.cam.y = s.cam.y;
  game.slow.vis = 0; game.hitFlash = 0; game.hitRay = null; game.rings = []; game.particles = []; game.shake = 0;
  game.state = 'results';
  if (after) { game.state = 'play'; game.fade = 0; after(); }
}
function updateReplay(dt) {
  const R = game.replay;
  R.t += dt;
  if (R.offT != null) { // switching off: the footage freezes while the picture collapses
    R.offT += dt;
    if (R.offT >= REPLAY_OFF) { endReplay(); game.revealT = STAGE_REVEAL; if (audio.tvOn) audio.tvOn(); }
    return;
  }
  // J: slower, then rewind. L: faster (1x, 2x, 4x)
  if (input.pressed.has('KeyJ')) { R.sp = Math.max(0, R.sp - 1); R.spT = 0.8; }
  if (input.pressed.has('KeyL')) { R.sp = Math.min(REPLAY_SPEEDS.length - 1, R.sp + 1); R.spT = 0.8; }
  if (R.spT > 0) R.spT -= dt;
  const NOSKIP = ['Escape', 'KeyH', 'Backquote', 'KeyJ', 'KeyL'];
  if (R.t >= REPLAY_LOCK && (input.mouse.clicked || [...input.pressed].some((c) => !NOSKIP.includes(c)))) { R.offT = 0; if (audio.tvOff) audio.tvOff(); return; }
  if (R.t < REPLAY_ON * 0.6) return; // the picture is still warming up
  if (R.hold <= 0) {
    const v = REPLAY_SPEEDS[R.sp], fwd = v > 0;
    R.acc += dt * 60 * Math.abs(v);
    while (R.acc >= 1 && R.hold <= 0) {
      R.acc -= 1;
      if (!replayStep(R, fwd)) break;
      // Justin, Dec 3: the camera can't see the Sandevistan. Frames Kit spent in slow time are cut out of the footage, so
      // he jumps from where he was to where he came out of it (with a burst of static), and the aftermath is just there.
      let cut = 0;
      while (replaySlowAt(R) && cut < 20000) { if (fwd) replayQuietEvents(R); if (!replayStep(R, fwd)) break; cut++; }
      if (cut) { R.cutT = 0.16; R.cutN = (R.cutN || 0) + 1; if (audio.glitch) audio.glitch(); } // Justin, Dec 4: the skip glitches, on screen and in the speakers
      replayApply(fwd);
    }
    if (R.hold > 0) R.acc = 0;
  }
  updateBlood(blood, game.room, R.hold > 0 ? 0 : dt, null);
  updateParticles(R.hold > 0 ? 0 : dt);
  if (R.hold > 0) { // the impact frame: 1 bleached frame, then a held, inverted, cut frame, then it lets go
    R.hold -= dt;
    const el = R.holdMax - R.hold, im = R.impact;
    game.shake = 0; // the skip glitch is a tear, not a shake (Dec 4)
  }
}
function drawReplay() {
  const R = game.replay, cam = { x: Math.round(game.cam.x), y: Math.round(game.cam.y) };
  if (R.hold > 0 && R.impact) drawImpactFrame(R, cam);
  if (R.cutT > 0) { // a jump cut where the Sandevistan was: a burst of static and a tear
    R.cutT -= 1 / 60;
    const n = Math.round(260 * R.cutT / 0.16), sd = (R.cutN || 1) * 7919 + Math.floor(game.time * 60) * 131;
    for (let i = 0; i < n; i++) { const h = (sd + i * 2654435761) >>> 0, x = h % W, y = (h >>> 9) % H, w = 2 + ((h >>> 3) % 14); hud.rect(x, y, w, 1, (h & 1) ? [235, 240, 235] : [20, 24, 22], 170); }
    const ty = (sd >>> 2) % H; hud.rect(0, ty, W, 3, [255, 255, 255], 90); hud.rect(0, ty + 3, W, 1, [255, 60, 200], 70);
    drawKitGlitch(R, cam, sd);
  }
  // CRT: heavy scanlines, a rolling bright band, dark rounded corners, a faint colour fringe line
  for (let y = 0; y < H; y += 2) hud.rect(0, y, W, 1, [0, 0, 0], 70);
  const roll = Math.floor((R.t * 55) % (H + 40)) - 20;
  for (let j = 0; j < 14; j++) hud.rect(0, roll + j, W, 1, [200, 255, 220], Math.round(14 * Math.sin(j / 13 * Math.PI)));
  for (let k = 0; k < 18; k++) { const a = Math.round(200 * (1 - k / 18) ** 2), w = 18 - k; hud.rect(0, k, w, 1, [0, 0, 0], a); hud.rect(W - w, k, w, 1, [0, 0, 0], a); hud.rect(0, H - 1 - k, w, 1, [0, 0, 0], a); hud.rect(W - w, H - 1 - k, w, 1, [0, 0, 0], a); }
  for (let k = 0; k < 10; k++) { const a = Math.round(90 * (1 - k / 10)); hud.rect(0, 0, k + 1, H, [0, 0, 0], Math.round(a / 4)); hud.rect(W - k - 1, 0, k + 1, H, [0, 0, 0], Math.round(a / 4)); }
  if (((R.t * 7) | 0) % 9 === 0) hud.rect(0, (R.t * 997 % H) | 0, W, 1, [255, 80, 200], 40); // a tracking glitch
  hud.rect(0, 0, W, 6, [0, 0, 0], 255); hud.rect(0, H - 6, W, 6, [0, 0, 0], 255);
  if (Math.sin(game.time * 6) > -0.2) hud.rect(10, 12, 5, 5, [235, 40, 50]);
  drawText(hud, 'REPLAY', 19, 11, WHITE);
  const zid = R.segs[R.si].zone;
  drawText(hud, zid, W - textWidth(zid) - 10, 11, DIM);
  drawText(hud, fmtTime(R.t), 10, H - 18, DIM);
  { const v = REPLAY_SPEEDS[R.sp], sp = (v < 0 ? '<< ' : '') + Math.abs(v) + 'X' + (v > 1 ? ' >>' : ''), hot = R.spT > 0;
    const t = 'J ' + sp + ' L'; drawText(hud, t, W - textWidth(t) - 10, H - 18, hot ? WHITE : DIM); }
  if (game.floor && game.floor.def) { const nm = game.floor.def.name + (R.segs.length > 1 ? '  ' + (R.si + 1) + '/' + R.segs.length : ''); drawText(hud, nm, Math.floor((W - textWidth(nm)) / 2), 11, DIM); }
  // the stamp: a big flashing REPLAY for the first beat
  if (R.t < 1.6 && Math.floor(R.t * 5) % 2 === 0) { const s = 'REPLAY'; hud.rect(Math.floor((W - textWidth(s) * 3) / 2) - 8, 104, textWidth(s) * 3 + 16, 31, [0, 0, 0], 150); bigText(hud, s, Math.floor((W - textWidth(s) * 3) / 2), 110, 3, [255, 70, 80]); }
  if (R.t >= REPLAY_LOCK && R.offT == null) { const sk = 'CLICK TO CONTINUE', k = 0.6 + 0.4 * Math.sin(game.time * 4); drawText(hud, sk, Math.floor((W - textWidth(sk)) / 2), H - 18, WHITE.map((v) => Math.round(v * k))); }
  // switching on: black, then a white line that opens into the picture
  if (R.t < REPLAY_ON) {
    const k = R.t / REPLAY_ON, line = k < 0.35, half = line ? 1 : Math.round((H / 2) * Math.min(1, ((k - 0.35) / 0.65) ** 0.7)), w = line ? Math.round(W * Math.min(1, k / 0.3)) : W;
    hud.rect(0, 0, W, H / 2 - half, [0, 0, 0], 255); hud.rect(0, H / 2 + half, W, H / 2 - half, [0, 0, 0], 255);
    if (line) { hud.rect(0, H / 2 - 1, W, 2, [0, 0, 0], 255); hud.rect((W - w) >> 1, H / 2 - 1, w, 2, [235, 255, 245], 255); }
    else hud.rect(0, H / 2 - half, W, half * 2, [220, 255, 235], Math.round(150 * (1 - (k - 0.35) / 0.65)));
  }
  if (R.offT != null) drawTvOff(R.offT / REPLAY_OFF);
}
// Justin, Dec 4: where the tape skips over a Sandevistan stretch, Kit's spot tears: his rows slide sideways in a
// red/cyan split, blocks of static chew at his outline, and a bright scan bar crosses him. Fades with the cut.
function drawKitGlitch(R, cam, sd) {
  const p = game.player; if (!p) return;
  const k = Math.max(0, R.cutT / 0.16), cx = Math.round(p.x - cam.x), top = Math.round(p.y - cam.y) - 34, bot = Math.round(p.y - cam.y) + 6;
  for (let y = top; y < bot; y += 2) {
    const h = (sd ^ (y * 2246822519)) >>> 0, off = ((h % 13) - 6) * k, w = 10 + (h >>> 5) % 18, a = Math.round((90 + (h >>> 11) % 120) * k);
    hud.rect(cx - (w >> 1) + Math.round(off) - 2, y, w, 1, [255, 50, 90], a); // red ghost, pulled one way
    hud.rect(cx - (w >> 1) - Math.round(off) + 2, y + 1, w, 1, [60, 240, 255], a); // cyan ghost, the other
  }
  for (let i = 0; i < 18 * k; i++) { const h = (sd + i * 40503) >>> 0, x = cx - 14 + h % 28, y = top + (h >>> 7) % (bot - top), s = 1 + (h >>> 3) % 3; hud.rect(x, y, s, s, (h & 4) ? [240, 245, 240] : [10, 12, 14], Math.round(220 * k)); }
  const by = top + ((sd >>> 4) % (bot - top)); hud.rect(cx - 22, by, 44, 2, [255, 255, 255], Math.round(160 * k));
}
// Dec 4: the death rewind looks like a tape winding back, not like the green CRT replay: a cold blue-white wash,
// tracking bars rolling UP the screen, chroma tear, and a big rewind mark (two left triangles) in the corner.
function drawRewind(k) {
  hud.rect(0, 0, W, H, [20, 30, 60], Math.round(70 * k));
  const roll = Math.floor((1 - k) * 900) % (H + 30);
  for (let b = 0; b < 3; b++) { const y = H - ((roll + b * 97) % (H + 30)); for (let j = 0; j < 4; j++) hud.rect(0, y + j, W, 1, [235, 240, 255], Math.round((90 - j * 20) * k)); hud.rect(0, y + 4, W, 1, [255, 60, 120], Math.round(60 * k)); }
  for (let i = 0; i < 40 * k; i++) { const h = (Math.floor(game.time * 60) * 2654435761 + i * 40503) >>> 0; hud.rect(h % W, (h >>> 9) % H, 2 + (h >>> 3) % 10, 1, [230, 235, 255], Math.round(120 * k)); }
  const a = Math.round(230 * Math.min(1, k * 1.5)), x0 = 14, y0 = 14;
  for (const ox of [0, 13]) for (let j = 0; j < 15; j++) { const w = Math.round(12 * (1 - Math.abs(j - 7) / 7.5)); hud.rect(x0 + ox + 12 - w, y0 + j, w, 1, [240, 245, 255], a); }
}
// The set switching off: the picture squeezes to a bright line, the line to a dot, the dot fades
function drawTvOff(k) {
  if (k < 0.45) {
    const q = k / 0.45, half = Math.max(1, Math.round((H / 2) * (1 - q) ** 2));
    hud.rect(0, 0, W, H / 2 - half, [0, 0, 0], 255); hud.rect(0, H / 2 + half, W, H / 2 - half, [0, 0, 0], 255);
    hud.rect(0, H / 2 - half, W, half * 2, [230, 255, 240], Math.round(200 * q));
    return;
  }
  hud.rect(0, 0, W, H, [0, 0, 0], 255);
  if (k < 0.75) { const q = (k - 0.45) / 0.3, w = Math.max(2, Math.round(W * (1 - q) ** 2)); hud.rect((W - w) >> 1, H / 2 - 1, w, 2, [240, 255, 245], 255); return; }
  const q = (k - 0.75) / 0.25, a = Math.round(255 * (1 - q));
  hud.rect(W / 2 - 1, H / 2 - 1, 2, 2, [255, 255, 255], a); hud.rect(W / 2 - 2, H / 2 - 2, 4, 4, [180, 255, 210], Math.round(a * 0.35));
}
// After the set switches off, the next stage opens up from a line (a CRT switching on)
function drawStageReveal() {
  const k = 1 - game.revealT / STAGE_REVEAL, half = Math.round((H / 2) * Math.min(1, k * k * 1.2));
  hud.rect(0, 0, W, H / 2 - half, [0, 0, 0], 255); hud.rect(0, H / 2 + half, W, H / 2 - half, [0, 0, 0], 255);
  if (k < 0.5) hud.rect(0, H / 2 - half, W, half * 2, [230, 255, 240], Math.round(160 * (1 - k * 2)));
}
// The held impact frame: the world drops to black, Kit and whoever he hit stay lit, a white cut runs across the whole
// screen along the slash, speed lines burst out of the hit, the blood hangs in the air in red. Fades out at the end.
function drawImpactFrame(R, cam) {
  const im = R.impact, el = R.holdMax - R.hold;
  if (el < 0.05) return; // the bleached frame first
  const k = clamp(R.hold / 0.12, 0, 1), cx = im.x - cam.x, cy = im.y - cam.y;
  hud.rect(0, 0, W, H, [6, 4, 10], Math.round(228 * k));
  const a0 = Math.atan2(im.dy, im.dx);
  for (let i = 0; i < 40; i++) { // speed lines
    const h = ((i * 73 + im.seed * 31) % 100) / 100, ang = a0 + (i / 40) * 6.283 + h * 0.1;
    const r0 = 22 + h * 26, r1 = r0 + 50 + h * 170, ca = Math.cos(ang), sa = Math.sin(ang);
    for (let t = r0; t < r1; t++) {
      const x = Math.round(cx + ca * t), y = Math.round(cy + sa * t);
      if (x < 0 || y < 0 || x >= W || y >= H) break;
      hud.px(x, y, [235, 240, 255], Math.round(150 * k * (1 - (t - r0) / (r1 - r0))));
    }
  }
  if (im.k !== 'deflect') { // the cut: across the whole screen, a hot white core with cold edges
    const ux = Math.cos(a0), uy = Math.sin(a0), nx = -uy, ny = ux, L = W + H;
    for (let t = -L; t < L; t += 0.5) {
      const x = cx + ux * t, y = cy + uy * t;
      if (x < -2 || y < -2 || x > W + 2 || y > H + 2) continue;
      for (let o = -2; o <= 2; o++) hud.px(Math.round(x + nx * o), Math.round(y + ny * o), Math.abs(o) < 2 ? [255, 255, 255] : [120, 200, 255], Math.round(255 * k));
    }
  }
  // the two of them, lit
  const p = game.player;
  for (const e of game.enemies) if (Math.hypot(e.x - im.x, e.y - 16 - im.y) < 48) drawEnemy(hud, e, e.x - cam.x, e.y - cam.y, game.wtime);
  if (game.boss && im.k === 'boss') drawBoss(game.boss, hud, cam, game.wtime);
  drawPlayer(hud, p, p.x - cam.x, p.y - cam.y, game.time);
  for (const d of blood.drops) { // blood hanging in the air
    const x = Math.round(d.x - cam.x), y = Math.round(d.y - cam.y);
    hud.px(x, y, d.c, Math.round(255 * k)); if (d.big) hud.px(x + 1, y, d.c, Math.round(255 * k));
  }
  if (im.k !== 'deflect') {
    const s = 'CUT ' + String(im.n).padStart(2, '0');
    bigText(hud, s, Math.round(clamp(cx - textWidth(s), 8, W - textWidth(s) * 2 - 8)), Math.round(clamp(cy - 52, 16, H - 40)), 2, [255, 255, 255].map((v) => Math.round(v * k)));
  }
}
// What killed Kit, shown for 1.8 s across the rewind and the restart: a red X where he fell, a red ring on the killer,
// a dashed line between them and a short label. Restart stays instant; the cause stays readable.
const KILL_LABEL = { thug: 'CUT DOWN BY A THUG', gunman: 'SHOT BY A GUNMAN', brute: 'SMASHED BY A BRUTE', shotgunner: 'BLASTED BY A SHOTGUN',
  turret: 'SHOT BY A TURRET', parry: 'CUT DOWN BY A FENCER', zap: 'ZAPPED: LIVE FLOOR', cable: 'ZAPPED: LIVE CABLE', puddle: 'ZAPPED: LIVE PUDDLE',
  pellet: 'BLASTED BY A SHOTGUN', bullet: 'SHOT', die: 'FELL' };
function deathMark(ev, p) {
  const by = ev.by, src = ev.src || (by && typeof by === 'object' ? by : null);
  let kx = p.x, ky = p.y - 10, label = KILL_LABEL[ev.type === 'die' ? 'die' : by] || '';
  if (src && typeof src === 'object' && src.x != null) { kx = src.x; ky = src.y - (src.kind ? 14 : 0); label = KILL_LABEL[src.kind] || (game.boss && src === game.boss ? 'THE COLLECTOR' : label); }
  else if (typeof by === 'string' && !KILL_LABEL[by]) label = 'THE COLLECTOR: ' + by.toUpperCase();
  if (by === 'pellet') label = KILL_LABEL.pellet;
  game.deathMark = { x: p.x, y: p.y - 8, kx, ky, label: label || 'DEAD', t: 1.8, zone: game.zone && game.zone.id };
}
// Kit inside a crowd (an enemy's body over his): a small yellow chevron over his head, so the one-hit hero is never
// lost in a brute or a red glow (fun check 4-5/4-7: "I couldn't find the yellow hero").
function drawKitTag(cam) {
  const p = game.player;
  if (game.state !== 'play' || p.caught) return;
  const crowd = game.enemies.some((e) => !e.dead && Math.abs(e.x - p.x) < (e.w || 10) / 2 + 6 && p.y > e.y - (e.h || 24) && p.y - 22 < e.y)
    || (game.boss && !game.boss.dead && Math.abs(game.boss.x - p.x) < 18);
  if (!crowd) return;
  const x = Math.round(p.x - cam.x), y = Math.round(p.y - 34 - cam.y) + Math.round(Math.sin(game.time * 8)), c = [255, 214, 90];
  for (let r = 0; r < 3; r++) for (let i = -(2 - r); i <= 2 - r; i++) hud.px(x + i, y + r, c, 235);
}
// Justin, Dec 4: no frame around Kit on respawn ('thats ugly') and no other marker in its place (drawSpawnPulse removed).
// The last enemy of a zone gets a bobbing red marker, clamped inside the screen below the HUD so a man standing under
// the score or off screen is still findable (floor 4 fun check: "the zone didn't end and nothing told me why").
function drawLastEnemy(cam) {
  const zs = game.zone;
  if (game.state !== 'play' || !zs || zs.cleared) return;
  const list = counted(game.enemies, zs.id), live = list.filter((e) => !e.dead);
  // Kit pressing on a shut gate: "N LEFT" and an arrow to every enemy he can't see (fun check: two gunmen on a roof the
  // camera never showed, and the gate just felt like a wall)
  const g = zs.def.gate;
  if (g && live.length) {
    const r = gateRect(g), p = game.player;
    if (p.x + 8 >= r.x0 && p.x - 8 <= r.x1 && p.y >= r.y0 - 4 && p.y - 14 <= r.y1 + 4) {
      game.gateHintT = 2.5;
    }
  }
  const arrows = game.gateHintT > 0 || (list.length >= 2 && live.length === 1);
  if (!arrows) return;
  for (const e of live) if (!e.hidden) drawEnemyMarker(e, cam, live.length === 1);
}
function drawEnemyMarker(e, cam, chevron) {
  const red = [255, 80, 90], a = Math.round(170 + 85 * Math.sin(game.time * 6));
  let x = Math.round(e.x - cam.x), y = Math.round(e.y - e.h - 8 - cam.y) + Math.round(Math.sin(game.time * 5) * 2);
  const off = x < 6 || x > W - 6 || y < 30 || y > H - 6;
  x = clamp(x, 8, W - 8); y = clamp(y, 30, H - 10);
  if (!off) { if (chevron) for (let r = 0; r < 4; r++) for (let i = -(3 - r); i <= 3 - r; i++) hud.px(x + i, y + r, red, a); return; } // a down chevron over his head
  const ang = Math.atan2(e.y - e.h / 2 - cam.y - y, e.x - cam.x - x), ux = Math.cos(ang), uy = Math.sin(ang);
  for (let k = 0; k < 7; k++) for (let w = -(6 - k) >> 1; w <= (6 - k) >> 1; w++) hud.px(Math.round(x + ux * k - uy * w), Math.round(y + uy * k + ux * w), red, a); // an arrow at the screen edge pointing at him
}
function drawRestartPrompt() {
  if (game.state !== 'dead' || game.deadT < 0.45) return;
  const s = 'LEFT CLICK TO RESTART', a = Math.round(255 * clamp((game.deadT - 0.45) / 0.2, 0, 1));
  const x = Math.floor((W - textWidth(s)) / 2), y = Math.floor(H / 2) - 3;
  hud.rect(x - 6, y - 5, textWidth(s) + 12, 15, [6, 4, 10], Math.round(a * 0.7));
  drawText(hud, s, x, y, [235, 235, 245].map((v) => Math.round(v * a / 255)));
}
function drawDeathMark(cam) {
  const m = game.deathMark;
  if (!m || m.t <= 0 || !game.zone || m.zone !== game.zone.id) return;
  const a = Math.round(255 * clamp(m.t / 0.5, 0, 1)), red = [255, 60, 70];
  const dx = Math.round(m.x - cam.x), dy = Math.round(m.y - cam.y), kx = Math.round(m.kx - cam.x), ky = Math.round(m.ky - cam.y);
  for (let i = -4; i <= 4; i++) { hud.px(dx + i, dy + i, red, a); hud.px(dx + i, dy - i, red, a); hud.px(dx + i + 1, dy + i, red, a); hud.px(dx + i + 1, dy - i, red, a); }
  const far = Math.hypot(kx - dx, ky - dy);
  if (far > 10) {
    for (let i = 0; i < 40; i++) { const ang = i / 40 * 6.283, x = Math.round(kx + Math.cos(ang) * 9), y = Math.round(ky + Math.sin(ang) * 9); hud.px(x, y, red, a); }
    const n = Math.ceil(far);
    for (let i = 10; i < n - 6; i++) if ((i >> 2) % 2 === 0) hud.px(Math.round(dx + (kx - dx) * i / n), Math.round(dy + (ky - dy) * i / n), red, Math.round(a * 0.8));
  }
  const tx = clamp(Math.round((far > 10 ? kx : dx) - textWidth(m.label) / 2), 6, W - textWidth(m.label) - 6), ty = clamp((far > 10 ? ky : dy) - 22, 24, H - 20);
  if (!WORDS) return; // the X and the ring say it
  hud.rect(tx - 3, ty - 2, textWidth(m.label) + 6, 9, [10, 4, 8], Math.round(a * 0.8));
  drawText(hud, m.label, tx, ty, red.map((v) => Math.round(v * a / 255)));
}
// ---------- score, combo and rank (Hotline Miami-flavoured, on top of the one-hit rules) ----------
// Kills inside 2.2 s of each other chain a combo; each kill scores 100 x the combo, +50 in the air, +150 for a kill
// by the environment. A death puts the score back to where the zone started. The floor card grades the run S to C.
const COMBO_T = 2.2;
function scoreKill(ev, p) {
  const c = game.combo, fl = game.floor;
  c.n = c.t > 0 ? c.n + 1 : 1; c.t = COMBO_T; c.pop = 1;
  let pts = 100 * c.n, tag = '';
  if (ev.e && ev.e.styleTag === 'ENVIRONMENT') { pts += 150; tag = 'ENVIRONMENT +150'; }
  else if (ev.e && ev.e.styleTag === 'BACKSTAB') { pts += 100; tag = 'BACKSTAB +100'; }
  else if (ev.e && ev.e.styleTag === 'UNSEEN') { pts += 100; tag = 'UNSEEN +100'; } // Dec 4 slow-time pass: he never saw Kit
 // the brute / parry lesson landing, said out loud
  else if (!p.grounded) { pts += 50; tag = 'AIR +50'; }
  c.tag = tag; fl.score += pts; fl.bestCombo = Math.max(fl.bestCombo, c.n);
}
function floorRank(fl, kills) {
  const per = kills ? fl.score / (kills * 100) : 0;
  if (fl.deaths === 0 && per >= 1.8) return 'S';
  if (fl.deaths <= 3 && per >= 1.4) return 'A';
  if (fl.deaths <= 8) return 'B';
  return 'C';
}
function drawCombo() {
  const c = game.combo, fl = game.floor;
  if (!c || !fl) return;
  const sc = String(fl.score).padStart(6, '0');
  drawText(hud, sc, W - textWidth(sc) - 8, 26, MAG);
  if (c.n < 2 || c.t <= 0) return;
  const a = clamp(c.t / 0.4, 0, 1), s = c.n + 'X', sz = c.pop > 0.7 ? 4 : 3;
  const col = MAG.map((v) => Math.round(v * a)), x = W - 8 - textWidth(s) * sz, y = 38 - (sz - 3) * 3; // under the score
  bigText(hud, s, x + 1, y + 1, sz, [20, 6, 18].map((v) => Math.round(v * a)));
  bigText(hud, s, x, y, sz, col);
  const lab = c.tag || 'COMBO';
  if (WORDS) drawText(hud, lab, W - 8 - textWidth(lab), y + sz * 6 + 3, (c.tag ? YEL : WHITE).map((v) => Math.round(v * a)));
}
// What hurts the Collector in each phase, said at the phase start, after a death and after a blocked slash.
function msgIdle() { return !(game.msgT > 0.6); }
// How Kit died decides how he comes apart (Justin, Dec 3: as gruesome as their deaths, and no words: the player reads
// the body). slice: cut in two at the waist. shot: knocked flat, an exit wound sprays out behind. smash: thrown hard,
// tumbling. zap: lit up, flickering, then he drops charred. fall: gone off the bottom, a red burst where he went.
const SLICERS = { thug: 1, parry: 1 }, SMASHERS = { brute: 1 };
function deathCause(ev) {
  if (ev.type === 'die') return 'fall';
  const by = ev.by, k = by && typeof by === 'object' ? by.kind : null;
  if (k && SLICERS[k]) return 'slice';
  if (k && SMASHERS[k]) return 'smash';
  if (by === 'zap' || by === 'cable' || by === 'puddle' || by === 'laser') return 'zap';
  if (by === 'charge' || by === 'shockwave' || by === 'mine') return 'smash';
  if (by === 'ronin') return 'slice';
  return 'shot';
}
function startKitDeath(ev, p) {
  const cause = deathCause(ev), src = ev.src || (ev.by && typeof ev.by === 'object' ? ev.by : null);
  let dx = src && src.x != null ? Math.sign(p.x - src.x) || p.facing : -p.facing, dy = -0.3;
  if (ev.x != null && src && src.x != null) { const l = Math.hypot(p.x - src.x, p.y - 8 - (src.y - 14)) || 1; dx = (p.x - src.x) / l; dy = (p.y - 8 - (src.y - 14)) / l; }
  const body = snap(p, 3); body.caught = false; body.slash = null; body.roll = 0; body.ghosts = [];
  const D = { cause, t: 0, dx, dy, body, x: p.x, y: p.y, cutY: p.y - 13, bleedT: 0,
    up: { ox: 0, oy: 0, vx: dx * 150, vy: -170, rot: 0, spin: (Math.sign(dx) || 1) * 11, rest: false },
    lo: { ox: 0, oy: 0, vx: dx * 30, vy: 0, rot: 0, spin: 0, rest: false } };
  if (cause === 'smash') { D.lo.vx = dx * 230; D.lo.vy = -190; D.lo.spin = (Math.sign(dx) || 1) * 13; }
  if (cause === 'shot') { D.lo.vx = Math.sign(dx) * 70; D.lo.vy = -60; }
  game.kitDeath = D;
  const cx = p.x, cy = p.y - 10;
  if (cause === 'slice') { bloodSpray(blood, cx, D.cutY, dx, -0.6, 120, 1.2); bloodSpray(blood, cx, D.cutY, -dx * 0.4, -1, 50, 0.8); }
  else if (cause === 'shot') { const pel = ev.by === 'pellet' ? 3 : 1; for (let i = 0; i < pel; i++) bloodSpray(blood, cx, cy - 2 + i * 3, dx, dy + (i - 1) * 0.25, 90, 1.3); bloodSpray(blood, cx, cy, -dx, -0.4, 25, 0.5); }
  else if (cause === 'smash') { bloodSpray(blood, cx, cy, dx, -0.5, 110, 1.2); bloodSpray(blood, cx, cy - 6, 0, -1, 40, 0.9); }
  else if (cause === 'zap') { sparks(cx, cy, 30, [170, 235, 255]); game.flash = Math.max(game.flash, 0.5); game.flashCol = [0.6, 0.85, 1]; }
  else { const bx = clamp(p.x, game.cam.x + 4, game.cam.x + W - 4), by = game.cam.y + H - 2; bloodSpray(blood, bx, by, 0, -1, 120, 1.6); }
  if (audio.splat && cause !== 'zap') audio.splat(1.2);
  if (audio.zap && cause === 'zap') audio.zap();
}
function killKit(ev) {
  const p = game.player;
  startKitDeath(ev, p);
  // the scene's tape runs backward to its first frame (Justin, Dec 3: a death starts the scene over, and you see it go)
  game.state = 'dead'; game.deadT = 0; game.rewindFrom = { x: p.x, y: p.y };
  p.caught = true; game.slow.on = false; game.deaths = (game.deaths || 0) + 1; game.floor.deaths++;
  game.flash = 0.35; game.flashCol = [1, 0.25, 0.3]; // death: a red flash (green is the Sandevistan and the replay)
  if (game.settings.shake) shakeBy(SHAKE.death);
  if (audio.death) audio.death(); else audio.caught();
}
function beginRewind() {
  const p = game.player;
  const frames = game.rec && game.rec.zone === (game.zone && game.zone.id) ? game.rec.frames : [];
  game.rewindDur = clamp(0.3 + frames.length / 60 * 0.03, REWIND, REWIND_MAX);
  game.state = 'rewind'; game.rewindT = game.rewindDur; game.rewindFrom = { x: p.x, y: p.y };
  game.tape = frames.length > 2 ? { frames, still: game.rec.still, stash: { player: game.player, enemies: game.enemies, bullets: game.bullets, boss: game.boss } } : null;
  game.kitDeath = null; game.msgT = 0; game.whiffs = [];
  if (audio.rewind) audio.rewind(game.rewindDur);
}
// Kit's body after a death: pieces fly, fall and land; blood keeps coming from the cuts for a while.
function updateKitDeath(dt) {
  const D = game.kitDeath; if (!D) return;
  D.t += dt;
  for (const pc of [D.up, D.lo]) {
    if (pc.rest) continue;
    pc.vy += 760 * dt; pc.ox += pc.vx * dt; pc.oy += pc.vy * dt; pc.rot += pc.spin * dt;
    const wx = D.x + pc.ox, wy = D.y + pc.oy - (pc === D.up ? 13 : 0);
    if (pc.vy > 0 && solidAtPx(game.room, wx, wy + 1)) { pc.oy -= pc.vy * dt; pc.vy *= -0.18; pc.vx *= 0.45; pc.spin *= 0.4; if (Math.abs(pc.vy) < 30) { pc.vy = 0; pc.rest = true; } }
    if (solidAtPx(game.room, wx + Math.sign(pc.vx) * 3, wy - 2)) { pc.vx = -pc.vx * 0.3; }
  }
  if (D.cause === 'slice' || D.cause === 'shot' || D.cause === 'smash') { // the wounds keep pumping, slower and slower
    D.bleedT -= dt;
    if (D.bleedT <= 0 && D.t < 1.6) {
      D.bleedT = 0.05 + D.t * 0.06;
      const k = Math.max(0.2, 1 - D.t / 1.6);
      if (D.cause === 'slice') { bloodSpray(blood, D.x + D.up.ox, D.cutY + D.up.oy, -Math.sin(D.up.rot), Math.cos(D.up.rot) * 0.5 - 0.5, Math.round(8 * k), 0.6 * k); bloodSpray(blood, D.x + D.lo.ox, D.cutY + D.lo.oy, 0, -1, Math.round(6 * k), 0.7 * k); }
      else bloodSpray(blood, D.x + D.lo.ox, D.y + D.lo.oy - 8, D.dx * 0.3, -1, Math.round(5 * k), 0.5 * k);
    }
  }
  if (D.cause === 'zap' && D.t < 0.7 && Math.floor(D.t * 30) % 3 === 0) sparks(D.x + (Math.random() - 0.5) * 10, D.y - 4 - Math.random() * 20, 2, [170, 235, 255]);
}
function zoneLights() {
  const out = [], zs = game.zone;
  if (!zs) return out;
  const z = zs.def;
  if (z.gate && (zs.gateSaved || zs.openT > 0)) {
    const r = gateRect(z.gate);
    out.push({ x: (r.x0 + r.x1) / 2, y: Math.max(r.y0 + 8, r.y1 - 20), radius: 60, r: 0.3, g: 0.95, b: 0.9, haze: 0.4, shadow: false });
  }
  if (zs.cleared && z.next && !game.ended) {
    const n = z.next;
    out.push({ x: (n.x0 + n.x1) / 2, y: Math.max(n.y0, n.y1 - 18), radius: 80, r: 0.35, g: 1.1, b: 1.0, haze: 0.55, shadow: false });
  }
  return out;
}
// Closed gate: teal bars with a frame; opening: the bars fade up into the ceiling for 0.4 s.
function drawGate(cam) {
  const zs = game.zone;
  if (!zs || !zs.def.gate || (!zs.gateSaved && zs.openT <= 0)) return;
  const r = gateRect(zs.def.gate), k = zs.gateSaved ? 1 : zs.openT / 0.4, lift = Math.round((1 - k) * (r.y1 - r.y0));
  const x0 = r.x0 - cam.x, y0 = r.y0 - cam.y, w = r.x1 - r.x0, h = r.y1 - r.y0 - lift;
  const pulse = 0.75 + 0.25 * Math.sin(game.time * 4);
  const bar = TEAL.map((v) => Math.round(v * pulse * k + 20 * (1 - k)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const edge = x === 0 || x === w - 1, cap = y < 2 || y >= h - 2; // an energy wall: bright rails, a dim field between
    const sx = x0 + x, sy = y0 + y;
    if (edge || cap) { dyn.px(sx, sy, bar, 255); dyn.aux(sx, sy, 0, Math.round(200 * k)); }
    else { const f = 0.25 + 0.2 * Math.sin(y * 0.35 - game.time * 9 + x); dyn.px(sx, sy, TEAL.map((v) => Math.round(v * f * k)), 170); dyn.aux(sx, sy, 0, Math.round(70 * k)); }
  }
}
function drawZoneHud() {
  const zs = game.zone;
  if (!zs) return;
  const list = counted(game.enemies, zs.id);
  list.forEach((e, i) => hud.rect(W - 8 - (list.length - i) * 5 + 1, 17, 3, 3, e.dead ? [50, 46, 56] : [235, 90, 90]));
  if (game.boss && game.floor) drawBossBar(game.boss, hud);
  if (game.ronin && game.floor) { drawRoninBar(game.ronin, hud); drawRoninLine(game.ronin, hud, game.cam); }
  if (game.clearPop > 0) {
    const a = clamp(game.clearPop * 2, 0, 1), c = TEAL.map((v) => Math.round(v * a));
    bigText(hud, 'CLEAR', Math.floor((W - textWidth('CLEAR') * 3) / 2), 70, 3, c);
  }
}
function drawResults() { // Dec 4 (Justin: "just a timer for speed"): the stage's time and the world's fastest; then go on
  const r = game.results;
  hud.rect(120, 40, 240, 196, [8, 7, 12], 235);
  const title = r.name + ' CLEAR';
  const sc = textWidth(title) * 2 > 220 ? 1 : 2;
  bigText(hud, title, Math.floor((W - textWidth(title) * sc) / 2), 50, sc, TEAL);
  const t = scores.fmtClock(r.time * 1000);
  bigText(hud, t, Math.floor((W - textWidth(t) * 3) / 2), 66, 3, WHITE);
  scores.drawStage(ui, r.n, 140, 90);
  const k = 0.65 + 0.35 * Math.sin(game.time * 3), s = 'PRESS SPACE';
  if (hasReplay()) { const rp = 'R: WATCH THE REPLAY'; drawText(hud, rp, Math.floor((W - textWidth(rp)) / 2), 212, DIM); }
  drawText(hud, s, Math.floor((W - textWidth(s)) / 2), 224, WHITE.map((v) => Math.round(v * k)));
}

function snapCamera() {
  if (game.freezeCam) return; // ?cam=x,y (and the light meter) hold the camera on one spot
  const p = game.player, r = game.room;
  game.cam.x = clamp(p.x - W / 2, 0, r.w - W);
  game.cam.y = clamp(p.y - H * CAM.ANCHOR, 0, Math.max(0, r.h - H));
  if (game.floor && game.zone) Object.assign(game.cam, clampCam(p.x - W / 2, p.y - H * CAM.ANCHOR, game.zone.def.box, r));
  game.camS = { vx: 0, vy: 0, look: 0, dir: p.facing || 1, back: 0, px: p.x, cx: p.x, floorY: p.y, tx: null };
}

function respawn() {
  const p = game.player, cp = game.checkpoint;
  const keep = p.abilities;
  Object.assign(p, createPlayer(cp.x, cp.y));
  p.abilities = keep;
  // forgiving: enemies already knocked out stay down, the rest go back to their posts
  game.diedOnly = false;
  for (const e of game.enemies) resetEnemy(e);
  game.bullets = []; game.slow.meter = 1; game.slow.on = false;
  p.graceT = 2; p.invuln = 1; game.respawnFreeze = 0.45; game.msgT = 0;
  snapCamera();
}

function setCheckpoint(cp) {
  if (game.checkpoint === cp || game.floor) return;
  game.checkpoint = cp; game.coinsAtCheckpoint = game.coins;
  for (const e of game.enemies) e.lootAtCheckpoint = e.loot;
  say('CHECKPOINT');
}

function say(s, t = 2) { game.msg = s; game.msgT = t; }
// One-time teaching lines, shown the first time a situation comes up.
function hint(id, s, t = 4) { if (game.hints[id] || game.msgT > 0.5) return; game.hints[id] = true; say(s, t); }

// Guide lights (Justin Dec 3: "I can't see where I'm going"): a small hanging bulb over each ledge end and every
// ~170 px of floor, a cool light at every exit, and a faint lit trim along every walkable top. The grade stays dark;
// only the path reads.
function guidesFor(room, floor) {
  const runs = floorRuns(room, 3, 3), lamps = [];
  for (const r of runs) {
    const xs = r.w < 40 ? [(r.x0 + r.x1) / 2] : [r.x0 + 6, r.x1 - 6];
    for (let x = r.x0 + 170; x < r.x1 - 110; x += 170) xs.push(x);
    for (const x of xs) if (!lamps.some((l) => Math.abs(l.x - x) < 70 && Math.abs(l.y - (r.y - 26)) < 30)) lamps.push({ x, y: r.y - 26, kind: 'lamp' });
  }
  if (!floor) for (const e of room.exits || []) lamps.push({ x: (e.x0 + e.x1) / 2, y: Math.min(e.y1 - 18, (e.y0 + e.y1) / 2), kind: 'exit' });
  return { runs, lamps };
}
function guideLights(slots) {
  if (!game.guides || slots <= 0) return [];
  const p = game.player, cx = game.cam.x + W / 2, cy = game.cam.y + H / 2;
  const on = game.guides.lamps.filter((l) => l.x > game.cam.x - 50 && l.x < game.cam.x + W + 50 && l.y > game.cam.y - 50 && l.y < game.cam.y + H + 50);
  on.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
  return on.slice(0, slots).map((l) => l.kind === 'exit'
    ? { x: l.x, y: l.y, radius: 70, r: 0.35, g: 0.85, b: 1.1, haze: 0.5, shadow: false }
    : { x: l.x, y: l.y, radius: 62, r: 0.95, g: 0.72, b: 0.45, haze: 0.35, shadow: false, dirX: 0, dirY: 1, cone: 0.55 });
}
function drawGuides(cam) {
  if (!game.guides) return;
  for (const r of game.guides.runs) {
    if (r.x1 < cam.x || r.x0 > cam.x + W || r.y < cam.y - 2 || r.y > cam.y + H + 2) continue;
    const y = Math.round(r.y - cam.y);
    for (let x = Math.max(r.x0, cam.x | 0); x < Math.min(r.x1, cam.x + W); x++) { const sx = Math.round(x - cam.x); dyn.px(sx, y, [88, 98, 128], 150); dyn.aux(sx, y, 0, 26); }
  }
  for (const l of game.guides.lamps) {
    const sx = Math.round(l.x - cam.x), sy = Math.round(l.y - cam.y);
    if (sx < -8 || sy < -8 || sx > W + 8 || sy > H + 8) continue;
    if (l.kind === 'exit') { for (const dx of [-1, 0, 1]) { dyn.px(sx + dx, sy - 1, [120, 230, 255]); dyn.aux(sx + dx, sy - 1, 0, 200); } continue; }
    for (let y = sy - 7; y < sy - 1; y++) dyn.px(sx, y, [52, 50, 60]);
    dyn.rect(sx - 1, sy - 1, 3, 1, [60, 56, 64]);
    for (const dx of [-1, 0, 1]) { dyn.px(sx + dx, sy, [255, 214, 150]); dyn.aux(sx + dx, sy, 0, 190); }
  }
}

function allLights() {
  // Dec 4: rooms are 2-3 screens wide now, so the 24 slots go to what the camera can see, in order of importance:
  // Kit's rim light, the room's own practicals near the view, its hook lights, then actors, props, and the guide
  // lamps fill what is left. (Before, every room light went first, far ones included, and the hook lights came last
  // and were dropped: the stage 2 thread found only 1-2 of 5-8 visible lamps rendering.)
  const out = [];
  const dark = game.zone && game.zone.def.dark && !(game.zone.cleared); // power-cut set piece: only neon and enemies light the zone
  const cx = game.cam.x, cy = game.cam.y;
  const near = (l, m = 0) => { const r = (l.radius || 60) + m; return l.x > cx - r && l.x < cx + W + r && l.y > cy - r && l.y < cy + H + r; };
  // a faint warm rim light that follows Kit so the player never loses them in shadow (not counted by guards' eyes)
  const finFz = game.ronin && game.floor && roninFrozen(game.ronin); // ??? finale: no haze around Kit (it read as a white blob in black and white)
  if (game.player && game.state !== 'title') out.push({ x: game.player.x, y: game.player.y - 12, radius: finFz ? 26 : 40, r: 1.0, g: 0.92, b: 0.72, haze: finFz ? 0 : 0.3, shadow: false, flash: true }); // Dec 4: brighter, so Kit is the most lit figure near him
  const own = game.room.lights.filter((l) => near(l));
  if (own.length > 14) { const mx = cx + W / 2, my = cy + H / 2; own.sort((a, b) => Math.hypot(a.x - mx, a.y - my) - Math.hypot(b.x - mx, b.y - my)); own.length = 14; }
  for (const l of own) {
    let k = dark ? (l.neon || (l.r > 0.9 && l.b > 0.7) ? 0.6 : 0.06) : 1;
    if (l.flicker) { const n = Math.sin(game.time * 31 + l.x) * Math.sin(game.time * 7.3 + l.y); if (n > 1 - l.flicker * 6) k = 0.25; }
    out.push({ ...l, r: l.r * k, g: l.g * k, b: l.b * k });
  }
  if (game.room.hooks && game.room.hooks.lights) out.push(...game.room.hooks.lights(api));
  for (const e of game.enemies) if (e.x > cx - 60 && e.x < cx + W + 60 && e.y > cy - 40 && e.y < cy + H + 80) out.push(...enemyLights(e, game.wtime));
  for (const l of game.lanterns) if (l.cool <= 0) out.push({ x: l.x, y: l.y, radius: 40, r: 1.3, g: 0.45, b: 1.0, haze: 0.7, shadow: false });
  if (game.floor) {
    out.push(...zoneLights());
    if (game.props) out.push(...propLights(game.props, game.cam));
    if (game.boss && game.floor) out.push(...bossLights(game.boss));
    if (game.ronin && game.floor) out.push(...roninLights(game.ronin));
  }
  if (!dark && out.length < MAX_LIGHTS) out.push(...guideLights(MAX_LIGHTS - out.length));
  return out;
}

function inPuddle(x) { return game.room.puddles.some(([a, b]) => x >= a && x <= b); }

// Aim: Kit's centre toward the crosshair; without a mouse, the held direction keys, else facing.
function aimDir(p) {
  let dx, dy;
  if (input.mouse.seen) { dx = input.mouse.x + game.cam.x - p.x; dy = input.mouse.y + game.cam.y - (p.y - 7); }
  else { dx = (input.right() ? 1 : 0) - (input.left() ? 1 : 0); dy = (input.down() ? 1 : 0) - (input.up() ? 1 : 0); if (!dx && !dy) dx = p.facing; }
  const n = Math.hypot(dx, dy) || 1;
  return { x: dx / n, y: dy / n };
}
// Neon lanterns (where the old hook rings hung): touch or slash one to get the air lunge back.
// Zap water kills on touch (Justin, Dec 3: one hit point, as fragile as they are; the only edge is the Sandevistan).
function zapKill(p, events) {
  sparks(p.x, p.y - 2, 16, [150, 230, 255]); shakeBy(SHAKE.death);
  if (audio.zap) audio.zap();
  events.push({ type: 'killPlayer', by: 'zap', hazard: true });
}
function useLantern(l, p) {
  l.cool = 1.2; refillDash(p); audio.pickup(); sparks(l.x, l.y, 10, [255, 150, 230]);
  game.used.lantern = (game.used.lantern || 0) + 1;
}
function sparks(x, y, n, c) {
  for (let i = 0; i < n; i++) { const a = R() * 6.283, v = 40 + R() * 140; game.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, t: 0.2 + R() * 0.25, c, glow: true }); }
}
function coinBurst(x, y, dir, n) {
  for (let i = 0; i < n; i++) game.particles.push({ x, y, vx: dir * 40 + (R() - 0.5) * 120, vy: -90 - R() * 90, t: 0.6 + R() * 0.3, c: [255, 210, 90], glow: true, coin: true });
}

// ??? finale (Justin, Dec 4). Kit's swing on him froze time: the world, Kit and the Sandevistan meter hold still while
// ronin.js plays the beats on real dt (he walks behind Kit, blade up; PRESS SHIFT; the blade lock and the mash; both
// thrown apart). Shift and clicks are read here as presses this step.
function roninFinaleStep(p, dt) {
  const r = game.ronin, events = [];
  const fin = { shift: ['ShiftLeft', 'ShiftRight'].some((k) => input.pressed.has(k)), click: input.slashPressed() };
  updateRonin(r, { room: game.room, player: p, slow: game.slow, time: game.time, fin }, dt, events);
  for (const ev of events) {
    if (ev.type === 'spark') sparks(ev.x, ev.y, 5, [255, 200, 120]);
    if (ev.type === 'shake' && (ev.k || ev.amount || ev.v || 3) >= 3) shakeBy(SHAKE.explosion); // tells and skids don't shake
    if (ev.type === 'roninTwirl') { if (audio.slash) audio.slash(); }
    if (ev.type === 'roninRaise') { game.flash = Math.max(game.flash, 0.12); game.flashCol = [0.6, 1, 1]; if (audio.roninTell) audio.roninTell(); }
    if (ev.type === 'roninQte') { if (audio.lockOn) audio.lockOn(); }
    if (ev.type === 'roninLock') { game.flash = 0.5; game.flashCol = [1, 1, 0.95]; shakeBy(SHAKE.boss); sparks(ev.x, ev.y, 24, [255, 240, 180]); game.rings.push({ x: ev.x, y: ev.y, t: 0.3 }); if (audio.deflect) audio.deflect(); }
    if (ev.type === 'roninClash') { sparks(ev.x, ev.y, 12, [255, 240, 170]); if (audio.deflect) audio.deflect(); }
    if (ev.type === 'roninGrind') { sparks(ev.x, ev.y, 3, [255, 225, 150]); }
    if (ev.type === 'roninMashClick') { sparks(ev.x, ev.y, 2, [255, 250, 220]); if (audio.step) audio.step(false); }
    if (ev.type === 'roninSlash') { if (audio.slash) audio.slash(); }
    if (ev.type === 'killPlayer' && game.state === 'play' && !p.caught) { if (audio.setTimeScale) audio.setTimeScale(1); killKit(ev); }
    if (ev.type === 'roninParting') { // Kit's last push throws them apart and time comes back; his slow is spent (let go of Shift)
      game.hitstop = 0.25; shakeBy(SHAKE.boss); game.flash = 0.6; game.flashCol = [0.5, 1, 1]; game.rings.push({ x: ev.x, y: ev.y, t: 0.35 });
      sparks(ev.x, ev.y, 30, [255, 240, 190]); if (audio.deflect) audio.deflect(); if (audio.slowOut) audio.slowOut();
      game.slow.on = false; game.slow.lock = true; game.slow.forced = true;
    }
  }
  updateParticles(dt); updateCamera(dt);
}

function update(dt) {
  // H or Esc: controls screen and pause. Backquote: frame meter.
  const pauseSettings = game.paused && game.menu && game.menu.inPause;
  if (pauseSettings) { updateMenu(); input.endStep(); return; } // its own Esc / BACK return to the pause menu
  if ((input.pressed.has('KeyH') || input.pressed.has('Escape')) && game.state !== 'title') game.paused = !game.paused; // the title menu handles Esc itself
  if (input.pressed.has('Backquote')) game.showPerf = !game.showPerf;
  if (game.paused) {
    // settings (rec 25): 1 = screen shake, 2 = hit-pause, saved for next time
    if (input.pressed.has('Digit1')) { game.settings.shake = !game.settings.shake; saveSettings(); }
    if (game.state === 'title' || game.state === 'end') { if (input.mouse.clicked || input.jumpPressed()) game.paused = false; }
    else updatePause();
    input.endStep(); return;
  }
  game.time += dt;
  if (game.state === 'end') { updateEnd(dt); input.endStep(); return; }
  if (game.state === 'title') {
    if (!scores.updateEntry(input, dt)) updateMenu(); // the sign-up box, while open, takes the keys
    titleCam(dt);
    input.endStep();
    return;
  }
  const p = game.player, room = game.room;
  const events = [];
  game.lights = allLights();

  if (game.state === 'door') {
    game.doorT -= dt; game.fade = clamp(game.doorT / 0.35, 0, 1);
    if (game.floor) game.floor.t += dt;
    if (game.doorT <= 0) {
      if (game.door.zone != null) enterZone(game.door.zone, true); // a zone in another room
      else { loadRoom(ROOMS[game.door.to](), game.door.entry); saveProgress(); }
      game.state = 'play'; game.fade = 0;
    }
    input.endStep();
    return;
  }
  if (game.state === 'dead') { // the body comes apart; then one centred prompt, and a left click starts the scene over
    game.deadT += dt; // the run clock stops on this screen (Justin, Dec 4: the timer "should just pause there")
    game.flash = Math.max(0, game.flash - dt * 1.5);
    updateKitDeath(dt);
    const wdt = dt * 0.6;
    for (const e of game.enemies) updateEnemy(e, p, game.room, wdt, [], game.time, null);
    updateBlood(blood, game.room, dt, game.enemies);
    updateParticles(dt);
    const auto = params.has('test') && !params.has('deadwait') && game.deadT > 0.5; // bots restart on their own
    if (game.deadT > DEAD_MIN && (input.mouse.clicked || input.pressed.has('KeyR') || auto)) beginRewind();
    input.endStep();
    return;
  }
  if (game.state === 'rewind') { // green rewind glitch: Kit is pulled back to the zone entry, then instant control
    game.rewindT -= dt; // clock stopped here too
    game.flash = Math.max(0, game.flash - dt * 1.5);
    const k = clamp(game.rewindT / game.rewindDur, 0, 1), T = game.tape;
    if (T) { // play the try backward: every body, bullet and Kit himself run back to where the scene began
      const f = T.frames[Math.floor((T.frames.length - 1) * k)];
      game.player = f.p; game.enemies = T.still.concat(f.en); game.bullets = f.b; if (f.boss) game.boss = f.boss;
      game.cam.x = f.cam.x; game.cam.y = f.cam.y;
    } else { const e = game.zone.def.entry, fr = game.rewindFrom; p.x = lerp(e.x, fr.x, k * k); p.y = lerp(e.y, fr.y, k * k); }
    if (game.rewindT <= 0) {
      if (T) Object.assign(game, T.stash);
      game.tape = null; resetZone('restart'); game.state = 'play'; game.flash = 0;
    }
    updateParticles(dt);
    input.endStep();
    return;
  }
  if (game.revealT > 0) game.revealT = Math.max(0, game.revealT - dt);
  if (game.state === 'replay') { updateReplay(dt); input.endStep(); return; }
  if (game.sceneReplay && game.state === 'play') { const sr = game.sceneReplay; game.sceneReplay = null; startReplay([sr.rec], () => advanceZone(sr.i)); if (audio.tvOn) audio.tvOn(); input.endStep(); return; }
  if (game.state === 'results') { // floor results card: SPACE goes on, R plays the floor back
    if (game.clearPop > 0) game.clearPop -= dt;
    if (input.pressed.has('KeyR') && hasReplay()) { startReplay(); if (audio.tvOn) audio.tvOn(); input.endStep(); return; }
    if (input.jumpPressed() || input.mouse.clicked) {
      goOnFrom(game.floor.n);
    }
    input.endStep();
    return;
  }
  if (game.state === 'caught') {
    game.caughtT -= dt;
    game.flash = Math.max(0, game.flash - dt * 1.5);
    game.fade = clamp(game.caughtT / 0.6, 0, 1);
    if (game.caughtT <= 0) { respawn(); game.state = 'play'; game.fade = 0; if (game.msg === 'CAUGHT') game.msgT = 0; }
    for (const e of game.enemies) e.vx = 0;
    input.endStep();
    return;
  }
  if (game.fade < 1) game.fade = Math.min(1, game.fade + dt * 2.5);
  game.flash = Math.max(0, game.flash - dt * 2.5); // a pickup or door flash fades in about 0.2 s
  if (game.missQuietT > 0) game.missQuietT -= dt;

  // hit-stop: a few frozen frames on a kill or a deflect (inputs wait for the next step)
  if (game.hitstop > 0) { game.hitstop -= dt; return; }
  if (game.ronin && game.floor && roninFrozen(game.ronin)) { roninFinaleStep(p, dt); input.endStep(); return; } // ??? finale: time is frozen
  if (game.floor && !game.ended) game.floor.t += dt;
  if (game.clearPop > 0) game.clearPop -= dt;
  if (game.zone && game.zone.openT > 0) game.zone.openT = Math.max(0, game.zone.openT - dt);

  if (p.idleGrace > 0) { // see resetZone
    if (input.held.size || input.mouse.clicked || input.mouse.down) p.idleGrace = 0;
    else { p.idleGrace -= dt; if (p.idleGrace > 0) p.graceT = Math.max(p.graceT, 0.02); }
  }
  // time slow: hold Shift (or Q). The world crawls, Kit moves at full speed, the meter drains, then time snaps back.
  const sl = game.slow;
  const wantSlow = input.slowHeld() && !p.caught;
  if (!wantSlow) { sl.lock = false; sl.forced = false; }
  if (!sl.on && wantSlow && !sl.lock && sl.meter > SLOW.MIN) { // engages the frame Shift goes down, costs a little
    sl.on = true; sl.onAt = game.time; sl.k = SLOW.K; sl.meter = Math.max(0, sl.meter - SLOW.COST);
    audio.slowIn && audio.slowIn(); game.flash = Math.max(game.flash, 0.12); game.flashCol = [0.3, 1, 0.45]; game.used.slow = (game.used.slow || 0) + 1;
  }
  if (sl.on && (!wantSlow || sl.meter <= 0)) {
    sl.on = false; audio.slowOut && audio.slowOut();
    if (sl.meter <= 0) { sl.lock = true; audio.emptyMeter && audio.emptyMeter(); }
  }
  if (sl.on) { sl.meter = Math.max(0, sl.meter - dt / SLOW.DRAIN); sl.idle = 0; }
  else { sl.idle += dt; if (sl.idle > SLOW.DELAY) sl.meter = Math.min(1, sl.meter + dt / (game.ronin ? RONIN.REFILL : SLOW.REFILL)); }
  sl.k += ((sl.on ? SLOW.K : 1) - sl.k) * Math.min(1, dt * (sl.on ? 14 : 22));
  // the Ronin's own Sandevistan slows the whole world, Kit included, unless Kit's is on too (then both are in real time)
  const ronSande = !!(game.ronin && game.floor && roninSandeOn(game.ronin));
  const kWorld = ronSande ? Math.min(sl.k, RONIN.SANDE_K) : sl.k, pdt = ronSande && !(sl.on && game.ronin.matched) ? dt * RONIN.SANDE_K : dt; // Kit keeps real time only if he switched on during the tell
  sl.vis += ((sl.on || ronSande ? 1 : 0) - sl.vis) * Math.min(1, dt * (sl.on || ronSande ? 10 : 16));
  if (audio.setTimeScale) audio.setTimeScale(kWorld);
  if (game.finisherT > 0) game.finisherT -= dt;
  const wdt = dt * kWorld * (game.finisherT > 0 ? 0.22 + 0.78 * (1 - game.finisherT / 0.75) ** 3 : 1);
  game.wtime += wdt;

  p.slowmo = sl.on;
  if (p.graceT > 0) p.graceT -= dt;
  if (p.zapT > 0) p.zapT -= dt;
  setEnemyGlow(sl.vis > 0.3 ? 30 : 0);
  if (game.kitShove) { if ((game.kitShove.t -= dt) > 0 && !p.caught) p.vx = game.kitShove.vx; else game.kitShove = null; } // ??? shoved Kit off: carried a few frames so it reads
  // just respawned: stand still a moment so a held key doesn't walk Kit straight back into what killed him
  if (game.readyKeys) { for (const k of game.readyKeys) if (!input.held.has(k)) game.readyKeys.delete(k); }
  if (game.readyT > 0) { game.readyT -= dt; p.vx = 0; if (!p.grounded) updatePlayer(p, NOINPUT, room, dt, events, game.cam); }
  else if (game.respawnFreeze > 0) { game.respawnFreeze -= dt; p.vx = 0; }
  else if (game.staggerT > 0) { game.staggerT -= dt; updatePlayer(p, NOINPUT, room, pdt, events, game.cam); } // parried
  else updatePlayer(p, game.readyKeys && game.readyKeys.size ? GATED : input, room, pdt, events, game.cam);
  { // slash magnetism and the roll-behind grace (enemies.js MAGNET, BACKSTAB; Justin, Dec 5)
    const zid = game.zone && game.zone.id, men = game.floor ? game.enemies.filter((e) => e.zone === zid) : game.enemies;
    if (p.slash && p.slash.t === 0 && !p.slash.magTried) { p.slash.magTried = true; p.magnet = slashMagnet(p, men, room, (x, y, r) => slashHit(p, x, y, r || 0)); }
    stepMagnet(p, room, pdt);
    trackBackstab(men, p, pdt);
  }
  // one hit point: a zap or a fall is death, straight back to the start of the scene
  if (!p.caught && room.hazards && room.hazards.some((z) => !(z.arc && !z.fence && p.roll > 0) && !z.off && p.x + p.w / 2 > z.x && p.x - p.w / 2 < z.x + z.w && p.y > z.y && p.y - p.h < z.y + z.h))
    zapKill(p, events);
  // the room's bottom edge is solid to the engine (world.js), so a hole open to the last row used to be a floor Kit
  // stood on (Justin, Dec 4: "falling in is supposed to kill you"). Feet at the bottom edge = he fell out: death.
  else if (!p.caught && p.y >= room.h - 1) events.push({ type: 'die', why: '' });
  // cracked grates and shutters break under a slash or a roll
  if (room.doors) {
    const hitting = slashActive(p) || p.roll > 0 || p.invuln > 0;
    updateDoors(room, { ...p, dashT: hitting ? 1 : 0, w: p.w + (slashActive(p) ? 16 : 0) }, () => { say('CRASH!', 1); audio.land(); game.flash = 0.25; shakeBy(SHAKE.explosion); });
  }
  if (game.time > 1 && !game.floor) hint('move', 'CLICK SLASHES TOWARD THE CURSOR. HOLD SHIFT FOR SANDEVISTAN.', 5);

  // throw: right click picks up an item at Kit's feet, or throws the one in hand toward the cursor
  const aim = aimDir(p);
  if (input.throwPressed() && !p.caught) {
    if (p.held) {
      const sp = p.held === 'knife' ? 420 : 340;
      game.bullets.push({ x: p.x + aim.x * 6, y: p.y - 9 + aim.y * 6, vx: aim.x * sp, vy: aim.y * sp, owner: 'player', kind: 'throw', item: p.held, t: 0 });
      p.held = null; audio.slash && audio.slash(); game.used.throw = (game.used.throw || 0) + 1;
    } else {
      let best = null, bd = 22;
      for (const it of game.items) { const d = Math.hypot(it.x - p.x, it.y - p.y + 4); if (d < bd) { bd = d; best = it; } }
      if (!best && !(game.nothingT > 0)) { game.popups.push({ x: p.x, y: p.y - 30, s: 'NOTHING TO PICK UP', t: 0.7, c: [170, 170, 185] }); game.nothingT = 0.8; } // fun check: presses did nothing visible
      if (best) { p.held = best.kind; game.items = game.items.filter((q) => q !== best); audio.pickup(); }
    }
  }

  // the slash: kills anything it touches, sends bullets back, relights lanterns
  if (slashActive(p)) {
    // one hitFn object per slash, so props and the boss can tell slashes apart
    const hitFn = p.slash.hitFn || (p.slash.hitFn = (x, y, r) => slashHit(p, x, y, r || 0));
    const zid = game.zone && game.zone.id;
    // props first: a closed door between Kit and an enemy takes the slash (it bursts open and its panel does the
    // killing), so a brute behind a door can't block a cut that never reached him
    const ev0 = events.length;
    if (game.props) slashProps(game.props, hitFn, p.slash.dx, p.slash.dy, events);
    if (events.slice(ev0).some((ev) => ev.type === 'door')) p.slash.t = 99;
    // kill, or bounce off a parry thug / brute shield (enemies.js slashEnemies: Kit is knocked back, the slash is spent)
    if (slashActive(p)) slashEnemies(game.floor ? game.enemies.filter((e) => e.zone === zid) : game.enemies, p, hitFn, room, events);
    if (p.slash.t >= 99 || events.some((ev) => ev.type === 'parry' || ev.type === 'block')) p.slash.t = 99;
    if (slashActive(p)) {
      deflectBullets(game.bullets, hitFn, p.slash.dx, p.slash.dy, events, game.enemies.filter((e) => !e.dead && (!game.floor || e.zone === zid)), room); // aim assist: back at the man the slash points roughly toward
      for (const l of game.lanterns) if (l.cool <= 0 && hitFn(l.x, l.y, 6)) useLantern(l, p);
      if (game.boss && game.floor) slashBoss(game.boss, hitFn, p.slash.dx, p.slash.dy, p, events);
      if (game.ronin && game.floor) slashRonin(game.ronin, hitFn, p, events, game.slow.on);
    }
  }
  for (const l of game.lanterns) { l.cool = Math.max(0, l.cool - dt); if (l.cool <= 0 && !p.caught && Math.hypot(l.x - p.x, l.y - (p.y - 7)) < 13) useLantern(l, p); }

  // footsteps and splashes
  if (p.grounded && Math.abs(p.vx) > 20 && !(p.roll > 0)) {
    game.stepT -= dt * Math.abs(p.vx) / 60;
    if (game.stepT <= 0) {
      game.stepT = 0.55;
      const wet = inPuddle(p.x);
      if (wet) { audio.splash(); splash(p.x, p.y, 6); } else audio.step(wet);
    }
  }

  if (game.floor && game.nav) { // alerted men plan routes (nav.js), then the melee men on Kit's floor share him out
    spotBodies(game.enemies, room, events, game.zone.id);
    steerEnemies(game.nav, game.enemies, p, room, wdt, game.zone.id);
    coordinate(game.enemies, p, room, game.zone.id);
  }
  if (game.floor && game.props) updateCorridors(game.props, game.enemies, p, wdt, events, game.zone.id); // alerted men change storeys
  for (const e of game.enemies) {
    if (e.hidden) continue; // inside a corridor
    if (game.floor && !e.dead && e.zone !== game.zone.id) continue; // only the current zone's enemies act
    e.offscreen = e.x < game.cam.x + 24 || e.x > game.cam.x + W - 24 || e.y - e.h < game.cam.y + 8 || e.y > game.cam.y + H - 8; // shooters fire only once clearly in frame
    if (e.lesson && game.lesson && !e.dead) { lessonGunman(e, p, wdt, events); continue; } // the 1-1 deflect teacher: scripted, harmless
    updateEnemy(e, p, room, wdt, events, game.wtime, game.bullets);
  }
  const shots = game.props ? game.bullets.filter((b) => b.owner === 'player').map((b) => [b, b.x, b.y]) : null;
  updateBullets(game.bullets, game.enemies, room, p, wdt, events);
  updateLesson(p, events);
  updateMoveLesson(p, events, room);
  if (shots) for (const [b, x0, y0] of shots) { // a shot Kit sent back (or threw) throws levers, cuts cables, drops signs (Dec 4 slow-time pass)
    if (shotProps(game.props, x0, y0, b.x, b.y, events)) { const i = game.bullets.indexOf(b); if (i >= 0) game.bullets.splice(i, 1); }
  }
  if (game.props) updateProps(game.props, { room, player: p, enemies: game.enemies, bullets: game.bullets, wtime: game.wtime }, wdt, events);
  if (game.props && game.zone && aliveCount(game.enemies, game.zone.id) === 0) failsafeProps(game.props); // every man down: a failsafe lever throws itself
  if (game.boss && game.floor) updateBoss(game.boss, { room, player: p, bullets: game.bullets, enemies: game.enemies, wtime: game.wtime, meter: game.slow.meter, items: game.items }, wdt, events);
  if (game.ronin && game.floor) updateRonin(game.ronin, { room, player: p, slow: game.slow, time: game.time }, roninRealTime(game.ronin) ? dt : wdt, events); // his own time runs at real speed
  if (audio.musicScene) audio.musicScene(game.state === 'play' && game.boss && !game.boss.dead ? 'boss' : game.state === 'play' && game.ronin && !game.ronin.gone ? 'ronin' : 'main'); // Justin, Dec 4: Death Racer for the boss, Into the Void for the Ronin
  if (audio.setChase) audio.setChase(game.enemies.some((e) => !e.dead && (e.state === 'fight' || e.state === 'chase')));

  // pickups (coins only now; every move is there from the start)
  for (const k of game.pickups) {
    if (k.taken || Math.abs(p.x - k.x) > 8 || Math.abs(p.y - k.y) > 14) continue;
    k.taken = true; audio.pickup();
    if (k.kind === 'coins') game.coins += k.amount || 25; // no cash on screen (Justin, Dec 3)
  }
  // checkpoints
  if (!game.floor) for (const cp of room.checkpoints) if (Math.abs(p.x - cp.x) < 20 && Math.abs(p.y - cp.y) < 24) setCheckpoint(cp);
  // exits: rectangles that lead to another room
  if (game.exitLock && (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space'].some((k) => input.pressed.has(k)) || game.time - game.arrivedAt > 3)) game.exitLock = false;
  for (const ex of game.floor ? [] : room.exits || []) { // a floor ignores room exits
    // an exit right beside the arrival spot waits for a fresh key press, so a held direction can't carry Kit through two doors
    if (game.exitLock && game.arrivalAt && Math.hypot(clamp(game.arrivalAt.x, ex.x0, ex.x1) - game.arrivalAt.x, clamp(game.arrivalAt.y, ex.y0, ex.y1) - game.arrivalAt.y) < 64) continue;
    const inside = p.x >= ex.x0 && p.x <= ex.x1 && p.y >= ex.y0 - 1 && p.y - p.h <= ex.y1 + 1;
    if (ex.digit && ex.digit === game.arrivedVia) { if (!inside && game.time - game.arrivedAt > 0.6) game.arrivedVia = null; continue; } // no bouncing straight back
    if (inside) { goTo(ex.to, ex.entry); break; }
  }
  if (room.hooks && room.hooks.update) room.hooks.update(api, dt, events);

  for (const ev of events) {
    if (ev.type === 'jump' || ev.type === 'walljump') audio.jump();
    if (ev.type === 'land') { audio.land(); if (inPuddle(ev.x)) { splash(ev.x, ev.y, 10); audio.splash(); } }
    if (ev.type === 'roll' || ev.type === 'dash') { if (audio.dash) audio.dash(ev.type); else audio.slide(); }
    if (ev.type === 'slash') { audio.slash ? audio.slash() : audio.slide(); game.used.slash = (game.used.slash || 0) + 1; (game.whiffs || (game.whiffs = [])).push({ a: Math.atan2(ev.dy || 0, ev.dx || 1), t: SWING_T }); } // Dec 4 cold play: a miss showed nothing
    if (ev.type === 'alert') {
      if (!ev.quiet) audio.alert();
      if (ev.e && ev.e.alarm && game.props) alarmProps(game.props, ev.e.alarm, events); // a lookout: his alarm shutters roll down
      if (ev.e && !ev.aggro) alertNearby(game.enemies, ev.e, room, events);
      if (ev.e && ev.e.group != null) for (const o of game.enemies) { // a group notices together (stage defs: group: '<name>')
        if (o === ev.e || o.dead || o.group !== ev.e.group || o.state !== 'patrol' || (game.floor && o.zone !== ev.e.zone)) continue;
        o.state = 'notice'; o.timer = ev.e.timer ?? 0.07; o.facing = Math.sign(p.x - o.x) || o.facing; o.hunt = true;
        events.push({ type: 'alert', e: o, aggro: true, quiet: true });
      }
    }
    if (ev.type === 'enemyZapped') { sparks(ev.x, ev.y, 16, [150, 230, 255]); game.rings.push({ x: ev.x, y: ev.y, t: 0.22 }); if (audio.zap) audio.zap(); game.popups.push({ x: ev.x, y: ev.y - 16, s: 'ZAPPED', t: 0.7, c: [150, 230, 255] }); }
    if (ev.type === 'lessonHit') { sparks(ev.x, ev.y, 6, [255, 200, 160]); if (game.lesson) game.lesson.hits++; }
    if (ev.type === 'shoot') { if (audio.gunshot) audio.gunshot(ev); for (const e of game.enemies) if (!game.floor || e.zone === game.zone.id) hearShot(e, ev.x, ev.y, room); }
    if (ev.type === 'deflect') { recEvent('deflect', ev.x ?? p.x, ev.y ?? p.y - 10, ev.dx ?? p.facing, ev.dy ?? 0); game.popups.push({ x: ev.x ?? p.x, y: (ev.y ?? p.y - 10) - 12, s: 'RETURNED', t: 0.7, c: [140, 230, 255] }); game.rings.push({ x: ev.x ?? p.x, y: ev.y ?? p.y - 10, t: 0.22 }); if (audio.deflect) audio.deflect(); hitPause(0.05); sparks(ev.x, ev.y, 8, [255, 240, 160]); }
    if ((ev.type === 'parry' || ev.type === 'block') && ev.e && !events.some((q) => q.type === 'stagger' && q.e === ev.e)) { // say what happened and what works (floor 4 fun check: three slashes, no idea why)
      game.popups.push({ x: ev.x ?? p.x, y: (ev.y ?? p.y) - 18, s: ev.type === 'parry' ? 'PARRIED' : 'BLOCKED', t: 0.6, c: ev.type === 'parry' ? [255, 220, 120] : [170, 220, 255] });
      game.rings.push({ x: ev.x ?? p.x, y: ev.y ?? p.y, t: 0.22 });
    }
    if (ev.type === 'parry' || ev.type === 'block') { hitPause(HITSTOP_PARRY); if (audio.deflect) audio.deflect(); sparks(ev.x ?? p.x, ev.y ?? p.y - 10, 10, ev.type === 'parry' ? [255, 220, 120] : [200, 220, 255]); game.staggerT = Math.max(game.staggerT || 0, 0.35); }
    if (ev.type === 'propKill' && ev.e) ev.e.styleTag = 'ENVIRONMENT';
    if (ev.type === 'propKill' && ev.e) killEnemy(ev.e, ev.dx || 0, ev.dy || 0, events);
    if (ev.type === 'noise') for (const e of game.enemies) if (!e.dead && (!game.floor || e.zone === game.zone.id)) hearNoise(e, ev.x, ev.y, ev.r || 140);
    if (ev.type === 'shake' && (ev.k || ev.amount || ev.v || 3) >= 3) shakeBy(SHAKE.explosion);
    if (ev.type === 'bossHit') { recEvent('boss', ev.x ?? p.x, ev.y ?? p.y - 10, p.slash ? p.slash.dx : p.facing, p.slash ? p.slash.dy : 0); hitPause(0.08); shakeBy(SHAKE.boss); sparks(ev.x ?? p.x, ev.y ?? p.y - 10, 14, [255, 230, 200]); if (audio.kill) audio.kill(); }
    if (ev.type === 'bossBlock') {
      game.popups.push({ x: ev.x ?? p.x, y: (ev.y ?? p.y) - 18, s: 'BLOCKED', t: 0.6, c: [170, 220, 255] }); game.rings.push({ x: ev.x ?? p.x, y: ev.y ?? p.y, t: 0.22 });
    }
    if (ev.type === 'drop' && ev.item) game.items.push(ev.item);
    if (ev.type === 'shake' && (ev.k || ev.amount || ev.v || 3) >= 3) shakeBy(SHAKE.explosion); // tells and skids don't shake
    if (ev.type === 'bossGib') { // the last cut: he comes apart. Blood every way, a red flash, the wettest gore there is
      for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; bloodSpray(blood, ev.x, ev.y + (i % 3 - 1) * 10, Math.cos(a), Math.sin(a) - 0.4, 70, 1.6); }
      sparks(ev.x, ev.y, 30, [255, 120, 110]); game.rings.push({ x: ev.x, y: ev.y, t: 0.3 });
      if (audio.splat) { audio.splat(1.6); audio.splat(1.2); } if (audio.gunshot) audio.gunshot();
    }
    if (ev.type === 'roninHit') { // they bounce apart; in Kit's slow time the slow snaps off and he must let go of Shift (Justin, Dec 3)
      hitPause(HITSTOP_BOSS); sparks(ev.x, ev.y, 16, [200, 250, 255]);
      if (audio.kill) audio.kill(); if (audio.deflect) audio.deflect();
      if (ev.slow && game.slow.on) { game.slow.on = false; game.slow.lock = true; game.slow.forced = true; if (audio.slowOut) audio.slowOut(); game.flash = Math.max(game.flash, 0.25); game.flashCol = [0.4, 1, 1]; }
    }
    if (ev.type === 'roninBlock') { sparks(ev.x, ev.y, 8, [255, 240, 170]); if (audio.deflect) audio.deflect(); }
    if (ev.type === 'roninOpen') { game.flash = Math.max(game.flash, ev.parried ? 0.22 : 0.12); game.flashCol = [1, 0.95, 0.85]; }
    if (ev.type === 'roninSlowEnd') { if (audio.slowOut) audio.slowOut(); }
    if (ev.type === 'roninJump' || ev.type === 'roninKick') { if (audio.jump) audio.jump(); }
    if (ev.type === 'roninClash') { sparks(ev.x, ev.y, 12, [255, 240, 170]); game.rings.push({ x: ev.x, y: ev.y, t: 0.2 }); if (audio.deflect) audio.deflect(); hitPause(0.05); }
    if (ev.type === 'roninSlowTell') { game.flash = Math.max(game.flash, 0.28); game.flashCol = [0.3, 0.95, 1]; if (audio.roninTell) audio.roninTell(); } // Dec 4: the whole screen blinks aqua at the tell
    if (ev.type === 'roninSlow') {
      game.flash = Math.max(game.flash, 0.18); game.flashCol = [0.3, 0.95, 1]; if (audio.slowIn) audio.slowIn();
    }
    if (ev.type === 'roninMatched') { game.flash = 0.3; game.flashCol = [0.5, 1, 0.8]; game.rings.push({ x: ev.x, y: ev.y, t: 0.25 }); if (audio.deflect) audio.deflect(); } // Kit made the window: both in real time
    if (ev.type === 'roninParryKit') { game.staggerT = Math.max(game.staggerT || 0, ev.stagger); }
    if (ev.type === 'roninSlash') { if (audio.slash) audio.slash(); }
    if (ev.type === 'roninDash' || ev.type === 'roninRoll') { if (audio.dash) audio.dash(); }
    if (ev.type === 'roninParting') { game.hitstop = 0.25; shakeBy(SHAKE.boss); game.flash = 0.4; game.flashCol = [0.5, 1, 1]; if (audio.deflect) audio.deflect(); }
    if (ev.type === 'roninGone') game.roninEndT = 1.4;
    if (ev.type === 'roninDaze') { game.flash = Math.max(game.flash, 0.22); game.flashCol = [1, 0.95, 0.85]; sparks(ev.x, ev.y, 12, [255, 240, 200]); game.rings.push({ x: ev.x, y: ev.y, t: 0.22 }); if (audio.deflect) audio.deflect(); hitPause(0.06); }
    if (ev.type === 'roninShove') { game.kitShove = { vx: p.vx, t: 0.18 }; game.staggerT = Math.max(game.staggerT || 0, 0.18); game.rings.push({ x: ev.x, y: ev.y, t: 0.25 }); if (audio.land) audio.land(); }
    if (ev.type === 'roninFreeze') { game.flash = 0.45; game.flashCol = [0.85, 1, 1]; game.rings.push({ x: ev.x, y: ev.y, t: 0.3 }); if (audio.slowIn) audio.slowIn(); if (audio.setTimeScale) audio.setTimeScale(0.05); } // Kit's swing on him: time stops
    if (ev.type === 'bossDead' && game.floor) { game.hitstop = 0.2; shakeBy(SHAKE.boss); game.flash = 0.5; game.flashCol = [1, 0.9, 0.8]; game.bossEndT = 2.6; }
    if (ev.type === 'spawn' && game.zone) { // the Collector's door men step inside out of the door glare and come in hunting
      for (const d of ev.defs || []) { const e = createEnemy({ ...d, x: d.x + (d.face || 1) * 26 }); e.zone = game.zone.id; e.spawned = true; e.state = 'notice'; e.timer = 0.5; e.hunt = true; game.enemies.push(e); }
      game.flash = Math.max(game.flash, 0.25); game.flashCol = [1, 0.15, 0.2];
    }
    if (ev.type === 'bossMissile') { sparks(ev.x, ev.y, 6, [255, 180, 90]); if (audio.missile) audio.missile(); }
    if (ev.type === 'bossMissileTell') { if (audio.alert) audio.alert(); }
    if (ev.type === 'bossMissileLock') { if (audio.lockOn) audio.lockOn(); }
    if (ev.type === 'bossMissileBoom') { sparks(ev.x, ev.y, 18, [255, 190, 110]); game.rings.push({ x: ev.x, y: ev.y, t: 0.3 }); shakeBy(SHAKE.explosion); if (audio.boom) audio.boom(); }
    if (ev.type === 'bossMineHit') { sparks(ev.x, ev.y, 24, [255, 200, 110]); game.rings.push({ x: ev.x, y: ev.y, t: 0.3 }); game.flash = Math.max(game.flash, 0.3); game.flashCol = [1, 0.7, 0.4]; if (audio.gunshot) audio.gunshot(); }
    if (ev.type === 'bossStun') { game.rings.push({ x: ev.x ?? p.x, y: ev.y ?? p.y, t: 0.22 }); }
    if (ev.type === 'spark') sparks(ev.x, ev.y, 5, [255, 200, 120]);
    if (ev.type === 'doorBang') { // pounding from behind a shut door: dust off the shutter, a thud you feel
      if (ev.burst) shakeBy(SHAKE.explosion); sparks(ev.x, ev.y, ev.burst ? 12 : 3, [150, 140, 130]); // a thud alone doesn't shake
      if (audio.land) audio.land();
    }
    if (ev.type === 'spark' && ev.item) { // a thrown item that hit a wall shatters where you can see it (fresh player: "it just vanished")
      sparks(ev.x, ev.y, 10, ev.item === 'knife' ? [220, 230, 240] : [150, 230, 190]);
      game.rings.push({ x: ev.x, y: ev.y, t: 0.18 });
      game.popups.push({ x: ev.x, y: ev.y - 8, s: 'SMASH', t: 0.5, c: [190, 200, 210] });
    }
    if (ev.type === 'enemyDown' && game.floor && game.combo) scoreKill(ev, p);
    if (ev.type === 'enemyDown') {
      if (ev.e) aggroAll(game.enemies, ev.e, p, events, game.floor && game.zone ? game.zone.id : null, room); // one goes down: the men who saw it wake up
      game.kills++; game.used.kill = (game.used.kill || 0) + 1;
      if (audio.kill) audio.kill(); else audio.coin();
      hitPause(HITSTOP_KILL);
      shakeBy(SHAKE.kill); game.flash = Math.max(game.flash, 0.08); game.flashCol = [0.9, 0.85, 1];
      if (ev.e && FAIR_KINDS.has(ev.e.kind)) game.bullets = game.bullets.filter((b) => !(b.owner === 'enemy' && b.from === ev.e)); // fairness (rec 6)
      refillDash(p); // kills don't refill the Sandevistan (Justin, Dec 3): it only recharges after Shift is let go
      const ex = ev.x ?? ev.e.x, ey = ev.y ?? ev.e.y - 16, loot = 5 + ((game.kills * 7) % 11);
      sparks(ex, ey, 16, [170, 230, 255]);
      if (!game.floor) game.coins += loot; // kept internally for the old free roam; nothing on screen
      bloodSpray(blood, ex, ey, ev.dx || p.facing, ev.dy || 0, ev.e && ev.e.kind === 'brute' ? 110 : 80);
      // a kill: sparks and a small ring at the hit. No full-screen bleach or cut line (Justin, Dec 4: "remove that impact frame", it gave him a headache)
      const kdx = ev.dx || p.facing, kdy = ev.dy || 0;
      recEvent('kill', ex, ey, kdx, kdy);
      game.rings.push({ x: ex, y: ey, t: 0.22 });
    }
    if (ev.type === 'walljump' || ev.type === 'roll') game.used[ev.type] = (game.used[ev.type] || 0) + 1;
    if ((ev.type === 'die' || ev.type === 'killPlayer') && game.floor && game.state === 'play' && !p.caught) {
      if (ev.type === 'killPlayer' && p.graceT > 0 && !ev.hazard) continue; // safe entry (enemies only: a pit still kills)
      killKit(ev); continue;
    }
    if ((ev.type === 'die' || ev.type === 'killPlayer') && game.state === 'play' && !p.caught) {
      game.state = 'caught'; game.caughtT = ev.type === 'die' ? 0.5 : 0.9; game.flash = 0.45; game.flashCol = [0.6, 0.05, 0.12];
      bloodSpray(blood, p.x, p.y - 8, ev.by ? Math.sign(p.x - ev.by.x) || 1 : 0, ev.by ? -0.3 : -1, 40, 0.8);
      p.caught = true; shakeBy(SHAKE.death); game.slow.on = false; game.deaths = (game.deaths || 0) + 1;
      if (audio.death) audio.death(); else audio.caught();
      if (ev.why) say(ev.why, 0.6); else if (ev.type === 'killPlayer') say('DEAD', 1.0); // free roam only
    }
  }
  for (const ev of events) {
    if (ev.type === 'thud' && ev.e && ev.e.koT < 1.2) { bloodSplat(blood, ev.x, ev.y, 6); if (audio.splat && !ev.e.splatted) { ev.e.splatted = true; audio.splat(0.45); } } // the body hits the floor: a wet slap, once
    if (ev.type === 'bleed') bloodSpray(blood, ev.x, ev.y, ev.dx || 0, ev.dy || -1, 5, 0.5); // a cut body piece spurting
  }
  updateBlood(blood, room, wdt, game.enemies);
  if (game.bossEndT > 0 && (game.bossEndT -= dt) <= 0 && game.floor && game.zone) nextZone(); // boss down: floor results, then the ending
  if (game.roninEndT > 0 && (game.roninEndT -= dt) <= 0) { game.ronin = null; endGame(); } // endGame records the win // he ran off: the game ends
  // clear-all opens the gate; walking into the next rect hands over to the next zone (or ends the floor)
  if (game.floor && game.zone && game.state === 'play' && !p.caught && !game.ended) {
    checkClear(false);
    if (game.zone.cleared && game.zone.def.next && inRect(p, game.zone.def.next)) nextZone();
    // a breather (no gate) has no fail state, so a long fall out of its box silently cost the player whole zones
    // (fun check 2-5: "fell all the way back to the 2-1 street"). Land well below the box: back to its entry.
    const zd = game.zone && game.state === 'play' ? game.zone.def : null; // nextZone() above may have ended the stage (results/replay): no zone then
    if (zd && !zd.gate && zd.box && zd.entry && p.grounded && p.y > zd.box.y1 + 48) {
      p.x = zd.entry.x; p.y = zd.entry.y; p.vx = 0; p.vy = 0; snapCamera(); game.spawnPulse = 1.4;
    }
  }
  game.prompts = computePrompts(p, room);
  updateParticles(dt);
  updateCamera(dt);
  if (game.msgT > 0) game.msgT -= dt;
  if (game.combo) { if (game.combo.t > 0) game.combo.t -= dt; if (game.combo.pop > 0) game.combo.pop -= dt * 6; }
  if (game.miss) { game.miss.t -= dt; if (game.miss.t <= 0) game.miss = null; }
  if (game.titleCard) {
    // a floor title gets out of the way once Kit moves (fun check: it covered the first fights)
    if (game.titleCard.fast && game.titleCard.t < 2.6 && game.player && Math.abs(game.player.vx) > 10) game.titleCard.t = Math.min(game.titleCard.t, 0.5);
    game.titleCard.t -= dt; if (game.titleCard.t <= 0) game.titleCard = null;
  }
  if (game.state === 'play' && game.floor) recFrame();
  input.endStep();
}

// Contextual prompts: which move matters right now, with its key. Each teaching prompt retires after 3 uses.
// Tests read game.prompts (ids) to check the right move is taught at the right moment.
function computePrompts(p, room) {
  const out = [];
  if (game.state !== 'play' || p.caught) return out;
  const teach = (id) => (game.used[id] || 0) < 3;
  // the basic slash / slow-time key boxes are floor 1-2 teaching; later they sat on top of Kit in fights (fun check)
  const near = (!game.floor || game.floor.n <= 2) && game.enemies.some((e) => !e.dead && Math.abs(e.x - p.x) < 120 && Math.abs(e.y - p.y) < 40);
  if (near && teach('kill') && teach('slash')) out.push({ id: 'slash', x: p.x, y: p.y - 24, keys: ['CLICK'], text: 'SLASH' });
  if (p.held && teach('throw')) out.push({ id: 'throw', x: p.x, y: p.y - 24, keys: ['R-CLICK'], text: 'THROW' });
  else if (!p.held && game.items.some((it) => Math.hypot(it.x - p.x, it.y - p.y + 4) < 22)) out.push({ id: 'pickup', x: p.x, y: p.y - 24, keys: ['R-CLICK'], text: 'PICK UP' });
  if (p.abilities.walljump && !p.grounded && p.wallDir && teach('walljump'))
    out.push({ id: 'walljump', x: p.x, y: p.y - 24, keys: ['W'], text: 'WALL JUMP' });
  if (p.grounded && !(p.roll > 0)) {
    const ahead = p.x + p.facing * 5;
    const blockedTall = overlapsSolid(room, ahead, p.y, p.w, T.HIT_H);
    const lowGap = blockedTall && !overlapsSolid(room, ahead, p.y, p.w, T.SLIDE_H) && !overlapsSolid(room, ahead + p.facing * 10, p.y, p.w, T.SLIDE_H) && overlapsSolid(room, ahead, p.y + 3, p.w, 2);
    if (lowGap && !game.floor) out.push({ id: 'slide', x: p.x, y: p.y - 24, keys: ['S'], text: 'ROLL UNDER' }); // floors: no strategy hints (Justin, Dec 3)
  }
  for (const d of game.floor ? [] : room.doors || []) { // the old free-roam grates aren't part of a floor's lesson
    if (d.open) continue;
    const nearD = d.cells.some(([x, y]) => Math.abs(x * 8 + 4 - p.x) < 28 && Math.abs(y * 8 + 4 - (p.y - 7)) < 28);
    if (!nearD) continue;
    out.push({ id: 'smash', x: p.x, y: p.y - 24, keys: ['CLICK'], text: 'SLASH IT OPEN' });
    break;
  }
  return out.slice(0, 1);
}

function titleCam(dt) {
  const r = game.room;
  game.cam.x = clamp(20 + Math.sin(game.time * 0.05) * 30, 0, r.w - W);
  game.lights = allLights();
  updateParticles(dt);
}

// Camera. Built from Itay Keren's GDC 2015 talk "Scroll Back: The Theory and Practice of Cameras in Side-Scrollers"
// (camera window, forward focus, platform snapping, smoothing, curb camera motion) and Celeste's published Player.cs
// (one smoothing step toward a target clamped to the room, no camera motion it doesn't need).
// - horizontal: a camera window of +-DZ px (Kit can step, swing and feint inside it and nothing moves); a lead of up to
//   LOOK px toward the way Kit is heading, EARNED BY GROUND COVERED (LEAD px of lead per px run), so while it builds the
//   camera moves at most 1 + LEAD times Kit's speed, and it only starts crossing over after TURN_PX px the other way;
//   standing, aiming and slashing in place hold it. Then a critically damped follow (no overshoot, no wobble).
// - vertical: platform snapping. The camera holds the floor Kit last stood on and only moves when he lands on a new
//   one, or when a fall or a climb takes him near the top or bottom of the screen;
// - the zone and room limits clamp the TARGET, so at an edge the spring settles instead of fighting a clamp;
// - shake is light and capped (SHAKE in render).
// History: Dec 4 (Justin: "i feel really dizzy") the old speed-based look-ahead flipped side on every turn. Dec 4 pm
// ("the camera isnt catching up") the springs got quicker. Dec 5 ("i want the camera to be more natural"): the lead was
// built by time, so every turn swung the full 152 px of lead across in ~0.4 s and the view moved at 2.2x Kit's run
// speed (398 px/s, path 1.56x Kit's); a fight on the spot dragged it 106 px with 3 direction changes. Now 261 px/s,
// 1.15x, and 41 px with none, with the same picture ahead at a run. tools/e2e-camera.mjs measures all of it.
const CAM = { DZ: 22, LOOK: 98, LEAD: 0.45, TURN_PX: 48, JUMP_PX: 40, X_T: 0.12, Y_T: 0.26, PRE: 0.08, PRE_Y: 0.12, ANCHOR: 0.62, TOP: 0.3, BOTTOM: 0.8, FALL: 40 };
// Critically damped spring toward target (Game Programming Gems 4, 'Critically Damped Ease-In/Ease-Out Smoothing'),
// stable at any dt. Returns [position, velocity].
function smoothDamp(cur, target, vel, t, dt) {
  const w = 2 / t, x = w * dt, k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const ch = cur - target, tmp = (vel + w * ch) * dt;
  return [target + (ch + tmp) * k, (vel - w * tmp) * k];
}
function updateCamera(dt) {
  if (game.freezeCam) return;
  const p = game.player, r = game.room;
  if (!game.camS) snapCamera();
  const S = game.camS;
  // look-ahead, earned by ground covered (not by time or speed): every px Kit moves the way he is heading adds LEAD px
  // of lead, up to LOOK. So the camera can only outpace Kit by LEAD (x1.4) while it builds, a turn needs TURN_PX of
  // ground the other way before the lead starts to cross over, and standing, aiming or swinging in place moves nothing.
  const mx = p.x - S.px; S.px = p.x;
  if (mx && Math.abs(mx) < CAM.JUMP_PX) {
    const d = Math.sign(mx);
    if (d !== S.dir) { S.back += Math.abs(mx); if (S.back >= CAM.TURN_PX) { S.dir = d; S.back = 0; } }
    if (d === S.dir) { S.back = 0; S.look = clamp(S.look + mx * CAM.LEAD, -CAM.LOOK, CAM.LOOK); }
  }
  // camera window: Kit (plus his lead) moves DZ px either side before the camera does anything
  const fx = p.x + S.look;
  if (fx > S.cx + CAM.DZ) S.cx = fx - CAM.DZ; else if (fx < S.cx - CAM.DZ) S.cx = fx + CAM.DZ;
  // platform snapping: hold the last floor; move for a new floor, a long fall, or Kit near the top/bottom edge
  if (p.grounded) S.floorY = p.y;
  else if (p.y > S.floorY + CAM.FALL) S.floorY = p.y;
  const top = game.cam.y + H * CAM.TOP, bottom = game.cam.y + H * CAM.BOTTOM;
  let ay = S.floorY;
  if (p.y - 20 < top) ay = Math.min(ay, p.y - 20 + H * (CAM.ANCHOR - CAM.TOP));
  if (p.y > bottom) ay = Math.max(ay, p.y - H * (CAM.BOTTOM - CAM.ANCHOR));
  let tx = clamp(S.cx - W / 2, 0, r.w - W);
  let ty = clamp(ay - H * CAM.ANCHOR, 0, Math.max(0, r.h - H));
  const bx = game.floor && game.zone && game.zone.def.box;
  // camera stays inside the zone, unless Kit has left its box (dropped back into the zone before): then it follows him
  // (floor 4 fun check: falling back from 4-3 into 4-2 left Kit walking around off screen)
  const inside = bx && p.x >= bx.x0 - 8 && p.x <= bx.x1 + 8 && p.y - 20 <= bx.y1 && p.y >= bx.y0 - 8;
  if (inside) ({ x: tx, y: ty } = clampCam(S.cx - W / 2, ay - H * CAM.ANCHOR, bx, r));
  // two springs in a row: the target itself is eased first (PRE), so when it starts moving (a new floor, a fall past the
  // bottom band) the camera's acceleration ramps up instead of stepping, and that step is what the eye reads as a lurch
  if (S.tx == null) { S.tx = tx; S.ty = ty; S.tvx = 0; S.tvy = 0; }
  [S.tx, S.tvx] = smoothDamp(S.tx, tx, S.tvx, CAM.PRE, dt);
  [S.ty, S.tvy] = smoothDamp(S.ty, ty, S.tvy, CAM.PRE_Y, dt);
  [game.cam.x, S.vx] = smoothDamp(game.cam.x, S.tx, S.vx, CAM.X_T, dt);
  [game.cam.y, S.vy] = smoothDamp(game.cam.y, S.ty, S.vy, CAM.Y_T, dt);
  // Kit never leaves the frame, whatever the springs are doing (a fast fall into a pit, a long dash)
  const kx = clamp(game.cam.x, p.x - W + 16, p.x - 16), ky = clamp(game.cam.y, p.y - H + 4, p.y - 34);
  if (kx !== game.cam.x) { game.cam.x = kx; S.vx = 0; }
  if (ky !== game.cam.y) { game.cam.y = ky; S.vy = 0; }
  game.cam.x = clamp(game.cam.x, 0, Math.max(0, r.w - W)); game.cam.y = clamp(game.cam.y, 0, Math.max(0, r.h - H));
}
// Screen shake (coordinator, Dec 4): light, and only for kills, explosions and boss hits. Nothing on swings, landings,
// gunfire, deflects, parries or tells. Values are the max offset in px; render caps any shake at SHAKE.CAP.
const SHAKE = { kill: 1.5, death: 2, explosion: 2, boss: 2, CAP: 2 };
const shakeBy = (v) => { game.shake = Math.max(game.shake, v); };

function splash(x, y, n) {
  for (let i = 0; i < n; i++) game.particles.push({ x: x + (R() - 0.5) * 6, y: y - 1, vx: (R() - 0.5) * 60, vy: -40 - R() * 70, t: 0.35 + R() * 0.2, c: [150, 160, 190] });
}

function updateParticles(rdt) {
  const room = game.room, cam = game.cam, dt = rdt * game.slow.k;
  game.shake = Math.max(0, game.shake - rdt * 18);
  game.hitFlash = Math.max(0, game.hitFlash - rdt * 20);
  if (game.deathMark && game.state !== 'rewind') game.deathMark.t -= rdt;
  if (game.gateHintT > 0) game.gateHintT -= rdt;
  if (game.nothingT > 0) game.nothingT -= rdt;
  if (game.spawnPulse > 0) game.spawnPulse -= rdt;
  if (game.hitRay && (game.hitRay.t -= rdt) <= 0) game.hitRay = null;
  for (const r of game.rings) r.t -= rdt; game.rings = game.rings.filter((r) => r.t > 0);
  if (game.whiffs) { for (const w of game.whiffs) w.t -= dt; game.whiffs = game.whiffs.filter((w) => w.t > 0); }
  // rain splashes on surfaces open to the sky (room.splashLines: [x0, x1, y]) and drips off edges (room.drips: [x0, x1, y, yEnd])
  const lines = (room.splashLines || []).filter((l) => l[1] > cam.x && l[0] < cam.x + W && l[2] > cam.y && l[2] < cam.y + H);
  for (let i = 0; i < 6 && lines.length; i++) {
    const l = lines[Math.floor(R() * lines.length)];
    const x = Math.max(l[0], cam.x) + R() * (Math.min(l[1], cam.x + W) - Math.max(l[0], cam.x));
    game.particles.push({ x, y: l[2] - 0.5, vx: (R() - 0.5) * 20, vy: -20 - R() * 30, t: 0.12 + R() * 0.1, c: [120, 130, 160] });
  }
  if (room.drips && room.drips.length && R() < 0.35) {
    const e = room.drips[Math.floor(R() * room.drips.length)];
    game.particles.push({ x: e[0] + R() * (e[1] - e[0]), y: e[2], vx: 0, vy: 30, t: 1.5, c: [140, 150, 180], drip: true, yEnd: e[3] });
  }
  for (const q of game.particles) {
    q.t -= dt; q.vy += 500 * dt; q.x += q.vx * dt; q.y += q.vy * dt;
    if (q.drip && q.y >= q.yEnd) { q.t = 0; }
  }
  game.particles = game.particles.filter((q) => q.t > 0);
  for (const pp of game.popups) { pp.t -= rdt; pp.y -= rdt * 14; }
  game.popups = game.popups.filter((q) => q.t > 0);
}

// ---------- drawing ----------
const WHITE = [235, 230, 225], DIM = [140, 135, 150], YEL = [255, 210, 90], RED = [255, 70, 80], MAG = [255, 110, 210];

// No words during play (Justin, Dec 4: "you dont need text for that. pretty much nothing needs text in this game").
// Popups (RETURNED, PARRIED, ZAPPED...), hints and callouts, key prompts, area title cards, the combo tag and the
// meter's label are still set in game state (tests read them) but never drawn. Menus, pause, the controls card,
// results, the replay chrome, the restart prompt and the boss bar keep their text. Flip to true to bring words back.
const WORDS = false;
function drawHud() {
  const p = game.player;
  if (game.state === 'title') {
    const t = 'SANDY';
    // big title: 2x scaled text
    const tw = textWidth(t) * 3;
    bigText(hud, t, Math.floor((W - tw) / 2), 14, 3, [255, 150, 225]);
    const s = 'CAN YOU SURVIVE THE NIGHT?'; // Justin, Dec 5: "just say 'can you survive the night?'"
    if (!game.menu || game.menu.page !== 'board') drawText(hud, s, Math.floor((W - textWidth(s)) / 2), 40, DIM); // the board page needs the room
    drawMenu();
    if (game.menu && game.menu.page === 'main') scores.drawOverall(ui, OVERALL.x, OVERALL.y, OVERALL.w, OVERALL.rows, true);
    if (game.menu && game.menu.page === 'board') { const b = BOARDS.find((q) => q.key === (game.menu.shown ?? 'run')) || BOARDS[0]; scores.drawBoard(ui, b.key, b.t, BOARD_PANEL.x, BOARD_PANEL.y, BOARD_PANEL.w); }
    scores.drawWelcome(ui);
    scores.drawEntry(ui);
    drawCrosshair(null);
    return;
  }
  drawMeter();
  drawEnemiesLeft();
  drawTeach();
  if (WORDS) for (const q of game.prompts) drawPrompt(q);
  if (WORDS) for (const q of game.popups) drawText(hud, q.s, Math.round(q.x - game.cam.x - textWidth(q.s) / 2), Math.round(q.y - game.cam.y), q.c || YEL, Math.min(255, q.t * 400));
  if (WORDS && game.titleCard) { // area title card: fades in and out near the top
    const tc = game.titleCard, a = clamp(Math.min(tc.t, 3.2 - tc.t + (tc.small ? 1.4 : 0)) * 2, 0, 1);
    // fade by opacity over a dark band, not by darkening the colour (fun check: the first screen read dark-on-dark)
    if (tc.small) drawText(hud, tc.s, Math.floor((W - textWidth(tc.s)) / 2), 44, DIM, Math.round(255 * a));
    else if (a > 0.05) {
      const tw = textWidth(tc.s) * 2, oy = (game.boss || game.ronin) && game.floor ? 62 : 18; // under the boss bar and the big meter (Dec 4 pm)
      hud.rect(0, 25 + oy, W, 33, [6, 4, 12], Math.round(130 * a));
      hud.rect(Math.floor((W - tw) / 2) - 6, 57 + oy, tw + 12, 1, [255, 150, 225], Math.round(120 * a));
      bigText(hud, tc.s, Math.floor((W - tw) / 2), 30 + oy, 2, [255, 150, 225], Math.round(255 * a));
      if (tc.sub) drawText(hud, tc.sub, Math.floor((W - textWidth(tc.sub)) / 2), 47 + oy, [200, 190, 215], Math.round(255 * a));
    }
  }
  if (game.msgT > 0 && game.msg && (WORDS || game.ended)) {
    const big = game.msg === 'CAUGHT' || game.msg === 'DEAD';
    if (big) bigText(hud, game.msg, Math.floor((W - textWidth(game.msg) * 3) / 2), 110, 3, RED);
    else drawText(hud, game.msg, Math.floor((W - textWidth(game.msg)) / 2), 240, game.ended ? MAG : WHITE);
  }
  if (game.ended) {
    const s = 'LOOT: $' + game.coins;
    drawText(hud, s, Math.floor((W - textWidth(s)) / 2), 250, YEL);
  }
}

// A key cap: dark box, light border, label inside. Returns its width.
function keycap(label, x, y) {
  const w = textWidth(label) + 4;
  hud.rect(x, y, w, 9, [20, 18, 26]);
  for (let i = 0; i < w; i++) { hud.px(x + i, y, [170, 165, 180]); hud.px(x + i, y + 8, [90, 85, 100]); }
  for (let j = 0; j < 9; j++) { hud.px(x, y + j, [170, 165, 180]); hud.px(x + w - 1, y + j, [90, 85, 100]); }
  drawText(hud, label, x + 2, y + 2, WHITE);
  return w;
}
function drawPrompt(q) {
  const parts = [];
  q.keys.forEach((k, i) => { if (i) parts.push({ t: '/' }); parts.push({ k }); });
  if (q.text) parts.push({ t: q.text });
  const widths = parts.map((pt) => (pt.k ? textWidth(pt.k) + 4 : textWidth(pt.t)) + 3);
  const total = widths.reduce((a, b) => a + b, 0) - 3;
  let x = clamp(Math.round(q.x - game.cam.x - total / 2), 4, W - 4 - total);
  const y = Math.round(q.y - game.cam.y) - 4;
  parts.forEach((pt, i) => {
    if (pt.k) keycap(pt.k, x, y);
    else drawText(hud, pt.t, x, y + 2, q.id === 'slide-locked' ? DIM : WHITE);
    x += widths[i];
  });
}
// The Sandevistan meter, always top centre (Justin, Dec 4 late: "the sandy bar should always be at the top. the boss
// at the bottom so it doesnt confuse users"). A fixed bar: it drains while held and recharges only after release.
// No label any more ("remove the sandevistan text entirely"): the SHIFT key that runs it sits at the bar's right end.
// Top right (Justin, Dec 4: "in the top right corner, it should say x enemies left"): every man in the section that
// holds its exit, until the last one is down. Clear of the clock (top left) and the meter (top centre).
function enemiesLeft() { return game.floor && game.zone && !game.zone.cleared ? aliveCount(game.enemies, game.zone.id) : 0; }
function drawEnemiesLeft() {
  const n = enemiesLeft(); if (!n || game.state !== 'play') return;
  const s = n + (n === 1 ? ' ENEMY LEFT' : ' ENEMIES LEFT'), tw = textWidth(s), x = W - 8 - tw;
  hud.rect(x - 4, 6, tw + 8, 13, [8, 7, 12], 175); drawText(hud, s, x, 9, [255, 120, 130]);
}
// Training (floor 0): the bay's lesson in keycaps under the meter, with the bay's number, until its men are down.
// game.teach is what's on screen (tools/e2e-training.mjs reads it).
function drawTeach() {
  game.teach = null;
  const zs = game.zone, z = zs && zs.def;
  if (!inTraining() || !z || !z.teach || zs.cleared || game.state !== 'play') return;
  const T = z.teach, parts = [{ t: zs.idx + 1 + '/' + game.floor.def.zones.length, c: DIM }];
  if (T.hold) parts.push({ t: 'HOLD' });
  T.keys.forEach((k, i) => { if (i) parts.push({ t: T.join || '/' }); parts.push({ k }); });
  parts.push({ t: T.text });
  game.teach = parts.map((pt) => pt.k || pt.t).join(' ');
  const widths = parts.map((pt) => (pt.k ? textWidth(pt.k) + 4 : textWidth(pt.t)) + 5);
  const total = widths.reduce((a, b) => a + b, 0) - 5, y = 28 + Math.round(Math.sin(game.time * 3));
  let x = Math.floor((W - total) / 2);
  hud.rect(x - 6, y - 4, total + 12, 17, [8, 7, 12], 200); hud.rect(x - 6, y + 12, total + 12, 1, TEAL);
  parts.forEach((pt, i) => { if (pt.k) keycap(pt.k, x, y); else drawText(hud, pt.t, x, y + 2, pt.c || WHITE); x += widths[i]; });
}
const METER_Y = 8; // tools/e2e-hud.mjs reads where the bars sit
function drawMeter() {
  // Justin, Dec 4 pm: "make the sandevistan bar much much bigger". 200 x 10 px with a light frame round the whole track
  // so empty reads as empty, and a red frame while it's locked out after running dry.
  const sl = game.slow, n = 12, cw = 7, w = 200, h = 10, x0 = Math.floor((W - w) / 2), y0 = METER_Y;
  if (game.ronin && game.floor && roninFrozen(game.ronin)) { drawFinaleHud(game.ronin, x0, y0, w, n, cw); return; }
  const locked = sl.lock && !sl.forced, kw = textWidth('SHIFT') + 4;
  const fw = Math.round(clamp(sl.meter, 0, 1) * w), pulse = Math.floor(game.time * 6) % 2 === 0;
  hud.rect(x0 - 6, y0 - 5, w + 12 + kw + 4, h + 10, [8, 7, 12], 175);
  keycap('SHIFT', x0 + w + 5, y0);
  const frame = locked ? (pulse ? [255, 70, 80] : [140, 30, 40]) : sl.on ? [190, 255, 200] : [170, 180, 190];
  hud.rect(x0 - 2, y0 - 2, w + 4, h + 4, frame); hud.rect(x0 - 1, y0 - 1, w + 2, h + 2, [6, 6, 10]);
  hud.rect(x0, y0, w, h, [28, 34, 34]); // the empty track
  for (let x = x0 + 3; x < x0 + w; x += 6) hud.rect(x, y0 + 1, 1, h - 2, [40, 48, 48]); // faint hatching: what's left to fill
  if (fw > 0) {
    const c = locked ? [150, 50, 60] : sl.on ? [150, 255, 160] : [80, 225, 115];
    hud.rect(x0, y0, fw, h, c); hud.rect(x0, y0, fw, 2, locked ? [190, 90, 100] : [210, 255, 220]); hud.rect(x0, y0 + h - 2, fw, 2, c.map((v) => Math.round(v * 0.65)));
    if (fw < w) hud.rect(x0 + fw - 1, y0, 2, h, [255, 255, 255]); // the bright leading edge
  }
}
// ??? finale HUD (Justin, Dec 4). The Sandevistan meter holds still with ??? over it (this isn't the real bar);
// PRESS SHIFT big in the middle while his blade is up (long and forgiving: a ring shows the time left); then the
// clash bar at the top (Kit's yellow from the left, his aqua from the right) and MASH LEFT CLICK.
function drawFinaleHud(r, x0, y0, w, n, cw) {
  const pulse = 0.5 + 0.5 * Math.sin(game.time * 9), AQ = [120, 240, 255];
  hud.rect(x0 - 4, y0 - 10, w + 8, 18, [8, 7, 12], 150);
  const fw = Math.round(clamp(game.slow.meter, 0, 1) * w); // one long bar, like the live one
  hud.rect(x0, y0, w, 4, [30, 40, 36]); if (fw > 0) hud.rect(x0, y0, fw, 4, [60, 150, 160]);
  const q = '???'; drawText(hud, q, Math.floor((W - textWidth(q)) / 2), y0 - 8, pulse > 0.5 ? AQ : [235, 255, 255]); // not the real bar: ??? over it
  if (r.state === 'finQte' || r.state === 'finRaise') {
    const show = r.state === 'finQte' ? 1 : clamp(r.t / RONIN.FIN_RAISE, 0, 1), left = r.state === 'finQte' ? 1 - r.t / RONIN.QTE_T : 1;
    const s1 = 'PRESS', kw = textWidth('SHIFT') * 2 + 10, tw = textWidth(s1) * 3 + 10 + kw, cx = Math.floor((W - tw) / 2), cy = 118;
    hud.rect(0, cy - 14, W, 46, [6, 4, 12], Math.round(150 * show));
    bigText(hud, s1, cx, cy, 3, [255, 255, 255], Math.round(255 * show));
    const kx = cx + textWidth(s1) * 3 + 10, ky = cy - 2; // a big key cap
    hud.rect(kx, ky, kw, 19, [20, 18, 26], Math.round(255 * show));
    for (let i = 0; i < kw; i++) { hud.px(kx + i, ky, [220, 250, 255]); hud.px(kx + i, ky + 18, [90, 120, 130]); }
    for (let j = 0; j < 19; j++) { hud.px(kx, ky + j, [220, 250, 255]); hud.px(kx + kw - 1, ky + j, [90, 120, 130]); }
    bigText(hud, 'SHIFT', kx + 5, ky + 4, 2, pulse > 0.5 ? AQ : [235, 255, 255], Math.round(255 * show));
    const bw = tw, bx = cx; hud.rect(bx, cy + 22, bw, 2, [40, 50, 56], Math.round(220 * show)); hud.rect(bx, cy + 22, Math.round(bw * left), 2, AQ, Math.round(255 * show)); // time left
  }
  if (r.state === 'finLock' || r.state === 'finMash') {
    const bw = 200, bx = Math.floor((W - bw) / 2), by = 58, split = Math.round(bw * clamp(r.mash, 0, 1));
    hud.rect(bx - 4, by - 11, bw + 8, 22, [8, 7, 12], 200);
    const t1 = 'KIT', t2 = '???'; drawText(hud, t1, bx, by - 8, YEL); drawText(hud, t2, bx + bw - textWidth(t2), by - 8, AQ);
    hud.rect(bx, by, split, 6, [255, 205, 70]); hud.rect(bx, by, split, 1, [255, 245, 190]);
    hud.rect(bx + split, by, bw - split, 6, [60, 200, 235]); hud.rect(bx + split, by, bw - split, 1, [190, 250, 255]);
    for (let j = -3; j < 9; j++) hud.px(bx + split, by + j, [255, 255, 255]); // where the blades meet
    if (r.state === 'finMash') { // no word (Justin): a mouse with its left button lit on each click, blinking when Kit falls behind
      const last = r.mashClicks.length ? r.t - r.mashClicks[r.mashClicks.length - 1] : 9, hit = last < 0.07;
      const urgent = (r.mashRate || 0) < 6.5, on = hit || (urgent ? pulse > 0.4 : pulse > 0.85);
      drawMouse(Math.floor(W / 2) - 8, by + 14, on, hit);
    }
  }
}
// A 16x22 pixel mouse for the mash prompt; the left button fills white when lit and pops down a pixel on a click.
function drawMouse(x, y, lit, hit) {
  const O = [235, 235, 245], D = [40, 38, 52], B = [16, 14, 22], L = hit ? [255, 255, 255] : [255, 225, 120];
  hud.rect(x - 2, y - 2, 20, 26, [6, 4, 12], 170);
  for (let j = 0; j < 22; j++) for (let i = 0; i < 16; i++) {
    const cx = i - 7.5, cy = j < 11 ? (j - 10.5) * 16 / 22 : (j - 10.5) * 16 / 22 * 0.75, d = Math.hypot(cx / 8, cy / 8);
    if (d > 1) continue;
    const edge = d > 0.86, left = i < 8 && j < 9, seam = i === 7 || i === 8 && j < 9 || j === 9;
    hud.px(x + i, y + j + (left && hit ? 1 : 0), edge ? O : seam ? D : left && lit ? L : B);
  }
}
// Crosshair at the mouse: the slash, the lunge and throws all go this way. Justin, Dec 4: smaller and tighter, plain
// white, no dot in the middle (a 1 px drop shadow keeps it readable on bright neon).
// It is the system cursor (a CSS cursor image of the same pixel crosshair), not pixels in the frame: the OS moves it on
// every screen refresh, so it never waits for a game frame. Drawn in the frame it lagged a frame or more behind the
// hand, and in slow time on a slow machine it stepped at the game's frame rate ("the mouse is laggy in slow mo").
// ?swcursor draws it in the frame the old way (A/B).
const SW_CURSOR = params.has('swcursor');
const CROSS_ARMS = []; for (let k = 2; k <= 4; k++) CROSS_ARMS.push([-k, 0], [k, 0], [0, -k], [0, k]);
const cursorCache = new Map();
let cursorKey = '';
function crosshairCursor(c, k) { // CSS cursor value for the crosshair at k CSS px per world px
  const key = c.join() + '/' + k + '/' + (window.devicePixelRatio || 1);
  if (cursorCache.has(key)) return cursorCache.get(key);
  const img = (d) => { // d device px per world px
    const cv = document.createElement('canvas'); cv.width = cv.height = 10 * d;
    const x = cv.getContext('2d'), dot = (dx, dy) => x.fillRect((dx + 4) * d, (dy + 4) * d, d, d);
    x.fillStyle = 'rgba(10,8,14,0.63)'; for (const [dx, dy] of CROSS_ARMS) dot(dx + 1, dy + 1);
    x.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; for (const [dx, dy] of CROSS_ARMS) dot(dx, dy);
    return cv.toDataURL();
  };
  const hot = Math.floor(4.5 * k), dpr = Math.min(window.devicePixelRatio || 1, 2), d2 = Math.round(k * dpr);
  const v = [`url(${img(k)}) ${hot} ${hot}, none`, d2 !== k ? `image-set(url(${img(d2)}) ${d2 / k}x) ${hot} ${hot}, none` : null];
  cursorCache.set(key, v);
  return v;
}
function drawCrosshair(p, show = true) {
  const c = p && p.held ? YEL : [245, 240, 250];
  if (SW_CURSOR) {
    if (!show || !input.mouse.seen) return;
    const mx = Math.round(input.mouse.x), my = Math.round(input.mouse.y), sh = [10, 8, 14];
    for (const [dx, dy] of CROSS_ARMS) hud.px(mx + dx + 1, my + dy + 1, sh, 160);
    for (const [dx, dy] of CROSS_ARMS) hud.px(mx + dx, my + dy, c);
    return;
  }
  // a world px is this many CSS px; whole px keep the crosshair crisp, and 10 world px stay within 32 CSS px (Chrome
  // swaps a bigger custom cursor for the arrow near the browser's own UI)
  const k = clamp(Math.round(Math.min(innerWidth / W, innerHeight / H)), 1, 3);
  const key = show ? c.join() + '/' + k + '/' + (window.devicePixelRatio || 1) : 'none';
  if (key === cursorKey) return;
  cursorKey = key;
  if (!show) { canvas.style.cursor = 'none'; return; }
  const [v1, v2] = crosshairCursor(c, k);
  canvas.style.cursor = v1; if (v2) canvas.style.cursor = v2; // a browser without image-set for cursors keeps v1
}
const CONTROLS = [
  [['A', 'D'], 'MOVE  (OR ARROWS)'],
  [['W', 'SPACE'], 'JUMP. ON A WALL: WALL JUMP'],
  [['CLICK'], 'SLASH TOWARD THE CURSOR'],
  [['SHIFT'], 'HOLD: SANDEVISTAN, SLOWS TIME'],
  [['R-CLICK'], 'PICK UP / THROW AN ITEM'],
  [['S'], 'ROLL (DODGES, GOES UNDER LOW GAPS)'],
  [['S', 'S+SPACE'], 'STANDING ON A THIN LEDGE: DROP DOWN'], // Justin, Dec 4 pm: "how can i drop from platforms"
  [['CTRL'], 'WALK'],
  [['M'], 'MUTE'],
  [['H', 'ESC'], 'PAUSE'],
];
function drawControls(title, top = 44, ox = 0) {
  hud.rect(110 + ox, top, 260, 172, [8, 7, 12], 225);
  if (title) drawText(hud, title, Math.floor((W - textWidth(title)) / 2) + ox, top + 10, MAG);
  CONTROLS.forEach(([keys, text], i) => {
    let x = 126 + ox; const y = top + 28 + i * 14;
    keys.forEach((k, j) => { if (j) { drawText(hud, '/', x, y + 2, DIM); x += 6; } x += keycap(k, x, y) + 2; });
    drawText(hud, text, 206 + ox, y + 2, WHITE);
  });
}
function drawSettings(ox = 0) {
  if (game.state === 'title') return;
  const on = (b) => (b ? 'ON' : 'OFF');
  const s = '1  SCREEN SHAKE: ' + on(game.settings.shake); // hit pause is always on (Justin, Dec 4)
  hud.rect(110 + ox, 220, 260, 14, [8, 7, 12], 225);
  drawText(hud, s, Math.floor((W - textWidth(s)) / 2) + ox, 224, WHITE);
}
function drawPerf() {
  const ft = (window.__perf && window.__perf.frameTimes) || [];
  const recent = ft.slice(-120);
  const avg = recent.reduce((a, b) => a + b, 0) / Math.max(1, recent.length);
  const worst = Math.max(0, ...recent);
  const slow = recent.filter((t) => t > 17.5).length;
  const s = `FRAME ${avg.toFixed(1)}MS  WORST ${worst.toFixed(1)}  SLOW ${slow}/120`;
  hud.rect(W - textWidth(s) - 10, H - 14, textWidth(s) + 6, 9, [0, 0, 0], 200);
  drawText(hud, s, W - textWidth(s) - 7, H - 12, slow ? YEL : [140, 220, 160]);
}

function bigText(L, s, x, y, k, c, alpha = 255) { drawTextK(L, s, x, y, k, c, alpha); }

function drawPickup(k) {
  const sx = Math.round(k.x - game.cam.x), sy = Math.round(k.y - game.cam.y + Math.sin(game.time * 3) * 1.5);
  if (k.kind === 'boots') {
    for (const [dx, c] of [[-3, [200, 60, 70]], [1, [70, 110, 200]]]) { dyn.rect(sx + dx, sy - 6, 2, 4, c); dyn.rect(sx + dx, sy - 2, 3, 1, c); }
  } else if (k.kind === 'gloves') {
    for (const dx of [-4, 1]) { dyn.rect(sx + dx, sy - 6, 3, 4, [210, 170, 60]); dyn.px(sx + dx + 3, sy - 5, [210, 170, 60]); dyn.rect(sx + dx, sy - 2, 3, 1, [120, 90, 40]); }
  } else if (k.kind === 'hook') {
    dyn.line(sx - 4, sy - 1, sx + 3, sy - 8, [150, 150, 165]);
    dyn.px(sx + 3, sy - 8, [255, 120, 210]); dyn.px(sx + 4, sy - 7, [255, 120, 210]); dyn.px(sx + 2, sy - 9, [255, 120, 210]);
  }
  for (let i = -4; i <= 4; i++) { dyn.aux(sx + i, sy - 3, 0, 120); }
}

// Neon lanterns: a small paper lantern on a wire. Lit = touch or slash it to get the air lunge back.
function drawLanterns(cam) {
  for (const l of game.lanterns) {
    const cx = Math.round(l.x - cam.x), cy = Math.round(l.y - cam.y + Math.sin(game.time * 2 + l.x) * 1.2);
    if (cx < -12 || cy < -12 || cx > W + 12 || cy > H + 12) continue;
    const lit = l.cool <= 0, body = lit ? [255, 90, 190] : [90, 50, 80], rib = lit ? [255, 190, 235] : [60, 40, 60], em = lit ? 210 : 30;
    for (let y = cy - 16; y < cy - 6; y++) dyn.px(cx, y, [70, 66, 80]);
    for (let y = -4; y <= 4; y++) { const hw = y === -4 || y === 4 ? 2 : (Math.abs(y) === 3 ? 3 : 4); for (let x = -hw; x <= hw; x++) { const c = (y === -2 || y === 1) ? rib : body; dyn.px(cx + x, cy + y, c); dyn.aux(cx + x, cy + y, 0, em); } }
    dyn.rect(cx - 2, cy - 6, 5, 1, [40, 34, 44]); dyn.rect(cx - 2, cy + 5, 5, 1, [40, 34, 44]);
    dyn.px(cx, cy + 6, body); dyn.px(cx, cy + 7, rib); dyn.aux(cx, cy + 7, 0, em);
  }
}
// A miss: a red X where Kit tried to hook.
function drawMiss(cam) {
  const m = game.miss, cx = Math.round(m.x - cam.x), cy = Math.round(m.y - cam.y);
  for (let k = -3; k <= 3; k++) { hud.px(cx + k, cy + k, RED); hud.px(cx + k, cy - k, RED); }
}
// Way-forward chevron at the screen edge, pointing at the next exit on the main route when it is off screen.
function drawGuide(cam) {
  const room = game.room, p = game.player;
  const ex = game.floor ? (game.zone && game.zone.cleared && !game.ended && game.state === 'play' ? game.zone.def.next : null)
    : (room.exits || []).find((e) => e.digit && e.digit === room.next) || (!room.next && (room.exits || []).length === 1 ? room.exits[0] : null);
  if (!ex || p.caught) return;
  // aim at the part of the exit nearest Kit (a tall side exit points along Kit's own height)
  const tx = clamp(p.x, ex.x0, ex.x1) - cam.x, ty = clamp(p.y - 7, ex.y0, ex.y1) - cam.y;
  let ax, ay, ang;
  if (tx > 0 && tx < W && ty > 0 && ty < H) {
    // the exit is on screen: a bobbing chevron just short of it, pointing in, so a wall or gate in the way still says "through here"
    const kx = p.x - cam.x, ky = p.y - 7 - cam.y, d = Math.hypot(tx - kx, ty - ky);
    if (d < 20) return;
    ang = Math.atan2(ty - ky, tx - kx);
    const back = 16 + Math.sin(game.time * 5) * 3;
    ax = Math.round(tx - Math.cos(ang) * back); ay = Math.round(ty - Math.sin(ang) * back);
  } else {
    const cx = W / 2, cy = H / 2, dx = tx - cx, dy = ty - cy;
    const k = Math.min((W / 2 - 14) / Math.abs(dx || 1e-6), (H / 2 - 14) / Math.abs(dy || 1e-6));
    ax = Math.round(cx + dx * k); ay = Math.round(cy + dy * k); ang = Math.atan2(dy, dx);
  }
  const a = 0.7 + 0.3 * Math.sin(game.time * 3), col = (game.floor ? TEAL : [255, 240, 170]).map((v) => Math.round(v * a));
  // a bold ">" (two strokes, dark outline) pointing along ang: big enough to spot at a glance on any wall
  const pts = [];
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) for (const t of [0, 1]) {
    const bx = -i - t, by = s * i; // a ">" pointing along +x, rotated
    pts.push([ax + Math.round(bx * Math.cos(ang) - by * Math.sin(ang)), ay + Math.round(bx * Math.sin(ang) + by * Math.cos(ang))]);
  }
  for (const [x, y] of pts) for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) hud.px(x + ox, y + oy, [10, 8, 14]);
  for (const [x, y] of pts) hud.px(x, y, col);
}
// The blade's path on every swing (Dec 4 cold play: "a missed slash gives no feedback"): a pale crescent at slash
// reach around Kit along the aim, bright at the leading edge, gone in SWING_T. A hit adds its own blood and ring.
const SWING_T = 0.13;
function drawSwings(cam) {
  const p = game.player; if (!game.whiffs || !game.whiffs.length || !p) return;
  const cx = p.x - cam.x, cy = p.y - 7 - cam.y;
  for (const w of game.whiffs) {
    const k = w.t / SWING_T, sweep = 1 - k; // the edge runs from the back of the arc to the front
    if (dyn.s > 1) {
      // art res: a crescent, thick and white-hot at the leading edge, tapering to a 1 art px blue hairline behind it
      const S = dyn.s, R0 = T.SLASH_RANGE - 1.5, n = Math.ceil(2.3 * R0 * S * 1.3);
      for (let i = 0; i <= n; i++) {
        const u = i / n; if (u > sweep + 0.12) continue;
        const ang = w.a - 1.15 + 2.3 * u, lead = Math.max(0, 1 - Math.abs(u - sweep) * 3.2), ca = Math.cos(ang), sa = Math.sin(ang);
        const th = (1 / S + 4.6 * lead * lead + 0.5 * (u / Math.max(sweep, 0.05))) * Math.max(0.35, k);
        for (let r = 0; r < th; r += 1 / S) {
          const t = r / Math.max(th, 1e-3), rr = R0 - r, X = Math.floor((cx + ca * rr) * S), Y = Math.floor((cy + sa * rr * 0.8) * S);
          const col = t < 0.3 && lead > 0.4 ? [255, 255, 255] : [Math.round(255 - 95 * t), Math.round(255 - 60 * t), 255];
          dyn.hp(X, Y, col, Math.round(255 * (1 - t * 0.55) * Math.max(0.6, k) * (0.55 + 0.45 * lead)));
          if (lead > 0.25) dyn.haux(X, Y, 0, Math.round(220 * lead * k));
        }
      }
      continue;
    }
    for (let i = 0; i <= 28; i++) {
      const u = i / 28; if (u > sweep + 0.25) continue;
      const ang = w.a - 1.15 + 2.3 * u, lead = Math.max(0, 1 - Math.abs(u - sweep) * 3);
      for (const [rr, al] of [[T.SLASH_RANGE - 2, 0.95], [T.SLASH_RANGE - 5, 0.55]]) {
        const x = Math.round(cx + Math.cos(ang) * rr), y = Math.round(cy + Math.sin(ang) * rr * 0.8);
        dyn.px(x, y, lead > 0.5 ? [255, 255, 255] : [200, 215, 240], Math.round(255 * al * Math.max(0.3, k) * (0.45 + 0.55 * lead)));
        if (lead > 0.3) dyn.aux(x, y, 0, Math.round(200 * lead * k));
      }
    }
  }
}
// Kit is drawn last over particles and gore, and wherever he overlaps an enemy, blood or a prop he gets a 1 px ink
// outline, so in a pile-up the one-hit hero never vanishes (fun check 4-7/4-8: "my yellow player was hidden").
const kitMask = new Set();
// Kit in pieces: his last standing pose is drawn once into a pixel map, then each piece (above / below the cut, or the
// whole body) is drawn rotated about its own pivot by inverse mapping, so a spinning half has no holes.
const deathPix = new Map();
function drawKitDeath(cam) {
  const D = game.kitDeath, b = D.body, sx = D.x - cam.x, sy = D.y - cam.y;
  deathPix.clear();
  const col = { px: (x, y, c, a = 255) => { if (a >= 120) deathPix.set(((y | 0) + 512) * 4096 + ((x | 0) + 512), c); }, aux() {}, set() {}, getA: () => 0, rect() {}, line() {}, noGhosts: true };
  drawPlayer(col, b, sx, sy, game.time);
  const cutY = Math.round(D.cutY - cam.y), t = D.t;
  let pieces;
  if (D.cause === 'slice') pieces = [
    { test: (y) => y >= cutY, pv: [sx, sy], o: D.lo, tilt: -Math.sign(D.dx || 1) * Math.min(1, t / 0.45) * 1.45 },
    { test: (y) => y < cutY, pv: [sx, cutY], o: D.up, tilt: 0 }];
  else if (D.cause === 'fall') pieces = [];
  else {
    const fallK = D.cause === 'zap' ? clamp((t - 0.55) / 0.25, 0, 1) : Math.min(1, t / 0.3);
    pieces = [{ test: () => true, pv: [sx, sy], o: D.lo, tilt: -Math.sign(D.dx || 1) * fallK * 1.5 }];
  }
  const zapLit = D.cause === 'zap' && t < 0.6 && Math.floor(t * 24) % 2 === 0, charK = D.cause === 'zap' ? clamp(t / 0.6, 0, 1) : 0;
  for (const pc of pieces) {
    const rot = pc.o.rot + pc.tilt, c = Math.cos(rot), sn = Math.sin(rot), cx = pc.pv[0] + pc.o.ox, cy = pc.pv[1] + pc.o.oy;
    const RAD = 34, x0 = Math.round(cx - RAD), y0 = Math.round(cy - RAD);
    for (let y = y0; y <= y0 + RAD * 2; y++) for (let x = x0; x <= x0 + RAD * 2; x++) {
      const dx = x - cx, dy = y - cy, ux = Math.round(pc.pv[0] + dx * c + dy * sn), uy = Math.round(pc.pv[1] - dx * sn + dy * c);
      if (!pc.test(uy)) continue;
      const k = (uy + 512) * 4096 + (ux + 512), v = deathPix.get(k);
      if (!v) continue;
      let cc = v;
      if (zapLit) cc = (ux + uy) % 3 === 0 ? [255, 255, 255] : [140, 220, 255];
      else if (charK > 0) cc = v.map((q) => Math.round(q * (1 - 0.8 * charK) + 12 * charK));
      dyn.px(x, y, cc, 255); dyn.aux(x, y, 0, zapLit ? 255 : 0); for (let ch = 1; ch < 4; ch++) dyn.aux(x, y, ch, 0);
      if (D.cause === 'slice' && uy === cutY + (pc.test(cutY) ? 0 : -1)) dyn.px(x, y, [150, 10, 20], 255); // the open cut
    }
  }
}
function drawKit(cam) {
  if (game.kitDeath) { drawKitDeath(cam); return; }
  const p = game.player, sx = p.x - cam.x, sy = p.y - cam.y, rx = Math.round(sx) * ART, ry = Math.round(sy) * ART;
  // Kit's mask in ART px, for a 1 art px ink outline (Dec 4 cold play: "hard to tell which one is Kit")
  kitMask.clear();
  const inBox = (X, Y) => Math.abs(X - rx) <= 14 * ART && Y >= ry - 32 * ART && Y <= ry + 3 * ART;
  const rec = { s: ART, hp: (X, Y, c, a = 255) => { X = Math.floor(X); Y = Math.floor(Y); if (a >= 160 && inBox(X, Y)) kitMask.add((Y + 1024) * 8192 + X + 1024); },
    haux() {}, px() {}, aux() {}, set() {}, hgetA: (X, Y) => (kitMask.has((Math.floor(Y) + 1024) * 8192 + Math.floor(X) + 1024) ? 255 : 0), getA: () => 0, rect() {}, line() {}, noGhosts: true };
  drawPlayer(rec, p, sx, sy, game.time);
  const ink = [8, 6, 14];
  for (const k of kitMask) {
    const X = k % 8192 - 1024, Y = Math.floor(k / 8192) - 1024;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = X + ox, ny = Y + oy;
      if (!kitMask.has((ny + 1024) * 8192 + nx + 1024)) { dyn.hset(nx, ny, ink, 255); for (let ch = 0; ch < 4; ch++) dyn.haux(nx, ny, ch, 0); }
    }
    for (let ch = 0; ch < 4; ch++) dyn.haux(X, Y, ch, 0); // an enemy's glow or keep-hue under Kit must not tint him
  }
  drawPlayer(dyn, p, sx, sy, game.time);
}
function render() {
  if (!game.room) return;
  const paint0 = performance.now();
  // rewind glitch: the Sandevistan green grade plus a sideways tear, fading out as control comes back
  const rewindK = game.state === 'rewind' ? clamp(game.rewindT / (game.rewindDur || REWIND), 0, 1) : 0;
  const sk = game.settings.shake ? Math.min(game.shake, SHAKE.CAP) : 0;
  const shakeOff = { x: Math.round((R() - 0.5) * 2 * sk + (rewindK ? (R() - 0.5) * 8 * rewindK : 0)), y: Math.round((R() - 0.5) * 2 * sk) };
  dyn.clear(); hud.clear();
  const cam = { x: Math.round(game.cam.x), y: Math.round(game.cam.y) };
  for (const k of game.pickups) if (!k.taken) drawPickup(k);
  for (const it of game.items) drawItem(dyn, it, it.x - cam.x, it.y - cam.y, game.time);
  if (game.props) drawCorridors(game.props, dyn, cam, game.wtime);
  for (const e of game.enemies) if (!e.hidden) drawEnemy(dynKeep, e, e.x - cam.x, e.y - cam.y, game.wtime); // keep-hue: enemies stay readable in the green
  if (game.props) drawProps(game.props, dyn, cam, game.wtime);
  if (game.boss && game.floor) drawBoss(game.boss, dyn, cam, game.wtime);
  if (game.ronin && game.floor) drawRonin(game.ronin, dynKeep, cam, game.wtime);
  if (game.floor && game.state !== 'replay') drawGate(cam);
  if (game.state !== 'title') { drawGuides(cam); drawLanterns(cam); }
  drawBlood(blood, dyn, cam);
  if (dyn.s > 1) for (const q of game.particles) { // art res: a 2 art px bead with a 1 art px trail along its motion
    const S = dyn.s, X = Math.floor((q.x - cam.x) * S), Y = Math.floor((q.y - cam.y) * S);
    const sp = Math.hypot(q.vx || 0, q.vy || 0), tx = sp > 1 ? -(q.vx / sp) : 0, ty = sp > 1 ? -(q.vy / sp) : 0;
    for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { dyn.hp(X + ox, Y + oy, q.c, 220); if (q.glow) dyn.haux(X + ox, Y + oy, 0, 200); }
    if (sp > 40) for (let j = 2; j < 2 + Math.min(4, sp / 60); j++) dyn.hp(Math.round(X + tx * j), Math.round(Y + ty * j), q.c, 140 - j * 20);
  } else for (const q of game.particles) { dyn.px(q.x - cam.x, q.y - cam.y, q.c, 200); if (q.glow) dyn.aux(Math.round(q.x - cam.x), Math.round(q.y - cam.y), 0, 200); }
  if (game.state !== 'title') { drawSwings(cam); drawKit(cam); drawLesson(cam); drawMoveLesson(cam); }
  drawBullets(dyn, game.bullets, cam);
  for (const r of game.rings) { // impact ring: expands fast, thins, white-blue
    const k = 1 - r.t / 0.22, rad = 4 + k * 22, n = Math.ceil(rad * 6.3);
    for (let i = 0; i < n; i++) { if (k > 0.5 && i % 2) continue; const x = Math.round(r.x - cam.x + Math.cos(i / n * 6.283) * rad), y = Math.round(r.y - cam.y + Math.sin(i / n * 6.283) * rad); dyn.px(x, y, [200, 240, 255]); dyn.aux(x, y, 0, Math.round(230 * (1 - k))); }
  }
  if (game.room.hooks && game.room.hooks.drawDyn) game.room.hooks.drawDyn(api, dyn, cam);
  if (game.state !== 'replay') drawHud();
  if (game.state !== 'title' && game.room.hooks && game.room.hooks.drawHud) game.room.hooks.drawHud(api, hud);
  if (game.state !== 'title' && game.state !== 'replay' && game.floor) { drawZoneHud(); drawRestartPrompt(); drawKitTag(cam); drawLastEnemy(cam); }
  if ((game.state === 'play' || game.state === 'dead' || game.state === 'rewind' || game.state === 'door') && game.floor && !inTraining()) scores.drawHud(ui, game.floor.t * 1000); // Dec 4: the stage clock (Justin: "just a timer for speed"); no score anywhere
  if (game.state === 'results' && game.results) drawResults();
  if (game.state === 'replay' && game.replay) drawReplay();
  if (rewindK > 0) drawRewind(rewindK);
  else if (game.revealT > 0) drawStageReveal();
  if (game.paused) {
    if (game.state === 'title' || game.state === 'end') drawControls('CONTROLS');
    else if (game.menu && game.menu.inPause) { hud.rect(0, 0, W, H, [6, 4, 10], 150); drawMenu(); }
    else { drawPause(); drawControls('CONTROLS', 44, 72); } // screen shake and audio live in pause > SETTINGS now
  }
  if (game.showPerf) drawPerf();
  if (game.state !== 'title') drawGuide(cam);
  if (game.miss) drawMiss(cam);
  if (game.state === 'end') drawEnd();
  drawCrosshair(game.state === 'title' ? null : game.player, game.state !== 'end' && game.state !== 'replay');
  const frozen = !!(game.ronin && game.floor && roninFrozen(game.ronin)); // ??? finale: black and white but him
  game.paintMs = performance.now() - paint0; // CPU ms spent drawing the frame's layers in JS, before the GPU part (tools/e2e-perf.mjs)
  renderer.render({
    cam, time: game.time, lights: game.lights.length ? game.lights : allLights(), dyn, hud,
    fade: game.state === 'title' ? 1 : game.fade, flash: game.flash, flashCol: game.flashCol || [0.55, 0.6, 0.6],
    slow: frozen ? 0 : game.slow.vis, mono: frozen ? 1 : 0, // Dec 4: the rewind no longer borrows the green grade (it read as the CRT replay)
    rainTime: game.wtime, hitFlash: game.hitFlash,
    slowAt: game.player ? { x: game.player.x - cam.x, y: game.player.y - 10 - cam.y } : null,
    hitRay: game.hitRay ? { x: game.hitRay.x - cam.x, y: game.hitRay.y - cam.y, dx: game.hitRay.dx, dy: game.hitRay.dy, t: game.hitRay.t / 0.15 } : null, shake: shakeOff,
  });
}

// progress survives a reload: the room and entry Kit last walked into, and the loot
function saveProgress() {
  if (params.has('test')) return;
  try { localStorage.setItem('small-change-save', JSON.stringify({ room: game.door && game.door.to, entry: game.door && game.door.entry, coins: game.coins })); } catch (e) { /* storage off: play on */ }
}
if (FLOOR_MODE) {
  // ?floor=N&zone=N-M starts there; otherwise the floor Kit last reached (not under ?test), else floor 1
  const zid = params.get('zone');
  let n = +params.get('floor') || (zid ? +zid.split('-')[0] : 0);
  if (!n && !params.has('test')) try { n = +localStorage.getItem('small-change-floor') || 0; } catch (e) { n = 0; }
  if (!getFloor(n) || (n === TRAINING_FLOOR && params.get('floor') !== '0' && !(zid && zid.startsWith('0-')))) n = 1; // training only when asked for by name (NEW GAME, Continue, ?floor=0)
  startFloor(n, zid);
  if (params.has('secret')) startSecret(); // test hook: straight into the secret boss
} else loadRoom(ROOMS[params.get('room') || START_ROOM](), params.get('entry'));
if (params.has('x')) {
  game.player.x = +params.get('x'); game.player.y = +(params.get('y') || game.player.y);
  snapCamera();
}
if (params.has('cam')) { const [cx, cy] = params.get('cam').split(',').map(Number); game.cam.x = cx; game.cam.y = cy || 0; game.freezeCam = true; }

startLoop(update, render, params.has('test'));
