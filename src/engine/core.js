// Core helpers: fixed-step loop, input, seeded random, math.

export const W = 480; // internal resolution
export const H = 270;
export const TILE = 8;
// Art scale: art px per world px. The world, physics, levels and hitboxes stay in world px (W x H view); the renderer
// and every hi-res layer draw ART x ART art px per world px (480x270 world view = 1440x810 art px at ART 3).
// ?art=1 renders like the old 480x270 build (A/B shots).
// Step-driven tests (&test) default to art 1: game logic is all in world px, and SwiftShader renders 9x the pixels at
// art 3 about 9x slower. Visual tools (snap, shots, light meter, zone smoke, maps) pass &art=3 explicitly.
const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
// QUALITY: HD (art x3) by default; the player's own LOW POWER choice in SETTINGS drops it to art x1.
// LOW is art x1: 9x fewer pixels for the CPU to draw and the GPU to light.
let savedQuality = null;
try { savedQuality = typeof localStorage !== 'undefined' ? localStorage.getItem('sandy-quality') : null; } catch (e) { /* storage off */ }
export const QUALITY_SAVED = savedQuality;
const artParam = qs ? +qs.get('art') || (qs.has('test') ? 1 : savedQuality === 'low' ? 1 : 0) : 0; // HD by default; only the player's own LOW POWER choice drops it (an old 'auto-low' is ignored)
export const ART = artParam >= 1 && artParam <= 4 ? Math.round(artParam) : 3;

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function approach(v, target, step) { return v < target ? Math.min(v + step, target) : Math.max(v - step, target); }
export function sign(v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  r.int = (a, b) => a + Math.floor(r() * (b - a + 1));
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  return r;
}

// Hash noise for deterministic per-pixel detail.
export function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Fixed 60 Hz simulation, render every animation frame.
export function startLoop(update, render, manual = false) {
  const STEP = 1 / 60;
  // Test mode: no real-time loop; tests advance exact frames with window.__step(n) (deterministic playthroughs).
  // __step paints once on the next animation frame, not once per call: a software-GL paint costs ~80 ms against ~0.05 ms
  // for a simulation step, so painting every stepped frame made the suites 10x slower. Screenshots wait for that frame.
  // Reading something the paint writes (game.teach, game.paintMs, the HUD layer) inside the same evaluate needs __render() first.
  if (manual) {
    let queued = false;
    const paint = () => { queued = false; render(0); };
    window.__render = () => render(0);
    window.__step = (n = 1) => { for (let i = 0; i < n; i++) update(STEP); if (!queued) { queued = true; requestAnimationFrame(paint); } };
    window.__tick = (n = 1) => { for (let i = 0; i < n; i++) update(STEP); };
    render(0); return;
  }
  let acc = 0, last = performance.now();
  const frameTimes = [];
  // ?fps: a frame meter in the corner (frame interval over the last 240 frames: mean, p95, worst, and how many took
  // longer than 18 ms, i.e. a missed 60 Hz vsync with jitter allowed). This is the number perf claims quote; read it on the real device.
  const meter = new URLSearchParams(location.search).has('fps') ? { t: 0, el: Object.assign(document.body.appendChild(document.createElement('pre')), { style: 'position:fixed;left:6px;top:6px;margin:0;padding:4px 6px;font:12px monospace;color:#9f9;background:#000a;z-index:9;pointer-events:none' }) } : null;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 5) { update(STEP); acc -= STEP; n++; }
    if (n === 5) acc = 0;
    const t0 = performance.now();
    render(acc / STEP);
    frameTimes.push(dt * 1000);
    if (frameTimes.length > 240) frameTimes.shift();
    window.__perf = { frameTimes, renderMs: performance.now() - t0 };
    if (meter && now - meter.t > 500) showMeter(meter, frameTimes, now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function showMeter(m, ft, now) {
  m.t = now;
  const v = ft.slice(4).sort((a, b) => a - b); if (!v.length) return;
  const mean = v.reduce((a, b) => a + b, 0) / v.length, p95 = v[Math.floor(v.length * 0.95)], worst = v[v.length - 1];
  const over = v.filter((x) => x > 16.7 + 1.5).length;
  m.el.textContent = `frame ${mean.toFixed(1)} ms  p95 ${p95.toFixed(1)}  worst ${worst.toFixed(1)}  over 18 ms: ${over}/${v.length}  art x${ART}`;
}

// Keyboard + mouse. Keys are tracked as held / pressed this step.
export function createInput(canvas) {
  const held = new Set(), pressed = new Set(), released = new Set();
  const mouse = { x: 0, y: 0, down: false, clicked: false, seen: false, rightDown: false, rightClicked: false };
  const map = (e) => e.code;
  addEventListener('keydown', (e) => {
    if (e.metaKey) return; // Cmd shortcuts belong to the browser (reload, find, copy); macOS also drops their keyup, which would leave keys stuck
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Backquote', 'ShiftLeft', 'ShiftRight', 'KeyX', 'KeyZ', 'KeyC', 'KeyF', 'ControlLeft', 'ControlRight', 'KeyS', 'KeyW'].includes(e.code)) e.preventDefault();
    if (e.ctrlKey && ['KeyS', 'KeyD', 'KeyA', 'KeyW'].includes(e.code)) e.preventDefault(); // Ctrl walks: keep Ctrl+S/D/A from saving, bookmarking or selecting
    if (!held.has(map(e))) pressed.add(map(e));
    held.add(map(e));
  });
  addEventListener('keyup', (e) => { held.delete(map(e)); released.add(map(e)); });
  addEventListener('blur', () => held.clear());
  // the canvas box, read once per resize instead of on every mouse event (a 1000 Hz mouse sent ~16 a frame)
  let rect = null;
  addEventListener('resize', () => { rect = null; });
  const toInternal = (e) => {
    // the view is fitted into the canvas (aspect kept, centred), so map through the same fit
    const r = rect || (rect = canvas.getBoundingClientRect());
    const k = Math.min(r.width / W, r.height / H), ox = (r.width - W * k) / 2, oy = (r.height - H * k) / 2;
    mouse.x = (e.clientX - r.left - ox) / k;
    mouse.y = (e.clientY - r.top - oy) / k;
    mouse.seen = true;
  };
  canvas.addEventListener('mouseleave', () => { mouse.seen = false; });
  canvas.addEventListener('mousemove', toInternal);
  canvas.tabIndex = 0;
  canvas.addEventListener('mousedown', (e) => { canvas.focus(); window.focus(); toInternal(e); if (e.button === 0) { mouse.down = true; mouse.clicked = true; } if (e.button === 2) { mouse.rightDown = true; mouse.rightClicked = true; } });
  addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; if (e.button === 2) mouse.rightDown = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  const any = (...codes) => codes.some((c) => held.has(c));
  const anyPressed = (...codes) => codes.some((c) => pressed.has(c));
  return {
    held, pressed, mouse,
    left: () => any('KeyA', 'ArrowLeft'),
    right: () => any('KeyD', 'ArrowRight'),
    up: () => any('KeyW', 'ArrowUp'),
    down: () => any('KeyS', 'ArrowDown'),
    // Katana Zero layout: W/Up/Space jump, click slash, Shift time slow, right click throw, S/Down roll, Ctrl walk
    jumpHeld: () => any('Space', 'KeyW', 'ArrowUp', 'KeyZ', 'KeyC'),
    jumpPressed: () => anyPressed('Space', 'KeyW', 'ArrowUp', 'KeyZ', 'KeyC'),
    slashPressed: () => mouse.clicked || anyPressed('KeyJ'),
    slowHeld: () => any('ShiftLeft', 'ShiftRight'),
    throwPressed: () => mouse.rightClicked || anyPressed('KeyK'),
    rollPressed: () => anyPressed('KeyS', 'ArrowDown'),
    walkHeld: () => any('ControlLeft', 'ControlRight'),
    slidePressed: () => anyPressed('KeyS', 'ArrowDown'),
    interact: () => any('KeyE'),
    interactPressed: () => anyPressed('KeyE'),
    endStep() { pressed.clear(); released.clear(); mouse.clicked = false; mouse.rightClicked = false; },
  };
}
