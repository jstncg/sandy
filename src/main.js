// Small Change: boot, game state, camera, particles, HUD.
import { W, H, startLoop, createInput, clamp, lerp, rng } from './engine/core.js';
import { createRenderer } from './engine/renderer.js';
import { createLayer, drawText, textWidth, hex } from './engine/painter.js';
import { ROOMS } from './game/rooms/index.js';
import { createPlayer, updatePlayer, drawPlayer } from './game/player.js';
import { createEnemy, resetEnemy, updateEnemy, drawEnemy, enemyLights, hearNoise } from './game/enemies.js';
import { lightLevel } from './game/world.js';
import { createAudio } from './game/audio.js';
import { T } from './game/tuning.js';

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
  particles: [], popups: [], lights: [], stepT: 0, msg: null, msgT: 0, ended: false, hints: {},
};
window.__game = game;

// Abilities each pickup kind grants, and the line shown when Kit picks it up.
const PICKUPS = {
  boots: { ability: 'slide', msg: 'SLICK BOOTS: PRESS S TO SLIDE' },
  gloves: { ability: 'walljump', msg: 'GRIP GLOVES: JUMP OFF WALLS' },
  hook: { ability: 'grapple', msg: 'KITE HOOK: CLICK A NEON SIGN TO SWING' },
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
  if (keep) game.player.abilities = keep;
  game.ended = false; game.particles = [];
  audio.setRoom(game.door ? game.door.to : params.get('room') || 'market', room);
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
  game.coins = game.coinsAtCheckpoint;
  for (const e of game.enemies) { resetEnemy(e); e.loot = e.lootAtCheckpoint ?? e.loot0; }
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
  if (game.room.hooks && game.room.hooks.lights) out.push(...game.room.hooks.lights(api));
  return out;
}

function inPuddle(x) { return game.room.puddles.some(([a, b]) => x >= a && x <= b); }

function update(dt) {
  game.time += dt;
  if (game.state === 'title') {
    if (input.mouse.clicked || input.jumpPressed() || input.interactPressed()) { game.state = 'play'; audio.start(); }
    titleCam(dt);
    input.endStep();
    return;
  }
  const p = game.player, room = game.room;
  const events = [];
  game.lights = allLights();

  if (game.state === 'door') {
    game.doorT -= dt; game.fade = clamp(game.doorT / 0.35, 0, 1);
    if (game.doorT <= 0) { loadRoom(ROOMS[game.door.to](), game.door.entry); game.state = 'play'; game.fade = 0; }
    input.endStep();
    return;
  }
  if (game.state === 'caught') {
    game.caughtT -= dt;
    game.flash = Math.max(0, game.flash - dt * 1.5);
    game.fade = clamp(game.caughtT / 0.6, 0, 1);
    if (game.caughtT <= 0) { respawn(); game.state = 'play'; game.fade = 0; }
    for (const e of game.enemies) e.vx = 0;
    input.endStep();
    return;
  }
  if (game.fade < 1) game.fade = Math.min(1, game.fade + dt * 2.5);

  updatePlayer(p, input, room, dt, events, game.cam);
  if (game.time > 1) hint('sneak', 'SHIFT TO SNEAK. STAY OUT OF THE LIGHT.', 4);
  for (const e of game.enemies) {
    if (e.loot > 0 && e.state === 'patrol' && Math.abs(e.x - p.x) < 90 && Math.abs(e.y - p.y) < 30) hint('steal', 'GET BEHIND A GUARD AND HOLD E TO STEAL', 5);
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

  // stealing
  const target = game.enemies.find((e) => e.loot > 0 && e.state !== 'chase' && !e.seeing &&
    Math.abs(p.x - (e.x - e.facing * 7)) < T.STEAL_REACH && Math.abs(p.y - e.y) < 12 && Math.sign(p.x - e.x) === -e.facing);
  p.stealTarget = target || null;
  if (target && input.interact()) {
    p.stealT += dt;
    if (p.stealT >= T.STEAL_TIME) {
      game.coins += target.loot;
      game.popups.push({ x: target.x, y: target.y - target.h - 6, s: '+$' + target.loot, t: 1.2 });
      target.loot = 0; p.stealT = 0; audio.coin();
    }
  } else p.stealT = Math.max(0, p.stealT - dt * 2);

  // pickups
  for (const k of game.pickups) {
    if (k.taken || Math.abs(p.x - k.x) > 8 || Math.abs(p.y - k.y) > 14) continue;
    k.taken = true; audio.pickup();
    const def = PICKUPS[k.kind];
    if (def) { p.abilities[def.ability] = true; say(def.msg, 4); }
  }
  // checkpoints
  for (const cp of room.checkpoints) if (Math.abs(p.x - cp.x) < 12 && Math.abs(p.y - cp.y) < 6) setCheckpoint(cp);
  // exit
  // exits: rectangles that lead to another room (room.exits), or the old single room.exit
  for (const ex of room.exits || []) {
    if (p.x >= ex.x0 && p.x <= ex.x1 && p.y >= ex.y0 && p.y <= ex.y1) { goTo(ex.to, ex.entry); break; }
  }
  if (room.hooks && room.hooks.update) room.hooks.update(api, dt, events);

  for (const ev of events) {
    if (ev.type === 'noise') for (const e of game.enemies) hearNoise(e, ev.x, ev.y, ev.r);
    if (ev.type === 'jump') audio.jump();
    if (ev.type === 'land') { audio.land(); if (inPuddle(ev.x)) { splash(ev.x, ev.y, 10); audio.splash(); for (const e of game.enemies) hearNoise(e, ev.x, ev.y, T.NOISE_RADIUS); } }
    if (ev.type === 'slide') audio.slide();
    if (ev.type === 'alert') audio.alert();
    if (ev.type === 'caught' && game.state === 'play') {
      game.state = 'caught'; game.caughtT = 1.4; game.flash = 0.6; p.caught = true; audio.caught(); say('CAUGHT', 1.4);
    }
  }
  for (const e of game.enemies) {
    if (e.state === 'suspicious' && !e.wasSus) audio.suspicious();
    e.wasSus = e.state === 'suspicious';
  }

  updateParticles(dt);
  updateCamera(dt);
  if (game.msgT > 0) game.msgT -= dt;
  input.endStep();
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
  hud.clear();
  const p = game.player;
  if (game.state === 'title') {
    const t = 'SMALL CHANGE';
    // big title: 2x scaled text
    const tw = textWidth(t) * 3;
    bigText(hud, t, Math.floor((W - tw) / 2), 70, 3, [255, 150, 225]);
    const s = 'A RAINY NIGHT. A TINY THIEF. THE TRIAD\'S POCKETS.';
    drawText(hud, s, Math.floor((W - textWidth(s)) / 2), 96, DIM);
    const c = 'CLICK TO START';
    if (Math.floor(game.time * 1.6) % 2 === 0) drawText(hud, c, Math.floor((W - textWidth(c)) / 2), 200, WHITE);
    const k = 'A/D MOVE  SPACE JUMP  SHIFT SNEAK  E STEAL';
    drawText(hud, k, Math.floor((W - textWidth(k)) / 2), 214, DIM);
    return;
  }
  drawText(hud, '$' + game.coins, 8, 8, YEL);
  if (p.abilities.slide) drawText(hud, 'SLIDE', 8, 16, DIM);
  // visibility meter (how lit Kit is)
  const v = clamp(p.visibility * 2, 0, 1);
  for (let i = 0; i < 20; i++) hud.px(W - 28 + i, 10, i / 20 < v ? [200, 190, 120] : [50, 50, 60]);
  drawText(hud, p.hidden ? 'HIDDEN' : 'LIGHT', W - 28, 13, p.hidden ? [110, 200, 190] : DIM);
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
    if (e.state === 'chase') drawText(hud, '!', sx - 1, sy, RED);
    else if (e.state === 'suspicious' || e.sus > 0.15) {
      drawText(hud, '?', sx - 1, sy, YEL);
      const w = Math.round(clamp(e.sus, 0, 1) * 9);
      for (let i = 0; i < 9; i++) hud.px(sx - 4 + i, sy + 7, i < w ? YEL : [60, 60, 70]);
    } else if (e.state === 'search') drawText(hud, '?', sx - 1, sy, DIM);
  }
  if (p.stealTarget) {
    const sx = Math.round(p.x - game.cam.x), sy = Math.round(p.y - 26 - game.cam.y);
    const s = 'HOLD E';
    drawText(hud, s, sx - Math.floor(textWidth(s) / 2), sy, WHITE);
    const w = Math.round(clamp(p.stealT / T.STEAL_TIME, 0, 1) * 15);
    for (let i = 0; i < 15; i++) hud.px(sx - 7 + i, sy + 7, i < w ? YEL : [60, 60, 70]);
  }
  for (const q of game.popups) drawText(hud, q.s, Math.round(q.x - game.cam.x - textWidth(q.s) / 2), Math.round(q.y - game.cam.y), YEL, Math.min(255, q.t * 400));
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

function render() {
  if (!game.room) return;
  dyn.clear();
  const cam = { x: Math.round(game.cam.x), y: Math.round(game.cam.y) };
  for (const k of game.pickups) if (!k.taken) drawPickup(k);
  for (const e of game.enemies) drawEnemy(dyn, e, e.x - cam.x, e.y - cam.y, game.time);
  if (game.state !== 'title') drawPlayer(dyn, game.player, game.player.x - cam.x, game.player.y - cam.y, game.time);
  for (const q of game.particles) dyn.px(q.x - cam.x, q.y - cam.y, q.c, 200);
  if (game.room.hooks && game.room.hooks.drawDyn) game.room.hooks.drawDyn(api, dyn, cam);
  drawHud();
  if (game.state !== 'title' && game.room.hooks && game.room.hooks.drawHud) game.room.hooks.drawHud(api, hud);
  renderer.render({
    cam, time: game.time, lights: game.lights.length ? game.lights : allLights(), dyn, hud,
    fade: game.state === 'title' ? 1 : game.fade, flash: game.flash,
  });
}

loadRoom(ROOMS[params.get('room') || 'market'](), params.get('entry'));
if (params.has('x')) {
  game.player.x = +params.get('x'); game.player.y = +(params.get('y') || game.player.y);
  snapCamera();
}
if (params.has('cam')) { const [cx, cy] = params.get('cam').split(',').map(Number); game.cam.x = cx; game.cam.y = cy || 0; game.freezeCam = true; }

startLoop(update, render, params.has('test'));
