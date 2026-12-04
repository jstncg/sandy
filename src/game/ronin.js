// The Ronin: the last fight, in the sewers under the tower (Justin, Dec 3). Art: Justin's sprites
// (refs/ronin-sprites/, converted into ronin-sprites.js by tools/ronin-from-png.py). He is Kit's mirror and faster than him: he
// never stands still, runs Kit down, jumps to the catwalks, kicks off walls, rolls through Kit's swings, blocks
// everything else, and attacks with the slash lunge (a cut that dashes along its aim), which Kit no longer has.
// He cannot be hurt in normal time. His Sandevistan (a short tell: eyes flare, a ring snaps in) slows the whole world
// but him. If Kit's Sandevistan is not on by then, Kit crawls too and his strike kills him. If it is on, both move in
// real time: Kit parries the strike (slash into it) or rolls through it, and that opens him for one cut. A cut while
// Kit's slow is on throws Kit back and snaps the slow off (forced reset). 5 cuts: they part, he says his line and is
// gone up the manhole. One cut from him kills Kit; a death restarts the fight (main.js). Takes WORLD dt except while
// his own Sandevistan runs (main.js passes real dt then: roninSandeOn). Tile physics (world.js). No Math.random.
import { clamp, sign } from '../engine/core.js';
import { drawText, textWidth } from '../engine/painter.js';
import { moveX, moveY, onGround } from './world.js';
import { drawHealthBar } from './boss.js';
import { T } from './tuning.js';
import { RONIN_PAL, RONIN_ANIMS, RONIN_EM, RONIN_EYE } from './ronin-sprites.js';

// Kit's dash is his roll (ROLL_SPEED); the Ronin's lunge, slide, air dash and roll are all 10% under it.
export const SLOWER = 0.9;
export const RONIN = {
  // Justin, Dec 4: Kit is the fastest thing in the game and the Ronin is always 10% slower than him in every movement
  // speed, so every number here is derived from Kit's (tuning.js): retune Kit and he follows. e2e-ronin asserts it.
  // Jump heights match Kit's (same gravity, same take-off speed): at 90% he topped out 8 px short and couldn't follow
  // Kit onto the high catwalk or the wall shelves. Speed is horizontal; height is reach.
  HITS: 5, W: 8, H: 28, G: T.GRAVITY, MAX_FALL: 420, RUN: SLOWER * T.RUN, ACC: SLOWER * T.ACCEL, JUMP: T.JUMP,
  WJ_VX: SLOWER * T.WALL_JUMP_AWAY_VX, WJ_VY: T.WALL_JUMP_VY, INTRO: 1.1,
  SPACE: [44, 70, 56, 84], // the gaps he likes to keep while he circles
  LUNGE_TELL: 0.2, LUNGE: SLOWER * T.ROLL_SPEED, LUNGE_T: 0.16, LUNGE_END: 0.14, BLADE_R: 13, CLASH: 0.2, CLASH_PUSH: 180,
  ROLL: SLOWER * T.ROLL_SPEED, ROLL_T: 0.3, BLOCK: 0.18,
  SANDE_FIRST: 3.2, SANDE_TELL: 0.5, SANDE_K: 0.1, SANDE_RUN: SLOWER * T.RUN, SANDE_WIND: 0.13, SANDE_STRIKE: 0.14,
  SANDE_LUNGE: SLOWER * T.ROLL_SPEED, OPEN: 0.5, OPEN_MISS: 0.75, // a parry leaves him close (0.5 s); a dodge leaves Kit further away (0.75 s to turn and run back)
  SANDE_MAX: 1.2, HURT: 0.4,
  MATCH_EARLY: 0, MATCH_WINDOWS: [0.8, 0.7, 0.62, 0.56, 0.5], // Kit's Sandevistan must go on within this of the tell starting. Dec 4 (Justin: 'more forgiving, i cant even react'): was 0.45 to 0.30; now never under 0.5 s, the whole 0.5 s tell plus a beat
  SANDE_GAPS: [5.2, 4.1, 6.3, 4.6, 5.7, 4.0, 6.5, 4.9], // seconds between his Sandevistans: a fixed pattern, not a beat to count
  BLINK_T: 0.12, // missed the window: Kit never sees him move; he is simply through Kit
  SLIDE: SLOWER * T.ROLL_SPEED, SLIDE_T: 0.26, PARRY_EVERY: 3, PARRY_STAGGER: 0.15, COUNTER_TELL: 0.2,
  REFILL: 5.5, // Kit's meter refill time in this fight (7 elsewhere): a duel costs about a third of the bar; other uses leave him short
  AIR_DASH: SLOWER * T.ROLL_SPEED, AIR_DASH_T: 0.14, AIR_DASHES: 2, // air dashes: up to 2 in a row, chained into a cut
  PART_PUSH: 260, LINE_T: 2.8, LEAVE: 900,
  LINE: 'WE CAN CONTINUE THIS ANOTHER TIME..', // Justin's line
};
const K = RONIN;
const win = (r) => K.MATCH_WINDOWS[Math.min(r.hits, K.MATCH_WINDOWS.length - 1)];
const nextGap = (r) => K.SANDE_GAPS[(r.gapN = (r.gapN || 0) + 1) % K.SANDE_GAPS.length];
const SANDE = ['sandeRun', 'sandeWind', 'sandeStrike', 'open', 'blink'];
export const roninSandeOn = (r) => !!r && !r.gone && SANDE.includes(r.state);
export const roninRealTime = (r) => !!r && !r.gone && (r.state === 'sandeTell' || SANDE.includes(r.state)); // his tell runs in his own time too

function arenaOf(room) {
  if (room.arena) return room.arena;
  const fy = room.h - 32;
  return { floorY: fy, x0: 24, x1: room.w - 24, cx: room.w / 2, ledges: [], ledgeY: fy - 56, bossStart: { x: room.w - 120, y: fy, face: -1 } };
}

export function createRonin(room) {
  const ar = arenaOf(room);
  return {
    room, ar, x: ar.bossStart.x, y: ar.floorY, w: K.W, h: K.H, vx: 0, vy: 0, facing: -1, grounded: true, hits: 0,
    state: 'intro', t: 0, anim: 0, actT: K.INTRO, n: 0, sandeT: K.SANDE_FIRST, opened: false, ghosts: [], react: 0,
    aim: null, line: null, gone: false, flashT: 0, barFlash: 0, sparks: [], lastSlash: null, dropT: 0, wall: 0,
  };
}

const kitBox = (p) => ({ x0: p.x - 3, x1: p.x + 3, y0: p.y - (p.h || 14), y1: p.y });
const overlapCircle = (b, x, y, rr) => { const cx = clamp(x, b.x0, b.x1), cy = clamp(y, b.y0, b.y1); return (cx - x) ** 2 + (cy - y) ** 2 <= rr * rr; };
function set(r, s) { r.state = s; r.t = 0; }
function killKit(p, events) { if (!p.caught && !(p.invuln > 0) && !(p.roll > 0) && !events.some((e) => e.type === 'killPlayer')) events.push({ type: 'killPlayer', by: 'ronin' }); }
const vulnerable = (r) => r.state === 'open' && !r.opened; // one cut per opening, ever (Justin, Dec 3)
// Kit's blade is out and facing him: a parry if it meets his cut
const kitParries = (r, p) => !!p.slash && p.slash.t < 0.16 && !p.caught && sign(r.x - p.x) === sign(p.slash.dx || p.facing || 1);

// tile physics: gravity, walls (r.wall = side touched), floors and one-way catwalks (dropT drops through)
function physics(r, dt, gravity = true) {
  if (gravity) r.vy = Math.min(r.vy + K.G * dt, K.MAX_FALL);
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
  if (r.tellAt != null && !r.matched && (r.state === 'sandeTell' || r.state === 'sandeRun') && now - r.tellAt <= win(r) + 1e-6) {
    if (sl && sl.on && (sl.onAt ?? -9) >= r.tellAt - K.MATCH_EARLY) { r.matched = true; events.push({ type: 'roninMatched', x: p.x, y: p.y - 10 }); }
  }
  const face = () => { if (Math.abs(dx) > 2) r.facing = sign(dx); };
  const ghost = (k = 0.25) => r.ghosts.push({ x: r.x, y: r.y, f: r.facing, fr: frameOf(r), t: k, k });
  let grav = true;

  // he reads Kit's swing: anything not committed turns into a block (blade up, Kit thrown back) or a roll through him
  const kitSwing = p.slash && p.slash.t < 0.1 && !p.caught && r.lastSlash !== p.slash;
  if (kitSwing && (r.state === 'hunt' || r.state === 'intro') && dist < 52) {
    r.lastSlash = p.slash; r.react++;
    if (r.react % 3 === 1 && r.grounded) { face(); set(r, 'roll'); r.vx = r.facing * K.ROLL; events.push({ type: 'roninRoll', x: r.x, y: r.y }); }
    else { face(); block(r, p, events); }
  }

  switch (r.state) {
    case 'intro': { face(); r.vx = approach(r.vx, 0, K.ACC * dt); if (!calm && r.t >= K.INTRO) set(r, 'hunt'); break; }
    case 'hunt': r.now = now; hunt(r, p, dt, dx, dy, dist, calm, events); break;
    case 'lungeTell': { // a crouch and a glint: his blade is about to dash along the aim
      if (r.grounded) r.vx = approach(r.vx, 0, K.ACC * 2 * dt); else { r.vy *= 0.8; grav = false; }
      face();
      if (r.t >= (r.tell || K.LUNGE_TELL)) {
        const l = Math.hypot(dx, dy) || 1; r.aim = { x: dx / l, y: dy / l };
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
      if (r.t >= (r.state === 'lunge' ? K.LUNGE_T : K.SANDE_STRIKE)) {
        if (r.state === 'sandeStrike') { set(r, 'open'); r.opened = false; r.openT = K.OPEN_MISS; r.vx = r.aim.x * 30; events.push({ type: 'roninOpen', x: r.x, y: r.y - 20 }); } // he overshoots: the opening
        else { set(r, 'lungeEnd'); r.vx *= 0.35; r.vy = Math.min(r.vy, 0) * 0.3; }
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
      if (r.t >= 0.5) { set(r, 'hunt'); r.actT = 0.2; r.sandeT = nextGap(r); r.tellAt = null; events.push({ type: 'roninSlowEnd' }); }
      break;
    }
    case 'slide': { // low and fast along the floor, under Kit's blade; pops up into a cut
      ghost(0.12); r.vx = r.facing * K.SLIDE * (1 - r.t / K.SLIDE_T * 0.4);
      if (r.t >= K.SLIDE_T || r.wall) { face(); set(r, 'lungeTell'); r.tell = 0.12; }
      break;
    }
    case 'counter': { // he parried Kit: a beat, then the counter-cut
      r.vx = approach(r.vx, 0, K.ACC * dt); face();
      if (r.t >= 0.02) { set(r, 'lungeTell'); r.tell = K.COUNTER_TELL; }
      break;
    }
    case 'lungeEnd': { r.vx = approach(r.vx, 0, K.ACC * dt); if (r.t >= K.LUNGE_END) { set(r, 'hunt'); r.actT = 0.12; } break; }
    case 'clash': case 'block': { r.vx = approach(r.vx, 0, K.ACC * 0.6 * dt); if (r.t >= (r.state === 'clash' ? K.CLASH : K.BLOCK)) { set(r, 'hunt'); r.actT = 0.1; } break; }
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
      r.vx = approach(r.vx, 0, K.ACC * 2 * dt); face();
      if (r.t >= K.SANDE_TELL) { set(r, 'sandeRun'); events.push({ type: 'roninSlow', x: r.x, y: r.y - 20 }); }
      break;
    }
    case 'sandeRun': { // real time: he closes in, jumping if Kit is up high
      if (!r.matched && r.tellAt != null && now - r.tellAt > win(r)) { blink(r, p, events); break; } // Kit missed it
      ghost(0.4); face();
      r.vx = approach(r.vx, r.facing * K.SANDE_RUN, K.ACC * 2 * dt);
      if (r.grounded && dy < -20 && Math.abs(dx) < 110) { r.vy = -K.JUMP; r.grounded = false; }
      if (!r.grounded && r.wall && dy < -10) { r.vx = -r.wall * K.WJ_VX; r.vy = -K.WJ_VY; }
      if (r.grounded && dy > 20 && r.room.tiles) r.dropT = 0.2;
      if (!r.grounded && dist > 60 && dist < 200 && !r.sandeDashed) { r.sandeDashed = true; const l = dist || 1; r.vx = dx / l * K.AIR_DASH; r.vy = dy / l * K.AIR_DASH * 0.7; events.push({ type: 'roninDash', x: r.x, y: r.y - 14 }); } // blink across the air
      if (dist < 40 || r.t > K.SANDE_MAX) { set(r, 'sandeWind'); face(); r.sandeDashed = false; }
      break;
    }
    case 'sandeWind': { // a short wind-up, blade glinting: Kit's cue to parry or roll
      if (r.grounded) r.vx = approach(r.vx, 0, K.ACC * 3 * dt); else { grav = false; r.vy *= 0.7; }
      face(); ghost(0.4);
      if (r.t >= K.SANDE_WIND) {
        const l = Math.hypot(dx, dy) || 1; r.aim = { x: dx / l, y: dy / l };
        set(r, 'sandeStrike'); events.push({ type: 'roninSlash', x: r.x + r.facing * 12, y: r.y - 14, sande: true });
      }
      break;
    }
    case 'open': { // the opening: he overshot or was parried; one cut lands, then his time runs out
      r.vx = approach(r.vx, 0, K.ACC * 0.5 * dt);
      if (r.t >= (r.openT || K.OPEN)) { set(r, 'hunt'); r.actT = 0.15; r.sandeT = nextGap(r); r.tellAt = null; events.push({ type: 'roninSlowEnd' }); }
      break;
    }
    case 'hurt': { r.vx = approach(r.vx, 0, K.ACC * 0.4 * dt); if (r.t >= K.HURT) { set(r, 'hunt'); r.actT = 0.1; r.sandeT = nextGap(r); } break; }
    case 'parting': { // the 5th cut: both bounce apart; he lands, straightens, and speaks
      r.vx = approach(r.vx, 0, K.ACC * 0.3 * dt);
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

// Normal time: he never stops. He keeps a shifting gap, climbs to Kit, vaults him, kicks off walls, and every few
// beats commits to a slash lunge. Every 4 to 6.5 s (SANDE_GAPS) he goes into his own time.
function hunt(r, p, dt, dx, dy, dist, calm, events) {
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
  if (r.sandeT <= 0 && r.grounded && dist < 230) { set(r, 'sandeTell'); r.tellAt = r.now; r.matched = false; events.push({ type: 'roninSlowTell', x: r.x, y: r.y - 22 }); return; }
  if (r.climbT > 0 && !r.grounded) { r.actT = 0.05; return; } // mid-climb: get up there first
  if (!r.grounded && dist < 220 && (r.airDashes || 0) < K.AIR_DASHES) { airDash(r, p, events, pick); return; } // in the air: dash
  if (dist < 150 && dy > -30 && dy < 70) {
    // a mix, so it never reads as spam: plain lunges, a hop into an air cut, a vault over Kit cutting back down,
    // a roll through Kit to come at him from the other side, a hop back to reset the gap
    const jump = (vx) => { r.vy = -K.JUMP; r.vx = vx; r.grounded = false; events.push({ type: 'roninJump', x: r.x, y: r.y }); };
    if (r.grounded && pick === 1) { jump(r.facing * K.RUN * 0.8); set(r, 'lungeTell'); r.tell = 0.22; return; } // hop, cut from the air
    if (r.grounded && pick === 3) { jump(r.facing * K.RUN * 0.5); r.vy = -K.JUMP * 1.05; r.actT = 0.12; return; } // leap high: the air dashes follow
    if (r.grounded && pick === 2 && ad < 110) { jump(r.facing * Math.max(K.RUN * 1.3, ad * 2.4)); set(r, 'vault'); return; } // over Kit, cut back down
    if (r.grounded && pick === 0 && r.n % 4 === 0 && ad < 100) { set(r, 'slide'); r.vx = r.facing * K.SLIDE; events.push({ type: 'roninRoll', x: r.x, y: r.y }); return; } // slide under Kit
    if (r.grounded && pick === 4 && ad < 90) { set(r, 'roll'); r.vx = r.facing * K.ROLL; r.rollThru = true; events.push({ type: 'roninRoll', x: r.x, y: r.y }); return; } // through Kit
    if (r.grounded && pick === 5 && ad < 60) { jump(-r.facing * K.RUN); r.vy = -K.JUMP * 0.7; r.actT = 0.15; return; } // hop back, then dash back in
    set(r, 'lungeTell'); r.tell = K.LUNGE_TELL; return;
  }
  const wallSide = r.x - r.ar.x0 < 60 ? -1 : r.ar.x1 - r.x < 60 ? 1 : 0;
  if (wallSide && r.grounded && pick % 2 === 0) { set(r, 'kick'); r.vx = wallSide * K.RUN; r.vy = -K.JUMP * 0.9; r.grounded = false; events.push({ type: 'roninJump', x: r.x, y: r.y }); return; }
  r.actT = [0.22, 0.3, 0.18, 0.34, 0.26, 0.2][pick];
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
function parry(r, p, events) { // Kit's blade meets his cut: both thrown apart. In his own time this is the opening.
  const s = sign(p.x - r.x) || r.facing, sande = r.state === 'sandeStrike';
  p.vx = s * K.CLASH_PUSH; if (!p.grounded) p.vy = Math.min(p.vy, -90);
  if (p.slash) p.slash.t = p.slash.dur;
  if (sande) { set(r, 'open'); r.opened = false; r.openT = K.OPEN; r.vx = -s * 130; r.vy = Math.min(r.vy, 0); events.push({ type: 'roninOpen', x: r.x, y: r.y - 20, parried: true }); }
  else { set(r, 'clash'); r.vx = -s * 150; r.vy = Math.min(r.vy, 0) * 0.5; }
  spark(r, p, events, 'roninClash');
}
function spark(r, p, events, type) {
  const x = (r.x + p.x) / 2, y = Math.min(r.y, p.y) - 12;
  r.sparks.push({ x, y, t: 0.2 });
  events.push({ type, x, y }); events.push({ type: 'spark', x, y }); events.push({ type: 'shake', k: 3 });
}

// Kit's slash. Call once per frame while it is active. -> 'hit' | 'clash' | 'block' | 'miss' | null
export function slashRonin(r, hitFn, p, events, slowOn) {
  if (!r || r.gone || ['parting', 'leave'].includes(r.state)) return null;
  const slash = p.slash; if (!slash || r.lastHitBy === slash) return null;
  let touched = false;
  for (const k of [0.15, 0.5, 0.85]) if (hitFn(r.x, r.y - K.H * k, K.W / 2 + 2)) { touched = true; break; }
  if (!touched) return null;
  r.lastHitBy = slash;
  if (['roll', 'hurt', 'sandeRun', 'slide', 'blink'].includes(r.state)) return 'miss'; // not there to be cut
  if (r.state === 'lunge' || r.state === 'sandeStrike' || r.state === 'sandeWind') { if (r.state === 'sandeWind') { r.aim = { x: sign(p.x - r.x) || r.facing, y: 0 }; set(r, 'sandeStrike'); } parry(r, p, events); return 'clash'; }
  const s = sign(p.x - r.x) || -r.facing;
  if (vulnerable(r)) {
    r.opened = true; r.hits++; r.flashT = 0.12; r.barFlash = 0.5;
    // they always bounce apart; in Kit's slow time he is thrown much harder and the slow snaps off (Justin, Dec 3)
    p.vx = s * (slowOn ? 320 : 170); p.vy = Math.min(p.vy, slowOn ? -170 : -90); if (p.dashT > 0) p.dashT = 0;
    r.vx = -s * 120;
    events.push({ type: 'roninHit', hits: r.hits, x: r.x, y: r.y - 18, slow: !!slowOn });
    events.push({ type: 'shake', k: 5 });
    if (r.hits >= K.HITS) { set(r, 'parting'); r.vx = -s * K.PART_PUSH; p.vx = s * K.PART_PUSH; p.vy = -160; events.push({ type: 'roninParting', x: r.x, y: r.y - 18 }); }
    else set(r, 'hurt');
    events.push({ type: 'roninSlowEnd' });
    return 'hit';
  }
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

const ANIM = { intro: 'idle', hunt: 'dash', vault: 'jump', airDash: 'dash', blink: 'slash', slide: 'roll', counter: 'slash', lungeTell: 'slash', lunge: 'slash', lungeEnd: 'slash', clash: 'slash', block: 'slash', roll: 'roll', kick: 'jump', sandeTell: 'slash', sandeRun: 'dash', sandeWind: 'slash', sandeStrike: 'slash', open: 'slash', hurt: 'roll', parting: 'idle', leave: 'dash' };
function frameOf(r) {
  let a = ANIM[r.state] || 'idle';
  if ((r.state === 'hunt' || r.state === 'sandeRun') && !r.grounded) a = 'jump';
  if (r.state === 'hunt' && r.grounded && Math.abs(r.vx) < 30) a = 'idle';
  const F = RONIN_ANIMS[a], n = F.length, t = r.t;
  let i;
  if (a === 'jump') i = r.grounded ? n - 1 : clamp(2 + Math.floor(((r.vy || 0) + 300) / 120), 1, n - 2);
  else if (r.state === 'lungeTell' || r.state === 'sandeWind') i = Math.min(1, Math.floor(t / 0.08));
  else if (r.state === 'sandeTell') i = 1; // the draw stance: low, hand on the hilt, held through the whole tell
  else if (r.state === 'lunge' || r.state === 'sandeStrike') i = 2 + Math.min(2, Math.floor(t / 0.05));
  else if (['lungeEnd', 'clash', 'block', 'open'].includes(r.state)) i = 5 + Math.min(2, Math.floor(t / 0.1));
  else if (r.state === 'roll' || r.state === 'hurt') i = Math.min(n - 1, Math.floor(t / (K.ROLL_T / n)));
  else if (a === 'dash') i = Math.abs(r.vx) > K.RUN * 0.9 ? 3 + Math.floor(r.anim * 14) % 2 : 5 + Math.floor(r.anim * 12) % 3;
  else i = Math.floor(r.anim * 8) % n;
  return { a, i };
}
function blitFrame(D, fr, sx, sy, f, tint, alpha = 255, em = 0) {
  const F = RONIN_ANIMS[fr.a][fr.i], ax = Math.floor(F.ax);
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

export function drawRonin(r, D, cam, t) {
  if (!r || r.gone) return;
  for (const g of r.ghosts) { // afterimages: aqua, fading
    const k = g.t / g.k;
    blitFrame(D, g.fr, Math.round(g.x - cam.x), Math.round(g.y - cam.y), g.f, [70, 230, 255], Math.round(110 * k), Math.round(80 * k));
  }
  const sx = Math.round(r.x - cam.x), sy = Math.round(r.y - cam.y), f = r.facing;
  const white = r.flashT > 0.04;
  blitFrame(D, frameOf(r), sx, sy, f, white ? [255, 245, 240] : null, 255, white ? 200 : 0);
  // the eye under the fringe, aqua; it flares on the slow tell
  const tell = r.state === 'sandeTell', ex = sx + f * RONIN_EYE[0], ey = sy + RONIN_EYE[1];
  if (tell || roninSandeOn(r)) {
    for (const [ox, oy] of [[0, 0], [f, 0], [0, -1], [0, 1], [-f, 0]]) { D.px(ex + ox, ey + oy, [170, 255, 255]); D.aux(ex + ox, ey + oy, 0, 255); }
    if (tell) { // Dec 4: two big rings closing on him over the whole tell (0.5 s), so it reads mid-fight
      for (const [r0, lag] of [[64, 0], [40, 0.12]]) {
        const k = clamp((r.t - lag) / (K.SANDE_TELL - lag), 0, 1), rr = r0 * (1 - k) + 4, n = Math.ceil(rr * 6);
        for (let i = 0; i < n; i += 2) { const a = i / n * 6.283, x = Math.round(sx + Math.cos(a) * rr), y = Math.round(sy - 14 + Math.sin(a) * rr); D.px(x, y, [90, 240, 255], 230); D.aux(x, y, 0, 240); }
      }
    }
  }
  // the glint on the blade during the wind-up (normal cut tell)
  if (r.state === 'lungeTell' || r.state === 'sandeWind') { const gx = sx + f * 10, gy = sy - 16; for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { D.px(gx + ox, gy + oy, ox || oy ? [180, 240, 255] : [255, 255, 255]); D.aux(gx + ox, gy + oy, 0, 255); } }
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
  const out = [{ x: r.x, y: r.y - 21, radius: 34, r: 0.35, g: 0.7, b: 0.95, haze: 0.3, shadow: false, flash: true }];
  if (r.state === 'sandeTell' || roninSandeOn(r)) out.push({ x: r.x, y: r.y - 22, radius: 80, r: 0.4, g: 2.4, b: 2.8, haze: 1.0, shadow: false, flash: true });
  if (r.state === 'lungeTell' || r.state === 'sandeWind') out.push({ x: r.x + r.facing * 10, y: r.y - 16, radius: 26, r: 1.6, g: 2.2, b: 2.6, haze: 0.6, shadow: false, flash: true });
  if (r.state === 'lunge' || r.state === 'sandeStrike') out.push({ x: r.x + r.facing * 16, y: r.y - 16, radius: 60, r: 1.4, g: 2.4, b: 2.8, haze: 0.9, shadow: false, flash: true });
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
