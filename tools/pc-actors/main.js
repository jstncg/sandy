// @ts-check
// Actor harness for the native pixelcore bodies (src/game/pcbody/): a strip of night street (a brick back wall, a wet
// floor, a sodium lamp and a pink neon) at the game's art scale (1 art px = 1/3 world px), with Kit and the gang
// driven by scripted state tracks that carry the game's own fields (tracks.js). Served from the repo root:
//   node $S/scripts/serve.mjs --root . --port $PX_PORT --detach
//   node $S/scripts/shot.mjs tools/pc-actors/index.html --out shots/a.png --view final,albedo,normal,light
// URL params (besides the page contract): demo=kit|gang|all (default all) · only=<kind> (one enemy kind) ·
// light=neutral (white lamps)
import {
  createApp, STEP, withUrlEnv, mergeEnv, setFrame, bakeScene, layerStack, Z,
  rampFrom, buildPalette, registerPalette, hexToLinear, mixRamps,
  shapeRect, formFlat, formPlane, patternOf, paintSurface, bakeOcclusion, keyLight, createCamera, actorBoxesClear,
} from '../../src/px/engine/pixelcore.js';
import { createKitBody, createEnemyBodies, ACTOR_RAMPS, actorLitRamps } from '../../src/game/pcbody/index.js';
import { makeKit, stepKit } from './tracks.js';
import { makeGang, stepGang } from './tracks-gang.js';

const FRAME = { width: 480, height: 270, // px:size  (new-project --size rewrites this line)
};
setFrame(FRAME.width, FRAME.height);
const A = 3;                                                    // art px per world px (the game's ART)

// ---- palette: the street (wet blue-grey brick, the floor), the lamps' lit steps, and every actor ramp
const BRICK = rampFrom([0x08090e, 0x1a1c28, 0x2e2c3c, 0x4a3e4c, 0x6e5a62], 10);
const FLOOR = rampFrom([0x06070b, 0x14161f, 0x262a36, 0x3e4452], 8);
// ?light=neutral: both lamps warm white, to judge the bodies' own colours (the default is the street's sodium + pink)
const NEUTRAL = new URLSearchParams(location.search).get('light') === 'neutral';
const SODIUM = hexToLinear(NEUTRAL ? 0xfff0dc : 0xffa850), NEON = hexToLinear(NEUTRAL ? 0xe8ecff : 0xff3c9c);
const LIT = mixRamps([BRICK.slice(1, 7), FLOOR.slice(1, 6)], [SODIUM.map((c) => c * 0.9), NEON.map((c) => c * 0.9)], { fill: [0.05, 0.06, 0.09], steps: 6 });
const ACTOR_LIT = actorLitRamps([SODIUM.map((c) => c * 0.8), NEON.map((c) => c * 0.8)], { fill: [0.07, 0.075, 0.1], full: true });
const GLOW = rampFrom([0xff8a30, 0xffd8a0, 0xfff6e8], 3), PINK = rampFrom([0xc0186c, 0xff4cae, 0xffd0ec], 3);
registerPalette('actors', buildPalette({ ramps: [BRICK, FLOOR, ...LIT, ...ACTOR_RAMPS, ...ACTOR_LIT, GLOW, PINK] }));

const STACK = layerStack({ planes: [{ name: 'mid', z: 0.85 }], near: 0, haze: { color: [0.03, 0.035, 0.05], near: [0.02, 0.024, 0.035], to: 0.5 } });

/** @param {number} W @param {number} H */
function makeLayout(W, H) {
  const cols = Math.ceil(W / 8), rows = Math.ceil(H / 8), ground = rows - 7, grid = [];
  for (let y = 0; y < rows; y++) grid.push((y >= ground ? '#' : '.').repeat(cols));
  return { grid, floorY: ground * 8, W, H, sodium: { x: Math.round(W * 0.22), y: ground * 8 - 120 }, neon: { x: Math.round(W * 0.78), y: ground * 8 - 135 } };
}

/** @param {ReturnType<typeof makeLayout>} L @param {number} seed @param {[number, number]} view */
function bake(L, seed, view) {
  return bakeScene({
    seed, view, grid: L.grid, layers: STACK.layers,
    stages: [
      { name: 'surface', paint(ctx) {
        const P = ctx.layers.surface;
        // the back wall: face-on brick courses, occ 0 so the lamps' pools land on it
        paintSurface(P, shapeRect(0, L.floorY - 240, P.w, 240), formFlat({ origin: [0, 0] }),
          { ramp: BRICK, body: 4, pattern: patternOf('courses', { cell: [18, 7], seed: seed + 3 }), wear: 0.3, occ: 0, seed: seed + 3 }, { z: Z.WALL });
        // the wet floor: a plane facing up, glossy, reflective
        paintSurface(P, shapeRect(0, L.floorY, P.w, P.h - L.floorY), formPlane({ pitch: 70 }),
          { ramp: FLOOR, body: 3, pattern: patternOf('grain', { cell: [40, 4], seed: seed + 5 }), occ: 255, light: { reflect: 0.5, receive: 0.5, gloss: 0.5 }, seed: seed + 5 }, { z: Z.SURFACE });
        P.brush({ z: Z.PROP, occ: 0, emis: 230 });                // the lamp heads: glowing px, no occluder
        P.rect(L.sodium.x - 4, L.sodium.y - 2, 8, 4, GLOW[2]);
        P.rect(L.neon.x - 14, L.neon.y - 2, 28, 3, PINK[2]);
        P.brush({ z: Z.PROP, occ: 0, emis: 0 });
        P.rect(L.sodium.x - 1, L.sodium.y + 2, 2, L.floorY - L.sodium.y - 2, BRICK[6]);
        P.brush({ z: Z.SURFACE, occ: 255, emis: 0 });
        bakeOcclusion(P);
      } },
    ],
  });
}

const KEY = keyLight({ azimuth: 100, elevation: 70 });           // a weak cool key from above: the lamps do the work
const ENV = withUrlEnv(STACK.apply(mergeEnv({
  palette: 'actors',
  sky: { top: [0.01, 0.012, 0.02], bottom: [0.03, 0.035, 0.05] },
  ambient: { near: [0.07, 0.075, 0.1], far: [0.1, 0.11, 0.15] },
  sun: { color: [0.4, 0.5, 0.75], intensity: 0.35, cast: { floor: 0.2, floorFar: 0.4 }, farWell: 1 },
  gi: { sky: [0.03, 0.035, 0.05], skyBelow: 0.1, emissiveGain: 1.5 },
  rim: { plane: true, width: 2, color: [0.5, 0.6, 0.9], gain: 0.8 },
  areas: [],
  bloom: { threshold: 0.9, intensity: 1.2, radius: 6, halo: 0.1, quant: 0.05, glow: { gain: 1.2, radius: 6, window: 8 } },
  lights: { wobble: 0, dither: 0.02 }, grade: { dither: 0.04, ditherFar: 0 },
  frame: [0.01, 0.012, 0.018], toe: [0.015, 0.016, 0.022, 5], actorLight: [0.1, 0.11, 0.14],
  litClamp: 0.7, emissiveGain: 0.4,
}, KEY)));

const L_SODIUM = { x: 0, y: 0, color: SODIUM, intensity: 1.25, radius: 260, kind: 'point', important: true, name: 'sodium' };
// the game's own follow light on Kit (main.js lights(): radius 40 world px, warm, flash → the bridge's ×0.6), so the
// harness lights Kit the way every room does
const L_KIT = { x: 0, y: 0, color: [1, 0.92, 0.72], intensity: 0.6, radius: 40 * A, kind: 'point', important: false, name: 'kit-follow' };
const L_NEON = { x: 0, y: 0, color: NEON, intensity: 1.0, radius: 230, kind: 'point', important: true, name: 'neon' };

/** @param {any} app */
function actorScene(app) {
  const W = app.width, H = app.height, Lo = makeLayout(W, H), B = bake(Lo, app.seed, [W, H]);
  const demo = String(app.param('demo', 'all')), only = String(app.param('only', ''));
  const y0 = Lo.floorY / A, strip = /** @type {[number, number]} */ ([10, W / A - 10]);
  const cam = createCamera({ viewW: W, viewH: H, seed: app.seed });
  /** @type {any} */ let sim = null;
  function reset() {
    sim = {
      kit: demo === 'gang' ? null : makeKit(demo === 'kit' ? 60 : 40, y0), kcur: { i: 0, t: 0, tick: 0 }, kitBody: createKitBody(),
      gang: demo === 'kit' ? [] : makeGang(y0, W / A, only), gcur: { tick: 0 }, gangBody: createEnemyBodies(), state: '',
    };
  }
  function step(/** @type {number} */ dt) {
    if (sim.kit) { sim.state = stepKit(sim.kit, sim.kcur, y0, strip); sim.kitBody.step(sim.kit, dt); }
    if (sim.gang.length) { stepGang(sim.gang, sim.gcur, y0); sim.gangBody.step(sim.gang, dt); }
  }
  reset();
  return {
    camera: cam,
    enter() {
      app.renderer?.setEnvironment(ENV);
      app.renderer?.preloadPalette('actors');
      app.setLayers(B);
      cam.setScene({ pxW: W, pxH: H });
    },
    update(/** @type {number} */ dt) { step(dt); },
    time(/** @type {number} */ t) { reset(); for (let i = 0, n = Math.round(t / STEP); i < n; i++) step(STEP); },
    render(/** @type {any} */ r) {
      actorBoxesClear();
      L_SODIUM.x = Lo.sodium.x; L_SODIUM.y = Lo.sodium.y + 4; r.addLight(L_SODIUM);
      L_NEON.x = Lo.neon.x; L_NEON.y = Lo.neon.y + 3; r.addLight(L_NEON);
      for (const e of sim.gang) sim.gangBody.draw(r, e, e.x * A, e.y * A);
      if (sim.kit) { L_KIT.x = sim.kit.x * A; L_KIT.y = (sim.kit.y - 12) * A; r.addLight(L_KIT); sim.kitBody.draw(r, sim.kit.x * A, sim.kit.y * A); }
    },
    inspect() { return { kit: sim.state, ghosts: sim.kit ? sim.kit.ghosts.length : 0 }; },
    boxes() { return [...(sim.kit ? sim.kitBody.boxes() : []), ...sim.gangBody.boxes()]; },
  };
}

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
const app = await createApp({
  canvas, ...FRAME, seed: 1,
  scenes: { actors: actorScene }, initial: 'actors',
  input: { preset: 'platformer' },
  rendererOptions: { depth: STACK.depth },
  audio: { manifest: {}, storageKey: 'pc-actors.audio' },
});
app.start();
canvas.focus();
