// The Collector: the floor 5 boss (docs/ZONES-SPEC.md section 5, katana-zero-study.md section 16). Our own design: a
// heavy-set debt collector in a long dark coat with a steel coin box strapped to his back. 9 hits in 3 phases plus a
// gory end. One hit still kills Kit. He blocks every frontal slash and every deflected bullet. Justin's redesign
// (Dec 3): one way to hurt him, a slash in the back while he is dazed, and no help on screen:
//   Phase 1:   volleys and charges. Dodge a charge, he slams the wall and is dazed: cut his back. 3 times.
//   Phase 2:   he has learned: his charge skids to a stop short of the wall. He fires homing missiles, much faster
//              than his bullets. A slash sends one back along the slash, straight, no homing (Justin, Dec 4: "aiming the
//              rocket reflection needs to be important"): aimed at him it hits, aimed anywhere else it's wasted. 3 hits.
//   Phase 3:   everything, chained: rockets straight into a volley, a leap onto one catwalk and a dash across to the
//              other, shockwaves with a missile on top (be up high or in the air), drops with a missile. An aimed rocket
//              no longer hurts him: it knocks him reeling with his back to Kit and the coin box glowing for STAGGER s,
//              and a slash in the back is the hit (Justin: "do a rocket hit, then i need to go and hit him back"). 3 of
//              those; the 9th hit blows him apart. A death restarts the whole fight (main.js).
// Dec 4 pace pass (Justin: faster lock-on, faster missiles, faster jumps, "the time difference between attacks to be
// much faster", more shockwaves, not more mines): every number below shrank; the shortest tell is 0.28 s.
// Every attack has the same tell every time; the order inside a phase cycles a fixed shuffled list. Each phase is a
// checkpoint (resetBossPhase). All updates take WORLD dt, so time slow slows him. No Math.random anywhere.
import { clamp, sign, hash2, ART } from '../engine/core.js';
import { solidAtPx, tileAt, ONEWAY } from './world.js';
import { killEnemy } from './enemies.js';
import { drawText, textWidth, scale3x, shade } from '../engine/painter.js';

// ---------------------------------------------------------------------------------------------------------------
// Tuning (world seconds, px)
export const BOSS = {
  W: 24, H: 58, // the hitbox (unchanged Dec 4 evening)
  // the drawn figure is SPRITE x the painted one, scaled from his feet (Justin, Dec 4 evening: in the dash his head sat
  // under the catwalk slab while the hitbox reached Kit's boots on it; now his cap shows above the catwalk top)
  SPRITE: 1.08,
  WALK: 52, KEEP: 130, HITS: 9, PER_PHASE: 3, INTRO: 1.2,
  GAP: [0.45, 0.2, 0.1], // breathers (were 0.7 / 0.55 / 0.4; phase 2 0.28 until Dec 5: "make timing tighter in phase 2 ... but not as tight as phase 3"); a chained attack follows after CHAIN_GAP
  CHAIN_GAP: 0.08,
  LEAP_TELL: 0.28, LEAP_TIME: 0.6, DROP_TIME: 0.5, HOP_TIME: 0.6, SKID: 46, // 30% slower jumps (Justin, Dec 4: "make jumping slower"); were 0.42 / 0.36 / 0.42
  MISSILE_TELL: 0.36, MISSILE_LOCK: 0.3, MISSILES: [0, 1, 1], MISSILE_EVERY: 0.55, MISSILE_SPEED: 660, MISSILE_LAUNCH: 260, MISSILE_TURN: 6.5, // were 0.6 / 0.5 / 0.95 / 520 / 180 / 6
  MISSILE_LIFE: 3.2, MISSILE_BACK: 620,
  // Justin, Dec 4 evening: a missile not sent back always kills, hugging him included. Its turn circle (660 / 6.5 = 100 px)
  // let it sail past a Kit standing still and into a wall, and at 11 px a frame it could hop over his 8 px body; now,
  // once it has flown MISSILE_ARM s, inside MISSILE_HOME px it turns straight at him, and the hit test sweeps its path. The lock-on (MISSILE_TELL) and the climb out of the launcher give the time to answer it.
  MISSILE_ARM: 0.1, MISSILE_HOME: 48,
  // Justin, Dec 4 pm: never two missiles at once or back to back, gunshots in between included. Between any two
  // launches Kit gets MISSILE_GAP s, long enough to win back some Sandevistan: the meter refills after 0.6 s of not
  // using it at 1/7 of the bar a second (main.js SLOW), so 1.65 s = 15% of the bar. One missile per salvo now.
  MISSILE_GAP: 1.65,
  // phase 3 only (Justin: "more jumps and abilities during jumps ... moves faster on the ground ... missiles mid jump
  // or mid movement"): a fast walk on top of the slide, quicker breathers and jumps, a shot or a missile at the top of
  // every jump, and he keeps walking while the launcher is up.
  P3_WALK: 120, P3_LEAP_TELL: 0.22,
  // a landing on a catwalk crushes Kit if he's standing under the boots (Justin: "he can land on you and u need to jump
  // and dodge"); a red marker on the catwalk shows where for the whole jump. Half-width past the body:
  CRUSH_PAD: 6,
  AIM_FIRST: 0.3, AIM_NEXT: 0.26, AIM_LOCK: 0.14, SHOTS: 3, BULLET: 330, // were 0.4 / 0.35 / 0.2
  // the dash (Justin, Dec 5: "never be able to roll through collector. dash kills everything it runs towards/touches";
  // dodge it by jumping over, from the floor or off a catwalk): he runs bent low, CHARGE_H tall, so Kit's tall jump (48)
  // clears him with good timing; a roll or slow time does not save Kit.
  CHARGE_H: 42,
  CHARGE_TELL: 0.45, CHARGE_SPEED: 340, STUN: 1.4, // were 0.6 / 1.9; the stun is still long enough to run in and cut his back
  STAGGER: 1.8, // phase 3: an aimed rocket knocks him reeling, back to Kit, this long
  MINE_TELL: 0.3, MINE_EVERY: 0.2, MINE_FLIGHT: 0.7, MINE_G: 600, MINE_LIFE: 7, MINE_BACK: 320, MINE_BLAST: 16,
  STOMP_TELL: 0.36, WAVE_SPEED: 250, WAVE_H: 10, RECOVER: 0.45, // were 0.5 / 0.8
  SWEEP_WALK: 70, SWEEP_TELL: 0.8, SWEEP_TIME: 2.4, SWEEP_TOP: 44, SWEEP_LOW: 4, HOLD: 1.0,
  HURT: 0.6, SHIFT: 1.6, REDROP: 1.0,
};
const K = BOSS;
// fixed shuffled attack lists (cycled). 'a>b' chains b straight after a (CHAIN_GAP); 'a+missiles' launches a missile
// at the moment a lands (the lock-on runs during a's tell): a shockwave with a rocket on top means be up high or in the
// air at the right moment. 'hop' is a dash from one catwalk to the other. Mines stay as rare as before.
export const ORDER = [
  ['volley', 'charge', 'volley>charge', 'volley', 'charge', 'stomp', 'charge'],
  // phase 2 (Justin, Dec 5: "there should be a bit more jumps and gunshots and missiles", tighter but not phase 3):
  // missiles as often as MISSILE_GAP allows, the gun in between instead of walking, shockwaves, and some jumps (no
  // shot at the top: that stays phase 3's). Was Dec 4 late "mainly missiles" with no jumps and a walk while the gap ran.
  // Jumps: a leap shoots once at the top ("jump and shoot"), and 'drop+missiles' comes down right next to Kit with a
  // missile leaving as he lands ("jumps really close to the player and shoots the middle missile").
  ['missiles', 'volley', 'leap', 'drop+missiles', 'missiles', 'stomp', 'volley', 'missiles', 'leap>hop', 'volley', 'drop+missiles', 'missiles', 'stomp+missiles', 'volley'],
  // phase 3: jumps everywhere (each jump fires on the way up), missiles held to the gap
  ['leap>hop', 'volley', 'drop+missiles', 'leap>hop', 'charge', 'volley>leap', 'stomp', 'leap>hop', 'volley>missiles', 'drop', 'mines', 'leap>hop', 'stomp+missiles'],
];

function arenaOf(room) {
  if (room.arena) return room.arena;
  const fy = room.h - 32;
  return { floorY: fy, x0: 24, x1: room.w - 24, cx: room.w / 2, doors: [{ x: 14, y: fy, face: 1 }, { x: room.w - 14, y: fy, face: -1 }], bossStart: { x: room.w - 120, y: fy, face: -1 }, ledges: [], ledgeY: fy - 56 };
}

// ---------------------------------------------------------------------------------------------------------------
// Lifecycle

export function createBoss(room) {
  const ar = arenaOf(room);
  const b = {
    room, ar, w: K.W, h: K.H, x: ar.bossStart.x, y: ar.floorY, facing: ar.bossStart.face, phase: 0, hits: 0,
    state: 'idle', t: 0, ai: 0, gapT: K.INTRO, lastMissile: -99, launches: [], missiles: [], salvo: 0, salvoT: 0, anim: 0, clock: 0, mines: [], waves: [], laser: null, aim: null,
    waveSent: false, hurtT: 0, flashT: 0, barFlash: 0, gunOut: false, gunT: 0, bulletsRef: null, dead: false,
    shot: 0, aimT: 0, aimDir: null, dir: 1, minesLeft: 0, mineT: 0, blocked: 0, sparks: [], lastSlash: null,
  };
  // The entrance (Justin's drawing, Dec 4): Kit starts on the skylight's last grate; it gives way and he drops down the
  // shaft to the middle of the floor; then the Collector walks out of the freight door on the right. After a death
  // (room.bossMet) Kit still drops in, but the Collector is already standing there.
  if (ar.grate) {
    for (let tx = ar.grate.tx0; tx < ar.grate.tx1; tx++) room.tiles[ar.grate.ty * room.tw + tx] = ONEWAY; // whole again
    b.state = 'enter'; b.gapT = 999; b.walkIn = false; b.grateT = ENTER.BREAK; // Justin, Dec 4 late: "u immediately drop down and the boss fight starts": no walk-in, he's already there
    if (b.walkIn) { b.x = ar.enter.x; b.facing = -1; }
  }
  return b;
}
// Entrance timing (world s, px/s): the grate holds through the 0.5 s ready beat, then breaks; he walks in at WALK_IN.
export const ENTER = { BREAK: 0.05, REBREAK: 0.05, LAND: 0.1, WALK_IN: 85 }; // were 0.75 / 0.55 / 0.25 with a walk-in from the door

// Restart the current phase (Kit died): his spot, the attack list from the top, and he gets back ONE hit, never past
// the phase start (fun check: losing the whole phase to a shot in the back 'made me want to stop').
export function resetBossPhase(b) {
  const ar = b.ar, kept = Math.max(b.phase * K.PER_PHASE, b.hits - 1);
  Object.assign(b, {
    x: ar.bossStart.x, y: ar.floorY, facing: ar.bossStart.face, hits: kept, state: 'idle', t: 0,
    ai: 0, gapT: K.INTRO, mines: [], missiles: [], salvo: 0, salvoT: 0, waves: [], laser: null, aim: null, waveSent: b.phase === 0 && kept >= 2, hurtT: 0, flashT: 0,
    gunOut: false, gunT: 0, dead: false, shot: 0, aimT: 0, minesLeft: 0, sparks: [], lastSlash: null, chain: null, onLedge: null,
  });
  if (b.bulletsRef) for (let i = b.bulletsRef.length - 1; i >= 0; i--) if (b.bulletsRef[i].boss) b.bulletsRef.splice(i, 1);
}

// ---------------------------------------------------------------------------------------------------------------
// Helpers

const kitBox = (p) => ({ x0: p.x - 3, x1: p.x + 3, y0: p.y - (p.h || 14), y1: p.y });
const bodyBox = (b) => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, y0: b.y - (b.state === 'charge' ? K.CHARGE_H : b.h), y1: b.y }); // bent low in the dash
const overlap = (a, c) => a.x0 < c.x1 && a.x1 > c.x0 && a.y0 < c.y1 && a.y1 > c.y0;
const inBox = (x, y, q, pad = 0) => x > q.x0 - pad && x < q.x1 + pad && y > q.y0 - pad && y < q.y1 + pad;
const SY = (v) => v * K.SPRITE; // a point on the painted figure, in world px from his feet
export function boxPoint(b) { return { x: b.x - b.facing * SY(11), y: b.y - SY(50) }; } // the coin box (weak point) centre
function muzzle(b) {
  const d = b.aimDir || { x: b.facing, y: 0 };
  return { x: b.x + b.facing * SY(7) + d.x * SY(21), y: b.y - SY(44) + d.y * SY(21) };
}
function raycast(room, x, y, dx, dy, max = 640) {
  for (let d = 0; d < max; d += 2) { const px = x + dx * d, py = y + dy * d; if (solidAtPx(room, px, py)) return { x: px, y: py }; }
  return { x: x + dx * max, y: y + dy * max };
}
function killKit(p, events, by) {
  if (p.caught) return;
  if (!events.some((e) => e.type === 'killPlayer')) events.push({ type: 'killPlayer', by });
}
const alive = (b) => !['downed', 'dead'].includes(b.state);
const vulnerableState = (b) => !['hurt', 'shift', 'downed', 'dead', 'enter'].includes(b.state);

function setState(b, s, t = 0) { b.state = s; b.t = t; }
// can a missile leave `inT` seconds from now without breaking the gap?
function missileReady(b, inT = 0) { return b.clock + inT - b.lastMissile >= K.MISSILE_GAP; }
// Kit standing on catwalk [a, b] at height y
function onCatwalk(p, l, y) { return p.grounded && Math.abs(p.y - y) < 3 && p.x > l[0] - 2 && p.x < l[1] + 2; }
// where a jump onto catwalk l lands: on Kit if he stands on it (the crush), else its middle
function landX(b, l, p) { const lo = l[0] + b.w / 2, hi = l[1] - b.w / 2; return onCatwalk(p, l, b.ar.ledgeY) ? clamp(p.x, lo, hi) : (l[0] + l[1]) / 2; }
function nextAttack(b) {
  const list = ORDER[b.phase];
  for (let i = 0; i < list.length; i++) {
    const a = list[b.ai % list.length]; b.ai++;
    if (b.onLedge) { // up high: shoot, throw, dash to the other catwalk, or come down (keeping any missile)
      const [head] = a.split('>'), [m, add] = head.split('+');
      if (m === 'leap' || m === 'hop') return 'hop';
      if (m === 'charge' || m === 'stomp' || m === 'drop') return add ? 'drop+' + add : 'drop';
      return a;
    }
    if (a.startsWith('drop')) continue;
    return a.startsWith('hop') ? 'leap' : a;
  }
  return 'volley';
}
function toIdle(b) { setState(b, 'idle'); b.gapT = b.chain ? K.CHAIN_GAP : K.GAP[b.phase]; b.aim = null; b.laser = null; }

function hit(b, events, how) {
  if (!vulnerableState(b)) return false;
  b.hits++; b.flashT = 0.12; b.barFlash = 0.5; b.aim = null; b.laser = null;
  events.push({ type: 'bossHit', hits: b.hits, phase: b.phase + 1, how, x: b.x, y: b.y - b.h * 0.6 });
  events.push({ type: 'shake', k: 5 });
  if (b.phase === 0 && b.hits === 2 && !b.waveSent) { // one door wave of 2 gunmen
    b.waveSent = true;
    events.push({ type: 'spawn', defs: b.ar.doors.map((d) => ({ kind: 'gunman', x: d.x, y: d.y, face: d.face, patrol: null, turnEvery: 0 })) });
  }
  setState(b, 'hurt'); b.hurtT = K.HURT;
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Update. ctx = { room, player, bullets, enemies, items?, wtime, meter }

export function updateBoss(b, ctx, dt, events) {
  const p = ctx.player, ar = b.ar, room = ctx.room || b.room;
  b.bulletsRef = ctx.bullets;
  b.anim += dt; b.clock += dt; b.t += dt;
  b.flashT = Math.max(0, b.flashT - dt); b.barFlash = Math.max(0, b.barFlash - dt);
  for (const s of b.sparks) s.t -= dt; b.sparks = b.sparks.filter((s) => s.t > 0);
  const calm = p.caught || p.graceT > 0; // safe entry: nothing starts while Kit has grace
  const dx = p.x - b.x;

  switch (b.state) {
    case 'enter': { // see createBoss: the grate breaks, Kit lands, the Collector walks in (or is already there)
      b.vx = 0;
      const gr = ar.grate;
      if (!b.broke && b.t >= b.grateT) {
        b.broke = true; b.landT = 0;
        for (let tx = gr.tx0; tx < gr.tx1; tx++) room.tiles[gr.ty * room.tw + tx] = 0;
        events.push({ type: 'shake', k: 2.5 }); events.push({ type: 'spark', x: (gr.tx0 + gr.tx1) * 4, y: gr.ty * 8 + 4 });
        events.push({ type: 'noise', x: (gr.tx0 + gr.tx1) * 4, y: ar.floorY, r: 60 });
      }
      if (!b.broke) break;
      if (p.grounded && !p.caught) b.landT += dt; // Kit is down: give him a beat, then the door
      if (b.landT < ENTER.LAND) break;
      if (b.walkIn) {
        b.doorOpen = Math.min(1, (b.doorOpen || 0) + dt * 3);
        if (b.doorOpen < 1) break;
        b.vx = -ENTER.WALK_IN; b.x = Math.max(ar.bossStart.x, b.x + b.vx * dt); b.facing = -1;
        if (b.x > ar.bossStart.x) break;
        b.vx = 0; b.walkIn = false; room.bossMet = true;
      }
      b.doorOpen = 0; room.bossMet = true;
      if (Math.abs(dx) > 2) b.facing = sign(dx);
      toIdle(b); b.gapT = K.INTRO;
      events.push({ type: 'bossIntro' });
      break;
    }
    case 'idle': {
      // keep a working distance from Kit, face him, then start the next attack in the list
      if (Math.abs(dx) > 2) b.facing = sign(dx);
      const want = Math.abs(dx) < K.KEEP - 20 ? -sign(dx) : Math.abs(dx) > K.KEEP + 40 ? sign(dx) : 0;
      b.vx = want * (b.phase === 2 ? K.P3_WALK : K.WALK);
      const lx0 = b.onLedge ? b.onLedge[0] + b.w / 2 : ar.x0 + b.w / 2 + 2, lx1 = b.onLedge ? b.onLedge[1] - b.w / 2 : ar.x1 - b.w / 2 - 2;
      b.x = clamp(b.x + b.vx * dt, lx0, lx1);
      if (!calm) b.gapT -= dt;
      if (b.gapT <= 0) { const a = b.chain || nextAttack(b); b.chain = null; startAttack(b, a, p, events); }
      break;
    }
    case 'volley': {
      b.vx = 0;
      b.aimT -= dt;
      if (b.aimT > K.AIM_LOCK || !b.aimDir) { // tracking; the last AIM_LOCK seconds the line freezes
        if (Math.abs(dx) > 2) b.facing = sign(dx);
        const sx = b.x + b.facing * SY(7), sy = b.y - SY(44), ax = p.x - sx, ay = (p.y - 8) - sy, n = Math.hypot(ax, ay) || 1;
        let ux = ax / n, uy = ay / n;
        if (ux * b.facing < 0.3) { ux = b.facing * 0.3; uy = sign(uy || 1) * Math.sqrt(1 - 0.09); }
        b.aimDir = { x: ux, y: uy };
      }
      const m = muzzle(b);
      b.aim = { x0: m.x, y0: m.y, ...raycast(room, m.x, m.y, b.aimDir.x, b.aimDir.y), locked: b.aimT <= K.AIM_LOCK };
      if (b.aimT <= 0) {
        if (ctx.bullets) ctx.bullets.push({ x: m.x, y: m.y, px: m.x, py: m.y, vx: b.aimDir.x * K.BULLET, vy: b.aimDir.y * K.BULLET, owner: 'enemy', t: 0, kind: 'bullet', boss: true });
        events.push({ type: 'shoot', x: m.x, y: m.y, boss: true });
        b.shot++; b.gunT = 0.09;
        if (b.shot >= K.SHOTS) toIdle(b); else b.aimT = K.AIM_NEXT;
      }
      break;
    }
    case 'chargeTell': { // crouch, lowered head, coat drawn back: 0.6 s, always the same
      if (b.t >= K.CHARGE_TELL) { setState(b, 'charge'); events.push({ type: 'shake', k: 1.5 }); }
      break;
    }
    case 'charge': {
      b.vx = b.dir * K.CHARGE_SPEED;
      const skid = b.phase > 0 ? K.SKID : 0; // phase 2 on: he stops short of the wall (he learned)
      const lim = b.dir > 0 ? ar.x1 - b.w / 2 - skid : ar.x0 + b.w / 2 + skid;
      b.x += b.vx * dt;
      // the charge kills whatever it touches: no i-frames count, a roll's included (Justin, Dec 5: "never be able to roll
      // through collector. dash kills everything it runs towards/touches/in its way", at 1x or in slow time)
      if (!p.caught && overlap(kitBox(p), bodyBox(b))) killKit(p, events, 'charge');
      if ((b.dir > 0 && b.x >= lim) || (b.dir < 0 && b.x <= lim)) {
        b.x = lim; b.vx = 0;
        if (skid) { events.push({ type: 'shake', k: 2 }); toIdle(b); } // a skid, a glare, no opening
        else { setState(b, 'stun'); events.push({ type: 'shake', k: 6 }); events.push({ type: 'bossStun', x: b.x + b.dir * b.w / 2, y: b.y - 30 }); }
      }
      break;
    }
    case 'stun': { if (b.t >= K.STUN) { b.facing = -b.facing; toIdle(b); } break; }
    case 'reel': { // phase 3: knocked reeling by his own rocket, back to Kit, the coin box glowing: cut it
      const lo = b.onLedge ? b.onLedge[0] + b.w / 2 : ar.x0 + b.w / 2 + 2, hi = b.onLedge ? b.onLedge[1] - b.w / 2 : ar.x1 - b.w / 2 - 2;
      if (b.t < 0.25) b.x = clamp(b.x + b.facing * 70 * (1 - b.t / 0.25) * dt, lo, hi); // the blast shoves him a step
      if (b.t >= K.STAGGER) { if (Math.abs(dx) > 2) b.facing = sign(dx); toIdle(b); }
      break;
    }
    case 'minesTell': {
      if (b.t >= K.MINE_TELL) { setState(b, 'mines'); b.minesLeft = 3; b.mineT = 0; }
      break;
    }
    case 'mines': {
      b.mineT -= dt;
      if (b.mineT <= 0 && b.minesLeft > 0) {
        const k = 3 - b.minesLeft, hx = b.x + b.facing * SY(12), hy = b.y - SY(50);
        const offs = [-44, 0, 44], tx = clamp(p.x + offs[k] * b.facing, ar.x0 + 10, ar.x1 - 10), ty = ar.floorY - 2, T = K.MINE_FLIGHT;
        b.mines.push({ x: hx, y: hy, vx: (tx - hx) / T, vy: (ty - hy - 0.5 * K.MINE_G * T * T) / T, state: 'fly', t: 0, seed: k + b.ai * 3 });
        events.push({ type: 'bossBat', x: hx, y: hy });
        b.minesLeft--; b.mineT = K.MINE_EVERY;
      }
      if (b.minesLeft <= 0 && b.mineT <= 0) toIdle(b);
      break;
    }
    case 'missilesTell': { // he shoulders the launcher: 0.6 s, the lock-on on Kit for the last 0.5 s
      if (b.t >= K.MISSILE_TELL) { setState(b, 'missiles'); b.salvo = K.MISSILES[b.phase] || 2; b.salvoT = 0; }
      break;
    }
    case 'missiles': { // stands his ground until the salvo is out (phase 3: walks while it flies)
      if (b.phase === 2) { if (Math.abs(dx) > 2) b.facing = sign(dx); const want = Math.abs(dx) < K.KEEP - 20 ? -sign(dx) : Math.abs(dx) > K.KEEP + 40 ? sign(dx) : 0; b.vx = want * K.P3_WALK; const lo = b.onLedge ? b.onLedge[0] + b.w / 2 : ar.x0 + b.w / 2 + 2, hi = b.onLedge ? b.onLedge[1] - b.w / 2 : ar.x1 - b.w / 2 - 2; b.x = clamp(b.x + b.vx * dt, lo, hi); }
      if (b.salvo <= 0 && b.salvoT <= 0) toIdle(b);
      break;
    }
    case 'stompTell': { // the raised foot, 0.5 s
      if (b.t >= K.STOMP_TELL) {
        setState(b, 'recover');
        for (const d of [-1, 1]) b.waves.push({ x: b.x + d * (b.w / 2), dir: d, t: 0 });
        events.push({ type: 'shake', k: 6 }); events.push({ type: 'bossStomp', x: b.x, y: b.y });
      }
      break;
    }
    case 'recover': { if (b.t >= K.RECOVER) toIdle(b); break; } // a beat after the stomp (blocks; not an opening any more)
    case 'leapTell': { if (b.t >= (b.phase === 2 ? K.P3_LEAP_TELL : K.LEAP_TELL)) { setState(b, b.jump.down ? 'drop' : 'leap'); events.push({ type: 'shake', k: 2 }); } break; } // a deep crouch
    case 'leap': case 'drop': { // a ballistic hop between the floor and a catwalk
      const J = b.jump, u = clamp(b.t / J.T, 0, 1);
      b.x = J.x0 + (J.x1 - J.x0) * u; b.y = J.y0 + (J.y1 - J.y0) * u - J.arc * 4 * u * (1 - u);
      if (b.phase >= 1 && !J.fired && u >= 0.45) { // phases 2-3: fires at the top of the jump: a missile if the gap allows, else a shot
        J.fired = true;
        if (missileReady(b, K.MISSILE_LOCK)) { b.salvo = Math.max(b.salvo, 1); b.salvoT = Math.max(b.salvoT, K.MISSILE_LOCK); }
        else if (ctx.bullets) {
          const m = muzzle(b), ax = p.x - m.x, ay = (p.y - 8) - m.y, n = Math.hypot(ax, ay) || 1;
          ctx.bullets.push({ x: m.x, y: m.y, px: m.x, py: m.y, vx: ax / n * K.BULLET, vy: ay / n * K.BULLET, owner: 'enemy', t: 0, kind: 'bullet', boss: true });
          events.push({ type: 'shoot', x: m.x, y: m.y, boss: true }); b.gunT = 0.09;
        }
      }
      if (u >= 1) {
        b.y = J.y1; b.onLedge = J.down ? null : J.ledge; events.push({ type: 'shake', k: J.down ? 6 : 3 });
        if (!J.down && onCatwalk(p, J.ledge, J.y1) && Math.abs(p.x - b.x) < b.w / 2 + K.CRUSH_PAD && !p.caught && !(p.invuln > 0)) { killKit(p, events, 'crush'); b.crushes = (b.crushes || 0) + 1; } // landed on Kit
        if (J.down) { // a heavy landing: the shockwave runs both ways along the floor
          if (!p.caught && !(p.invuln > 0) && overlap(kitBox(p), bodyBox(b))) killKit(p, events, 'charge');
          for (const d of [-1, 1]) b.waves.push({ x: b.x + d * (b.w / 2), dir: d, t: 0 });
          events.push({ type: 'bossStomp', x: b.x, y: b.y }); setState(b, 'recover');
        } else toIdle(b);
      }
      break;
    }
    case 'sweepWalk': { // walks to the middle (part of the tell, every time)
      const d = ar.cx - b.x;
      if (Math.abs(d) < 2) { b.x = ar.cx; setState(b, 'sweepTell'); }
      else { b.facing = sign(d); b.x += sign(d) * Math.min(Math.abs(d), K.SWEEP_WALK * dt); }
      break;
    }
    case 'sweepTell': {
      if (Math.abs(dx) > 2) b.facing = -sign(dx); // he plants facing away from Kit: the glowing box is in plain view
      b.laser = { y: ar.floorY - K.SWEEP_TOP, hot: false, k: b.t / K.SWEEP_TELL };
      if (b.t >= K.SWEEP_TELL) setState(b, 'sweep');
      break;
    }
    case 'sweep': {
      const u = clamp(b.t / K.SWEEP_TIME, 0, 1);
      const off = K.SWEEP_TOP - (K.SWEEP_TOP - K.SWEEP_LOW) * Math.sin(Math.PI * u);
      const y = ar.floorY - off;
      const L = raycast(room, b.x, y, -1, 0), R = raycast(room, b.x, y, 1, 0);
      b.laser = { y, x0: L.x, x1: R.x, hot: true, k: 1 };
      const kb = kitBox(p);
      if (!p.caught && kb.y0 < y + 1.5 && kb.y1 > y - 1.5 && p.x > L.x && p.x < R.x) killKit(p, events, 'laser');
      if (u >= 1) { b.laser = null; setState(b, 'hold'); }
      break;
    }
    case 'hold': { if (b.t >= K.HOLD) toIdle(b); break; } // steam from the box, the box glows: the opening
    case 'hurt': {
      b.hurtT -= dt; b.x = clamp(b.x - b.facing * 30 * dt, b.onLedge ? b.onLedge[0] + b.w / 2 : ar.x0 + b.w / 2, b.onLedge ? b.onLedge[1] - b.w / 2 : ar.x1 - b.w / 2);
      if (b.hurtT <= 0) {
        if (b.hits >= K.HITS) { setState(b, 'dead'); b.dead = true; b.gibbed = true; b.flashT = 0.3; b.barFlash = 1; events.push({ type: 'bossGib', x: b.x, y: b.y - b.h / 2 }); events.push({ type: 'bossDead', x: b.x, y: b.y - 30 }); events.push({ type: 'shake', k: 9 }); }
        else if (b.hits % K.PER_PHASE === 0) { setState(b, 'shift'); b.mines = []; b.waves = []; b.missiles = []; b.salvo = 0; clearBossBullets(b); }
        else toIdle(b);
      }
      break;
    }
    case 'shift': { // a roar between phases; the next phase starts here (and restarts here after a death)
      if (b.t >= K.SHIFT) {
        b.phase++; b.ai = 0; b.waveSent = false; toIdle(b); b.gapT = 0.5;
        events.push({ type: 'bossPhase', phase: b.phase + 1 });
      }
      break;
    }
    case 'downed': {
      // the finisher: the dropped gun thrown back. If it's lost (thrown into a wall), it clatters back by his knee.
      const items = ctx.items;
      const thrown = (ctx.bullets || []).some((q) => q.kind === 'throw' && q.item === 'gun');
      const lying = items ? items.some((it) => it.kind === 'gun') : true;
      if (!thrown && !lying && p.held !== 'gun') { b.gunT += dt; if (b.gunT > K.REDROP) dropGun(b, ctx, events); } else b.gunT = 0;
      break;
    }
    default: break;
  }

  // body contact: shoves Kit out (only the charge kills)
  // a roll passes through him (fresh player: "cut his back" but he was a wall); once the roll ends Kit is pushed out on
  // whichever side his centre reached
  if (b.state !== 'dead' && !p.caught && b.state !== 'charge' && !(p.roll > 0)) {
    const kb = kitBox(p), bb = bodyBox(b);
    if (overlap(kb, bb) && p.y > bb.y0 + 6) {
      const s = sign(p.x - b.x) || -b.facing;
      p.x = clamp(b.x + s * (b.w / 2 + 3.5), ar.x0 + 4, ar.x1 - 4);
      if (sign(p.vx) === -s) p.vx = 0;
    }
  }

  fireSalvo(b, p, dt, events);
  // lock-on before every missile (Justin, Dec 3: "more of an indicator"): a red reticle closes on Kit, a dashed line runs
  // from the launcher to him and a beep sounds; it turns white and blinks in the last beat before the launch
  let lk = -1;
  if (b.state === 'missilesTell') lk = (b.t - (K.MISSILE_TELL - K.MISSILE_LOCK)) / K.MISSILE_LOCK;
  else if (b.salvo > 0 && b.salvoT > 0 && b.salvoT <= K.MISSILE_LOCK) lk = 1 - b.salvoT / K.MISSILE_LOCK;
  if (lk >= 0 && alive(b) && b.state !== 'shift') { if (!b.lock) events.push({ type: 'bossMissileLock', x: p.x, y: p.y }); b.lock = { x: p.x, y: p.y - 10, k: clamp(lk, 0, 1) }; } else b.lock = null;
  updateMissiles(b, ctx, dt, events, room);
  updateMines(b, ctx, dt, events, room);
  updateWaves(b, p, dt, events);
  checkBullets(b, ctx, events);
  if (b.gunT > 0 && b.state !== 'downed') b.gunT = Math.max(0, b.gunT - dt);
}

function startAttack(b, token, p, events) {
  const dx = p.x - b.x;
  b.aim = null;
  const [head, ...rest] = String(token).split('>'), [a, add] = head.split('+');
  b.chain = rest.length ? rest.join('>') : null;
  if (add === 'missiles') b.comboMissile = true;
  if (a === 'missiles' && b.phase === 1 && !b.chain && !missileReady(b, K.MISSILE_TELL + 0.25)) b.ai--; // phase 2 (Dec 5): the gun now, the missile stays next in line
  if (a === 'missiles' && !missileReady(b, K.MISSILE_TELL + 0.25)) { startAttack(b, 'volley' + (rest.length ? '>' + rest.join('>') : ''), p, events); return; } // too soon after the last one: the gun
  if (a === 'volley') { setState(b, 'volley'); b.shot = 0; b.aimT = K.AIM_FIRST; b.aimDir = null; events.push({ type: 'aim', boss: true }); }
  else if (a === 'charge') { b.dir = sign(dx) || b.facing; b.facing = b.dir; setState(b, 'chargeTell'); }
  else if (a === 'missiles') { b.facing = sign(dx) || b.facing; setState(b, 'missilesTell'); events.push({ type: 'bossMissileTell', x: b.x, y: b.y - 50 }); }
  else if (a === 'mines') { b.facing = sign(dx) || b.facing; setState(b, 'minesTell'); }
  else if (a === 'stomp') { b.facing = sign(dx) || b.facing; setState(b, 'stompTell'); }
  else if (a === 'sweep') setState(b, 'sweepWalk');
  else if (a === 'leap') { // up onto the catwalk farther from Kit
    const L = b.ar.ledges || [];
    if (!L.length) { setState(b, 'volley'); b.shot = 0; b.aimT = K.AIM_FIRST; b.aimDir = null; return; }
    const kitOn = b.phase === 2 ? L.find((l) => onCatwalk(p, l, b.ar.ledgeY)) : null; // phase 3: straight at Kit's catwalk
    const ledge = kitOn || L.slice().sort((u, v) => Math.abs((v[0] + v[1]) / 2 - p.x) - Math.abs((u[0] + u[1]) / 2 - p.x))[0];
    const tx = landX(b, ledge, p);
    b.jump = { x0: b.x, y0: b.y, x1: tx, y1: b.ar.ledgeY, arc: 46, T: K.LEAP_TIME, ledge, down: false };
    b.facing = sign(tx - b.x) || b.facing; setState(b, 'leapTell');
  } else if (a === 'drop') { // down at Kit: lands near him, shockwave
    const tx = clamp(p.x - sign(p.x - b.x) * 30, b.ar.x0 + b.w, b.ar.x1 - b.w);
    b.jump = { x0: b.x, y0: b.y, x1: tx, y1: b.ar.floorY, arc: 30, T: K.DROP_TIME, down: true };
    b.facing = sign(tx - b.x) || b.facing; setState(b, 'leapTell');
  } else if (a === 'hop') { // a dash across from one catwalk to the other
    const other = (b.ar.ledges || []).filter((l) => b.onLedge && l[0] !== b.onLedge[0]).sort((u, v) => Math.abs((v[0] + v[1]) / 2 - b.x) - Math.abs((u[0] + u[1]) / 2 - b.x))[0];
    if (!other) { b.chain = null; b.comboMissile = false; startAttack(b, b.onLedge ? 'drop' : 'leap', p, events); return; }
    const tx = landX(b, other, p);
    b.jump = { x0: b.x, y0: b.y, x1: tx, y1: b.ar.ledgeY, arc: 34, T: K.HOP_TIME, ledge: other, down: false, hop: true };
    b.facing = sign(tx - b.x) || b.facing; setState(b, 'leapTell');
  }
  if (b.comboMissile) { // the missile leaves as the attack lands: its lock-on is part of the same tell
    b.comboMissile = false;
    const land = b.state === 'stompTell' ? K.STOMP_TELL : b.state === 'leapTell' ? K.LEAP_TELL + (b.jump ? b.jump.T : 0) : K.MISSILE_TELL;
    if (!missileReady(b, land)) return; // too soon after the last missile: the attack goes alone
    b.salvo = Math.max(b.salvo, 1); b.salvoT = Math.max(land, K.MISSILE_LOCK);
    events.push({ type: 'bossMissileTell', x: b.x, y: b.y - 50 });
  }
}

function clearBossBullets(b) {
  if (b.bulletsRef) for (let i = b.bulletsRef.length - 1; i >= 0; i--) if (b.bulletsRef[i].boss && b.bulletsRef[i].owner === 'enemy') b.bulletsRef.splice(i, 1);
}

function dropGun(b, ctx, events) {
  const item = { kind: 'gun', x: clamp(b.x + b.facing * 20, b.ar.x0 + 8, b.ar.x1 - 8), y: b.ar.floorY, bossGun: true };
  if (ctx.items) ctx.items.push(item); else events.push({ type: 'drop', item });
  b.gunOut = true; b.gunT = 0;
}

// Homing missiles (phase 2 on): fired one at a time, faster than any bullet, they turn after Kit. A slash sends one back
// and it homes on him: the only way to hurt him from phase 2. One hit per salvo: a hit ends it.
function fireSalvo(b, p, dt, events) {
  if (b.salvo <= 0 && b.salvoT <= 0) return;
  if (!alive(b) || b.state === 'shift') { b.salvo = 0; b.salvoT = 0; return; }
  b.salvoT -= dt;
  if (b.salvoT > 0 || b.salvo <= 0) { if (b.salvo <= 0) b.salvoT = Math.max(0, b.salvoT); return; }
  const wait = K.MISSILE_GAP - (b.clock - b.lastMissile);
  if (wait > 0) { b.salvoT = wait; return; } // the gap holds whatever came between (the lock-on shows again before it goes)
  const f = sign(p.x - b.x) || b.facing; b.facing = f;
  b.lastMissile = b.clock; b.launches.push(+b.clock.toFixed(3));
  const x = b.x + f * SY(10), y = b.y - SY(52), ax = p.x - x, ay = (p.y - 8) - y, n = Math.hypot(ax, ay) || 1;
  // launched up and forward at a slow speed, then it burns toward Kit
  const close = Math.abs(ax) < 40; // Kit at his side or under the launcher: straight up, then it comes down on him
  const ux = close ? f * 0.15 : (ax / n + f) * 0.5, uy = close ? -1 : ay / n * 0.5 - 0.6, m = Math.hypot(ux, uy) || 1;
  b.missiles.push({ x, y, px: x, py: y, vx: ux / m * K.MISSILE_LAUNCH, vy: uy / m * K.MISSILE_LAUNCH, state: 'fly', t: 0, trail: [] });
  events.push({ type: 'bossMissile', x, y });
  b.salvo--; b.salvoT = b.salvo > 0 ? K.MISSILE_EVERY : 0.5;
}
function steer(m, tx, ty, speed, turn, dt) {
  const sp = Math.hypot(m.vx, m.vy) || 1, cur = Math.atan2(m.vy, m.vx), want = Math.atan2(ty - m.y, tx - m.x);
  let d = want - cur; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  // facing away from Kit (more than ~50 degrees off), it brakes to its launch speed to turn tight instead of sailing into a
  // wall (its turn circle is 100 px at full speed, 40 px braked)
  const want2 = Math.abs(d) > 0.9 ? K.MISSILE_LAUNCH : speed;
  const a = cur + clamp(d, -turn * dt, turn * dt), v = sp > want2 ? Math.max(want2, sp - speed * 3 * dt) : Math.min(want2, sp + speed * 3 * dt);
  m.vx = Math.cos(a) * v; m.vy = Math.sin(a) * v;
}
function updateMissiles(b, ctx, dt, events, room) {
  const p = ctx.player;
  for (const m of b.missiles) {
    m.t += dt;
    if (m.state === 'boom') continue;
    m.px = m.x; m.py = m.y;
    if (m.state === 'fly') steer(m, p.x, p.y - 8, K.MISSILE_SPEED, m.t > K.MISSILE_ARM && Math.hypot(p.x - m.x, p.y - 8 - m.y) < K.MISSILE_HOME ? 1e3 : K.MISSILE_TURN, dt);
    // sent back: flies straight along Kit's slash (no steering)
    m.x += m.vx * dt; m.y += m.vy * dt;
    if (m.state === 'fly' && m.y > b.ar.floorY - 3) { m.y = b.ar.floorY - 3; m.vy = Math.min(m.vy, 0); } // skims the floor: walking away doesn't shake it
    if (Math.floor(m.t * 60) % 2 === 0) { m.trail.push({ x: m.x, y: m.y }); if (m.trail.length > 7) m.trail.shift(); }
    const boom = () => { m.state = 'boom'; m.t = 0; events.push({ type: 'bossMissileBoom', x: m.x, y: m.y }); };
    if (m.state === 'fly') {
      let hitKit = false;
      if (!p.caught && !(p.invuln > 0)) { const kb = kitBox(p), n = Math.max(1, Math.ceil(Math.hypot(m.x - m.px, m.y - m.py) / 2)); for (let k = 1; k <= n && !hitKit; k++) hitKit = inBox(m.px + (m.x - m.px) * k / n, m.py + (m.y - m.py) * k / n, kb, 1); }
      if (hitKit) { killKit(p, events, 'missile'); boom(); continue; }
    } else if (alive(b) && inBox(m.x, m.y, bodyBox(b), 3)) {
      boom();
      // one hit per opening, ever (Justin, Dec 3): the hit ends the salvo and the rest of it fizzles; a missile that
      // lands while he is still reeling is blocked
      const fizzle = () => { b.salvo = 0; b.salvoT = 0; b.chain = null; for (const o of b.missiles) if (o !== m && o.state !== 'boom') { o.state = 'boom'; o.t = 0; events.push({ type: 'bossMissileBoom', x: o.x, y: o.y }); } };
      if (b.phase === 2 && vulnerableState(b) && !['reel', 'leap', 'drop', 'stun'].includes(b.state)) { // phase 3: it knocks him reeling, back to Kit
        fizzle(); b.chain = null; b.aim = null; b.laser = null; b.jump = null;
        b.facing = sign(b.x - p.x) || b.facing; setState(b, 'reel'); b.flashT = 0.12; b.barFlash = 0.3;
        events.push({ type: 'bossReel', x: m.x, y: m.y }, { type: 'bossStun', x: m.x, y: m.y }); events.push({ type: 'shake', k: 5 });
      } else if (b.phase === 1 && vulnerableState(b) && hit(b, events, 'missile')) fizzle();
      else block(b, m.x, m.y, events);
      continue;
    }
    if (m.state !== 'boom' && (m.t > K.MISSILE_LIFE || (m.t > 0.15 && solidAtPx(room, m.x, m.y)))) boom();
  }
  b.missiles = b.missiles.filter((m) => !(m.state === 'boom' && m.t > 0.35));
}

// Coin mines: fly in an arc, land and blink; a slash sends one back (player-owned); touching one kills Kit.
function updateMines(b, ctx, dt, events, room) {
  const p = ctx.player, ar = b.ar;
  for (const m of b.mines) {
    m.t += dt;
    const px = m.x, py = m.y;
    if (m.state === 'fly') {
      m.vy += K.MINE_G * dt; m.x += m.vx * dt; m.y += m.vy * dt;
      // lands on the floor or on a catwalk it falls onto
      const tx = Math.floor(m.x / 8), ty = Math.floor((m.y + 2) / 8), tyPrev = Math.floor((py + 2) / 8);
      if (m.vy > 0 && ty !== tyPrev && tileAt(room, tx, ty) === ONEWAY) { m.y = ty * 8 - 2; m.state = 'armed'; m.t = 0; }
      if (m.y >= ar.floorY - 2) { m.y = ar.floorY - 2; m.state = 'armed'; m.t = 0; }
      if (solidAtPx(room, m.x, m.y - 2) && m.state === 'fly') { m.vx *= -0.3; m.x = px; }
    } else if (m.state === 'back') {
      m.x += m.vx * dt; m.y += m.vy * dt;
      if (alive(b) && inBox(m.x, m.y, bodyBox(b), 3)) {
        m.state = 'boom'; m.t = 0;
        if (b.phase === 1 && hit(b, events, 'mine')) { /* counted */ } else block(b, m.x, m.y, events);
        continue;
      }
      for (const e of ctx.enemies || []) if (!e.dead && Math.abs(e.x - m.x) < e.w / 2 + 3 && m.y > e.y - e.h && m.y < e.y) { killEnemy(e, m.vx, m.vy, events); m.state = 'boom'; m.t = 0; }
      if (m.state === 'back' && (solidAtPx(room, m.x, m.y) || m.t > 2)) { m.state = 'boom'; m.t = 0; }
    } else if (m.state === 'armed') {
      if (m.t > K.MINE_LIFE) { m.state = 'boom'; m.t = 0; if (Math.hypot(p.x - m.x, p.y - 6 - m.y) < K.MINE_BLAST && !(p.invuln > 0)) killKit(p, events, 'mine'); }
    } else if (m.state === 'boom') continue;
    if ((m.state === 'fly' || m.state === 'armed') && !p.caught && !(p.invuln > 0) && inBox(m.x, m.y, kitBox(p), 3)) {
      killKit(p, events, 'mine'); m.state = 'boom'; m.t = 0;
    }
  }
  b.mines = b.mines.filter((m) => !(m.state === 'boom' && m.t > 0.35));
}

// Floor shockwaves: run along the floor to the walls; anyone with feet near the floor at the crest dies.
function updateWaves(b, p, dt, events) {
  const ar = b.ar;
  for (const w of b.waves) {
    w.t += dt; w.x += w.dir * K.WAVE_SPEED * dt;
    if (!p.caught && Math.abs(p.x - w.x) < 7 && p.y > ar.floorY - K.WAVE_H) killKit(p, events, 'shockwave');
  }
  b.waves = b.waves.filter((w) => w.x > ar.x0 - 20 && w.x < ar.x1 + 20);
}

// Player-owned bullets (deflected shots) and thrown items that reach him.
function checkBullets(b, ctx, events) {
  const bs = ctx.bullets; if (!bs || b.state === 'dead') return;
  const box = bodyBox(b);
  for (let i = bs.length - 1; i >= 0; i--) {
    const q = bs[i];
    if (q.owner !== 'player') continue;
    const x0 = q.px ?? q.x, y0 = q.py ?? q.y;
    let touch = false;
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - x0, q.y - y0) / 2));
    for (let k = 0; k <= n && !touch; k++) touch = inBox(x0 + (q.x - x0) * k / n, y0 + (q.y - y0) * k / n, box, 1);
    if (!touch) continue;
    bs.splice(i, 1);
    if (q.kind === 'throw') {
      if (b.state === 'downed' && q.item === 'gun') {
        setState(b, 'dead'); b.dead = true; b.flashT = 0.3; b.barFlash = 1;
        events.push({ type: 'bossDead', x: b.x, y: b.y - 30 }); events.push({ type: 'shake', k: 8 });
      } else block(b, q.x, q.y, events);
    } else block(b, q.x, q.y, events); // deflected bullets don't hurt him (Justin, Dec 3)
  }
}

function block(b, x, y, events) {
  b.sparks.push({ x, y, t: 0.18 });
  events.push({ type: 'spark', x, y }); events.push({ type: 'bossBlock', x, y });
}

// ---------------------------------------------------------------------------------------------------------------
// Kit's slash. Call once per frame while the slash is active; each slash connects at most once with the boss and once
// with each mine. Returns true if the slash touched him (hit or block).

export function slashBoss(b, hitFn, dx, dy, player, events) {
  const p = player, slash = p && p.slash;
  // a missile in reach goes back at him
  for (const m of b.missiles) {
    if (m.state !== 'fly' || m.lastSlash === slash) continue;
    if (!hitFn(m.x, m.y, 6) && !hitFn(m.px, m.py, 6)) continue;
    m.lastSlash = slash; m.state = 'back'; m.t = 0;
    // it goes where the slash points, straight (Dec 4: the reflection is aimed, not homing)
    const n = Math.hypot(dx, dy); let ux = n ? dx / n : 0, uy = n ? dy / n : 0;
    if (!n) { const sp = Math.hypot(m.vx, m.vy) || 1; ux = -m.vx / sp; uy = -m.vy / sp; }
    m.vx = ux * K.MISSILE_BACK; m.vy = uy * K.MISSILE_BACK;
    events.push({ type: 'deflect', x: m.x, y: m.y, missile: true }); events.push({ type: 'spark', x: m.x, y: m.y });
  }
  // mines: a slash pops one
  for (const m of b.mines) {
    if ((m.state !== 'fly' && m.state !== 'armed') || m.lastSlash === slash) continue;
    if (!hitFn(m.x, m.y, 4)) continue;
    m.lastSlash = slash;
    m.state = 'boom'; m.t = 0; m.dud = true; // a slash pops it where it is, harmlessly (mines are danger, not damage)
    events.push({ type: 'spark', x: m.x, y: m.y });
  }
  if (b.state === 'dead' || b.state === 'enter' || (slash && b.lastSlash === slash)) return false; // not in the fight until he's in the room
  const box = bodyBox(b);
  let touched = false;
  for (const k of [0.1, 0.35, 0.6, 0.85]) {
    const y = b.y - b.h * k;
    if (hitFn(b.x, y, b.w / 2) || hitFn(b.x - b.w / 2, y, 1) || hitFn(b.x + b.w / 2, y, 1)) { touched = true; break; }
  }
  const bp = boxPoint(b), onBox = hitFn(bp.x, bp.y, 6);
  if (!touched && !onBox) return false;
  b.lastSlash = slash;
  const behind = (p.x - b.x) * b.facing < -2;
    let opening = false;
  if ((b.state === 'stun' || b.state === 'reel') && behind) opening = true; // dazed on the wall (phase 1) or reeling from his own rocket (phase 3), his back to Kit
  if (opening && hit(b, events, 'back')) return true;
  if (b.state === 'downed') return true;
  // blocked: a spark and a shove, never a kill
  const s = sign(p.x - b.x) || -b.facing;
  const sx = b.x + s * b.w / 2, sy = clamp(p.y - 8, box.y0 + 2, box.y1 - 2);
  block(b, sx, sy, events);
  p.vx = s * 170; if (!p.grounded) p.vy = Math.min(p.vy, -90);
  if (p.dashT > 0) p.dashT = 0;
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Lights (world space): a rim light, the coin box glow, tells (aim, charge, emitters), the laser, blinking mines.

export function bossLights(b) {
  const out = [];
  if (!b || b.gibbed) return out;
  const f = b.facing, bp = boxPoint(b);
  out.push({ x: b.x + f * 8, y: b.y - 36, radius: 40, r: 0.45, g: 0.4, b: 0.75, haze: 0.3, shadow: false, flash: true });
  const reel = b.state === 'reel', boxHot = (b.phase === 2 && b.state === 'hold') || reel, pulse = reel ? 0.75 + 0.25 * Math.sin(b.clock * 14) : 1;
  out.push({ x: bp.x, y: bp.y - 2, radius: boxHot ? 60 * pulse : 26, r: boxHot ? 2.4 * pulse : 1.0, g: boxHot ? 1.6 * pulse : 0.62, b: 0.2, haze: boxHot ? 1.2 : 0.5, shadow: false, flash: true });
  if (b.lock) { const k = b.lock.k; out.push({ x: b.lock.x, y: b.lock.y, radius: 22 + 10 * k, r: 2.0, g: 0.12, b: 0.18, haze: 0.8, shadow: false, flash: true }); out.push({ x: b.x + b.facing * 10, y: b.y - 52, radius: 16 + 8 * k, r: 2.2, g: 0.2, b: 0.2, haze: 0.7, shadow: false, flash: true }); }
  if (b.aim) {
    out.push({ x: b.aim.x0, y: b.aim.y0, radius: 18, r: 2.0, g: 0.1, b: 0.18, haze: 0.9, shadow: false, flash: true });
    out.push({ x: b.aim.x, y: b.aim.y, radius: 16, r: 2.2, g: 0.12, b: 0.2, haze: 0.6, shadow: false, flash: true });
  }
  if (b.gunT > 0 && b.state !== 'downed') { const m = muzzle(b); out.push({ x: m.x, y: m.y, radius: 90, r: 2.8, g: 2.0, b: 1.0, haze: 1.5, shadow: false, flash: true }); }
  if (b.state === 'chargeTell' || b.state === 'stompTell' || b.state === 'minesTell') {
    const tell = b.state === 'chargeTell' ? K.CHARGE_TELL : b.state === 'stompTell' ? K.STOMP_TELL : K.MINE_TELL, k = clamp(b.t / tell, 0, 1), g = 0.6 + 1.6 * k;
    out.push({ x: b.x, y: b.y - b.h - 4, radius: 30 + 20 * k, r: 2.0 * g, g: 0.5 * g, b: 0.55 * g, haze: 0.8, shadow: false, flash: true });
  }
  if (b.laser) {
    const y = b.laser.y;
    if (b.laser.hot) for (const x of [b.laser.x0 + 30, b.x, b.laser.x1 - 30]) out.push({ x, y, radius: 70, r: 2.4, g: 0.2, b: 0.25, haze: 1.0, shadow: false, flash: true });
    else out.push({ x: b.x + f * 9, y: b.y - 38, radius: 20 + 30 * b.laser.k, r: 2.2, g: 0.25, b: 0.3, haze: 1.0, shadow: false, flash: true });
  }
  let nm = 0;
  for (const m of b.mines) {
    if (nm >= 3) break;
    if (m.state === 'boom') { out.push({ x: m.x, y: m.y, radius: 60 * (1 - m.t / 0.35), r: 2.8, g: 1.6, b: 0.6, haze: 1.2, shadow: false, flash: true }); nm++; }
    else if (mineBlink(m)) { out.push({ x: m.x, y: m.y - 2, radius: 22, r: 2.2, g: 0.2, b: 0.2, haze: 0.8, shadow: false, flash: true }); nm++; }
  }
  for (const m of b.missiles.slice(0, 3)) {
    if (m.state === 'boom') out.push({ x: m.x, y: m.y, radius: 70 * (1 - m.t / 0.35), r: 2.8, g: 1.5, b: 0.6, haze: 1.2, shadow: false, flash: true });
    else out.push({ x: m.x, y: m.y, radius: 28, r: m.state === 'back' ? 0.6 : 2.6, g: m.state === 'back' ? 1.8 : 1.0, b: m.state === 'back' ? 2.6 : 0.4, haze: 0.9, shadow: false, flash: true });
  }
  for (const w of b.waves.slice(0, 2)) out.push({ x: w.x, y: b.ar.floorY - 4, radius: 36, r: 2.0, g: 1.1, b: 0.4, haze: 0.9, shadow: false, flash: true });
  return out;
}
function mineBlink(m) {
  if (m.state === 'back') return true;
  const rate = m.state === 'armed' && m.t > K.MINE_LIFE - 2 ? 10 : 3;
  return Math.floor(m.t * rate * 2) % 2 === 0;
}

// ---------------------------------------------------------------------------------------------------------------
// Art. Painted into a small local buffer (x forward, y up from his feet), outlined, then flipped onto the layer.

const INK = [8, 7, 12];
const C = {
  coat: [34, 30, 38], coatL: [56, 50, 62], coatD: [20, 18, 24], lapel: [74, 64, 80], trouser: [28, 28, 34], trouserL: [44, 44, 52],
  boot: [16, 14, 18], bootL: [60, 56, 66], skin: [170, 118, 88], skinD: [124, 82, 62], stub: [92, 66, 56], cap: [44, 40, 36], capL: [76, 70, 60],
  glass: [6, 6, 8], shirt: [120, 34, 40], belt: [18, 16, 20], gold: [224, 176, 76], goldD: [150, 112, 44],
  box: [52, 50, 54], boxL: [92, 86, 80], boxD: [26, 24, 30], rivet: [176, 140, 70], slot: [255, 200, 90],
  gun: [40, 42, 50], gunL: [100, 104, 118], plate: [88, 92, 104], plateL: [150, 156, 170], plateD: [46, 48, 58],
  emit: [255, 90, 90], emitHot: [255, 230, 230], strap: [26, 22, 20],
};
let buf = new Map();
const key = (x, y) => (x + 64) * 256 + (y + 128);
// Art res (ART > 1): an art px map beside the world one. Limbs and the coat are rasterised per art px (shaded round);
// stamped world px (head, box, plates, gun) land as tagged blocks that compose() swaps for their Scale3x'd shapes.
const AS = ART;
let abuf = new Map(), PM = 0;
const akey = (I, J) => (I + 256) * 1024 + (J + 512);
function aput(I, J, c, em = 0, tag = -1) { abuf.set(akey(I, J), [c, em, tag]); }
function put(x, y, c, em = 0) {
  x = Math.round(x); y = Math.round(y);
  buf.set(key(x, y), [c, em]);
  if (AS > 1 && PM === 0) { const tg = key(x, y); for (let b = 0; b < AS; b++) for (let a = 0; a < AS; a++) aput(x * AS + a, y * AS + b, c, em, tg); }
}
function rect(x, y, w, h, c, em = 0) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c, em); }
function seg(x0, y0, x1, y1, w, c, em = 0) {
  if (AS > 1 && PM === 0) { PM = 1; seg(x0, y0, x1, y1, w, c, em); PM = 0; segArt(x0, y0, x1, y1, w, c, em); return; }
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2)), o = Math.floor((w - 1) / 2);
  for (let k = 0; k <= n; k++) { const t = k / n, x = Math.round(x0 + (x1 - x0) * t) - o, y = Math.round(y0 + (y1 - y0) * t) - o; rect(x, y, w, w, c, em); }
}
function segArt(x0, y0, x1, y1, w, c, em) { // a capsule per art px, lit toward the upper front, shaded on the far side
  const off = 0.5 + (w % 2 === 0 ? 0.5 : 0);
  const ax = x0 + off, ay = y0 + off, bx = x1 + off, by = y1 + off, r = w === 1 ? 0.36 : w / 2, dx = bx - ax, dy = by - ay, dd = dx * dx + dy * dy || 1e-9;
  const lit = shade(c, 1.2), dark = shade(c, 0.74);
  for (let J = Math.floor((Math.min(ay, by) - r) * AS); J <= Math.ceil((Math.max(ay, by) + r) * AS); J++)
    for (let I = Math.floor((Math.min(ax, bx) - r) * AS); I <= Math.ceil((Math.max(ax, bx) + r) * AS); I++) {
      const cx = (I + 0.5) / AS, cy = (J + 0.5) / AS, t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / dd));
      const ex = cx - (ax + dx * t), ey = cy - (ay + dy * t);
      if (ex * ex + ey * ey > r * r) continue;
      const sd = (ex * 0.45 - ey * 0.89) / r;
      aput(I, J, w >= 2 ? (sd > 0.5 ? lit : sd < -0.45 ? dark : c) : c, em);
    }
}

function pose(b) {
  const P = { crouch: 0, lean: 0, footUp: 0, step: 0, arm: null, armUp: 0, hunch: 0, kneel: 0, flare: 0, recoil: 0 };
  const s = b.state, t = b.t;
  if (s === 'idle' || s === 'sweepWalk') { P.step = Math.abs(b.vx || (s === 'sweepWalk' ? 1 : 0)) > 1 ? Math.sin(b.anim * 7) : 0; }
  if (s === 'volley') { P.arm = b.aimDir; P.recoil = b.gunT > 0 ? 1 : 0; }
  if (s === 'chargeTell') { const k = clamp(t / K.CHARGE_TELL, 0, 1); P.crouch = 6 * k; P.lean = 5 * k; P.flare = k; }
  if (s === 'charge') { P.crouch = 10; P.lean = 12; P.hunch = 12; P.flare = 1; // Dec 5: runs bent low (CHARGE_H) so a timed jump clears him
    P.step = Math.sin(b.anim * 16); }
  if (s === 'stun') { P.lean = -3; P.hunch = 2; }
  if (s === 'reel') { P.lean = -4 + Math.sin(b.clock * 9); P.hunch = 3; P.crouch = 3; }
  if (s === 'leapTell') { const k = clamp(t / K.LEAP_TELL, 0, 1); P.crouch = 8 * k; P.armUp = 0.6 * k; }
  if (s === 'leap' || s === 'drop') { P.crouch = 2; P.footUp = 0.6; P.armUp = 1; }
  if (s === 'minesTell') { P.armUp = clamp(t / K.MINE_TELL, 0, 1); }
  if (s === 'mines') { P.armUp = 1 - ((b.mineT / K.MINE_EVERY) % 1); P.arm = { x: 0.8, y: -0.3 }; }
  if (s === 'stompTell') { P.footUp = clamp(t / K.STOMP_TELL, 0, 1); P.armUp = 0.5 * P.footUp; }
  if (s === 'recover') { P.hunch = 7; P.lean = 6; P.crouch = 3; }
  if (s === 'sweepTell' || s === 'sweep') { P.crouch = 2; P.armUp = 0; }
  if (s === 'hold') { P.hunch = 6; P.lean = 4; P.crouch = 3; }
  if (s === 'hurt') { P.lean = -4; P.crouch = 2; }
  if (s === 'shift') { P.armUp = Math.min(1, t * 2); P.lean = -2; }
  if (s === 'downed') { P.kneel = 1; P.hunch = 6; P.lean = 4; }
  if (s === 'missilesTell' || s === 'missiles') { P.arm = { x: 0.35, y: -0.95 }; P.armUp = 1; P.lean = -2; } // the launcher up on his shoulder
  if (s === 'dead') { P.kneel = 1; P.hunch = 14; P.lean = 12; }
  return P;
}

function paint(b, time) {
  buf = new Map(); abuf = new Map();
  const P = pose(b), armour = b.phase === 2 && b.state !== 'dead';
  const breathe = b.state === 'idle' ? Math.round(Math.sin(b.clock * 2.2) * 0.6) : 0;
  const hipY = -24 + P.crouch + P.kneel * 8, shY = -47 + P.crouch + P.hunch * 0.6 + breathe + P.kneel * 9;
  const shX = P.lean, hipX = 0;
  // legs
  const legs = [[-1, 4], [1, -3]]; // [front?, x offset]
  for (const [side, ox] of legs) {
    const front = side > 0;
    let fx = ox + (front ? 2 : -2) + P.step * 4 * side, fy = 0;
    if (front && P.footUp > 0) { fx = ox + 6; fy = -14 * P.footUp; }
    if (P.kneel && front) { fx = ox + 9; }
    if (P.kneel && !front) { fx = ox - 4; }
    const kx = (hipX + ox * 0.6 + fx) / 2 + (front ? 3 : 1) + P.footUp * (front ? 4 : 0), ky = P.kneel ? (front ? -8 : -2) : (hipY + fy) / 2 - 1 - P.footUp * (front ? 6 : 0);
    const col = front ? C.trouserL : C.trouser;
    seg(hipX + ox * 0.6, hipY, kx, ky, 6, col);
    seg(kx, ky, fx, fy - 3, 5, col);
    rect(fx - 3, fy - 4, 8, 4, C.boot); rect(fx - 3, fy - 4, 8, 1, C.bootL); rect(fx + 3, fy - 2, 2, 2, C.boot);
  }
  // coat: shoulders to a long hem, flaring back in the charge
  const hemY = Math.min(-8 + P.kneel * 4, hipY + 14), topY = shY;
  if (AS > 1) { // the coat per art px: smooth flare, a lit fold on the front, heavy wool falling off to the back
    PM = 1;
    for (let J = topY * AS; J < (hemY + 1) * AS; J++) {
      const y = (J + 0.5) / AS - 0.5, yi = Math.floor((J + 0.5) / AS), u = Math.max(0, (y - topY) / (hemY - topY));
      const cx = shX + (hipX - shX) * Math.min(1, u * 1.6), half = 11 + u * 3 + (y > hipY ? 1 : 0);
      const back = -half - P.flare * u * 7, fwd = half - (y > hipY + 2 ? 4 : 0);
      for (let I = Math.floor((cx + back) * AS); I < Math.ceil((cx + fwd + 1) * AS); I++) {
        const x = (I + 0.5) / AS - 0.5, xi = Math.round(x);
        let c = C.coat;
        if (x > cx + fwd - 1.7) c = C.lapel; else if (x < cx + back + 1.7) c = C.coatD; else if ((xi + yi) % 7 === 0 && u > 0.5) c = C.coatD;
        if (y > hipY + 2 && Math.abs(x - (cx + fwd - 4)) < 0.5) c = C.coatD;
        const fold = Math.sin((x - cx) * 0.9 + u * 2.2) * 0.06; // wool folds running down the coat
        let k = 1 + fold + (x - cx) / Math.max(1, fwd - back) * 0.16;
        if (J < topY * AS + 2) k *= 1.25; // lit shoulder line
        aput(I, J, shade(c, k));
      }
      for (let x = Math.round(cx + back); x <= Math.round(cx + fwd); x++) put(x, yi, C.coat); // world map for the fallback
    }
    PM = 0;
  } else for (let y = topY; y <= hemY; y++) {
    const u = (y - topY) / (hemY - topY);
    const cx = shX + (hipX - shX) * Math.min(1, u * 1.6);
    const half = 11 + u * 3 + (y > hipY ? 1 : 0);
    const back = -half - P.flare * u * 7, fwd = half - (y > hipY + 2 ? 4 : 0);
    for (let x = Math.round(cx + back); x <= Math.round(cx + fwd); x++) {
      let c = C.coat;
      if (x > cx + fwd - 2) c = C.lapel; else if (x < cx + back + 2) c = C.coatD; else if ((x + y) % 7 === 0 && u > 0.5) c = C.coatD;
      if (y > hipY + 2 && Math.abs(x - (cx + fwd - 4)) < 1) c = C.coatD; // front opening
      put(x, y, c);
    }
  }
  // shirt V, belt and buckle, buttons
  for (let j = 0; j < 7; j++) for (let i = 0; i < 3 - (j >> 1); i++) put(shX + 8 - i, topY + 1 + j, C.shirt);
  rect(Math.round(shX * 0.4) - 12, hipY - 2, 25, 3, C.belt); rect(Math.round(shX * 0.4) + 6, hipY - 2, 3, 3, C.gold);
  for (const yy of [topY + 10, topY + 16]) put(shX + 8, yy, C.gold);
  if (armour) { // bolted plates over chest and shoulders, the two chest emitters
    for (let j = 0; j < 16; j++) for (let i = 0; i < 9; i++) put(shX + 3 + i, topY + 2 + j, (j % 6 === 0) ? C.plateL : (i === 8 ? C.plateD : C.plate));
    for (const [rx, ry] of [[4, 4], [10, 4], [4, 14], [10, 14]]) put(shX + rx, topY + ry, C.rivet);
    rect(shX - 12, topY - 1, 10, 4, C.plate); rect(shX - 12, topY - 1, 10, 1, C.plateL); rect(shX + 5, topY - 1, 8, 4, C.plate); rect(shX + 5, topY - 1, 8, 1, C.plateL);
    for (let j = 0; j < 12; j++) put(shX - 12 - (j > 6 ? 1 : 0), topY + 3 + j, C.plateD); // side plate
    const on = b.state === 'sweepTell' || b.state === 'sweep', em = on ? 255 : 120;
    for (const ey of [topY + 7, topY + 12]) { rect(shX + 11, ey, 2, 2, on ? C.emitHot : C.emit, em); put(shX + 13, ey, C.plateD); }
  }
  // head: thick neck, bald under a flat cap, shades with a glint, stubble
  const hx = shX + 2 + P.hunch * 0.5, hy = topY - 1 + P.hunch * 0.3;
  HEADB = [hx + 0.5, hy - 6, 6.5];
  rect(hx - 3, hy - 3, 7, 4, C.skinD);
  rect(hx - 4, hy - 11, 9, 9, C.skin); rect(hx - 4, hy - 11, 2, 9, C.skinD);
  rect(hx - 2, hy - 4, 7, 2, C.stub); put(hx + 4, hy - 6, C.skinD);
  rect(hx, hy - 8, 5, 2, C.glass); const glint = Math.floor(time * 2) % 5 === 0 || b.state === 'chargeTell';
  put(hx + 3, hy - 8, glint ? [255, 80, 80] : [70, 20, 24], glint ? 255 : 90);
  rect(hx - 5, hy - 13, 10, 3, C.cap); rect(hx - 5, hy - 13, 10, 1, C.capL); rect(hx + 3, hy - 11, 4, 1, C.cap); // brim forward
  put(hx - 3, hy - 6, C.skinD); // ear
  // coin box on his back: steel, rivets, a glowing slot, a crank; straps over the shoulder
  const bx0 = shX - 17 + Math.round(P.hunch * 0.3), by0 = topY - 9 + Math.round(P.hunch * 0.5);
  const hot = armour && b.state === 'hold', pulse = armour ? (hot ? 255 : 150 + Math.round(60 * Math.sin(time * 6))) : 80;
  for (let j = 0; j < 20; j++) for (let i = 0; i < 9; i++) {
    let c = C.box;
    if (j === 0 || i === 0) c = C.boxL; else if (i === 8 || j === 19) c = C.boxD; else if (j % 7 === 0) c = C.boxD;
    put(bx0 + i, by0 + j, c, armour ? Math.round(pulse * 0.25) : 0);
  }
  for (const [rx, ry] of [[1, 1], [7, 1], [1, 18], [7, 18]]) put(bx0 + rx, by0 + ry, C.rivet);
  rect(bx0 + 2, by0 + 3, 5, 1, C.slot, pulse); // coin slot
  if (armour) for (let j = 4; j < 17; j += 4) rect(bx0 + 2, by0 + j, 5, 1, C.slot, Math.round(pulse * 0.8)); // the box is open: weak point
  rect(bx0 - 2, by0 + 8, 2, 2, C.boxD); rect(bx0 - 3, by0 + 6, 1, 6, C.rivet); // crank
  seg(bx0 + 8, by0 + 2, shX + 6, topY + 4, 2, C.strap); seg(bx0 + 8, by0 + 14, shX + 4, hipY - 6, 2, C.strap);
  // back arm (hangs at his side, or reaches over to the box)
  const sb = { x: shX - 7, y: topY + 3 };
  if (P.armUp > 0 && !P.arm) { seg(sb.x, sb.y, sb.x - 2, sb.y - 8 * P.armUp, 4, C.coatD); }
  else seg(sb.x, sb.y, sb.x - 2, sb.y + 15, 4, C.coatD);
  // front arm with the big revolver (aimed in the volley, swinging in the mines, low otherwise)
  const sf = { x: shX + 7, y: topY + 3 };
  let ad = P.arm || { x: 0.35, y: 0.94 };
  if (P.armUp > 0 && !P.arm) ad = { x: 0.3, y: -0.95 * P.armUp + 0.94 * (1 - P.armUp) };
  if (b.state === 'stun' || b.state === 'reel' || b.state === 'downed' || b.state === 'dead') ad = { x: 0.2, y: 1 };
  const an = Math.hypot(ad.x, ad.y) || 1, ux = ad.x / an, uy = ad.y / an, rec = P.recoil * 2;
  const hxp = sf.x + ux * (12 - rec), hyp = sf.y + uy * (12 - rec);
  seg(sf.x, sf.y, hxp, hyp, 5, C.coatL); seg(sf.x, sf.y - 2, hxp, hyp - 2, 1, C.lapel); // the arm reads against the coat
  rect(hxp - 1, hyp - 1, 3, 3, C.skin);
  if (!b.gunOut) { seg(hxp, hyp, hxp + ux * 9, hyp + uy * 9, 3, C.gun); seg(hxp + ux * 2, hyp + uy * 2 - 1, hxp + ux * 9, hyp + uy * 9 - 1, 1, C.gunL); put(hxp - uy * 2, hyp + ux * 2, C.gun); put(hxp + ux * 9, hyp + uy * 9 - 1, C.boxL); }
  return P;
}

function outlineAndBlit(D, b, sx, sy, white) {
  const f = b.facing || 1;
  if (AS > 1 && D.hp && (D.s || 1) === AS) { blitArt(D, b, sx, sy, white, f); return; }
  const ink = [];
  for (const k of buf.keys()) {
    const x = Math.floor(k / 256) - 64, y = (k % 256) - 128;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const kk = key(x + ox, y + oy); if (!buf.has(kk)) ink.push([x + ox, y + oy, oy < 0 || ox < 0]); }
  }
  const S = K.SPRITE, cells = (x, y, fn) => { const i0 = Math.floor(x * S), i1 = Math.max(i0 + 1, Math.floor((x + 1) * S)), j0 = Math.floor(y * S), j1 = Math.max(j0 + 1, Math.floor((y + 1) * S)); for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) fn(sx + i * f, sy + j); };
  for (const [x, y, rim] of ink) cells(x, y, (X, Y) => { if (rim && y < -20) { D.px(X, Y, [110, 70, 140]); D.aux(X, Y, 0, 70); } else D.px(X, Y, INK); });
  for (const [k, [c, em]] of buf) {
    const x = Math.floor(k / 256) - 64, y = (k % 256) - 128;
    cells(x, y, (X, Y) => { D.px(X, Y, white ? [255, 240, 235] : c); if (em || white) D.aux(X, Y, 0, white ? 200 : em); });
  }
}

let HEADB = null;
function blitArt(D, b, sx, sy, white, f) {
  // stamped blocks -> Scale3x shapes sampled from the world figure
  const get = (x, y) => { const v = buf.get(key(x, y)); return v ? v[0] : null; };
  const cache = new Map(), o9 = new Array(9);
  for (const [k, v] of abuf) {
    if (v[2] < 0) continue;
    let blk = cache.get(v[2]);
    if (!blk) { const tx = Math.floor(v[2] / 256) - 64, ty = (v[2] % 256) - 128; blk = scale3x(get, tx, ty, o9).slice(); cache.set(v[2], blk); }
    const I = Math.floor(k / 1024) - 256, J = (k % 1024) - 512, q = (((J % AS) + AS) % AS) * 3 + (((I % AS) + AS) % AS);
    if (AS === 3 && blk[q]) v[0] = blk[q];
    if (HEADB) { const u = ((I + 0.5) / AS - HEADB[0]) / HEADB[2], w = ((J + 0.5) / AS - HEADB[1]) / HEADB[2], d = u * u + w * w; if (d < 1) v[0] = shade(v[0], 1 + (u * 0.5 - w * 0.85) * 0.18 - d * 0.1); }
  }
  const has = (I, J) => abuf.has(akey(I, J));
  const lift = [], drop = [];
  for (const [k, v] of abuf) { const I = Math.floor(k / 1024) - 256, J = (k % 1024) - 512; if (!has(I, J - 1)) lift.push(v); else if (!has(I, J + 1)) drop.push(v); }
  for (const v of lift) v[0] = shade(v[0], 1.3);
  for (const v of drop) v[0] = shade(v[0], 0.72);
  // 3 art px outline: a 2 px dusky rim on the upper back, ink under it and everywhere else
  for (let ring = 0; ring < 3; ring++) {
    const cand = new Map();
    for (const k of abuf.keys()) { const I = Math.floor(k / 1024) - 256, J = (k % 1024) - 512; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!has(I + dx, J + dy)) cand.set(akey(I + dx, J + dy), [I + dx, J + dy]); }
    for (const [I, J] of cand.values()) {
      let c = INK, em = 0;
      if (ring < 2 && J < -20 * AS) { let vx = 0, vy = 0; for (let bb = -2; bb <= 2; bb++) for (let a = -2; a <= 2; a++) if (has(I + a, J + bb)) { vx += a; vy += bb; } if (vx * 0.8 + vy > 0.5) { c = ring ? [80, 52, 104] : [126, 82, 160]; em = ring ? 30 : 70; } }
      abuf.set(akey(I, J), [c, em, -2]);
    }
  }
  const S = K.SPRITE; // each art px covers [I*S, (I+1)*S): no gaps, scaled from his feet
  for (const [k, [c, em]] of abuf) {
    const I = Math.floor(k / 1024) - 256, J = (k % 1024) - 512, i0 = Math.floor(I * S), i1 = Math.max(i0 + 1, Math.floor((I + 1) * S)), j0 = Math.floor(J * S), j1 = Math.max(j0 + 1, Math.floor((J + 1) * S));
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
      const X = sx * AS + (f > 0 ? i : AS - 1 - i), Y = sy * AS + j;
      D.hp(X, Y, white ? [255, 240, 235] : c, 255);
      if (em || white) D.haux(X, Y, 0, white ? 200 : em);
    }
  }
}

export function drawBoss(b, D, cam, t) {
  if (!b || b.gibbed) return; // blown apart: only the blood is left
  const sx = Math.round(b.x - cam.x), sy = Math.round(b.y - cam.y), f = b.facing;
  const P = paint(b, t);
  if ((b.state === 'leapTell' || b.state === 'leap' || b.state === 'drop') && b.jump) { // where he'll land: a red bar on the surface, brackets at its ends
    const J = b.jump, half = Math.round(b.w / 2 + K.CRUSH_PAD), lx = Math.round(J.x1 - cam.x), ly = Math.round(J.y1 - cam.y), on = Math.floor(t * 12) % 2 === 0;
    for (let i = -half; i <= half; i++) { D.px(lx + i, ly - 1, on ? [255, 60, 70] : [190, 30, 40], 230); D.aux(lx + i, ly - 1, 0, 230); if (i % 3 === 0) { D.px(lx + i, ly - 2, [255, 120, 120], 160); D.aux(lx + i, ly - 2, 0, 160); } }
    for (const e of [-half, half]) for (let j = 2; j <= 7; j++) { D.px(lx + e, ly - j, [255, 70, 80], 220); D.aux(lx + e, ly - j, 0, 220); }
  }
  const shake = b.state === 'chargeTell' || b.state === 'stompTell' ? Math.round(Math.sin(b.clock * 70)) : 0;
  const door = b.ar.enter && b.ar.enter.door;
  if (b.state === 'enter' && door && b.doorOpen > 0) { // the freight door rolled up: black behind it, a warm spill on the floor
    const h = Math.round((door.y1 - door.y0) * b.doorOpen);
    for (let y = door.y1 - h; y < door.y1; y++) for (let x = door.x0; x < door.x1; x++) D.px(Math.round(x - cam.x), Math.round(y - cam.y), [8, 6, 9]);
    for (let i = 0; i < 40; i++) { const x = Math.round(door.x0 - i - cam.x), y = Math.round(door.y1 - 1 - cam.y), a = Math.round(140 * b.doorOpen * (1 - i / 40)); D.px(x, y, [255, 190, 120], a); D.aux(x, y, 0, a); }
  }
  if (b.state === 'enter' && b.walkIn && !(b.doorOpen >= 1)) return; // still behind the door
  outlineAndBlit(D, b, sx + shake, sy, b.flashT > 0.06);
  void P;
  // stun stars, shift roar rings, the hold's steam
  if (b.state === 'stun' || b.state === 'reel' || b.state === 'downed') for (let i = 0; i < 3; i++) {
    const an = b.clock * 4 + i * 2.094, x = sx + Math.round(Math.cos(an) * 8) + f * 2, y = sy - Math.round(SY(b.h)) - 4 + Math.round(Math.sin(an) * 2);
    D.px(x, y, i === 1 ? [140, 240, 255] : [255, 228, 90]); D.aux(x, y, 0, 220);
  }
  if (b.state === 'hold') for (let k = 0; k < 8; k++) {
    const bp = boxPoint(b), life = (b.clock * 0.9 + k / 8) % 1, x = Math.round(bp.x - cam.x + Math.sin(k * 3.1 + b.clock * 2) * 5 * life), y = Math.round(bp.y - 12 - cam.y - life * 22);
    D.px(x, y, [170, 168, 180], Math.round((1 - life) * 140));
  }
  if (b.state === 'shift') { const r = 6 + (b.t % 0.4) * 120, n = Math.ceil(r * 6); for (let i = 0; i < n; i += 2) { const a = i / n * 6.283, x = Math.round(sx + Math.cos(a) * r), y = Math.round(sy - 36 + Math.sin(a) * r * 0.6); D.px(x, y, [255, 120, 110], 160); D.aux(x, y, 0, 160); } }
  // the tell over his head on every attack: a red "!" pip that fills
  if (['chargeTell', 'stompTell', 'minesTell', 'sweepTell', 'leapTell', 'missilesTell'].includes(b.state)) {
    const tell = { chargeTell: K.CHARGE_TELL, stompTell: K.STOMP_TELL, minesTell: K.MINE_TELL, sweepTell: K.SWEEP_TELL, leapTell: K.LEAP_TELL, missilesTell: K.MISSILE_TELL }[b.state];
    const k = clamp(b.t / tell, 0, 1), x = sx + f * 2, y = sy - Math.round(SY(b.h)) - 16;
    for (let j = 0; j < 5; j++) { if (j === 3) continue; const on = (4 - j) / 4 <= k + 0.01; D.px(x, y + j, on ? [255, 70, 70] : [90, 30, 34]); if (on) D.aux(x, y + j, 0, 255); D.px(x + 1, y + j, INK); D.px(x - 1, y + j, INK); }
  }
  // charge tell: red chevrons race along the floor the way he is about to run (fresh player: the wind-up read as idle)
  if (b.state === 'chargeTell') {
    const k = clamp(b.t / K.CHARGE_TELL, 0, 1), fy = Math.round(b.y - cam.y) - 1, lim = b.dir > 0 ? b.ar.x1 : b.ar.x0;
    for (let d = 14; Math.abs(d) < Math.abs(lim - b.x) && d < 400; d += 12) {
      const x = Math.round(b.x + b.dir * d - cam.x), hot = ((Math.floor(b.t * 30) - d / 12) % 3 + 3) % 3 === 0, a = Math.round(255 * Math.min(1, 0.3 + k) * (hot ? 1 : 0.6)), c = hot ? [255, 230, 120] : [255, 120, 60];
      for (let r = 0; r < 5; r++) { const bx = x - b.dir * (4 - r); for (const yy of [fy - 2 - r, fy - 10 + r]) { D.px(bx, yy, c, a); D.aux(bx, yy, 0, a); } }
    }
  }
  // missile lock-on: brackets closing on Kit, a marching dashed line from the launcher, a glow at the muzzle
  if (b.lock) {
    const L = b.lock, k = L.k, x = Math.round(L.x - cam.x), y = Math.round(L.y - cam.y), r = Math.round(20 - 11 * k);
    const hot = k > 0.7, show = !hot || Math.floor(b.clock * 24) % 2 === 0, c = hot ? [255, 236, 236] : [255, 46, 60];
    const P = (px, py, a) => { D.px(px, py, c, a); D.aux(px, py, 0, a); };
    if (show) for (const ox of [-1, 1]) for (const oy of [-1, 1]) for (let i = 0; i < 5; i++) { P(x + ox * (r - i), y + oy * r, 255); P(x + ox * r, y + oy * (r - i), 255); }
    if (show) { P(x, y, 255); P(x - 1, y, 200); P(x + 1, y, 200); P(x, y - 1, 200); P(x, y + 1, 200); }
    const mx = Math.round(b.x + b.facing * SY(10) - cam.x), my = Math.round(b.y - SY(52) - cam.y), n = Math.max(1, Math.max(Math.abs(x - mx), Math.abs(y - my))), sh = Math.floor(b.clock * 60);
    for (let j = 0; j <= n; j++) if (((j - sh) % 6 + 6) % 6 < 3) P(Math.round(mx + (x - mx) * j / n), Math.round(my + (y - my) * j / n), Math.round(120 + 135 * k));
    const gr = 2 + Math.round(k * 2);
    for (let yy = -gr; yy <= gr; yy++) for (let xx = -gr; xx <= gr; xx++) if (xx * xx + yy * yy <= gr * gr) P(mx + xx, my + yy, Math.round(160 + 95 * k));
  }
  // aim line (volley): shimmering red while tracking, solid pale when locked
  if (b.aim) {
    const a = b.aim, x0 = Math.round(a.x0 - cam.x), y0 = Math.round(a.y0 - cam.y), x1 = Math.round(a.x - cam.x), y1 = Math.round(a.y - cam.y);
    const n = Math.max(1, Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))), sh = Math.floor(b.clock * 40);
    for (let k = 0; k <= n; k++) {
      if (!a.locked && (k + sh) % 6 === 0) continue;
      const x = Math.round(x0 + (x1 - x0) * k / n), y = Math.round(y0 + (y1 - y0) * k / n);
      D.px(x, y, a.locked ? [255, 150, 150] : [255, 40, 60], a.locked ? 255 : 220); D.aux(x, y, 0, a.locked ? 255 : 200);
      if (a.locked) { D.px(x, y + 1, [255, 90, 100], 230); D.aux(x, y + 1, 0, 220); } // locked = thick: the shot is next
    }
    for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { D.px(x1 + ox, y1 + oy, ox || oy ? [255, 60, 70] : [255, 230, 230]); D.aux(x1 + ox, y1 + oy, 0, 255); }
  }
  if (b.gunT > 0 && b.state === 'volley') { const m = muzzle(b); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (Math.abs(i) + Math.abs(j) < 3) { D.px(Math.round(m.x - cam.x) + i, Math.round(m.y - cam.y) + j, [255, 240, 180]); D.aux(Math.round(m.x - cam.x) + i, Math.round(m.y - cam.y) + j, 0, 255); } }
  // the laser: a thin dotted guide during the tell, then a hot beam wall to wall
  if (b.laser) {
    const L = b.laser, y = Math.round(L.y - cam.y);
    if (!L.hot) {
      for (let x = Math.round(b.ar.x0 - cam.x); x < Math.round(b.ar.x1 - cam.x); x += 4) { D.px(x, y, [255, 60, 70], 90 + 120 * L.k); D.aux(x, y, 0, Math.round(60 + 150 * L.k)); }
    } else {
      for (let x = Math.round(L.x0 - cam.x); x <= Math.round(L.x1 - cam.x); x++) {
        const j = hash2(x, Math.floor(b.clock * 30)) > 0.85 ? 1 : 0;
        D.px(x, y, [255, 250, 245]); D.aux(x, y, 0, 255);
        D.px(x, y - 1 - j, [255, 60, 60]); D.aux(x, y - 1 - j, 0, 230); D.px(x, y + 1, [255, 60, 60]); D.aux(x, y + 1, 0, 230);
        if (j) { D.px(x, y + 2, [200, 30, 40], 140); D.aux(x, y + 2, 0, 120); }
      }
      for (const ex of [L.x0, L.x1]) for (let k = 0; k < 5; k++) { const a = hash2(k, Math.floor(b.clock * 24)) * 6.28, X = Math.round(ex - cam.x + Math.cos(a) * 3), Y = Math.round(L.y - cam.y + Math.sin(a) * 3); D.px(X, Y, [255, 200, 160]); D.aux(X, Y, 0, 255); }
    }
  }
  // missiles: a dark shell with a hot nose and a smoke trail; sent back they burn Kit's cyan
  for (const m of b.missiles) {
    const mx = Math.round(m.x - cam.x), my = Math.round(m.y - cam.y), back = m.state === 'back';
    if (m.state === 'boom') {
      const r = 3 + m.t / 0.35 * 16;
      for (let i = 0; i < 28; i++) { const a = i / 28 * 6.283, x = Math.round(mx + Math.cos(a) * r), y = Math.round(my + Math.sin(a) * r * 0.85); D.px(x, y, [255, 190, 110], 220); D.aux(x, y, 0, 230); }
      continue;
    }
    m.trail.forEach((q, i) => { const x = Math.round(q.x - cam.x), y = Math.round(q.y - cam.y), a = 60 + i * 22; D.px(x, y, back ? [110, 210, 255] : [150, 140, 150], a); if (back) D.aux(x, y, 0, a); });
    const sp = Math.hypot(m.vx, m.vy) || 1, ux = m.vx / sp, uy = m.vy / sp;
    for (let k = -5; k <= 3; k++) for (const o of [0, 1]) { // a 9 px shell, 2 px thick, hot nose
      const x = Math.round(mx + ux * k - uy * o), y = Math.round(my + uy * k + ux * o), hot = k >= 2;
      D.px(x, y, hot ? (back ? [200, 250, 255] : [255, 230, 200]) : o ? [34, 32, 40] : [70, 66, 80]); if (hot) D.aux(x, y, 0, 255);
    }
    for (const s2 of [-1, 2]) { const x = Math.round(mx - ux * 5 - uy * s2), y = Math.round(my - uy * 5 + ux * s2); D.px(x, y, [90, 86, 100]); }
    const fx = Math.round(mx - ux * 7), fy = Math.round(my - uy * 7), fl = Math.floor(b.clock * 40) % 2;
    D.px(fx, fy, back ? [120, 230, 255] : [255, 150, 60]); D.aux(fx, fy, 0, 255);
    if (fl) { D.px(Math.round(fx - ux), Math.round(fy - uy), back ? [80, 180, 255] : [255, 90, 40]); D.aux(Math.round(fx - ux), Math.round(fy - uy), 0, 220); }
  }
  // mines: brass coin discs with a red eye that blinks faster before they pop
  for (const m of b.mines) {
    const mx = Math.round(m.x - cam.x), my = Math.round(m.y - cam.y);
    if (m.state === 'boom') {
      const r = 3 + m.t / 0.35 * 14;
      for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283, x = Math.round(mx + Math.cos(a) * r), y = Math.round(my + Math.sin(a) * r * 0.8); D.px(x, y, [255, 200, 120], 200); D.aux(x, y, 0, 220); }
      continue;
    }
    for (let i = -3; i <= 3; i++) for (let j = -2; j <= 1; j++) if (i * i / 10 + j * j / 3 < 1) D.px(mx + i, my + j, j < 0 ? [210, 164, 70] : [140, 104, 40]);
    for (let i = -4; i <= 4; i++) D.px(mx + i, my + 2, INK, 140);
    const on = mineBlink(m), back = m.state === 'back';
    D.px(mx, my - 2, on ? (back ? [150, 240, 255] : [255, 60, 60]) : [90, 30, 30]); if (on) D.aux(mx, my - 2, 0, 255);
    if (back) { const sp = Math.hypot(m.vx, m.vy) || 1; for (let k = 2; k < 10; k += 2) { const x = Math.round(mx - m.vx / sp * k), y = Math.round(my - m.vy / sp * k); D.px(x, y, [120, 220, 255], 160 - k * 12); D.aux(x, y, 0, 160 - k * 12); } }
  }
  // floor shockwaves: a hot crest with grit thrown up behind it
  for (const w of b.waves) {
    const wx = Math.round(w.x - cam.x), fy = Math.round(b.ar.floorY - cam.y);
    for (let j = 0; j < K.WAVE_H; j++) {
      const half = Math.max(0, 3 - Math.floor(j / 3));
      for (let i = -half; i <= half; i++) { const hot = j < 3; D.px(wx + i, fy - 1 - j, hot ? [255, 220, 160] : [255, 120, 60], 255 - j * 18); D.aux(wx + i, fy - 1 - j, 0, 255 - j * 18); }
    }
    for (let k = 1; k < 6; k++) { const x = wx - w.dir * k * 4, y = fy - 2 - Math.round(hash2(k, Math.floor(w.t * 20)) * 6); D.px(x, y, [160, 140, 130], 200 - k * 30); }
  }
  for (const s of b.sparks) for (let k = 0; k < 6; k++) {
    const a = k * 1.05 + s.t * 3, r = (0.18 - s.t) * 60, x = Math.round(s.x - cam.x + Math.cos(a) * r), y = Math.round(s.y - cam.y + Math.sin(a) * r);
    D.px(x, y, [255, 230, 150]); D.aux(x, y, 0, 255);
  }
}

// The dropped gun, drawn over the generic item art.
export function drawBossGun(D, item, sx, sy, t) {
  sx = Math.round(sx); sy = Math.round(sy);
  for (let i = -6; i <= 6; i++) D.px(sx + i, sy, INK, 120);
  for (let i = -5; i <= 4; i++) D.px(sx + i, sy - 3, [40, 42, 50]);
  for (let i = -5; i <= 4; i++) D.px(sx + i, sy - 4, i % 3 ? [100, 104, 118] : [60, 62, 72]);
  for (let j = 0; j < 3; j++) D.px(sx - 4 - j, sy - 2 + j, [70, 50, 40]);
  D.px(sx - 5, sy - 1, [70, 50, 40]);
  const g = Math.floor(t * 3) % 4 === 0;
  D.px(sx + 3, sy - 4, g ? [255, 255, 240] : [150, 156, 170]); D.aux(sx + 3, sy - 4, 0, g ? 230 : 90);
}

// ---------------------------------------------------------------------------------------------------------------
// HUD: the name and one plain bar at the top that drains as he's hurt (Justin, Dec 4: no segments, so the player can't
// count the hits left).
export function drawBossBar(b, hud) {
  if (!b || b.state === 'dead' && b.barFlash <= 0) return;
  drawHealthBar(hud, b, 'THE COLLECTOR', 1 - b.hits / 9, [230, 50, 60], [255, 150, 150], b.barFlash > 0 ? [255, 230, 220] : [235, 200, 200]);
}
// A smooth bar: the bright part snaps to the new value, a pale chunk behind it drains after (shown on the object).
export const BAR_TOP = 246; // 270 - 24: the boss bar's panel top (tools/e2e-hud.mjs)
export function drawHealthBar(hud, o, name, frac, col, hi, nameCol) {
  // always at the bottom of the screen, over the floor under the arena (Justin, Dec 4: "the boss hp bars should always
  // sit at the bottom of the screen ... under the floor"); the Sandevistan meter owns the top
  const W = 480, w = 180, x0 = Math.floor((W - w) / 2), top = BAR_TOP, y = top + 12;
  frac = Math.max(0, Math.min(1, frac));
  if (o.barTrail == null || o.barTrail < frac) o.barTrail = frac;
  o.barTrail += (frac - o.barTrail) * 0.06;
  hud.rect(x0 - 4, top, w + 8, 20, [8, 7, 12], 190);
  drawText(hud, name, Math.floor((W - textWidth(name)) / 2), top + 3, nameCol);
  hud.rect(x0, y, w, 4, [40, 30, 36]);
  hud.rect(x0, y, Math.round(w * o.barTrail), 4, [240, 225, 220]);
  const fw = Math.round(w * frac);
  if (fw > 0) { hud.rect(x0, y, fw, 4, col); hud.rect(x0, y, fw, 1, hi); }
}

// Test hook (e2e-collector): the drawn figure's top edge in world px from his feet (SPRITE applied), before the outline.
export function spriteTop(b, t = 0) {
  paint(b, t);
  let top = 0;
  if (AS > 1) { for (const k of abuf.keys()) top = Math.min(top, (k % 1024) - 512); return Math.floor(top * K.SPRITE) / AS; }
  for (const k of buf.keys()) top = Math.min(top, (k % 256) - 128);
  return Math.floor(top * K.SPRITE);
}
