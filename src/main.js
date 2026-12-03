// Small Change: boot, game state, camera, particles, HUD.
import { W, H, startLoop, createInput, clamp, lerp, rng } from './engine/core.js';
import { createRenderer } from './engine/renderer.js';
import { createLayer, drawText, textWidth, hex } from './engine/painter.js';
import { ROOMS } from './game/rooms/index.js';
import { createPlayer, updatePlayer, drawPlayer, reachable } from './game/player.js';
import { createEnemy, resetEnemy, updateEnemy, drawEnemy, enemyLights, hearNoise } from './game/enemies.js';
import { lightLevel, overlapsSolid, lineOfSight } from './game/world.js';
import { createAudio } from './game/audio.js';
import { T } from './game/tuning.js';
import { updateDoors } from './game/blockout.js';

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
const dyn = createLayer(W, H), hud = createLayer(W, H);
const R = rng(99);

const game = {
  state: params.has('play') ? 'play' : 'title', time: 0, room: null, player: null, enemies: [], pickups: [],
  coins: 0, checkpoint: null, coinsAtCheckpoint: 0, cam: { x: 0, y: 0 }, fade: 1, flash: 0, caughtT: 0,
  particles: [], popups: [], lights: [], stepT: 0, msg: null, msgT: 0, ended: false, hints: {}, used: {}, prompts: [], paused: false, showPerf: false,
};
window.__game = game;

// Abilities each pickup kind grants, and the line shown when Kit picks it up.
// The connected world starts in m1. Old slice rooms stay reachable with ?room=market etc.
const START_ROOM = 'm1'; // the big world starts in Gom Market
// Every move is available from the start (Justin's call, Dec 2): the world is one big parkour playground.
const START_ABILITIES = { dash: true, walljump: true, climb: true, grapple: true };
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

function loadRoom(room, entry) {
  const keep = game.player ? game.player.abilities : null;
  game.room = room;
  renderer.setRoom(room);
  const at = (entry && room.entries && room.entries[entry]) || room.start;
  game.player = createPlayer(at.x, at.y);
  game.player.abilities = keep || { ...START_ABILITIES };
  game.arrivedVia = entry || null; game.arrivedAt = game.time; game.missQuietT = 0.4; game.exitLock = !!entry; game.arrivalAt = { x: at.x, y: at.y };
  game.ended = false; game.particles = [];
  if (room.district && room.district !== game.district) { game.district = room.district; game.titleCard = { s: room.district, sub: room.name, t: 3.2 }; }
  else if (room.district) game.titleCard = { s: room.name, sub: '', t: 1.8, small: true };
  audio.setRoom(game.door ? game.door.to : params.get('room') || START_ROOM, room);
  if (room.hooks && room.hooks.init) room.hooks.init(api);
  game.enemies = room.enemies.map(createEnemy);
  game.pickups = room.pickups.map((p) => ({ ...p, taken: false }));
  game.checkpoint = (entry && room.entries && room.entries[entry]) || room.checkpoints[0];
  game.coinsAtCheckpoint = game.coins;
  for (const e of game.enemies) e.lootAtCheckpoint = e.loot;
  snapCamera();
}

// Room change: fade out, load the next room at its named entry, fade in. 'end' shows the ending.
function goTo(to, entry) {
  if (game.state !== 'play') return;
  if (to === 'end') { game.ended = true; say('KIT GOT AWAY. LOOT: $' + game.coins, 999); return; }
  if (!ROOMS[to]) { game.ended = true; say('TO BE CONTINUED', 999); return; }
  game.state = 'door'; game.doorT = 0.35; game.door = { to, entry };
}

function snapCamera() {
  const p = game.player, r = game.room;
  game.cam.x = clamp(p.x - W / 2, 0, r.w - W);
  game.cam.y = clamp(p.y - H * 0.6, 0, Math.max(0, r.h - H));
}

function respawn() {
  const p = game.player, cp = game.checkpoint;
  const keep = p.abilities;
  Object.assign(p, createPlayer(cp.x, cp.y));
  p.abilities = keep;
  // loot is never taken back: a fall, a zap or a catch only costs position (stealth is a light layer)
  game.diedOnly = false;
  for (const e of game.enemies) resetEnemy(e); // a swiped wallet stays swiped (no farming by dying)
  snapCamera();
}

function setCheckpoint(cp) {
  if (game.checkpoint === cp) return;
  game.checkpoint = cp; game.coinsAtCheckpoint = game.coins;
  for (const e of game.enemies) e.lootAtCheckpoint = e.loot;
  say('CHECKPOINT');
}

function say(s, t = 2) { game.msg = s; game.msgT = t; }
// One-time teaching lines, shown the first time a situation comes up.
function hint(id, s, t = 4) { if (game.hints[id] || game.msgT > 0.5) return; game.hints[id] = true; say(s, t); }

function allLights() {
  const out = [];
  for (const l of game.room.lights) {
    let k = 1;
    if (l.flicker) { const n = Math.sin(game.time * 31 + l.x) * Math.sin(game.time * 7.3 + l.y); if (n > 1 - l.flicker * 6) k = 0.25; }
    out.push({ ...l, r: l.r * k, g: l.g * k, b: l.b * k });
  }
  for (const e of game.enemies) out.push(...enemyLights(e, game.time));
  // a faint warm rim light that follows Kit so the player never loses them in shadow (not counted by guards' eyes)
  if (game.player && game.state !== 'title') out.push({ x: game.player.x, y: game.player.y - 9, radius: 20, r: 0.45, g: 0.42, b: 0.38, haze: 0.2, shadow: false, flash: true });
  if (game.room.hooks && game.room.hooks.lights) out.push(...game.room.hooks.lights(api));
  return out;
}

function inPuddle(x) { return game.room.puddles.some(([a, b]) => x >= a && x <= b); }

function update(dt) {
  // H or Esc: controls screen and pause. Backquote: frame meter.
  if (input.pressed.has('KeyH') || input.pressed.has('Escape')) game.paused = !game.paused;
  if (input.pressed.has('Backquote')) game.showPerf = !game.showPerf;
  if (game.paused) { if (input.mouse.clicked || input.jumpPressed()) game.paused = false; input.endStep(); return; }
  game.time += dt;
  if (game.state === 'title') {
    if (input.mouse.clicked || input.jumpPressed() || input.interactPressed()) { game.state = 'play'; game.missQuietT = 0.4; audio.start(); }
    titleCam(dt);
    input.endStep();
    return;
  }
  const p = game.player, room = game.room;
  const events = [];
  game.lights = allLights();

  if (game.state === 'door') {
    game.doorT -= dt; game.fade = clamp(game.doorT / 0.35, 0, 1);
    if (game.doorT <= 0) { loadRoom(ROOMS[game.door.to](), game.door.entry); game.state = 'play'; game.fade = 0; saveProgress(); }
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

  updatePlayer(p, input, room, dt, events, game.cam);
  // parkour deaths are quick: a zap or a fall puts Kit back at the checkpoint in half a second
  if (!p.caught && room.hazards && room.hazards.some((z) => p.x + p.w / 2 > z.x && p.x - p.w / 2 < z.x + z.w && p.y > z.y && p.y - p.h < z.y + z.h))
    events.push({ type: 'die', why: 'ZAP!' });
  if (!p.caught && room.hazards && p.y > room.h + 24) events.push({ type: 'die', why: '' });
  if (room.doors) updateDoors(room, p, (d) => { say(d.ability === 'dash' ? 'CRASH!' : 'A SHUTTER ROLLS UP', 1); audio.land(); game.flash = 0.25; });
  if (game.time > 1) hint('move', 'SPACE JUMPS. JUMP INTO A WALL, THEN JUMP AGAIN TO WALL JUMP.', 4);
  for (const e of game.enemies) {
    if (e.loot > 0 && e.state === 'patrol' && Math.abs(e.x - p.x) < 90 && Math.abs(e.y - p.y) < 30)
      hint('steal', p.abilities.dash ? 'DASH THROUGH A GUARD TO SWIPE THEIR WALLET' : 'GUARDS: A ? MEANS THEY SAW SOMETHING. GET OUT OF SIGHT.', 5);
  }
  p.visibility = lightLevel(room, game.lights.filter((l) => !l.flash), p.x, p.y - 7);
  p.hidden = room.hides.some((h) => p.x > h.x0 + 2 && p.x < h.x1 - 2) && Math.abs(p.vx) < T.RUN * 0.6 && p.grounded;

  // footsteps, splashes, noise
  if (p.grounded && Math.abs(p.vx) > 20 && !p.sliding) {
    game.stepT -= dt * Math.abs(p.vx) / 60;
    if (game.stepT <= 0) {
      game.stepT = 0.55;
      const wet = inPuddle(p.x);
      if (wet && !p.sneaking) { audio.splash(); events.push({ type: 'noise', x: p.x, y: p.y, r: T.NOISE_RADIUS }); splash(p.x, p.y, 6); }
      else audio.step(wet);
    }
  }

  for (const e of game.enemies) updateEnemy(e, p, room, game.lights, dt, events, game.time);
  audio.setChase(game.enemies.some((e) => e.state === 'chase'));

  // dash-swipe: dashing through a guard who isn't chasing takes their wallet and leaves them dazed
  p.stealTarget = null;
  for (const e of game.enemies) {
    e.dazed = Math.max(0, (e.dazed || 0) - dt);
    if (p.dashT <= 0 || e.dazed > 0) continue;
    if (Math.abs(p.x - e.x) > (e.w + p.w) / 2 + 6 || p.y < e.y - e.h - 4 || p.y - p.h > e.y + 4) continue; // generous: front or back
    e.dazed = 1.4; e.sus = 0; if (e.state !== 'chase') e.state = 'suspicious';
    if (e.loot > 0) {
      game.coins += e.loot;
      game.popups.push({ x: e.x, y: e.y - e.h - 6, s: '+$' + e.loot, t: 1.2 });
      e.loot = 0; audio.coin(); game.used.steal = (game.used.steal || 0) + 1;
    } else game.popups.push({ x: e.x, y: e.y - e.h - 6, s: 'EMPTY', t: 1.0, c: [150, 145, 160] }); // already robbed: say so
    game.flash = Math.max(game.flash || 0, 0.15);
  }

  // pickups
  for (const k of game.pickups) {
    if (k.taken || Math.abs(p.x - k.x) > 8 || Math.abs(p.y - k.y) > 14) continue;
    k.taken = true; audio.pickup();
    if (k.kind === 'coins') { game.coins += k.amount || 25; game.popups.push({ x: k.x, y: k.y - 16, s: '+$' + (k.amount || 25), t: 1.2 }); audio.coin(); continue; }
    const def = PICKUPS[k.kind];
    if (def) {
      p.abilities[def.ability] = true; say(def.msg, 6);
      game.titleCard = { s: 'NEW MOVE', sub: def.name, t: 3.2 }; game.flash = 0.5;
      game.hints = { ...game.hints }; game.used[def.ability === 'dash' ? 'dash' : def.ability] = 0;
    }
  }
  // checkpoints
  for (const cp of room.checkpoints) if (Math.abs(p.x - cp.x) < 20 && Math.abs(p.y - cp.y) < 24) setCheckpoint(cp);
  // exit
  // exits: rectangles that lead to another room (room.exits), or the old single room.exit
  if (game.exitLock && (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'].some((k) => input.pressed.has(k)) || game.time - game.arrivedAt > 3)) game.exitLock = false;
  for (const ex of room.exits || []) {
    // an exit right beside the arrival spot waits for a fresh key press, so a held direction can't carry Kit through two doors
    if (game.exitLock && game.arrivalAt && Math.hypot(clamp(game.arrivalAt.x, ex.x0, ex.x1) - game.arrivalAt.x, clamp(game.arrivalAt.y, ex.y0, ex.y1) - game.arrivalAt.y) < 64) continue;
    // Kit's body (feet to head) touching the strip counts: landing leaves feet a hair below a floor top (float drift)
    const inside = p.x >= ex.x0 && p.x <= ex.x1 && p.y >= ex.y0 - 1 && p.y - p.h <= ex.y1 + 1;
    if (ex.digit && ex.digit === game.arrivedVia) { if (!inside && game.time - game.arrivedAt > 0.6) game.arrivedVia = null; continue; } // no bouncing straight back
    if (inside) { goTo(ex.to, ex.entry); break; }
  }
  if (room.hooks && room.hooks.update) room.hooks.update(api, dt, events);

  for (const ev of events) {
    if (ev.type === 'noise') for (const e of game.enemies) hearNoise(e, ev.x, ev.y, ev.r);
    if (ev.type === 'jump') audio.jump();
    if (ev.type === 'hookMiss' && !(game.missQuietT > 0)) { game.miss = { x: ev.x, y: ev.y, t: 0.6 }; say('NO HOOK POINT IN REACH. LOOK FOR A RING.', 1.2); }
    if (ev.type === 'land') { audio.land(); if (inPuddle(ev.x)) { splash(ev.x, ev.y, 10); audio.splash(); for (const e of game.enemies) hearNoise(e, ev.x, ev.y, T.NOISE_RADIUS); } }
    if (ev.type === 'slide' || ev.type === 'dash') audio.slide();
    if (ev.type === 'alert') { audio.alert(); hint('chase', 'SPOTTED! BREAK LINE OF SIGHT OR HIDE TO LOSE THEM', 4); }
    if (ev.type === 'lost') { game.popups.push({ x: ev.e.x, y: ev.e.y - ev.e.h - 10, s: 'LOST YOU', t: 1.4, c: [140, 200, 190] }); hint('lost', 'THEY LOST YOU. THEY SEARCH, THEN GIVE UP.', 3.5); }
    if (ev.type === 'walljump' || ev.type === 'grapple' || ev.type === 'slide' || ev.type === 'dash') game.used[ev.type] = (game.used[ev.type] || 0) + 1;
    if (ev.type === 'die' && game.state === 'play') {
      game.state = 'caught'; game.caughtT = 0.5; game.flash = 0.35; p.caught = true; game.diedOnly = true; audio.land(); if (ev.why) say(ev.why, 0.6);
      game.deaths = (game.deaths || 0) + 1;
    }
    if (ev.type === 'caught' && game.state === 'play') {
      game.state = 'caught'; game.caughtT = 1.4; game.flash = 0.6; p.caught = true; audio.caught(); say('CAUGHT', 1.4);
    }
  }
  for (const e of game.enemies) {
    if (e.state === 'suspicious' && !e.wasSus) audio.suspicious();
    e.wasSus = e.state === 'suspicious';
  }

  game.prompts = computePrompts(p, room);
  updateParticles(dt);
  updateCamera(dt);
  if (game.msgT > 0) game.msgT -= dt;
  if (game.miss) { game.miss.t -= dt; if (game.miss.t <= 0) game.miss = null; }
  if (game.titleCard) { game.titleCard.t -= dt; if (game.titleCard.t <= 0) game.titleCard = null; }
  input.endStep();
}

// Contextual prompts: which move matters right now, with its key. Each teaching prompt retires after 3 uses.
// Tests read game.prompts (ids) to check the right move is taught at the right moment.
function computePrompts(p, room) {
  const out = [];
  if (game.state !== 'play' || p.caught) return out;
  const teach = (id) => (game.used[id] || 0) < 3;
  if (p.abilities.dash && teach('steal') && game.enemies.some((e) => e.loot > 0 && !(e.dazed > 0) && e.state !== 'chase' && Math.abs(e.x - p.x) < 46 && Math.abs(e.y - p.y) < 14 && lineOfSight(room, p.x, p.y - 7, e.x, e.y - 7)))
    out.push({ id: 'steal', x: p.x, y: p.y - 24, keys: ['SHIFT'], text: 'DASH THROUGH TO SWIPE' });
  if (p.abilities.walljump && !p.grounded && !p.grapple && (p.wallDir || p.wallCoyote > 0) && teach('walljump'))
    out.push({ id: 'walljump', x: p.x, y: p.y - 24, keys: ['SPACE'], text: 'WALL JUMP' });
  if (p.abilities.grapple && p.aimTarget && !p.grapple && teach('grapple')) {
    const t = p.aimTarget;
    out.push({ id: 'grapple', x: t.x, y: t.y - 20, keys: ['CLICK', 'F'], text: 'SWING' });
  }
  if (p.grapple && teach('grapple')) out.push({ id: 'release', x: p.x, y: p.y - 24, keys: ['SPACE'], text: 'LET GO, UP CLIMBS' });
  if (p.grounded && !p.sliding) {
    const ahead = p.x + p.facing * 5;
    const blockedTall = overlapsSolid(room, ahead, p.y, p.w, T.HIT_H);
    const lowGap = blockedTall && !overlapsSolid(room, ahead, p.y, p.w, T.SLIDE_H) && !overlapsSolid(room, ahead + p.facing * 10, p.y, p.w, T.SLIDE_H) && overlapsSolid(room, ahead, p.y + 3, p.w, 2);
    if (lowGap && p.abilities.dash) out.push({ id: 'slide', x: p.x, y: p.y - 24, keys: ['SHIFT'], text: 'DASH UNDER' });
    if (lowGap && !p.abilities.dash) out.push({ id: 'slide-locked', x: p.x, y: p.y - 24, keys: [], text: 'TOO LOW TO CRAWL' });
  }
  // breakable grates and shutters: say how to break them (and that you can't yet)
  for (const d of room.doors || []) {
    if (d.open) continue;
    const near = d.cells.some(([x, y]) => Math.abs(x * 8 + 4 - p.x) < 28 && Math.abs(y * 8 + 4 - (p.y - 7)) < 28);
    if (!near) continue;
    const below = d.cells.some(([x, y]) => y * 8 >= p.y - 1);
    if (d.ability === 'dash') out.push(p.abilities.dash
      ? { id: 'smash', x: p.x, y: p.y - 24, keys: below ? ['SPACE', 'SHIFT+S'] : ['SHIFT'], text: below ? 'JUMP, DASH DOWN TO SMASH' : 'DASH INTO IT' }
      : { id: 'smash-locked', x: p.x, y: p.y - 24, keys: [], text: 'CRACKED. NEEDS A HARD HIT' });
    break;
  }
  if (p.hidden) out.push({ id: 'hidden', x: p.x, y: p.y - 22, keys: [], text: 'HIDDEN' });
  let overKit = false;
  return out.filter((q) => q.id === 'grapple' || (!overKit && (overKit = true)));
}

function titleCam(dt) {
  const r = game.room;
  game.cam.x = clamp(20 + Math.sin(game.time * 0.05) * 30, 0, r.w - W);
  game.lights = allLights();
  updateParticles(dt);
}

function updateCamera(dt) {
  const p = game.player, r = game.room;
  const look = clamp(p.vx * 0.5, -50, 50);
  const tx = clamp(p.x + look - W / 2, 0, r.w - W);
  const ty = clamp(p.y - H * 0.62, 0, Math.max(0, r.h - H));
  game.cam.x = lerp(game.cam.x, tx, 1 - Math.exp(-dt * 5));
  game.cam.y = lerp(game.cam.y, ty, 1 - Math.exp(-dt * 5));
}

function splash(x, y, n) {
  for (let i = 0; i < n; i++) game.particles.push({ x: x + (R() - 0.5) * 6, y: y - 1, vx: (R() - 0.5) * 60, vy: -40 - R() * 70, t: 0.35 + R() * 0.2, c: [150, 160, 190] });
}

function updateParticles(dt) {
  const room = game.room, cam = game.cam;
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
  for (const pp of game.popups) { pp.t -= dt; pp.y -= dt * 14; }
  game.popups = game.popups.filter((q) => q.t > 0);
}

// ---------- drawing ----------
const WHITE = [235, 230, 225], DIM = [140, 135, 150], YEL = [255, 210, 90], RED = [255, 70, 80], MAG = [255, 110, 210];

function drawHud() {
  const p = game.player;
  if (game.state === 'title') {
    const t = 'SMALL CHANGE';
    // big title: 2x scaled text
    const tw = textWidth(t) * 3;
    bigText(hud, t, Math.floor((W - tw) / 2), 14, 3, [255, 150, 225]);
    const s = 'A RAINY NIGHT. A TINY THIEF. THE TRIAD\'S POCKETS.';
    drawText(hud, s, Math.floor((W - textWidth(s)) / 2), 40, DIM);
    drawControls('CONTROLS', 56);
    const c = 'CLICK OR PRESS SPACE TO START', k = 0.65 + 0.35 * Math.sin(game.time * 3);
    drawText(hud, c, Math.floor((W - textWidth(c)) / 2), 240, WHITE.map((v) => Math.round(v * k)));
    drawCrosshair(null);
    return;
  }
  drawText(hud, '$' + game.coins, 8, 8, YEL);
  if (p.abilities.dash) drawText(hud, 'DASH', 8, 16, p.dashes > 0 ? [255, 120, 210] : DIM);
  // enemy states
  for (const e of game.enemies) {
    const sx = Math.round(e.x - game.cam.x), sy = Math.round(e.y - e.h - (e.kind === 'enforcer' ? 18 : 8) - game.cam.y);
    if (sx < -10 || sx > W + 10) continue;
    // loot glint on the back pocket: shows who can be robbed (only when Kit is close and the guard isn't hunting)
    if (e.loot > 0 && e.state !== 'chase' && Math.hypot(e.x - p.x, e.y - p.y) < 110) {
      const gx = Math.round(e.x - e.facing * 6 - game.cam.x), gy = Math.round(e.y - e.h * 0.45 - game.cam.y);
      const on = Math.floor(game.time * 2.5) % 3 !== 0;
      if (on) { hud.px(gx, gy, YEL); hud.px(gx - 1, gy, [180, 140, 50]); hud.px(gx, gy - 1, [180, 140, 50]); }
    }
    if (e.state === 'chase') {
      drawText(hud, '!', sx - 1, sy, RED);
      // losing-you meter: drains while the guard can't see Kit; empty = he gives up the chase
      if (e.lostT > 0.05) {
        const w = Math.round((1 - clamp(e.lostT / T.LOSE_TIME, 0, 1)) * 9);
        for (let i = 0; i < 9; i++) hud.px(sx - 4 + i, sy + 7, i < w ? RED : [60, 60, 70]);
      }
    }
    else if (e.state === 'suspicious' || e.sus > 0.15) {
      drawText(hud, '?', sx - 1, sy, YEL);
      const w = Math.round(clamp(e.sus, 0, 1) * 9);
      for (let i = 0; i < 9; i++) hud.px(sx - 4 + i, sy + 7, i < w ? YEL : [60, 60, 70]);
    } else if (e.state === 'search') drawText(hud, '?', sx - 1, sy, DIM);
  }
  for (const q of game.prompts) drawPrompt(q);
  if (p.stealTarget) {
    const sx = Math.round(p.x - game.cam.x), sy = Math.round(p.y - 24 - game.cam.y);
    const w = Math.round(clamp(p.stealT / T.STEAL_TIME, 0, 1) * 19);
    for (let i = 0; i < 19; i++) hud.px(sx - 9 + i, sy + 10, i < w ? YEL : [60, 60, 70]);
  }
  for (const q of game.popups) drawText(hud, q.s, Math.round(q.x - game.cam.x - textWidth(q.s) / 2), Math.round(q.y - game.cam.y), q.c || YEL, Math.min(255, q.t * 400));
  if (game.titleCard) { // area title card: fades in and out near the top
    const tc = game.titleCard, a = clamp(Math.min(tc.t, 3.2 - tc.t + (tc.small ? 1.4 : 0)) * 2, 0, 1);
    const col = (c) => c.map((v) => Math.round(v * a));
    if (tc.small) drawText(hud, tc.s, Math.floor((W - textWidth(tc.s)) / 2), 22, col(DIM));
    else {
      const tw = textWidth(tc.s) * 2;
      bigText(hud, tc.s, Math.floor((W - tw) / 2), 30, 2, col([255, 150, 225]));
      if (tc.sub) drawText(hud, tc.sub, Math.floor((W - textWidth(tc.sub)) / 2), 48, col(DIM));
    }
  }
  if (game.msgT > 0 && game.msg) {
    const big = game.msg === 'CAUGHT';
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
// Crosshair at the mouse: pink and ringed when it is on a sign Kit can grapple.
function drawCrosshair(p) {
  const mx = Math.round(input.mouse.x), my = Math.round(input.mouse.y);
  if (!input.mouse.seen) return;
  const hot = p && p.abilities.grapple && p.aimTarget && p.mouseAimT > 0;
  const c = hot ? MAG : [245, 240, 250], sh = [10, 8, 14];
  // a bold plus with a dark outline so it reads on bright neon and on black
  const arms = [];
  for (let k = 2; k <= 6; k++) arms.push([-k, 0], [k, 0], [0, -k], [0, k]);
  for (const [dx, dy] of arms) for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) hud.px(mx + dx + ox, my + dy + oy, sh);
  for (const [dx, dy] of arms) hud.px(mx + dx, my + dy, c);
  hud.px(mx, my, c);
  if (hot) for (let a = 0; a < 20; a++) hud.px(mx + Math.round(Math.cos(a / 20 * 6.283) * 8), my + Math.round(Math.sin(a / 20 * 6.283) * 8), c);
}
const CONTROLS = [
  [['A', 'D'], 'MOVE  (OR ARROWS)'],
  [['SPACE'], 'JUMP  (TAP = SHORT HOP)'],
  [['SPACE'], 'ON A WALL: WALL JUMP'],
  [['SHIFT', 'X'], 'DASH + DIRECTION (PINK DOT = READY)'],
  [['SHIFT'], 'DASH THROUGH A GUARD: SWIPE'],
  [['W'], 'HOLD ON A WALL: CLIMB'],
  [['CLICK', 'F'], 'HOOK A CYAN RING, SPACE LETS GO'],
  [['M'], 'MUTE'],
  [['H', 'ESC'], 'THIS SCREEN'],
];
function drawControls(title, top = 44) {
  hud.rect(110, top, 260, 172, [8, 7, 12], 225);
  drawText(hud, title, Math.floor((W - textWidth(title)) / 2), top + 10, MAG);
  CONTROLS.forEach(([keys, text], i) => {
    let x = 126; const y = top + 28 + i * 14;
    keys.forEach((k, j) => { if (j) { drawText(hud, '/', x, y + 2, DIM); x += 6; } x += keycap(k, x, y) + 2; });
    drawText(hud, text, 196, y + 2, WHITE);
  });
  const tip = 'A ? MEANS A GUARD SAW YOU. GET OUT OF SIGHT BEFORE THE !';
  drawText(hud, tip, Math.floor((W - textWidth(tip)) / 2), top + 156, DIM);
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

function bigText(L, s, x, y, k, c) {
  const tmp = createLayer(textWidth(s) + 1, 6);
  drawText(tmp, s, 0, 0, c);
  for (let j = 0; j < 6; j++) for (let i = 0; i < tmp.w; i++) {
    const a = tmp.albedo[(j * tmp.w + i) * 4 + 3];
    if (a) L.rect(x + i * k, y + j * k, k, k, c);
  }
}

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

// THE hook language: every grapple point, and nothing else in the game, wears this cyan ring with four ticks.
// Out of reach: a dim ring. In reach: bright and pulsing. The one a click or F would hook: a double ring and a
// dotted line from Kit's hand. District art must never draw anything that looks like this.
const HOOK = [40, 255, 215], HOOK_DIM = [20, 120, 105];
function drawAnchors(cam) {
  const p = game.player, room = game.room;
  if (!room.grapplePoints || !room.grapplePoints.length || !p.abilities.grapple) return;
  const inReach = new Set(p.grapple ? [] : reachable(p, room));
  const target = !p.grapple && p.aimTarget;
  const t = game.time;
  for (const g of room.grapplePoints) {
    const cx = Math.round(g.x - cam.x), cy = Math.round(g.y - cam.y);
    if (cx < -20 || cy < -20 || cx > W + 20 || cy > H + 20) continue;
    const near = inReach.has(g), isT = target === g || (p.grapple && p.grapple.point === g);
    const r = near ? 10 + (Math.floor(t * 4) % 2) : 10;
    const c = near || isT ? HOOK : HOOK_DIM, e = near || isT ? 200 : 70, ink = [6, 10, 12];
    const ring = (rad, col, em, dashed) => {
      for (let a = 0; a < 48; a++) {
        if (dashed && a % 3 === 2) continue;
        const x = cx + Math.round(Math.cos(a / 48 * 6.283) * rad), y = cy + Math.round(Math.sin(a / 48 * 6.283) * rad);
        dyn.px(x, y, col); if (em) dyn.aux(x, y, 0, em);
        hud.px(x, y, col); // crisp copy on the HUD so bright neon and bloom never wash it out
      }
    };
    // dark rims inside and outside (two pixels each, on the HUD) keep the ring readable on a bright sign and on black
    const rim = (rad) => { for (let a = 0; a < 64; a++) hud.px(cx + Math.round(Math.cos(a / 64 * 6.283) * rad), cy + Math.round(Math.sin(a / 64 * 6.283) * rad), ink); };
    rim(r - 1); rim(r - 2); rim(r + 1); rim(r + 2);
    ring(r, c, e, !near && !isT);
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) for (let k = r + 2; k <= r + 4; k++) {
      dyn.px(cx + dx * k, cy + dy * k, c); dyn.aux(cx + dx * k, cy + dy * k, 0, e); hud.px(cx + dx * k, cy + dy * k, c);
    }
    if (isT) {
      ring(r - 4, HOOK, 150); rim(r - 5);
      if (!p.grapple) { // preview line from Kit's hand
        const hx = p.x - cam.x, hy = p.y - 10 - cam.y, d = Math.hypot(cx - hx, cy - hy), n = Math.floor(d / 3);
        for (let i = 2; i < n - 2; i++) if ((i + Math.floor(t * 12)) % 3 === 0) {
          const x = Math.round(hx + (cx - hx) * i / n), y = Math.round(hy + (cy - hy) * i / n);
          dyn.px(x, y, HOOK); dyn.aux(x, y, 0, 160);
        }
      }
    }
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
  const ex = (room.exits || []).find((e) => e.digit && e.digit === room.next) || (!room.next && (room.exits || []).length === 1 ? room.exits[0] : null);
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
  const a = 0.7 + 0.3 * Math.sin(game.time * 3), col = [Math.round(255 * a), Math.round(240 * a), Math.round(170 * a)];
  // a bold ">" (two strokes, dark outline) pointing along ang: big enough to spot at a glance on any wall
  const pts = [];
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) for (const t of [0, 1]) {
    const bx = -i - t, by = s * i; // a ">" pointing along +x, rotated
    pts.push([ax + Math.round(bx * Math.cos(ang) - by * Math.sin(ang)), ay + Math.round(bx * Math.sin(ang) + by * Math.cos(ang))]);
  }
  for (const [x, y] of pts) for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) hud.px(x + ox, y + oy, [10, 8, 14]);
  for (const [x, y] of pts) hud.px(x, y, col);
}
function render() {
  if (!game.room) return;
  dyn.clear(); hud.clear();
  const cam = { x: Math.round(game.cam.x), y: Math.round(game.cam.y) };
  for (const k of game.pickups) if (!k.taken) drawPickup(k);
  for (const e of game.enemies) drawEnemy(dyn, e, e.x - cam.x, e.y - cam.y, game.time);
  if (game.state !== 'title') drawAnchors(cam);
  if (game.state !== 'title') drawPlayer(dyn, game.player, game.player.x - cam.x, game.player.y - cam.y, game.time);
  for (const q of game.particles) dyn.px(q.x - cam.x, q.y - cam.y, q.c, 200);
  if (game.room.hooks && game.room.hooks.drawDyn) game.room.hooks.drawDyn(api, dyn, cam);
  drawHud();
  if (game.state !== 'title' && game.room.hooks && game.room.hooks.drawHud) game.room.hooks.drawHud(api, hud);
  if (game.paused) drawControls(game.state === 'title' ? 'CONTROLS' : 'PAUSED: CLICK OR H TO GO ON');
  if (game.showPerf) drawPerf();
  if (game.state !== 'title') drawGuide(cam);
  if (game.miss) drawMiss(cam);
  drawCrosshair(game.state === 'title' ? null : game.player);
  renderer.render({
    cam, time: game.time, lights: game.lights.length ? game.lights : allLights(), dyn, hud,
    fade: game.state === 'title' ? 1 : game.fade, flash: game.flash, flashCol: game.state === 'caught' ? [0.5, 0.05, 0.1] : [0.55, 0.6, 0.6],
  });
}

// progress survives a reload: the room and entry Kit last walked into, and the loot
function saveProgress() {
  if (params.has('test')) return;
  try { localStorage.setItem('small-change-save', JSON.stringify({ room: game.door && game.door.to, entry: game.door && game.door.entry, coins: game.coins })); } catch (e) { /* storage off: play on */ }
}
let saved = null;
if (!params.has('room') && !params.has('test')) {
  try { saved = JSON.parse(localStorage.getItem('small-change-save') || 'null'); } catch (e) { saved = null; }
  if (saved && !ROOMS[saved.room]) saved = null;
}
if (saved) { game.coins = saved.coins || 0; loadRoom(ROOMS[saved.room](), saved.entry); }
else loadRoom(ROOMS[params.get('room') || START_ROOM](), params.get('entry'));
if (params.has('x')) {
  game.player.x = +params.get('x'); game.player.y = +(params.get('y') || game.player.y);
  snapCamera();
}
if (params.has('cam')) { const [cx, cy] = params.get('cam').split(',').map(Number); game.cam.x = cx; game.cam.y = cy || 0; game.freezeCam = true; }

startLoop(update, render, params.has('test'));
