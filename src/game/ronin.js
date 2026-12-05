// The ??? fight (the Ronin): the last fight, in the sewers under the tower. Art: Justin's sprites
// (refs/ronin-sprites/, converted into ronin-sprites.js by tools/ronin-from-png.py). He is Kit's mirror: he never
// stands still, runs Kit down, jumps to the catwalks, kicks off walls, rolls through Kit's swings, blocks everything
// else, and attacks with the slash lunge (a cut that dashes along its aim). Every movement number is Kit's times 0.9
// (Justin, Dec 4: always exactly 10% slower than Kit), read from tuning.js so it holds after any retune.
//
// Justin's Dec 4 design:
// - He can only be hurt inside a timed Sandevistan. His tell (eyes flare, two rings close in) starts his own time; if
//   Kit's Sandevistan isn't switched on within the window, Kit never sees him move and is cut (blink).
// - Matched: he walks at Kit at a normal pace. Kit's cut knocks him back, dazed for a moment (daze). Kit runs in and a
//   second cut lands a hit; he shoves Kit straight off and his time ends. 5 rounds like that.
// - One hit from done, the finale: a tighter window. When Kit matches it and swings on him, time freezes; Kit watches
//   him walk behind him with his trail, blade up. A long, forgiving PRESS SHIFT prompt; then a 5 s blade lock where
//   Kit mashes left click (scripted to swing hard / easy / winning / much harder; it can't be lost). Both are thrown
//   apart, he says his line, and the fight ends. Missing the prompt kills Kit; the retry starts at the finale.
// One cut from him kills Kit; a death before the finale restarts the whole fight (main.js). Takes WORLD dt except while
// his own time runs (main.js passes real dt then: roninRealTime); the frozen finale runs on real dt from main.js.
// Tile physics (world.js). No Math.random.
import { clamp, sign, ART } from '../engine/core.js';
import { drawText, textWidth, scale3x, shade } from '../engine/painter.js';
import { moveX, moveY, onGround } from './world.js';
import { drawHealthBar } from './boss.js';
import { T } from './tuning.js';
import { RONIN_PAL, RONIN_ANIMS, RONIN_EM, RONIN_EYE } from './ronin-sprites.js';

export const SLOWER = 1.0; // Justin, Dec 4 (later): "i want to make ??? as fast as me" (was 0.9, "10% slower"; Dec 4 evening he tried 0.9 again and took it back: "dont make the ronin 10% slower")
export const RONIN = {
  SLOWER,
  ROUNDS: 5, HITS: 6, // 5 rounds of hits; the bar has a 6th sliver left for the finale, which he walks away from
  W: 8, H: 28, INTRO: 0.6,
  UP_X: 90, UP_Y: 96, UP_TELL: 0.08, UP_CD: 0.3, // the chase up (upChase): jump at Kit on a catwalk above and cut on the way up
  STALL_T: 1.6, STALL_H: 60, SUPER_TELL: 0.32, SUPER_T: 0.5, SUPER_ARC: 18, // the anti-camping leap (stallCheck)
  // movement, derived from Kit's (tuning.js): every speed is Kit's x SLOWER (1.0 since Dec 4: "i want to make ??? as fast
  // as me"). Gravity is Kit's x SLOWER^2 so a jump always reaches Kit's height. Air dash and slide match Kit's roll.
  RUN: T.RUN * SLOWER, ACC: T.ACCEL * SLOWER, WALK: T.RUN * SLOWER * 0.4, // WALK: his walk at Kit in the slow (Dec 4 pm: a brisk walk, not a stroll)
  JUMP: T.JUMP * SLOWER,
  G: T.GRAVITY * SLOWER * SLOWER, MAX_FALL: T.MAX_FALL * SLOWER, FALL_G: T.FALL_G, APEX_V: T.APEX_V * SLOWER, APEX_G: T.APEX_G, // Kit's heavier fall (Dec 5)
  BRAKE: 3400, // his slides to a stop (after a cut, clash, block, intro): fight timing, kept at the old value when Kit's acceleration went instant (Dec 5); he speeds up at ACC like Kit
  WJ_VX: T.WALL_JUMP_AWAY_VX * SLOWER, WJ_VY: T.WALL_JUMP_VY * SLOWER,
  ROLL: T.ROLL_SPEED * SLOWER, ROLL_T: T.ROLL_TIME, SLIDE: T.ROLL_SPEED * SLOWER, AIR_DASH: T.ROLL_SPEED * SLOWER,
  SANDE_RUN: T.RUN * SLOWER,
  SPACE: [44, 70, 56, 84], // the gaps he likes to keep while he circles
  // attacks (cuts, not travel): the slash lunge and his Sandevistan strike
  LUNGE_TELL: 0.2, LUNGE: 330, LUNGE_T: 0.16, LUNGE_END: 0.14, BLADE_R: 13, CLASH: 0.2, CLASH_PUSH: 180, BLOCK: 0.18,
  SANDE_CLEAR: 0.6, // his Sandevistan waits until Kit has been out of his own this long
  SANDE_FIRST: 1.5, SANDE_K: 0.1, SANDE_WIND: 0.13, SANDE_STRIKE: 0.14, SANDE_LUNGE: 300,
  SANDE_MAX: 2.0, // he walks at Kit this long at most, then cuts from wherever he is
  RECOVER: 0.5, // a whiffed strike (Kit rolled through it) leaves him turning: a cut there dazes him
  // Kit's Sandevistan must go on within WINDOWS[round] of the tell starting (holding it from before doesn't count); the
  // tell's rings close over TELLS[round]. Dec 4 pm (Justin: 'the timing feels a little too easy... the last two should
  // both be that fast'): rounds 1-5 then the finale; was tell 0.5 / window 0.8, 0.72, 0.66, 0.6, 0.55, finale 0.36 / 0.42.
  // Dec 4 evening (Justin: "make it 500, 450, 400, 380, 370 ... i want things to be faster"): windows per bar, each tell
  // shrunk by the same ratio as its window (was tells 0.42, 0.4, 0.38, 0.37, 0.36, 0.36 / windows 0.5, 0.47, 0.45, 0.44, 0.42, 0.42).
  TELLS: [0.42, 0.383, 0.338, 0.32, 0.317, 0.317], WINDOWS: [0.5, 0.45, 0.4, 0.38, 0.37, 0.37],
  SANDE_GAPS: [2.8, 2.2, 3.4, 2.5, 3.1, 2.0, 3.6, 2.6], // seconds between his Sandevistans: varied, not a beat to count (was 4-6.5)
  BLINK_T: 0.12, LOST_T: 0.2, // Kit let go of his Sandevistan mid-round: a beat, then he is through Kit
  DAZE_PUSH: 240, DAZE_HOP: 90, DAZE_T: 0.9, // Kit's first cut: knocked back, dazed (real seconds; Justin, Dec 4 evening: keep 900 ms)
  SHOVE: 330, SHOVE_UP: 170, SHOVE_T: 0.2, // the second cut lands; he shoves Kit off at once
  SLIDE_T: 0.26, PARRY_EVERY: 3, PARRY_STAGGER: 0.15, COUNTER_TELL: 0.2,
  REFILL: 2.8, // Kit's meter refill time in this fight (7 elsewhere): his Sandevistans come every 2-3.6 s now
  AIR_DASH_T: 0.16, AIR_DASHES: 2, // air dashes: up to 2 in a row, chained into a cut
  // the finale (real seconds; the world is frozen and goes black and white except him). Dec 4 pm (Justin): the round's
  // daze, Kit runs in and swings, and on that swing: a flash, time stops, and an ~8 s show. He walks slowly in front
  // of Kit, holds, walks round behind him, twirls, and winds up a very slow swing. PRESS SHIFT for 1.5 s just before it
  // lands. Then a real mash (left click): about 7.5 clicks/s holds him, 5 loses. Failing either kills Kit; the retry
  // starts at the cinematic.
  FIN_SWING_R: 64, // Kit's swing within this of him (dazed, in the finale round) freezes time
  // the walk: [offset from Kit along Kit's facing (+ in front), seconds]; holds keep the offset
  FIN_PATH: [[40, 1.5], [40, 0.5], [-24, 1.9]], FIN_TWIRL: 0.8, FIN_RAISE: 1.5, FIN_BEHIND: 15,
  QTE_T: 1.5, QTE_EARLY: 0.25, // a Shift press this long before the prompt counts too
  LOCK_T: 0.4, MASH_T: 5.5, MASH_GAIN: 0.06, MASH_START: 0.5,
  // his pressure through the lock, in clicks per second Kit has to beat: hard, easier, winning, much harder, back and forth
  MASH_PRESSURE: [[0, 7.5], [1, 5], [2, 4], [2.8, 9.5], [3.8, 6], [4.5, 8.5]],
  RETRY_BEAT: 0.7, // a retry: Kit back at the entry, a beat, then the cinematic starts over
  PART_PUSH: 260, LINE_T: 2.8, LEAVE: 900,
  LINE: 'WE CAN CONTINUE THIS ANOTHER TIME..', // Justin's line
};
const K = RONIN;
const finale = (r) => r.hits >= K.ROUNDS;
const win = (r) => K.WINDOWS[Math.min(r.hits, K.WINDOWS.length - 1)];
const tellT = (r) => K.TELLS[Math.min(r.hits, K.TELLS.length - 1)];
const nextGap = (r) => K.SANDE_GAPS[(r.gapN = (r.gapN || 0) + 1) % K.SANDE_GAPS.length];
const SANDE = ['sandeWalk', 'sandeWind', 'sandeStrike', 'sandeRecover', 'blink']; // his own time: the world (and Kit, unless matched) crawls
const FIN = ['finWalk', 'finTwirl', 'finRaise', 'finQte', 'finLock', 'finMash']; // the frozen finale (main.js stops the world, black and white)
export const roninSandeOn = (r) => !!r && !r.gone && SANDE.includes(r.state);
export const roninRealTime = (r) => !!r && !r.gone && (['sandeTell', 'daze', 'shove'].includes(r.state) || SANDE.includes(r.state)); // his tell and the daze run in real time too
export const roninFrozen = (r) => !!r && !r.gone && FIN.includes(r.state);

function arenaOf(room) {
  if (room.arena) return room.arena;
  const fy = room.h - 32;
  return { floorY: fy, x0: 24, x1: room.w - 24, cx: room.w / 2, ledges: [], ledgeY: fy - 56, bossStart: { x: room.w - 120, y: fy, face: -1 } };
}

// Every death restarts the whole fight at full health, the finale included (Justin, Dec 4 evening: "it should reset his
// hp all the time"; the finale used to be a checkpoint that kept him one hit from done). prev is ignored.
export function createRonin(room, prev) { // eslint-disable-line no-unused-vars
  const ar = arenaOf(room), atFinale = false, retryCine = false; void prev;
  const r = {
    room, ar, x: ar.bossStart.x, y: ar.floorY, w: K.W, h: K.H, vx: 0, vy: 0, facing: -1, grounded: true, hits: atFinale ? K.ROUNDS : 0,
    state: 'intro', t: 0, anim: 0, actT: K.INTRO, n: 0, sandeT: atFinale ? 1.6 : K.SANDE_FIRST, ghosts: [], react: 0,
    aim: null, line: null, gone: false, flashT: 0, barFlash: 0, sparks: [], lastSlash: null, dropT: 0, wall: 0,
    checkpoint: atFinale, mash: 0.5, mashClicks: [], fin: null,
  };
  if (retryCine) { r.state = 'finRetry'; r.matched = true; } // failed the QTE or the mash: straight back into the cinematic
  return r;
}

const kitBox = (p) => ({ x0: p.x - 3, x1: p.x + 3, y0: p.y - (p.h || 14), y1: p.y });
const overlapCircle = (b, x, y, rr) => { const cx = clamp(x, b.x0, b.x1), cy = clamp(y, b.y0, b.y1); return (cx - x) ** 2 + (cy - y) ** 2 <= rr * rr; };
function set(r, s) { r.state = s; r.t = 0; }
function killKit(p, events) { if (!p.caught && !(p.invuln > 0) && !(p.roll > 0) && !events.some((e) => e.type === 'killPlayer')) events.push({ type: 'killPlayer', by: 'ronin' }); }
// Kit's blade is out and facing him: a parry if it meets his cut
const kitParries = (r, p) => !!p.slash && p.slash.t < 0.16 && !p.caught && sign(r.x - p.x) === sign(p.slash.dx || p.facing || 1);

// tile physics: gravity, walls (r.wall = side touched), floors and one-way catwalks (dropT drops through)
function physics(r, dt, gravity = true) {
  if (gravity) r.vy = Math.min(r.vy + K.G * (r.vy < 0 ? 1 : r.vy < K.APEX_V ? K.APEX_G : K.FALL_G) * dt, K.MAX_FALL);
  r.dropThrough = r.dropT > 0; if (r.dropT > 0) r.dropT -= dt;
  r.wall = 0;
  if (moveX(r.room, r, r.vx * dt)) { r.wall = sign(r.vx); r.vx = 0; }
  if (moveY(r.room, r, r.vy * dt)) r.vy = 0;
  r.grounded = r.vy >= 0 && onGround(r.room, r);
  if (r.grounded) r.airDashes = 0;
  if (r.grounded && r.vy > 0) r.vy = 0;
}
const approach = (v, to, a) => (v < to ? Math.min(to, v + a) : Math.max(to, v - a));

export function updateRonin(r, ctx, dt, events) {
  const p = ctx.player;
  r.t += dt; r.anim += dt;
  r.flashT = Math.max(0, r.flashT - dt); r.barFlash = Math.max(0, r.barFlash - dt);
  for (const s of r.sparks) s.t -= dt; r.sparks = r.sparks.filter((s) => s.t > 0);
  for (const g of r.ghosts) g.t -= dt; r.ghosts = r.ghosts.filter((g) => g.t > 0);
  if (r.gone) return;
  const dx = p.x - r.x, dy = (p.y - 7) - (r.y - 13), dist = Math.hypot(dx, dy), calm = p.caught || p.graceT > 0;
  // the duel window: Kit's Sandevistan must go on within win(r) of the tell starting (holding it from before does not count)
  const sl = ctx.slow, now = ctx.time ?? 0;
  r.kitClearT = sl && sl.on ? 0 : (r.kitClearT ?? 9) + dt; // how long Kit has been out of his own slow time
  if (r.tellAt != null && !r.matched && (r.state === 'sandeTell' || r.state === 'sandeWalk') && now - r.tellAt <= win(r) + 1e-6) {
    if (sl && sl.on && (sl.onAt ?? -9) >= r.tellAt) { r.matched = true; events.push({ type: 'roninMatched', x: p.x, y: p.y - 10 }); }
  }
  const face = () => { if (Math.abs(dx) > 2) r.facing = sign(dx); };
  const ghost = (k = 0.25) => r.ghosts.push({ x: r.x, y: r.y, f: r.facing, fr: frameOf(r), t: k, k });
  let grav = true;
  if (FIN.includes(r.state)) { updateFinale(r, p, ctx.fin || {}, dt, events); return; }
  // the finale round: he's dazed, Kit runs in and swings, and the swing freezes time (Justin: "the game should detect this")
  if (finale(r) && r.state === 'daze' && p.slash && p.slash !== r.lastHitBy && p.slash.t < 0.08 && !p.caught && dist < K.FIN_SWING_R) { finFreeze(r, p, events); return; }
  if (r.state === 'finRetry') { r.vx = 0; face(); if (r.t >= K.RETRY_BEAT && !p.caught) finFreeze(r, p, events); else physics(r, dt); return; }

  // he reads Kit's swing: anything not committed turns into a block (blade up, Kit thrown back) or a roll through him
  const kitSwing = p.slash && p.slash.t < 0.1 && !p.caught && r.lastSlash !== p.slash;
  if (kitSwing && (r.state === 'hunt' || r.state === 'intro') && dist < 52) {
    r.lastSlash = p.slash; r.react++;
    if (r.react % 3 === 1 && r.grounded) { face(); set(r, 'roll'); r.vx = r.facing * K.ROLL; events.push({ type: 'roninRoll', x: r.x, y: r.y }); }
    else { face(); block(r, p, events); }
  }

  switch (r.state) {
    case 'intro': { face(); r.vx = approach(r.vx, 0, K.BRAKE * dt); if (!calm && r.t >= K.INTRO) set(r, 'hunt'); break; }
    case 'hunt': r.now = now; hunt(r, p, dt, dx, dy, dist, calm, events); break;
    case 'superTell': case 'superJump': superLeap(r, dt, events); return;
    case 'lungeTell': { // a crouch and a glint: his blade is about to dash along the aim
      if (r.grounded) r.vx = approach(r.vx, 0, K.BRAKE * 2 * dt); else { r.vy *= 0.8; grav = false; }
      face();
      if (r.t >= (r.tell || K.LUNGE_TELL)) {
        const ax = r.upAim ? r.upAim.x - r.x : dx, ay = r.upAim ? r.upAim.y - (r.y - 13) : dy; r.upTop = r.upAim ? r.upAim.y : null; r.upAim = null; // a cut up onto Kit's catwalk aims just over its edge
        const l = Math.hypot(ax, ay) || 1; r.aim = { x: ax / l, y: ay / l };
        if (r.grounded && r.aim.y > -0.35) { r.aim.y = Math.min(r.aim.y, 0.15); const m = Math.hypot(r.aim.x, r.aim.y) || 1; r.aim.x /= m; r.aim.y /= m; }
        set(r, 'lunge'); r.vx = r.aim.x * K.LUNGE; r.vy = r.aim.y * K.LUNGE; r.facing = sign(r.aim.x) || r.facing;
        events.push({ type: 'roninSlash', x: r.x + r.facing * 12, y: r.y - 14 });
      }
      break;
    }
    case 'lunge': case 'sandeStrike': { // the slash lunge: straight along the aim, blade out in front
      grav = false; ghost(r.state === 'lunge' ? 0.16 : 0.3);
      const sp = r.state === 'lunge' ? K.LUNGE : K.SANDE_LUNGE;
      r.vx = r.aim.x * sp; r.vy = r.aim.y * sp;
      const bx = r.x + r.aim.x * 10, by = r.y - 13 + r.aim.y * 10;
      if (!p.caught && overlapCircle(kitBox(p), bx, by, K.BLADE_R)) {
        if (kitParries(r, p)) { parry(r, p, events); break; }
        killKit(p, events);
      }
      if (r.wall && r.state === 'lunge') { r.t = 99; }
      if (r.state === 'lunge' && r.upTop != null && r.y - 13 <= r.upTop) { r.t = 99; r.vy = 0; r.upTop = null; } // the cut up stops just over Kit's catwalk
      if (r.t >= (r.state === 'lunge' ? K.LUNGE_T : K.SANDE_STRIKE)) {
        if (r.state === 'sandeStrike') { set(r, 'sandeRecover'); r.vx = r.aim.x * 30; events.push({ type: 'roninOpen', x: r.x, y: r.y - 20 }); } // he overshoots: turning, open to a cut
        else { set(r, 'lungeEnd'); r.vx *= 0.35; r.vy = Math.min(r.vy, 0) * 0.3; r.upTop = null; }
      }
      break;
    }
    case 'airDash': {
      grav = false; ghost(0.22); r.vx = r.aim.x * K.AIR_DASH; r.vy = r.aim.y * K.AIR_DASH;
      if (r.t >= r.dashT || r.wall) {
        r.vx *= 0.3; r.vy = Math.min(0, r.vy) * 0.3; face();
        if (r.airDashes < K.AIR_DASHES && (r.n + r.airDashes) % 3 !== 0) { set(r, 'hunt'); r.actT = 0.04; } // chain another
        else { set(r, 'lungeTell'); r.tell = 0.1; } // then cut
      }
      break;
    }
    case 'blink': { // he's through Kit already; a beat of stillness, blade out
      r.vx = 0; r.vy = 0; grav = false;
      if (r.t >= 0.5) endSande(r, events, 0.2);
      break;
    }
    case 'slide': { // low and fast along the floor, under Kit's blade; pops up into a cut
      ghost(0.12); r.vx = r.facing * K.SLIDE * (1 - r.t / K.SLIDE_T * 0.4);
      if (r.t >= K.SLIDE_T || r.wall) { face(); set(r, 'lungeTell'); r.tell = 0.12; }
      break;
    }
    case 'counter': { // he parried Kit: a beat, then the counter-cut
      r.vx = approach(r.vx, 0, K.BRAKE * dt); face();
      if (r.t >= 0.02) { set(r, 'lungeTell'); r.tell = K.COUNTER_TELL; }
      break;
    }
    case 'lungeEnd': { r.vx = approach(r.vx, 0, K.BRAKE * dt); if (r.t >= K.LUNGE_END) { set(r, 'hunt'); r.actT = 0.12; } break; }
    case 'clash': case 'block': { r.vx = approach(r.vx, 0, K.BRAKE * 0.6 * dt); if (r.t >= (r.state === 'clash' ? K.CLASH : K.BLOCK)) { set(r, 'hunt'); r.actT = 0.1; } break; }
    case 'roll': { ghost(0.12); if (r.t >= K.ROLL_T) { const thru = r.rollThru; r.rollThru = false; face(); if (thru && dist < 120) { set(r, 'lungeTell'); r.tell = 0.14; } else { set(r, 'hunt'); r.actT = 0.05; } } break; }
    case 'vault': { // over Kit's head; once past him (or at the top), he turns and cuts down
      face(); if (r.wall && !r.grounded) { r.vx = -r.wall * K.WJ_VX; r.vy = -K.WJ_VY * 0.8; events.push({ type: 'roninKick', x: r.x, y: r.y - 16 }); }
      if ((r.vy > -40 && r.t > 0.12) || r.t > 0.5) { set(r, 'lungeTell'); r.tell = 0.1; }
      if (r.grounded && r.t > 0.1) { set(r, 'hunt'); r.actT = 0.05; }
      break;
    }
    case 'kick': { // jumping at a wall to kick off it at Kit
      if (r.wall && !r.grounded) {
        r.facing = -r.wall; r.vx = r.facing * K.WJ_VX; r.vy = -K.WJ_VY * 0.8; events.push({ type: 'roninKick', x: r.x, y: r.y - 16 });
        set(r, 'lungeTell'); r.tell = 0.12; break;
      }
      if (r.grounded && r.t > 0.12 || r.t > 0.9) { set(r, 'hunt'); r.actT = 0.05; }
      break;
    }
    case 'sandeTell': { // the tiny tell (0.25 s): eyes flare aqua, a ring snaps in. Then the world slows for everyone but him.
      r.vx = approach(r.vx, 0, K.BRAKE * 2 * dt); face();
      if (r.t >= tellT(r)) { set(r, 'sandeWalk'); r.lostT = 0; events.push({ type: 'roninSlow', x: r.x, y: r.y - 20 }); }
      break;
    }
    case 'sandeWalk': { // his own time. Matched: he walks at Kit at a normal pace (Justin), climbing if Kit is up high
      if (!r.matched) { // Kit hasn't answered: he stands ready until the window closes, then he is through Kit
        if (r.tellAt == null || now - r.tellAt > win(r)) { blink(r, p, events); break; }
        r.vx = approach(r.vx, 0, K.BRAKE * dt); face(); break;
      }
      if (!(sl && sl.on)) { r.lostT = (r.lostT || 0) + dt; if (r.lostT > K.LOST_T) { blink(r, p, events); break; } } else r.lostT = 0; // Kit let go: he crawls again
      if (Math.floor(r.t / 0.06) !== Math.floor((r.t - dt) / 0.06)) ghost(0.6);
      face();
      const up = dy < -20 && Math.abs(dx) < 110;
      r.vx = approach(r.vx, r.facing * (up || !r.grounded ? K.RUN : K.WALK), K.ACC * dt);
      if (r.grounded && up) { r.vy = -K.JUMP; r.grounded = false; events.push({ type: 'roninJump', x: r.x, y: r.y }); }
      if (!r.grounded && r.wall && dy < -10) { r.vx = -r.wall * K.WJ_VX; r.vy = -K.WJ_VY; }
      if (r.grounded && dy > 20 && r.room.tiles) r.dropT = 0.2;
      if ((dist < 30 && r.grounded) || r.t > K.SANDE_MAX) { set(r, 'sandeWind'); face(); }
      break;
    }
    case 'sandeWind': { // a short wind-up, blade glinting: Kit's cue to parry or roll
      if (r.grounded) r.vx = approach(r.vx, 0, K.BRAKE * 3 * dt); else { grav = false; r.vy *= 0.7; }
      face(); ghost(0.4);
      if (r.t >= K.SANDE_WIND) {
        const l = Math.hypot(dx, dy) || 1; r.aim = { x: dx / l, y: dy / l };
        set(r, 'sandeStrike'); events.push({ type: 'roninSlash', x: r.x + r.facing * 12, y: r.y - 14, sande: true });
      }
      break;
    }
    case 'sandeRecover': { // a whiffed strike: he turns back. A cut here dazes him; then his time runs out
      r.vx = approach(r.vx, 0, K.BRAKE * 0.5 * dt);
      if (r.t >= K.RECOVER) endSande(r, events, 0.15);
      break;
    }
    case 'daze': { // knocked back, reeling: Kit runs in for the cut that counts
      r.vx = approach(r.vx, 0, K.BRAKE * 0.12 * dt);
      if (r.t >= K.DAZE_T) endSande(r, events, 0.2);
      break;
    }
    case 'shove': { r.vx = approach(r.vx, 0, K.BRAKE * 0.4 * dt); if (r.t >= K.SHOVE_T) endSande(r, events, 0.25); break; }
    case 'parting': { // the 5th cut: both bounce apart; he lands, straightens, and speaks
      r.vx = approach(r.vx, 0, K.BRAKE * 0.3 * dt);
      if (r.t > 0.5 && r.grounded && !r.line) { r.line = { s: K.LINE, t: 0 }; events.push({ type: 'roninLine', x: r.x, y: r.y - 34 }); }
      if (r.line) { r.line.t += dt; face(); }
      if (r.line && r.line.t >= K.LINE_T) { set(r, 'leave'); events.push({ type: 'roninSlow', x: r.x, y: r.y - 20, leave: true }); }
      break;
    }
    case 'leave': { // a blink of his own time, a line of afterimages, and he is gone up the manhole
      const tx = r.ar.cx, ty = -20, ddx = tx - r.x, ddy = ty - r.y, l = Math.hypot(ddx, ddy) || 1, step = K.LEAVE * dt;
      ghost(0.5); if (r.line) r.line.t += dt;
      if (l <= step) { r.gone = true; r.line = null; events.push({ type: 'roninGone' }); return; }
      r.x += ddx / l * step; r.y += ddy / l * step; r.facing = sign(ddx) || r.facing;
      return;
    }
    default: break;
  }
  physics(r, dt, grav);
}

// The next perch on the way up to Kit: Kit's own if one jump reaches it (<= 46 px up), else a step between.
// One-way catwalks: jump from under them. Solid shelves: jump from just off their open side.
function perchAt(ar, x, y) { return (ar.perches || []).find((q) => x >= q.x0 - 2 && x <= q.x1 + 2 && Math.abs(y - q.y) < 3); }
function climbGoal(r, p) {
  const ar = r.ar; if (!ar.perches || !r.grounded || p.y > r.y - 22) return null;
  const kp = perchAt(ar, p.x, p.y); if (!kp) return null;
  const reach = (q) => q.y < r.y - 8 && q.y >= r.y - 46;
  let t = reach(kp) ? kp : null;
  if (!t) { // a step up whose span is nearest to Kit's
    let best = 1e9;
    for (const q of ar.perches) if (reach(q)) { const d = Math.max(0, q.x0 - kp.x1, kp.x0 - q.x1) + Math.max(0, q.x0 - r.x, r.x - q.x1) * 0.3; if (d < best) { best = d; t = q; } }
  }
  if (!t) return null;
  const cx = clamp(t === kp ? p.x : (t.x0 + t.x1) / 2, t.x0 + 6, t.x1 - 6);
  const cur = perchAt(ar, r.x, r.y);
  if (cur && cur.y < ar.floorY - 2 && (t.x1 < cur.x0 || t.x0 > cur.x1)) { // a gap: run off the near edge and jump across
    const ex = t.x0 > cur.x1 ? cur.x1 - 5 : cur.x0 + 5;
    return { x: ex, tol: 7, y: t.y, cx, gap: true };
  }
  if (!t.solid) return { x: clamp(r.x, t.x0 + 8, t.x1 - 8), tol: 10, y: t.y, cx };
  const side = t.x0 - 8 <= ar.x0 ? t.x1 + 12 : t.x1 + 8 >= ar.x1 ? t.x0 - 12 : (r.x < (t.x0 + t.x1) / 2 ? t.x0 - 12 : t.x1 + 12);
  return { x: side, tol: 8, y: t.y, cx };
}

// No camping up high (Justin, Dec 4: "if the user is on that top platform for longer, the ronin just does a strong jump
// all the way up there and continues to run around"). Kit standing on a perch STALL_H above the floor that the Ronin
// isn't on, for STALL_T: a crouch with afterimages (superTell), then one scripted leap (superJump) that lands on Kit's
// perch beside him, then back to hunting. tools/e2e-ronin.mjs camps the top and the corner shelves.
function stallCheck(r, p, dt, calm) {
  const ar = r.ar, kp = p.grounded && !p.caught ? perchAt(ar, p.x, p.y) : null;
  const high = kp && kp.y <= ar.floorY - K.STALL_H && Math.abs(r.y - p.y) > 4;
  r.stallT = high && !calm ? (r.stallT || 0) + dt : 0;
  if (r.stallT < K.STALL_T || !r.grounded) return false;
  const side = r.x < p.x ? -1 : 1, tx = clamp(p.x + side * 16, kp.x0 + 5, kp.x1 - 5);
  r.super = { x0: r.x, y0: r.y, x1: tx, y1: kp.y, yA: Math.min(r.y, kp.y) - K.SUPER_ARC };
  r.facing = sign(p.x - r.x) || r.facing; r.vx = 0; r.vy = 0; r.stallT = 0;
  set(r, 'superTell');
  return true;
}
function superLeap(r, dt, events) {
  const S = r.super, ghost = (k) => r.ghosts.push({ x: r.x, y: r.y, f: r.facing, fr: frameOf(r), t: k, k });
  if (r.state === 'superTell') {
    r.vx = 0; if (r.t % 0.06 < dt) ghost(0.18);
    if (r.t >= K.SUPER_TELL) { set(r, 'superJump'); r.grounded = false; events.push({ type: 'roninJump', x: r.x, y: r.y }); events.push({ type: 'shake', k: 3 }); }
    return;
  }
  const k = Math.min(1, r.t / K.SUPER_T), cy = 2 * S.yA - (S.y0 + S.y1) / 2, u = 1 - k;
  const px = r.x; r.x = S.x0 + (S.x1 - S.x0) * k; r.y = u * u * S.y0 + 2 * u * k * cy + k * k * S.y1;
  r.vx = (r.x - px) / Math.max(dt, 1e-4); r.vy = 0; r.grounded = false; ghost(0.22);
  if (k >= 1) { r.x = S.x1; r.y = S.y1; r.vx = 0; r.grounded = true; r.super = null; set(r, 'hunt'); r.actT = 0.12; events.push({ type: 'shake', k: 3 }); }
}

// Normal time: he never stops. He keeps a shifting gap, climbs to Kit, vaults him, kicks off walls, and every few
// beats commits to a slash lunge. Every 4 to 6.5 s (SANDE_GAPS) he goes into his own time.
function hunt(r, p, dt, dx, dy, dist, calm, events) {
  if (stallCheck(r, p, dt, calm)) return;
  if (upChase(r, p, dt, dx, calm, events)) return;
  const ad = Math.abs(dx), want = K.SPACE[r.n % K.SPACE.length];
  if (Math.abs(dx) > 2) r.facing = sign(dx);
  // run to his gap: toward Kit if too far, away if too close (he circles instead of standing in front)
  const tv = ad > want + 6 ? r.facing * K.RUN : ad < want - 10 ? -r.facing * K.RUN * 0.75 : r.facing * K.RUN * 0.25;
  const climbing = r.climbT > 0 && !r.grounded;
  if (!climbing) r.vx = approach(r.vx, tv, K.ACC * dt);
  // climbing: route up to Kit's perch one step at a time; kick off a wall on the way; drop through a catwalk to get down
  const goal = climbGoal(r, p);
  if (goal) {
    r.vx = clamp((goal.x - r.x) * 8, -K.RUN, K.RUN);
    if (r.grounded && Math.abs(goal.x - r.x) < goal.tol) { r.vy = -K.JUMP; r.grounded = false; r.climbT = 0.5; r.climb = goal; events.push({ type: 'roninJump', x: r.x, y: r.y }); }
  }
  if (r.climbT > 0) { // in the air on a climb: once his feet clear the perch, swing onto it
    r.climbT -= dt; const c = r.climb;
    if (c && (r.y < c.y - 2 || c.gap)) r.vx = approach(r.vx, clamp((c.cx - r.x) * 8, -K.RUN, K.RUN), K.ACC * 2 * dt);
    if (r.grounded) r.climbT = 0;
  }
  if (!r.grounded && r.wall && r.vy > -60 && !(r.climbT > 0)) { r.vx = -r.wall * K.WJ_VX; r.vy = -K.WJ_VY; r.facing = -r.wall; events.push({ type: 'roninKick', x: r.x, y: r.y - 16 }); }
  if (r.grounded && dy > 22 && ad < 90) r.dropT = 0.2;
  if (calm) return;
  r.sandeT -= dt; r.actT -= dt;
  if (r.actT > 0) return;
  r.n++;
  const pick = r.n % 6;
  // never while Kit is in his Sandevistan, nor in the beat after it (Justin, Dec 5: having to drop slow time and hit it
  // again in 0.x s when he flashes blue made it impossible). Gate: tools/e2e-ronin.mjs.
  if (r.sandeT <= 0 && r.grounded && dist < 230 && r.kitClearT >= K.SANDE_CLEAR) { set(r, 'sandeTell'); r.tellAt = r.now; r.matched = false; events.push({ type: 'roninSlowTell', x: r.x, y: r.y - 22, final: finale(r) }); return; }
  if (r.climbT > 0 && !r.grounded) { r.actT = 0.05; return; } // mid-climb: get up there first
  if (!r.grounded && dist < 220 && (r.airDashes || 0) < K.AIR_DASHES) { airDash(r, p, events, pick); return; } // in the air: dash
  if (dist < 150 && dy > -30 && dy < 70) {
    // a mix, so it never reads as spam: plain lunges, a hop into an air cut, a vault over Kit cutting back down,
    // a roll through Kit to come at him from the other side, a hop back to reset the gap
    const jump = (vx) => { r.vy = -K.JUMP; r.vx = vx; r.grounded = false; events.push({ type: 'roninJump', x: r.x, y: r.y }); };
    if (r.grounded && pick === 1) { jump(r.facing * K.RUN * 0.8); set(r, 'lungeTell'); r.tell = 0.22; return; } // hop, cut from the air
    if (r.grounded && pick === 3) { jump(r.facing * K.RUN * 0.5); r.vy = -K.JUMP * 1.05; r.actT = 0.12; return; } // leap high: the air dashes follow
    if (r.grounded && pick === 2 && ad < 110) { jump(r.facing * clamp(ad * 2.4, K.RUN, K.ROLL)); set(r, 'vault'); return; } // over Kit, cut back down
    if (r.grounded && pick === 0 && r.n % 4 === 0 && ad < 100) { set(r, 'slide'); r.vx = r.facing * K.SLIDE; events.push({ type: 'roninRoll', x: r.x, y: r.y }); return; } // slide under Kit
    if (r.grounded && pick === 4 && ad < 90) { set(r, 'roll'); r.vx = r.facing * K.ROLL; r.rollThru = true; events.push({ type: 'roninRoll', x: r.x, y: r.y }); return; } // through Kit
    if (r.grounded && pick === 5 && ad < 60) { jump(-r.facing * K.RUN); r.vy = -K.JUMP * 0.7; r.actT = 0.15; return; } // hop back, then dash back in
    set(r, 'lungeTell'); r.tell = K.LUNGE_TELL; return;
  }
  const wallSide = r.x - r.ar.x0 < 60 ? -1 : r.ar.x1 - r.x < 60 ? 1 : 0;
  if (wallSide && r.grounded && pick % 2 === 0) { set(r, 'kick'); r.vx = wallSide * K.RUN; r.vy = -K.JUMP * 0.9; r.grounded = false; events.push({ type: 'roninJump', x: r.x, y: r.y }); return; }
  r.actT = [0.22, 0.3, 0.18, 0.34, 0.26, 0.2][pick];
}

// The chase up (Justin, Dec 5: "make him chase down the player more. so if the player is in the middle platform, don't
// just run at the bottom. immediately jump up and slash"). Kit standing on a catwalk up to UP_Y above him: he runs in
// under Kit (within UP_X), jumps at him and, near the top of the jump, cuts up along a short tell (UP_TELL), aimed so
// he ends just over the catwalk's edge (one-way catwalks let him through from below). Solid wall shelves keep the climb
// from their open side (climbGoal); the anti-camping leap (stallCheck) stays the last resort. Gate: tools/e2e-ronin.mjs.
function upChase(r, p, dt, dx, calm, events) {
  r.upCD = Math.max(0, (r.upCD || 0) - dt);
  if (r.upCut) {
    if (r.grounded) { r.upCut = false; return false; }
    const tx = p.x, ty = p.y - 22, cy = r.y - 13; // his centre's goal: his feet end ~9 px over Kit's catwalk
    r.vx = approach(r.vx, clamp((tx - r.x) * 6, -K.RUN, K.RUN), K.ACC * dt);
    if (Math.abs(dx) > 2) r.facing = sign(dx);
    if (r.vy > -70 || Math.hypot(tx - r.x, ty - cy) < K.LUNGE * K.LUNGE_T) { r.upCut = false; r.upAim = { x: tx, y: ty }; set(r, 'lungeTell'); r.tell = K.UP_TELL; }
    return true;
  }
  if (calm || !r.grounded || r.upCD > 0 || !p.grounded || p.caught) return false;
  const kp = perchAt(r.ar, p.x, p.y), up = r.y - p.y;
  if (!kp || kp.solid || up < 22 || up > K.UP_Y) return false;
  if (Math.abs(dx) > K.UP_X) { r.vx = approach(r.vx, sign(dx) * K.RUN, K.ACC * dt); r.facing = sign(dx); return true; } // in under him first
  r.vy = -K.JUMP; r.vx = clamp(dx * 3, -K.RUN, K.RUN); r.grounded = false; r.upCut = true; r.upCD = K.UP_CD; r.climbT = 0;
  r.facing = sign(dx) || r.facing; events.push({ type: 'roninJump', x: r.x, y: r.y });
  return true;
}

// An air dash: a straight blink through the air (no gravity, afterimages) to a spot near Kit: behind him, above him,
// or past him. Up to AIR_DASHES in a row, then the cut. The dash itself doesn't hurt; the cut after it does.
function airDash(r, p, events, pick) {
  const n = r.airDashes || 0, side = (pick + n) % 2 ? 1 : -1;
  const tx = p.x + side * (n === 0 ? 34 : 22), ty = p.y - (n === 0 ? 40 : 20) + ((pick + n) % 3 === 0 ? 18 : 0);
  let ax = tx - r.x, ay = (ty) - r.y; const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l;
  r.airDashes = n + 1; set(r, 'airDash'); r.aim = { x: ax, y: ay }; r.vx = ax * K.AIR_DASH; r.vy = ay * K.AIR_DASH; r.facing = sign(ax) || r.facing;
  r.dashT = Math.min(K.AIR_DASH_T, l / K.AIR_DASH);
  events.push({ type: 'roninDash', x: r.x, y: r.y - 14 });
}

// Kit missed the window: from his side he never moves. He is simply through Kit, blade out, and Kit is cut.
function blink(r, p, events) {
  const s = sign(p.x - r.x) || r.facing, x0 = r.x, y0 = r.y, x1 = clamp(p.x + s * 20, r.ar.x0 + 6, r.ar.x1 - 6), y1 = p.y;
  for (let i = 1; i <= 6; i++) { const k = i / 7; r.ghosts.push({ x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, f: s, fr: { a: 'dash', i: 3 }, t: 0.45, k: 0.45 }); }
  r.x = x1; r.y = y1; r.vx = 0; r.vy = 0; r.facing = -s; set(r, 'blink');
  events.push({ type: 'roninSlash', x: p.x, y: p.y - 12, sande: true });
  if (!p.caught && !(p.invuln > 1)) events.push({ type: 'killPlayer', by: 'ronin' }); // a roll doesn't save Kit from what he can't see
}

function block(r, p, events) { // he takes Kit's cut on his blade and shoves him off
  const s = sign(p.x - r.x) || r.facing;
  set(r, 'block'); r.vx = -s * 60; r.facing = s;
  p.vx = s * K.CLASH_PUSH; if (!p.grounded) p.vy = Math.min(p.vy, -80);
  if (p.slash) p.slash.t = p.slash.dur;
  spark(r, p, events, 'roninBlock');
}
function parry(r, p, events) { // Kit's blade meets his cut: both thrown apart. In his own time this dazes him.
  const s = sign(p.x - r.x) || r.facing, sande = r.state === 'sandeStrike';
  p.vx = s * K.CLASH_PUSH; if (!p.grounded) p.vy = Math.min(p.vy, -90);
  if (p.slash) p.slash.t = p.slash.dur;
  if (sande && r.matched) { daze(r, p, events, true); spark(r, p, events, 'roninClash'); return; }
  set(r, 'clash'); r.vx = -s * 150; r.vy = Math.min(r.vy, 0) * 0.5;
  spark(r, p, events, 'roninClash');
}
function daze(r, p, events, parried) { // Kit's first cut in the matched slow: knocked back and reeling
  const s = sign(p.x - r.x) || r.facing;
  set(r, 'daze'); r.facing = s; r.vx = -s * K.DAZE_PUSH; r.vy = -K.DAZE_HOP; r.grounded = false; r.flashT = 0.1;
  events.push({ type: 'roninDaze', x: r.x, y: r.y - 20, parried: !!parried });
  events.push({ type: 'shake', k: 4 });
}
function endSande(r, events, act) { // his own time is over: back to hunting in normal time
  set(r, 'hunt'); r.actT = act; r.sandeT = nextGap(r); r.tellAt = null; r.matched = false;
  events.push({ type: 'roninSlowEnd' });
}
function spark(r, p, events, type) {
  const x = (r.x + p.x) / 2, y = Math.min(r.y, p.y) - 12;
  r.sparks.push({ x, y, t: 0.2 });
  events.push({ type, x, y }); events.push({ type: 'spark', x, y }); events.push({ type: 'shake', k: 3 });
}

// ---------------------------------------------------------------------------------------------------------------
// The finale (Justin, Dec 4). main.js freezes the world while r.state is in FIN and passes real dt and
// fin = { shift, click } (pressed this step). Kit stays frozen mid-swing until the lock.

function finFreeze(r, p, events) {
  const kf = p.facing || sign(r.x - p.x) || 1; // Kit's facing: + is in front of him
  const fit = (x) => clamp(x, r.ar.x0 + 6, r.ar.x1 - 6);
  // the walk: from where he is, to in front of Kit, a hold, then round behind him (mirrored if a wall is in the way)
  const clipped = (x) => Math.abs(fit(x) - x) > 0.5, side = clipped(p.x - kf * 24) || clipped(p.x + kf * 40) ? -1 : 1;
  const pts = [{ x: r.x, y: r.y }];
  for (const [off, t] of K.FIN_PATH) pts.push({ x: fit(p.x + kf * off * side), y: p.y, t });
  r.fin = { pts, kitFace: kf, seg: 0, segT: 0 };
  r.cineFailed = false; p.ghosts && (p.ghosts.length = 0); p.slowmo = false; // the world (and Kit) go black and white; only he keeps his colour
  set(r, 'finWalk'); r.vx = 0; r.vy = 0; r.mash = K.MASH_START; r.mashClicks = []; r.ghostT = 0; r.grounded = true;
  events.push({ type: 'roninFreeze', x: p.x, y: p.y - 12 });
}

// his pressure through the blade lock (clicks/s Kit must beat), stepped
export function mashPressure(t) {
  let v = K.MASH_PRESSURE[0][1];
  for (const [t0, p] of K.MASH_PRESSURE) if (t >= t0) v = p;
  return v;
}
const ease = (k) => k * k * (3 - 2 * k);

function updateFinale(r, p, fin, dt, events) {
  const F = r.fin, trail = (life = 2.4) => { if ((r.ghostT -= dt) <= 0) { r.ghostT = 0.08; r.ghosts.push({ x: r.x, y: r.y, f: r.facing, fr: frameOf(r), t: life, k: life }); } };
  if (fin.shift) r.shiftAt = r.cineT ?? 0;
  r.cineT = (r.cineT ?? 0) + dt;
  switch (r.state) {
    case 'finWalk': { // time has stopped; he walks slowly round Kit, his trail hanging in the air
      const a = F.pts[F.seg], b = F.pts[F.seg + 1];
      F.segT += dt; const k = clamp(F.segT / b.t, 0, 1), e = ease(k), px = r.x;
      r.x = a.x + (b.x - a.x) * e; r.y = a.y + (b.y - a.y) * e;
      r.vx = (r.x - px) / Math.max(dt, 1e-4);
      if (Math.abs(b.x - a.x) > 1) { r.facing = sign(b.x - a.x); trail(); } else { r.facing = sign(p.x - r.x) || r.facing; r.vx = 0; } // a hold: he looks Kit in the face
      if (k >= 1) {
        F.seg++; F.segT = 0;
        if (F.seg >= F.pts.length - 1) { set(r, 'finTwirl'); r.vx = 0; events.push({ type: 'roninTwirl', x: r.x, y: r.y - 16 }); }
      }
      break;
    }
    case 'finTwirl': { // a twirl behind Kit, trail fanning out, before he loads the swing
      const n = Math.floor(r.t / 0.1); r.facing = (n % 2 ? -1 : 1) * (sign(p.x - r.x) || 1);
      if (Math.floor((r.t - dt) / 0.1) !== n) r.ghosts.push({ x: r.x + (n % 2 ? 2 : -2), y: r.y, f: r.facing, fr: { a: 'roll', i: n % 8 }, t: 1.6, k: 1.6 });
      if (r.t >= K.FIN_TWIRL) {
        r.facing = sign(p.x - r.x) || -F.kitFace;
        const bx = clamp(p.x - r.facing * K.FIN_BEHIND, r.ar.x0 + 6, r.ar.x1 - 6); F.raiseFrom = r.x; F.raiseTo = bx;
        set(r, 'finRaise'); events.push({ type: 'roninRaise', x: r.x, y: r.y - 20 });
      }
      break;
    }
    case 'finRaise': { // a very slow wind-up, stepping in; the blade glint grows
      r.x = F.raiseFrom + (F.raiseTo - F.raiseFrom) * ease(clamp(r.t / K.FIN_RAISE, 0, 1));
      if (r.t >= K.FIN_RAISE) { set(r, 'finQte'); events.push({ type: 'roninQte' }); if (r.shiftAt != null && r.cineT - r.shiftAt <= K.QTE_EARLY) { lock(r, p, events); break; } }
      break;
    }
    case 'finQte': { // the swing comes down, slowly. PRESS SHIFT
      if (fin.shift) { lock(r, p, events); break; }
      if (r.t >= K.QTE_T) { failCine(r, p, events); }
      break;
    }
    case 'finLock': { // blades meet: the first beat
      if (r.t >= K.LOCK_T) { set(r, 'finMash'); r.mashClicks = []; r.mashN = 0; events.push({ type: 'roninMash' }); }
      break;
    }
    case 'finMash': { // the blade lock: he presses down, Kit mashes left click. Real: fall to 0 and his blade goes through
      if (fin.click) { r.mash = Math.min(1, r.mash + K.MASH_GAIN); r.mashN++; r.mashClicks.push(r.t); events.push({ type: 'roninMashClick', x: (r.x + p.x) / 2, y: p.y - 14 }); }
      r.mashClicks = r.mashClicks.filter((c) => r.t - c < 0.6);
      r.mashRate = r.mashClicks.length / Math.min(0.6, Math.max(r.t, 0.25));
      r.pressure = mashPressure(r.t);
      r.mash -= r.pressure * K.MASH_GAIN * dt;
      const s = sign(r.x - p.x) || 1; r.x = F.lockX + s * Math.round((r.mash - 0.5) * 6); // he leans in as he wins
      if ((r.sparkT = (r.sparkT || 0) - dt) <= 0) { r.sparkT = 0.08 + 0.12 * clamp(r.mash, 0, 1); spark(r, p, events, 'roninGrind'); }
      if (r.mash <= 0) { r.mash = 0; failCine(r, p, events); break; }
      if (r.t >= K.MASH_T) { // Kit's last push: both thrown apart, and time comes back
        set(r, 'parting'); r.vx = s * K.PART_PUSH; r.vy = -120; r.grounded = false;
        p.vx = -s * K.PART_PUSH; p.vy = -160; p.slash = null; p.facing = s;
        r.fin = null; r.barFlash = 0.5;
        events.push({ type: 'roninParting', x: (r.x + p.x) / 2, y: r.y - 18, final: true });
      }
      break;
    }
    default: break;
  }
}
function failCine(r, p, events) { // too slow on Shift, or the mash gave: his blade goes through. The retry starts at the cinematic
  r.cineFailed = true; r.fin = null; if (p.slash && p.slash.pose) p.slash = null;
  blink(r, p, events);
}
function lock(r, p, events) { // Kit turns into his cut: blade on blade
  const s = sign(r.x - p.x) || -r.fin.kitFace; // Kit -> him
  p.facing = s; p.slash = { t: 0.5, dur: 99, dx: s * 0.8, dy: -0.6, hit: new Set(), flip: false, pose: true }; // held blade, no arc
  r.facing = -s; r.fin.lockX = clamp(p.x + s * 19, r.ar.x0 + 6, r.ar.x1 - 6); r.x = r.fin.lockX; // a blade's length apart, so both read
  set(r, 'finLock'); r.mash = K.MASH_START; r.mashClicks = [];
  events.push({ type: 'roninLock', x: (r.x + p.x) / 2, y: p.y - 14 });
  spark(r, p, events, 'roninClash');
}

// Kit's slash. Call once per frame while it is active. -> 'hit' | 'daze' | 'freeze' | 'clash' | 'block' | 'miss' | null
export function slashRonin(r, hitFn, p, events, slowOn) {
  if (!r || r.gone || ['parting', 'leave', 'shove'].includes(r.state) || FIN.includes(r.state)) return null;
  const slash = p.slash; if (!slash || r.lastHitBy === slash) return null;
  let touched = false;
  for (const k of [0.15, 0.5, 0.85]) if (hitFn(r.x, r.y - K.H * k, K.W / 2 + 2)) { touched = true; break; }
  if (!touched) return null;
  r.lastHitBy = slash;
  const s = sign(p.x - r.x) || -r.facing;
  if (finale(r) && r.state === 'daze') { finFreeze(r, p, events); return 'freeze'; }
  if (r.state === 'finRetry') return 'miss';
  if (r.state === 'daze') { // the cut that counts: a hit, then he shoves Kit straight off and his time ends
    r.hits++; r.flashT = 0.12; r.barFlash = 0.5;
    set(r, 'shove'); r.facing = s; r.vx = -s * 50;
    p.vx = s * K.SHOVE; p.vy = Math.min(p.vy, -K.SHOVE_UP); if (p.dashT > 0) p.dashT = 0; if (p.slash) p.slash.t = p.slash.dur;
    events.push({ type: 'roninHit', hits: r.hits, x: r.x, y: r.y - 18, slow: !!slowOn });
    events.push({ type: 'roninShove', x: r.x, y: r.y - 18, final: finale(r) });
    events.push({ type: 'shake', k: 5 });
    return 'hit';
  }
  if (r.matched && ['sandeTell', 'sandeWalk', 'sandeRecover'].includes(r.state)) { daze(r, p, events, false); if (p.slash) p.slash.t = p.slash.dur; return 'daze'; }
  if (['roll', 'slide', 'blink', 'sandeWalk', 'sandeTell', 'sandeRecover'].includes(r.state)) return 'miss'; // not there to be cut (or Kit is crawling)
  if (r.state === 'lunge' || r.state === 'sandeStrike' || r.state === 'sandeWind') { if (r.state === 'sandeWind') { r.aim = { x: sign(p.x - r.x) || r.facing, y: 0 }; set(r, 'sandeStrike'); } parry(r, p, events); return 'clash'; }
  if ((r.state === 'hunt' || r.state === 'intro') && r.grounded && r.lastSlash !== slash) { // a swing he reads in time: every third one he rolls through Kit instead
    r.lastSlash = slash; r.react++;
    if (r.react % 3 === 1) { r.facing = s; set(r, 'roll'); r.vx = s * K.ROLL; r.rollThru = true; events.push({ type: 'roninRoll', x: r.x, y: r.y }); return 'miss'; }
  }
  if ((r.state === 'hunt' || r.state === 'block') && r.grounded && r.react % K.PARRY_EVERY === 0) { // a real parry: Kit staggers, he counters
    r.facing = s; set(r, 'counter'); r.vx = -s * 40;
    p.vx = s * 220; if (p.slash) p.slash.t = p.slash.dur;
    spark(r, p, events, 'roninBlock'); events.push({ type: 'roninParryKit', stagger: K.PARRY_STAGGER });
    return 'block';
  }
  r.facing = s; block(r, p, events);
  return 'block';
}

// ---------------------------------------------------------------------------------------------------------------
// Art: Justin's Ronin frames (tools/ronin-from-png.py), flipped by facing; afterimages in aqua; the tell ring; sparks.

const ANIM = { intro: 'idle', hunt: 'dash', superTell: 'roll', superJump: 'jump', vault: 'jump', airDash: 'dash', blink: 'slash', slide: 'roll', counter: 'slash', lungeTell: 'slash', lunge: 'slash', lungeEnd: 'slash', clash: 'slash', block: 'slash', roll: 'roll', kick: 'jump', sandeTell: 'slash', sandeWalk: 'dash', sandeWind: 'slash', sandeStrike: 'slash', sandeRecover: 'slash', daze: 'idle', shove: 'slash', parting: 'idle', leave: 'dash', finWalk: 'dash', finTwirl: 'roll', finRetry: 'idle', finRaise: 'slash', finQte: 'slash', finLock: 'slash', finMash: 'slash' };
function frameOf(r) {
  let a = ANIM[r.state] || 'idle';
  if ((r.state === 'hunt' || r.state === 'sandeWalk' || r.state === 'daze') && !r.grounded) a = 'jump';
  if (r.state === 'hunt' && r.grounded && Math.abs(r.vx) < 30) a = 'idle';
  const F = RONIN_ANIMS[a], n = F.length, t = r.t;
  let i;
  if (a === 'jump') i = r.grounded ? n - 1 : clamp(2 + Math.floor(((r.vy || 0) + 300) / 120), 1, n - 2);
  else if (r.state === 'lungeTell' || r.state === 'sandeWind') i = Math.min(1, Math.floor(t / 0.08));
  else if (r.state === 'sandeTell') i = 1; // the draw stance: low, hand on the hilt, held through the whole tell
  else if (r.state === 'lunge' || r.state === 'sandeStrike') i = 2 + Math.min(2, Math.floor(t / 0.05));
  else if (['lungeEnd', 'clash', 'block', 'sandeRecover'].includes(r.state)) i = 5 + Math.min(2, Math.floor(t / 0.1));
  else if (r.state === 'finRaise') i = Math.min(1, Math.floor(r.t / (K.FIN_RAISE * 0.6))); // the slow wind-up
  else if (r.state === 'finQte') i = 1 + Math.min(2, Math.floor(r.t / (K.QTE_T * 0.55))); // the swing coming down, slowly
  else if (r.state === 'finTwirl') i = Math.floor(r.t / 0.1) % n;
  else if (a === 'dash' && r.state === 'finWalk') i = 5 + Math.floor(r.anim * 6) % 3; // a slow walk
  else if (r.state === 'finLock' || r.state === 'finMash' || r.state === 'shove') i = 3; // blade out, pressing
  else if (r.state === 'roll') i = Math.min(n - 1, Math.floor(t / (K.ROLL_T / n)));
  else if (a === 'dash') i = Math.abs(r.vx) > K.RUN * 0.9 ? 3 + Math.floor(r.anim * 14) % 2 : 5 + Math.floor(r.anim * 12) % 3;
  else i = Math.floor(r.anim * 8) % n;
  return { a, i };
}
function blitFrame(D, fr, sx, sy, f, tint, alpha = 255, em = 0) {
  const F = RONIN_ANIMS[fr.a][fr.i], ax = Math.floor(F.ax);
  if (ART === 3 && D.hp && (D.s || 1) === 3 && alpha >= 255) { blitFrameArt(D, F, ax, sx, sy, f, tint, em); return; }
  for (let y = 0; y < F.h; y++) {
    const row = F.rows[y], Y = sy + (y - F.ay);
    for (let x = 0; x < F.w; x++) {
      const ch = row.charCodeAt(x); if (ch === 46) continue; // '.'
      const ci = ch >= 97 ? ch - 97 : ch - 39, c = tint || RONIN_PAL[ci];
      const X = f > 0 ? sx + (x - ax) : sx - (x - ax) - 1;
      D.px(X, Y, c, alpha); if (em) D.aux(X, Y, 0, em); else if (!tint && RONIN_EM.includes(ci)) D.aux(X, Y, 0, 230);
    }
  }
}

// Art res: Justin's frames are kept as drawn, Scale3x'd (smooth diagonals, no new colours), a catch light on top
// edges, a darker underside and a 2 art px ink line round the figure so he holds against the arena.
function blitFrameArt(D, F, ax, sx, sy, f, tint, em) {
  const col = (x, y) => { if (x < 0 || y < 0 || x >= F.w || y >= F.h) return null; const ch = F.rows[y].charCodeAt(x); if (ch === 46) return null; return RONIN_PAL[ch >= 97 ? ch - 97 : ch - 39]; };
  const pix = new Map(), o9 = new Array(9), S = 3;
  for (let y = 0; y < F.h; y++) for (let x = 0; x < F.w; x++) {
    if (!col(x, y)) continue;
    scale3x(col, x, y, o9);
    for (let q = 0; q < 9; q++) if (o9[q]) pix.set((y * S + ((q / 3) | 0) + 2) * 1024 + x * S + (q % 3) + 2, o9[q]);
  }
  const has = (X, Y) => pix.has(Y * 1024 + X);
  const out = new Map();
  for (const [k, c] of pix) {
    const X = k % 1024, Y = (k / 1024) | 0;
    out.set(k, tint || (!has(X, Y - 1) ? shade(c, 1.3) : !has(X, Y + 1) ? shade(c, 0.72) : c));
  }
  for (let ring = 0; ring < 2; ring++) {
    const add = [];
    for (const k of out.keys()) { const X = k % 1024, Y = (k / 1024) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nk = (Y + dy) * 1024 + X + dx; if (X + dx >= 0 && Y + dy >= 0 && !out.has(nk)) add.push(nk); } }
    for (const nk of add) out.set(nk, tint ? shade(tint, 0.5) : [8, 7, 12]);
  }
  const X0 = sx * S, Y0 = (sy - F.ay) * S - 2, A = ax * S + 2;
  for (const [k, c] of out) {
    const X = k % 1024, Y = (k / 1024) | 0, DX = f > 0 ? X0 + (X - A) : X0 - (X - A) - 1;
    D.hp(DX, Y0 + Y, c, 255); if (em) D.haux(DX, Y0 + Y, 0, em);
  }
}

export function drawRonin(r, D, cam, t) {
  if (!r || r.gone) return;
  for (const g of r.ghosts) { // afterimages: aqua, fading
    const k = g.t / g.k;
    blitFrame(D, g.fr, Math.round(g.x - cam.x), Math.round(g.y - cam.y), g.f, [70, 230, 255], Math.round(110 * k), Math.round(80 * k));
  }
  const daze = r.state === 'daze', sway = daze ? Math.round(Math.sin(r.t * 18) * 1.2) : 0;
  const sx = Math.round(r.x - cam.x) + sway, sy = Math.round(r.y - cam.y), f = r.facing;
  const white = r.flashT > 0.04;
  blitFrame(D, frameOf(r), sx, sy, f, white ? [255, 245, 240] : null, 255, white ? 200 : 0);
  // the eye under the fringe, aqua; it flares on the slow tell
  const tell = r.state === 'sandeTell', ex = sx + f * RONIN_EYE[0], ey = sy + RONIN_EYE[1];
  if (tell || roninSandeOn(r) || FIN.includes(r.state)) {
    for (const [ox, oy] of [[0, 0], [f, 0], [0, -1], [0, 1], [-f, 0]]) { D.px(ex + ox, ey + oy, [170, 255, 255]); D.aux(ex + ox, ey + oy, 0, 255); }
    if (tell) { // Dec 4: two big rings closing on him over the whole tell (0.5 s), so it reads mid-fight
      for (const [r0, lag] of [[64, 0], [40, 0.12]]) {
        const k = clamp((r.t - lag) / (tellT(r) - lag), 0, 1), rr = r0 * (1 - k) + 4, n = Math.ceil(rr * 6);
        for (let i = 0; i < n; i += 2) { const a = i / n * 6.283, x = Math.round(sx + Math.cos(a) * rr), y = Math.round(sy - 14 + Math.sin(a) * rr); D.px(x, y, [90, 240, 255], 230); D.aux(x, y, 0, 240); }
      }
    }
  }
  if (daze) { // dazed: three sparks circling his hat
    for (let k = 0; k < 3; k++) { const a = r.t * 7 + k * 2.09, x = Math.round(sx + Math.cos(a) * 7), y = Math.round(sy - 31 + Math.sin(a) * 2); D.px(x, y, [255, 245, 190]); D.aux(x, y, 0, 220); }
  }
  // the glint on the blade during the wind-up (normal cut tell, and raised behind Kit in the finale)
  if (r.state === 'lungeTell' || r.state === 'sandeWind' || r.state === 'finRaise' || r.state === 'finQte') { const gx = sx + f * 10, gy = sy - 16; for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { D.px(gx + ox, gy + oy, ox || oy ? [180, 240, 255] : [255, 255, 255]); D.aux(gx + ox, gy + oy, 0, 255); } }
  // the cut: a bright arc in front of him
  if (r.state === 'lunge' || r.state === 'sandeStrike') {
    const k = r.t / (r.state === 'lunge' ? K.LUNGE_T : K.SANDE_STRIKE);
    for (let i = 0; i <= 18; i++) {
      const a = -1.2 + i / 18 * 2.2, rad = 22 + 3 * Math.sin(i * 0.5);
      if (i / 18 > k + 0.35) continue;
      const x = Math.round(sx + f * Math.cos(a) * rad), y = Math.round(sy - 16 + Math.sin(a) * rad * 0.8);
      D.px(x, y, [235, 255, 255]); D.aux(x, y, 0, 255); D.px(x - f, y, [90, 220, 255], 200); D.aux(x - f, y, 0, 200);
    }
  }
  for (const s of r.sparks) for (let k = 0; k < 8; k++) {
    const a = k * 0.785 + s.t * 4, rr = (0.2 - s.t) * 70, x = Math.round(s.x - cam.x + Math.cos(a) * rr), y = Math.round(s.y - cam.y + Math.sin(a) * rr);
    D.px(x, y, [255, 240, 170]); D.aux(x, y, 0, 255);
  }
}

export function roninLights(r) {
  if (!r || r.gone) return [];
  const fz = FIN.includes(r.state); // the frozen finale: no haze (in black and white it read as a white blob over both)
  const out = [{ x: r.x, y: r.y - 21, radius: fz ? 22 : 34, r: 0.35, g: 0.7, b: 0.95, haze: fz ? 0 : 0.3, shadow: false, flash: true }];
  if (r.state === 'sandeTell' || roninSandeOn(r)) out.push({ x: r.x, y: r.y - 22, radius: 80, r: 0.4, g: 2.4, b: 2.8, haze: 1.0, shadow: false, flash: true });
  if (r.state === 'lungeTell' || r.state === 'sandeWind') out.push({ x: r.x + r.facing * 10, y: r.y - 16, radius: 26, r: 1.6, g: 2.2, b: 2.6, haze: 0.6, shadow: false, flash: true });
  if (r.state === 'finRaise' || r.state === 'finQte') out.push({ x: r.x + r.facing * 6, y: r.y - 26, radius: 14, r: 1.6, g: 2.2, b: 2.6, haze: 0.15, shadow: false, flash: true }); // the raised blade's glint
  if (r.state === 'lunge' || r.state === 'sandeStrike') out.push({ x: r.x + r.facing * 16, y: r.y - 16, radius: 60, r: 1.4, g: 2.4, b: 2.8, haze: 0.9, shadow: false, flash: true });
  if (r.state === 'finLock' || r.state === 'finMash') { const s = r.sparks[r.sparks.length - 1]; if (s) out.push({ x: s.x, y: s.y, radius: 34, r: 1.1, g: 1.0, b: 0.75, haze: 0.5, shadow: false, flash: true }); }
  return out;
}

// HUD: '???' and one plain bar; his line in a small box over his head (screen space).
export function drawRoninBar(r, hud) {
  if (!r || r.gone || r.state === 'leave' && !r.line) return;
  // Justin, Dec 4: one plain bar (no segments) and no name: he is '???'
  drawHealthBar(hud, r, '???', 1 - r.hits / K.HITS, [70, 210, 240], [190, 250, 255], r.barFlash > 0 ? [230, 255, 255] : [190, 235, 245]);
}
export function drawRoninLine(r, hud, cam) {
  if (!r || !r.line) return;
  const s = r.line.s, n = Math.min(s.length, Math.floor(r.line.t * 26)), shown = s.slice(0, n);
  if (!shown) return;
  const w = textWidth(s) + 10, x = clamp(Math.round(r.x - cam.x - w / 2), 4, 476 - w), y = Math.round(r.y - cam.y) - 60;
  hud.rect(x, y, w, 13, [8, 7, 12], 220); hud.rect(x, y + 12, w, 1, [70, 210, 240], 200);
  drawText(hud, shown, x + 5, y + 3, [220, 250, 255]);
}
