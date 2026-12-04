// Core helpers: fixed-step loop, input, seeded random, math.

export const W = 480; // internal resolution
export const H = 270;
export const TILE = 8;
// Art scale: art px per world px. The world, physics, levels and hitboxes stay in world px (W x H view); the renderer
// and every hi-res layer draw ART x ART art px per world px (480x270 world view = 1440x810 art px at ART 3).
// ?art=1 renders like the old 480x270 build (A/B shots).
const artParam = typeof location !== 'undefined' ? +new URLSearchParams(location.search).get('art') : 0;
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
  if (manual) { window.__step = (n = 1) => { for (let i = 0; i < n; i++) update(STEP); render(0); }; window.__tick = (n = 1) => { for (let i = 0; i < n; i++) update(STEP); }; render(0); return; } // __tick: no render (fast sweeps)
  let acc = 0, last = performance.now();
  const frameTimes = [];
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
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// Keyboard + mouse. Keys are tracked as held / pressed this step.
export function createInput(canvas) {
  const held = new Set(), pressed = new Set(), released = new Set();
  const mouse = { x: 0, y: 0, down: false, clicked: false, seen: false, rightDown: false, rightClicked: false };
  const map = (e) => e.code;
  addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Backquote', 'ShiftLeft', 'ShiftRight', 'KeyX', 'KeyZ', 'KeyC', 'KeyF', 'ControlLeft', 'ControlRight', 'KeyS', 'KeyW'].includes(e.code)) e.preventDefault();
    if (e.ctrlKey && ['KeyS', 'KeyD', 'KeyA', 'KeyW'].includes(e.code)) e.preventDefault(); // Ctrl walks: keep Ctrl+S/D/A from saving, bookmarking or selecting
    if (!held.has(map(e))) pressed.add(map(e));
    held.add(map(e));
  });
  addEventListener('keyup', (e) => { held.delete(map(e)); released.add(map(e)); });
  addEventListener('blur', () => held.clear());
  const toInternal = (e) => {
    // the view is fitted into the canvas (aspect kept, centred), so map through the same fit
    const r = canvas.getBoundingClientRect();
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
    slowHeld: () => any('ShiftLeft', 'ShiftRight', 'KeyQ'),
    throwPressed: () => mouse.rightClicked || anyPressed('KeyK'),
    rollPressed: () => anyPressed('KeyS', 'ArrowDown'),
    walkHeld: () => any('ControlLeft', 'ControlRight'),
    slidePressed: () => anyPressed('KeyS', 'ArrowDown'),
    interact: () => any('KeyE'),
    interactPressed: () => anyPressed('KeyE'),
    endStep() { pressed.clear(); released.clear(); mouse.clicked = false; mouse.rightClicked = false; },
  };
}
