// Every game-feel number in one place (the critics tune these, not the code).
export const T = {
  HIT_W: 6, HIT_H: 14, SLIDE_H: 6, // SLIDE_H = the low (rolling) hitbox height
  // Dec 5 (Justin: "as fast as possible"): full run and turns in one frame (was ACCEL 3400, TURN 5000: 4 and 5 frames).
  // Speed above a run (a roll, a wall kick) is kept and fades at GROUND_DRAG / CARRY_DRAG instead of being cut.
  RUN: 180, WALK: 46, SNEAK: 46, ACCEL: 12000, DECEL: 4700, TURN: 12000, GROUND_DRAG: 600,
  AIR_MULT: 0.95,
  // jump (Dec 5, Justin: "two options, tap jump and hold jump, both fixed heights"): every jump launches tall; let go
  // of Jump within JUMP_HOLD of pressing it and it snaps to the short arc. Heights are exact (px), whatever the timing.
  // Falling is heavier than rising (FALL_G) after a short hang just past the apex (APEX_V, APEX_G), so jumps are snappy.
  // Down pressed in the air is a fast fall straight away, even while rising (FAST_FALL_KICK).
  GRAVITY: 860, FALL_G: 1.6, MAX_FALL: 340, FAST_FALL: 460, FAST_FALL_G: 1.7, FAST_FALL_KICK: 140,
  JUMP_TALL: 48, JUMP_SHORT: 24, JUMP_HOLD: 0.08,
  COYOTE: 0.16, BUFFER: 0.16, CORNER: 5, APEX_V: 24, APEX_G: 0.75,
  // wall: slide + wall jump only. A wall jump while holding toward the wall (or nothing) comes back to the same wall,
  // so one wall can be scaled by repeated wall jumps. Holding away kicks further out. Wall jumps are fixed height.
  WALL_SLIDE_MAX: 34, WALL_JUMP_VX: 120, WALL_JUMP_AWAY_VX: 185, WALL_JUMP_VY: 280, WALL_JUMP_LOCK: 0.08,
  WALL_COYOTE: 0.12,
  CARRY_DRAG: 300, // air speed above a run (after a lunge) fades this fast (px/s^2)
  // slash (left click / J) toward the aim, full 360 degrees
  SLASH_COOLDOWN: 0.32, SLASH_TIME: 0.18, SLASH_ACTIVE: 0.11, SLASH_RANGE: 30, SLASH_HALF_ANGLE: 75,
  SLASH_SMEAR: 0.07, SLASH_CONTROL: 0.25, ACTION_BUFFER: 0.08,
  // the first slash of each airtime (or a slash aimed up from the ground) is a strong lunge: the air mobility.
  // Restored by landing, wall contact, a kill or a lantern (refillDash).
  SLASH_BOOST: 290, LUNGE_TIME: 0.12, LUNGE_FREEZE: 0.025, LUNGE_KEEP: 0.65, LUNGE_KEEP_UP: 0.5, LUNGE_INVULN: 0.12,
  SLASH_LAUNCH_DY: 0.45, // ground slash aimed above this (dy < -0.45) launches; else a ground lunge
  SLASH_GROUND_LUNGE: 170, SLASH_PUSH: 90, SLASH_AIR_FLOAT: 0.6,
  SLASH_NUDGE: 70, SLASH_NUDGE_T: 0.14, SLASH_NUDGE_DRAG: 420, // Dec 4: every air slash nudges Kit a little along the aim (about 3 px of lift at most), never a jump
  // dodge roll (S / Down on the ground): invulnerable the whole roll, low hitbox
  ROLL_TIME: 0.35, ROLL_SPEED: 250, ROLL_END_SPEED: 180, ROLL_COOLDOWN: 0.12, // Dec 5: a roll never ends below a run (was 140)
  // Sandevistan afterimages (time slow and lunges)
  GHOST_EVERY: 0.035, GHOST_LIFE: 0.5, GHOST_MAX: 16,
  STEAL_TIME: 0.3, STEAL_REACH: 20,
  // stealth
  SEE_BASE: 44, SEE_LIGHT: 110, SEE_DY: 30, SNEAK_SEE_MULT: 0.65, HIDDEN_SEE: 10,
  SUSPECT_RATE: 0.5, SUSPECT_DECAY: 0.6, SEE_SLOPE: 0.4, NOISE_RADIUS: 78, NOISE_SUSPECT: 0.5,
  ENFORCER_WALK: 26, ENFORCER_CHASE: 80, LOOKOUT_WALK: 32, LOOKOUT_CHASE: 84, LOSE_TIME: 1.6, SEARCH_TIME: 1.8,
};

// Launch speed (px/s) whose apex is exactly h px with the game's step (gravity added before the move, 60 fps).
export const launchSpeed = (h, g = T.GRAVITY, dt = 1 / 60) => g * dt / 2 + Math.sqrt((g * dt) ** 2 / 4 + 2 * g * Math.max(0, h));
T.JUMP = launchSpeed(T.JUMP_TALL); // the tall jump's launch; the Ronin's jump is derived from it
