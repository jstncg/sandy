// Sandy drawn by pixelcore (?px=1). Same face as src/engine/renderer.js (setRoom(room), render(frame)), so main.js
// swaps one for the other and the gameplay code never knows. Frame: 1440x810 art px; one world px = ART (3) art px.
//
// A room reaches the renderer one of two ways:
//   * a pixelcore bake (src/game/px/<room id>.js exporting bake(room) → { baked, env, palette, lights }): the room
//     repainted with the skill's primitives (unlit mid-tone albedo, normals, depth bands, emitters);
//   * LEGACY: the room's painted layers (far, mid, play, front) carried into G-buffer layers as they are: albedo,
//     z by band (play px with the occluder byte = SURFACE, the rest = WALL), emissive from aux R, normals from L.nrm.
//     Every room plays under ?px=1 from day one; each repaint replaces its legacy look.
// Actors: main.js still draws Kit, enemies, ??? frames, blood and particles into `dyn` (screen-space, art px). Each
// frame that buffer is copied into a world-sized ACTOR layer (z ACTOR, occ 0, bevel normals from the silhouette,
// emissive from aux R) and only the touched tiles are re-uploaded (updateLayerRect: no light re-freeze). Native
// pixelcore bodies (src/game/pcbody, ?pcbody=1) draw with r.batch instead and are left out of the copy.
// HUD: the `hud` layer (world px) goes to r.ui as runs of exact colours, after the palette snap.
import { createRenderer } from './engine/gfx/renderer.js';
import { Z } from './engine/gfx/depth.js';
import { createLife } from './engine/live/life.js';
import { createWind } from './engine/live/core.js';
import { createParticles } from './engine/phys/particles.js';
import { createCollider } from './engine/fxkit/collide.js';
import { createWeather, defineEmitters } from './engine/fxkit/emitters.js';
import { W, H, ART } from '../engine/core.js';

const VW = W * ART, VH = H * ART;
const PTS = typeof location !== 'undefined' && new URLSearchParams(location.search).has('pts') ? +new URLSearchParams(location.search).get('pts') : 3;
const zb = (z) => Math.max(1, Math.min(254, Math.round(z * 255)));
const ZB = { far: zb(Z.BG2), mid: zb(Z.BG1), wall: zb(Z.WALL), surface: zb(Z.SURFACE), front: zb(Z.FORE), actor: zb(Z.ACTOR) };
const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();

// repainted rooms: id -> module path (bake(room) → { baked, env, palette, lights, rain? })
const PX_ROOMS = Object.fromEntries(['m4', 'm5', 'm6', 's5', 's6', 's7', 'k4', 'k5', 'k6', 't5', 't6', 't7', 'boss', 'sewer']
  .map((id) => [id, `../game/px/${id}.js`])); // a room without its file yet plays its legacy art
const pxMods = {};
export async function preloadRooms() {
  await Promise.all(Object.entries(PX_ROOMS).map(([id, p]) => import(p).then((m) => { pxMods[id] = m; }).catch(() => {})));
}

// a painter layer (src/engine/painter.js) as a BakedLayer. kind: 'far' | 'mid' | 'play' | 'front'
function legacyLayer(name, L, kind, parallax) {
  const s = L.s || 1, k = s === 1 ? ART : 1, sw = L.bw || L.w, sh = L.bh || L.h;
  const w = sw * k, h = sh * k;
  const albedo = new Uint8Array(w * h * 4), aux = new Uint8Array(w * h * 4);
  const A = L.albedo, X = L.auxBuf, N = L.nrm;
  for (let y = 0; y < h; y++) {
    const sy = (y / k) | 0;
    for (let x = 0; x < w; x++) {
      const si = sy * sw + ((x / k) | 0), i = (y * w + x) * 4;
      if (A[si * 4 + 3] < 128) continue;
      const occ = kind === 'play' ? X[si * 4 + 3] : 0;
      albedo[i] = A[si * 4]; albedo[i + 1] = A[si * 4 + 1]; albedo[i + 2] = A[si * 4 + 2]; albedo[i + 3] = occ;
      aux[i] = kind === 'play' ? (occ >= 128 ? ZB.surface : ZB.wall) : ZB[kind];
      aux[i + 1] = X[si * 4];
      aux[i + 2] = N ? N[si * 2] : 128; aux[i + 3] = N ? N[si * 2 + 1] : 128;
    }
  }
  const z = kind === 'play' ? Z.SURFACE : kind === 'front' ? Z.FORE : kind === 'mid' ? Z.BG1 : Z.BG2;
  return { name, z, parallax: [parallax, parallax], x: 0, y: 0, width: w, height: h, albedo, aux };
}

function legacyEnv(room) {
  const amb = room.ambient || [0.12, 0.12, 0.16], sky = room.sky || [0.02, 0.02, 0.03];
  return {
    palette: room.palette || null,
    sky: { top: sky.map((v) => v * 0.6), bottom: sky.map((v) => v * 1.6) },
    ambient: { near: amb.map((v) => v * 0.9), far: amb.map((v) => v * 1.3), form: 0.5 },
    sun: { dir: [0.25, 0.97], color: [0.55, 0.65, 1], intensity: room.indoor ? 0.15 : 0.35 },
    emissiveGain: 0.4,
    bloom: { threshold: 0.95, intensity: 1.2, radius: 6, halo: 0.1, land: 0.85 },
    lights: { wobble: 0.3, dither: 0.02, normal: 0.4, budget: 12 },
    grade: { dither: 0.03, ditherFar: 0, saturation: 1, tint: [1, 1, 1] },
    fog: { near: [0.05, 0.045, 0.08], far: [0.12, 0.1, 0.16], start: 0.6 },
  };
}

export function createPxRenderer(canvas) {
  const r = createRenderer(canvas, { width: VW, height: VH, autoResize: false, quality: qs.get('q') && qs.get('q') !== 'auto' ? qs.get('q') : 'med', nopasses: qs.get('nopasses') || undefined });
  // frame-time budget (Dec 4, measured): 1440x810 with 3 shadowed lamps holds 60 fps on the Air at q=low (11.3 ms,
  // 0 frames over 18 ms) and on the Pro at q=med (7.6 ms). AUTO picks the tier per machine; ?q=high|med|low pins one.
  if (!qs.get('q') || qs.get('q') === 'auto') r.setAutoQuality(true);
  let room = null, env = null, staticLights = [], actors = null, roomMod = null, baseGrade = null;
  // actor layer: tiles touched last frame, so they are cleared and re-uploaded
  const TS = 96; let dirty = new Set(), prevDirty = new Set();
  const light = { x: 0, y: 0, color: [1, 1, 1], intensity: 1, radius: 64, kind: 'point' };

  function setRoom(rm) {
    room = rm;
    const mod = pxMods[rm.id];
    let layers;
    if (mod && !qs.has('legacy')) {
      const id = rm.id.toUpperCase(), bake = mod.bake || mod['bake' + id];
      const out = bake(rm, { view: [VW, VH] });
      layers = out.baked.layers || out.baked; env = out.env; staticLights = out.lights || [];
      roomMod = { ...out, draw: out.draw || mod.draw || mod['drawRain' + id] };
    } else {
      layers = [
        legacyLayer('far', rm.far, 'far', rm.farP ?? 0.25),
        legacyLayer('mid', rm.mid, 'mid', rm.midP ?? 0.5),
        legacyLayer('play', rm.play, 'play', 1),
        legacyLayer('front', rm.front, 'front', 1),
      ];
      env = legacyEnv(rm); staticLights = []; roomMod = null;
    }
    const pw = rm.w * ART, ph = rm.h * ART;
    actors = { name: 'actors', z: Z.ACTOR, parallax: [1, 1], x: 0, y: 0, width: pw, height: ph, albedo: new Uint8Array(pw * ph * 4), aux: new Uint8Array(pw * ph * 4) };
    dirty = new Set(); prevDirty = new Set();
    r.setLayers([...layers, actors]);
    world = (rm.indoor || rm.rain === 0) ? null : makeWorld(rm);
    // perf knobs for measuring (?lb=N light budget, ?nolights)
    if (qs.has('lb')) env.lights = { ...(env.lights || {}), budget: +qs.get('lb') };
    if (qs.has('nolights')) env.lights = { ...(env.lights || {}), enabled: false };
    baseGrade = { ...(env.grade || {}) };
    r.setEnvironment(env);
    if (env.palette) r.preloadPalette(env.palette);
  }

  // dyn (screen art px) -> actor layer (world art px) at camera (cx, cy) art px
  function copyActors(dyn, cx, cy) {
    const A = actors.albedo, X = actors.aux, aw = actors.width, ah = actors.height;
    // clear what last frame wrote
    for (const t of prevDirty) {
      const tx = (t % 10000) * TS, ty = ((t / 10000) | 0) * TS;
      for (let y = ty; y < Math.min(ah, ty + TS); y++) { const o = (y * aw + tx) * 4; A.fill(0, o, o + Math.min(TS, aw - tx) * 4); X.fill(0, o, o + Math.min(TS, aw - tx) * 4); }
    }
    const D = dyn.albedo, DX = dyn.auxBuf, dw = dyn.bw, dh = dyn.bh;
    const D32 = new Uint32Array(D.buffer, D.byteOffset, D.length >> 2);
    const solid = (x, y) => x >= 0 && y >= 0 && x < dw && y < dh && D[(y * dw + x) * 4 + 3] >= 128;
    for (let y = 0; y < dh; y++) {
      const wy = y + cy; if (wy < 0 || wy >= ah) continue;
      const row = y * dw;
      for (let x = 0; x < dw; x++) {
        if (D32[row + x] === 0) continue;
        const si = (row + x) * 4; if (D[si + 3] < 128) continue;
        const wx = x + cx; if (wx < 0 || wx >= aw) continue;
        const i = (wy * aw + wx) * 4;
        A[i] = D[si]; A[i + 1] = D[si + 1]; A[i + 2] = D[si + 2]; A[i + 3] = 0;
        // bevel normal from the silhouette: an edge px faces out of the body
        const nx = (solid(x - 1, y) ? 0 : -1) + (solid(x + 1, y) ? 0 : 1), ny = (solid(x, y - 1) ? 0 : -1) + (solid(x, y + 1) ? 0 : 1);
        X[i] = ZB.actor; X[i + 1] = DX[si]; X[i + 2] = 128 + nx * 90; X[i + 3] = 128 + ny * 90;
        dirty.add(((wy / TS) | 0) * 10000 + ((wx / TS) | 0));
      }
    }
    for (const t of prevDirty) dirty.add(t);
    for (const t of dirty) r.updateLayerRect('actors', (t % 10000) * TS, ((t / 10000) | 0) * TS, TS, TS);
    prevDirty = dirty; dirty = new Set();
  }

  function hudToUi(hud) {
    const ui = r.ui, A = hud.albedo, hw = hud.bw || hud.w, hh = hud.bh || hud.h, k = VW / hw;
    for (let y = 0; y < hh; y++) {
      let x = 0;
      while (x < hw) {
        const i = (y * hw + x) * 4, a = A[i + 3];
        if (!a) { x++; continue; }
        const c = (A[i] << 16) | (A[i + 1] << 8) | A[i + 2];
        let e = x + 1;
        while (e < hw) { const j = (y * hw + e) * 4; if (A[j + 3] !== a || ((A[j] << 16) | (A[j + 1] << 8) | A[j + 2]) !== c) break; e++; }
        ui.rect(x * k, y * k, (e - x) * k, k, c, a / 255);
        x = e;
      }
    }
  }

  // native bodies (?pcbody=1, the Kit/enemies thread): src/game/pcbody/index.js exports drawActorsPx(r, game, dt)
  // → a Set of the game objects it drew; main.js leaves those out of `dyn` from the next frame on (window.__pxNative).
  let bodies = null, lastT = null;
  if (qs.has('pcbody')) import('../game/pcbody/index.js').then((m) => { bodies = m; }).catch((e) => console.error('pcbody', e));
  // the living world of a room: ONE wind, a collider from the room's tiles (24 art px a tile), and rain as two
  // world-anchored sheets drawn as fx air (only the play sheet collides and splashes; life.md §3)
  let world = null, lastWT = null;
  function makeWorld(rm) {
    const T = 8 * ART, tw = rm.tw, th = rm.th, tiles = rm.tiles;
    const wind = createWind({ x: 30, gust: 40, seed: 5 });
    const ps = createParticles({ capacity: 512, seed: 5 });
    const emit = defineEmitters(ps, { splash: { colors: [0xb8c8d8, 0x7a8aa0] } });
    const col = createCollider({ mask: (x, y) => { const tx = Math.floor(x / T), ty = Math.floor(y / T); return tx >= 0 && ty >= 0 && tx < tw && ty < th && tiles[ty * tw + tx] === 1; } });
    const life = createLife({ wind, particles: ps, collider: col, emit, view: [VW, VH], seed: 7 });
    life.add(createWeather(ps, { kind: 'rain', density: 0.8, view: [VW, VH], lit: true, colors: [0x9fb0c8, 0x7f90a8, 0xc8d4e4] }));
    return { wind, ps, col, life };
  }
  const camF = { x: 0, y: 0 };
  function render(frame) {
    if (!room) return;
    const cam = frame.cam, sh = frame.shake || { x: 0, y: 0 };
    camF.x = cam.x * ART + (sh.x || 0) * ART; camF.y = cam.y * ART + (sh.y || 0) * ART;
    // Sandevistan: a cool desaturated grade; ??? finale: grey
    const slow = Math.max(0, Math.min(1, frame.slow || 0)), mono = frame.mono || 0;
    env.grade = env.grade || {};
    env.grade.saturation = (baseGrade.saturation ?? 1) * (1 - 0.55 * slow) * (1 - mono);
    env.grade.tint = [1 - 0.18 * slow, 1 + 0.04 * slow, 1 - 0.08 * slow];
    r.begin(camF, frame.time);
    if (frame.dyn) copyActors(frame.dyn, Math.round(camF.x), Math.round(camF.y));
    const ls = frame.lights || [];
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i], m = Math.max(l.r || 0, l.g || 0, l.b || 0, 1e-3);
      light.x = l.x * ART; light.y = l.y * ART; light.color = [l.r / m, l.g / m, l.b / m];
      light.intensity = m * (l.flash ? 0.6 : 1); light.radius = (l.radius || 60) * ART;
      // ?pts=N: only the first N lights (Kit's, then the room's nearest) are analytic shadowed 'point' lights; the rest
      // are 'plain' pools (GI only), which cost almost nothing per px (Air: each point light ~0.9 ms at 1440x810)
      light.kind = i < PTS ? 'point' : 'plain';
      r.addLight(light);
    }
    for (const l of staticLights) r.addLight(l);
    if (bodies && bodies.drawActorsPx && typeof window !== 'undefined' && window.__game) {
      const dt = lastT == null ? 1 / 60 : Math.max(0, Math.min(0.1, frame.time - lastT));
      window.__pxNative = bodies.drawActorsPx(r, window.__game, dt) || null;
    }
    lastT = frame.time;
    if (roomMod && roomMod.draw) roomMod.draw(r, frame.rainTime ?? frame.time);
    else if (world) {
      const wt = frame.rainTime ?? frame.time, dt = lastWT == null ? 1 / 60 : Math.max(0, Math.min(0.1, wt - lastWT));
      lastWT = wt;
      if (dt > 0) { world.life.update(dt, camF); world.ps.update(dt, world.col, world.wind.sample); }
      world.ps.drawInto(r.batch, r.fx);
      if (!qs.has('noair')) world.life.drawFx(r.fx);
    }
    if (frame.hitRay) { // kill line: a thin additive streak through the screen point along its direction
      const hr = frame.hitRay, x = (hr.x * ART) + camF.x, y = (hr.y * ART) + camF.y, L = VW;
      r.fx.style({ blend: 'add', gain: 2, air: false });
      r.fx.line(x - hr.dx * L, y - hr.dy * L, x + hr.dx * L, y + hr.dy * L, 2, 0xe8f6ff, Math.max(0, hr.t));
    }
    if (frame.hud) hudToUi(frame.hud);
    const fade = 1 - (frame.fade ?? 1), flash = Math.max(frame.flash || 0, frame.hitFlash || 0);
    if (flash > 0) r.ui.rect(0, 0, VW, VH, 0xf0f4ff, Math.min(0.7, flash * 0.6));
    if (fade > 0) r.ui.rect(0, 0, VW, VH, 0x000000, Math.min(1, fade));
    r.end();
  }
  return { setRoom, render, px: r, look: {}, floatOK: true };
}
