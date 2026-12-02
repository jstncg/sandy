// Runs in the page. Plays the alley with real keyboard events through the live game loop:
// gloves -> stairs -> wall-jump climb (waiting for the lookout to face away) -> roof exit.
// window.__STANDIN: when true, registers a stand-in 'roofs' room first so the door transition can be asserted.
async () => {
  const g = window.__game;
  const log = [];
  const R = await import('/src/game/rooms/index.js');
  if (new URLSearchParams(location.search).has('standin')) R.ROOMS.roofs = R.ROOMS.market;
  const held = new Set();
  const key = (code, down) => {
    if (down === held.has(code)) return;
    if (down) held.add(code); else held.delete(code);
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  };
  const dir = (d) => { key('ArrowLeft', d < 0); key('ArrowRight', d > 0); };
  const jump = () => { key('Space', false); key('Space', true); };
  const shots = [];
  const shot = async (n) => { shots.push(n); await window.__shot(n); };

  // phases: each returns true when finished
  const plan = [[238, 1], [256, -1], [216, -1], [192, 0]];
  let phase = 'gloves', k = 0, hold = -1, wallT = 0, t0 = performance.now(), waited = 0;
  const snap = () => ({ t: +(g.time).toFixed(2), x: Math.round(g.player.x), y: Math.round(g.player.y), st: g.state });
  let shotMid = false, shotTop = false, wasCaught = false, caughtN = 0;

  return await new Promise((resolve) => {
    async function step() {
      const p = g.player;
      if (performance.now() - t0 > 90000) { dir(0); resolve({ ok: false, why: 'timeout', phase, log, at: snap() }); return; }
      if (g.state === 'caught' && !wasCaught) { log.push('CAUGHT ' + JSON.stringify(snap()) + ' by ' + g.enemies.filter((e) => e.state === 'chase').map((e) => e.kind)); caughtN++; }
      wasCaught = g.state === 'caught';
      if (wasCaught) { requestAnimationFrame(step); return; }
      if (phase === 'gloves') {
        dir(1);
        if (p.abilities.climb) { log.push('gloves -> climb=true ' + JSON.stringify(snap()) + ' msg=' + g.msg); phase = 'stairs'; }
      } else if (phase === 'stairs') {
        // pick the move from the floor Kit stands on, so a missed jump just retries
        if (!p.grounded && p.vy > 40) dir(0); // stop drifting on the way down (runs are faster now)
        if (p.grounded) {
          const i = [512, 480, 448, 416, 384].findIndex((y) => Math.abs(p.y - y) < 6);
          if (i === 4) { phase = 'wait'; dir(0); log.push('mouth ' + JSON.stringify(snap())); await shot('e2e-mouth'); }
          else if (i >= 0) {
            const [gx, d] = plan[i];
            if (Math.abs(p.x - gx) > 2) dir(Math.sign(gx - p.x));
            else { dir(d); jump(); log.push('stair jump ' + i + ' ' + JSON.stringify(snap())); }
          }
        }
      } else if (phase === 'wait') {
        // wait at the shaft mouth until the lookout has turned his back (walking right, away from the shaft)
        const lk = g.enemies.find((e) => e.kind === 'lookout');
        dir(Math.abs(p.x - 172) > 2 ? Math.sign(172 - p.x) : 0);
        waited += 1;
        if (lk.facing === 1 && lk.x > 255 && lk.state === 'patrol' && Math.abs(p.x - 172) <= 2) { log.push('lookout facing away at x=' + Math.round(lk.x) + ', climb'); phase = 'climb'; dir(-1); jump(); }
      } else if (phase === 'climb') {
        if (p.wallDir) { wallT += 1; dir(p.wallDir); if (wallT >= 4) { jump(); hold = -p.wallDir; wallT = 0; } }
        else { wallT = 0; dir(hold); }
        if (!shotMid && p.y < 250) { shotMid = true; await shot('e2e-climb'); log.push('mid-climb ' + JSON.stringify(snap()) + ' checkpoint=' + JSON.stringify(g.checkpoint)); }
        if (p.grounded && p.y < 70) { phase = 'roof'; log.push('roof ' + JSON.stringify(snap())); await shot('e2e-roof'); }
        else if (p.grounded && phase === 'climb') {
          // on the mouth, landing or ledge: go on toward the left wall once the lookout's back is turned
          const lk = g.enemies.find((e) => e.kind === 'lookout');
          const safe = lk.facing === 1 || lk.y > 300;
          if (!safe) dir(0);
          else { if (p.y < 258) log.push('rest, go ' + JSON.stringify(snap()) + ' checkpoint=' + JSON.stringify(g.checkpoint)); hold = -1; dir(-1); jump(); }
        }
      } else if (phase === 'roof') {
        dir(1);
        if (g.state === 'door' && !log.some((l) => l.startsWith('door'))) { log.push('door state ' + JSON.stringify(g.door)); }
        if (g.ended || (g.state === 'play' && g.room.id !== 'alley')) {
          dir(0);
          await shot('e2e-after-exit');
          resolve({ ok: true, caughtN, room: g.room.id, ended: g.ended, msg: g.msg, state: g.state, coins: g.coins, log, shots });
          return;
        }
      }
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  });
}
