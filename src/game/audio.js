// Procedural Web Audio. No sound files, no libraries: every sound is noise, oscillators and envelopes.
//
// Graph:  rain bed + drops + neon hum -> amb (room muffle lowpass) -\
//         chase loop (drone + pulse)  -> chaseBus -------------------+-> world -> tapeLP --\
//         music (drums, bass, arp, pad -> delay, reverb) -> musicOut /                     +-> master -> mute -> limiter
//         one-shots (steps, slash, kill, gunshot ...) ------------------------------------/
//
// Time slow (setTimeScale k): everything on the world bus behaves like a tape slowing down. Tempo and pitch both
// follow tk = k^0.7 (one ConstantSource drives the detune of every music and ambience oscillator, the rain loops'
// playbackRate follows tk, the scheduler's step length divides by tk), and tapeLP closes as k drops. One-shots
// slow too (sfx bus: pitch and length scale by tk at the moment they fire), and a 3.4 s reverb swells in on world and
// sfx while time is slow.
//
// Music: an original dark synthwave loop in D minor at 112 BPM, 16 bars per cycle (i-VI-iv-V with a VI-III-VII-V
// turn in bars 9-12), four-on-the-floor kick with sidechain pump, snare on 2 and 4 with fills, 16th hats, a galloping
// saw bass, a square arpeggio through a dotted-eighth delay, and a detuned saw pad through a generated reverb.
// Odd cycles break the kick down in bars 9-10. While a chase is on, the hats double and the arp filter opens.
//
// Rain bed: stereo broadband hiss with slow gusts, a brown-noise rumble, and a scheduler that drops random close
// "plinks" around the listener. Neon hum: quiet 50/60 Hz buzz with random crackles. Chase loop: a tense low pulse
// and minor-second drone that fades in while any enemy is chasing (setChase). setRoom(id) switches ambience presets;
// indoors the rain is muffled through a lowpass. M toggles mute. Everything is scheduled from one light timer.

// Per-room ambience. rain: bed level, drops: close drops per second, hum: neon hum level 0..1, hz: mains frequency,
// muffle: lowpass cutoff on the ambience bus (indoors), roofThuds: drops sound like rain on a roof above.
const AMB = {
  market: { rain: 1, drops: 9, hum: 0.6, hz: 50, muffle: 16000 },
  alley: { rain: 0.85, drops: 13, hum: 0.45, hz: 50, muffle: 16000 },
  roofs: { rain: 1.25, drops: 15, hum: 0.3, hz: 50, muffle: 16000 },
  backroom: { rain: 0.6, drops: 3, hum: 0.9, hz: 60, muffle: 420, roofThuds: true },
};
const DEFAULT_AMB = AMB.market;
const INDOOR_AMB = AMB.backroom;
const STORE_KEY = 'smallchange.audio';

export function createAudio() {
  let ctx = null, master = null, muteGain = null, amb = null, muffle = null, chaseBus = null, analyser = null;
  let sheetGain = null;
  let rainBus = null, hissGain = null, rumbleGain = null, humGain = null, humOsc = null, humOsc2 = null;
  let droneGain = null, droneFilter = null, droneA = null, droneB = null;
  let white = null, brown = null, drops = [], crackle = null, timer = 0;
  let room = { id: 'market', ...DEFAULT_AMB }, humLevel = null;
  let chase = false, chaseLive = false, nextBeat = 0, beatIdx = 0, nextDrop = 0, nextCrackle = 0;
  let volume = 0.8, muted = false, foot = 1, musicVol = 1, sfxVol = 1; // the menu's music and SFX sliders (0..1)
  // tape (time slow) state: kTarget from setTimeScale, kS smoothed in JS for the scheduler, tk = kS^0.7
  let kTarget = 1, kS = 1, kLast = 0, kSent = 1, tapeNode = null, tapeLP = null, world = null, rainSrcs = [];
  // music state
  // Sandevistan: a long reverb that swells in as time slows (world bus and every one-shot), and an optional real
  // music tracks (music/main.mp3, boss.mp3, ronin.mp3 next to the page) that replace the procedural loop and ride the same tape.
  let sfx = null, slowSend = null, trackState = 'none';
  let out = null, tap = null; // the final mix, tapped by recordTap
  let menuVol = 1; // the menus play the theme quieter (MENU_VOL)
  let musicOn = true, musicOut = null, musicDry = null, duck = null, padBus = null, arpBus = null, bassBus = null, drumBus = null;
  let snareBus = null, verbSend = null, delayIn = null, delay = null, crunch = null, mStep = 0, nextStep = 0;
  const RAIN_VOL = 0.7; // scales every room's rain bed and the ambient drops
  const MUSIC_VOL = 0.68, TRACK_VOL = 0.55, MENU_VOL = 0.4; // 0.4 -> 0.68 is +4.6 dB, RAIN_VOL 0.7 is -3.1 dB on the rain (tools/mix-check.mjs). Earlier, measured: a mastered track at 1.1 gave output RMS 0.17 vs 0.06 for the synth loop and drowned the sfx

  // Per-viewer preference only: mute and volume survive a reload when storage works.
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (s) { if (typeof s.volume === 'number') volume = Math.max(0, Math.min(1, s.volume)); muted = !!s.muted; }
  } catch (e) { /* storage blocked: defaults */ }
  const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify({ volume, muted })); } catch (e) { /* ignore */ } };

  const rnd = (a, b) => a + Math.random() * (b - a);
  const tk = () => Math.pow(kS, 0.7); // tape speed: tempo and pitch factor
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const now = () => ctx.currentTime + 0.005;

  // ---------- buffers, rendered once ----------
  function makeBuffers() {
    const sr = ctx.sampleRate;
    white = ctx.createBuffer(2, sr * 2, sr);
    for (let ch = 0; ch < 2; ch++) { const d = white.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    brown = ctx.createBuffer(1, sr * 3, sr);
    { const d = brown.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5; } }
    // drops: a 1-2 ms click then a short upward-chirping sine (the bubble a drop makes), six variants
    drops = [];
    for (let v = 0; v < 6; v++) {
      const n = Math.floor(sr * 0.07), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
      const f0 = rnd(1400, 3200), f1 = f0 * rnd(1.3, 1.9), dec = rnd(0.008, 0.02);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, f = f0 + (f1 - f0) * Math.min(1, t / 0.025);
        ph += 2 * Math.PI * f / sr;
        const click = t < 0.0015 ? (Math.random() * 2 - 1) * (1 - t / 0.0015) * 0.8 : 0;
        d[i] = Math.sin(ph) * Math.exp(-t / dec) * Math.min(1, t / 0.001) * 0.7 + click;
      }
      drops.push(b);
    }
    // neon crackle: sparse impulses over 90 ms
    const n = Math.floor(sr * 0.09);
    crackle = ctx.createBuffer(1, n, sr);
    { const d = crackle.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() < 0.03 ? (Math.random() * 2 - 1) * (1 - i / n) : 0; }
  }

  // ---------- building blocks ----------
  function loopSrc(buf, rate = 1, offset = 0) {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, offset);
    return s;
  }
  function filt(type, freq, Q = 0.7) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = Q; return f; }
  function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
  function panner(p) { if (!ctx.createStereoPanner) return gain(1); const s = ctx.createStereoPanner(); s.pan.value = p; return s; }
  function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }

  // A filtered slice of white noise with a fast attack and exponential decay.
  function burst({ t = now(), dur, type = 'bandpass', f0, f1 = f0, Q = 1, vol, pan = 0, out = sfx || master, attack = 0.002 }) {
    if (!ctx) return;
    const q = out === sfx ? tk() : 1; // every sound effect slows with time (pitch down, longer)
    if (q < 0.999) { f0 *= q; f1 *= q; dur /= q; attack /= q; }
    const s = ctx.createBufferSource(); s.buffer = white; s.playbackRate.value = rnd(0.9, 1.1) * q;
    const f = filt(type, f0, Q);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    chain(s, f, g, panner(pan), out);
    s.start(t, rnd(0, 1.7), dur + 0.05);
  }
  // A pitched tone with an envelope and optional glide.
  // tape: true follows the time-slow pitch (detune driven by tapeNode, or a one-off multiply as a fallback).
  function tone({ t = now(), dur, type = 'sine', f0, f1 = f0, vol, pan = 0, out = sfx || master, attack = 0.003, lp = 0, tape = false }) {
    if (!ctx) return;
    if (tape && !tapeNode) { const q = tk(); f0 *= q; f1 *= q; }
    if (!tape && out === sfx) { const q = tk(); if (q < 0.999) { f0 *= q; f1 *= q; dur /= q; attack /= q; if (lp) lp *= q; } }
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
    if (tape && tapeNode) tapeNode.connect(o.detune);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (lp) chain(o, filt('lowpass', lp), g, panner(pan), out); else chain(o, g, panner(pan), out);
    o.start(t); o.stop(t + dur + 0.05);
  }
  // Gore: a wet squelch (low-mid noise with a sweeping band) then a spatter of short splats, like a body opening and
  // spilling. v scales it; the spatter is random so no two kills sound the same.
  function gore(t, v, pan) {
    if (has('wet')) { // recorded: a wet splat and the spray after it
      sample('wet', { t, vol: 0.85 * v, rate: rnd(0.9, 1.08), pan });
      sample('squirt', { t: t + rnd(0.03, 0.07), vol: 0.5 * v, rate: rnd(0.92, 1.1), pan: pan + rnd(-0.2, 0.2) });
      return;
    }
    burst({ t, dur: 0.16, f0: 1300, f1: 260, Q: 2.2, vol: 0.32 * v, pan, attack: 0.004 });
    burst({ t, dur: 0.1, type: 'lowpass', f0: 900, f1: 300, vol: 0.22 * v, pan, attack: 0.003 });
    const n = 4 + ((Math.random() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const dt = 0.03 + Math.random() * 0.32;
      burst({ t: t + dt, dur: rnd(0.02, 0.05), f0: rnd(500, 1600), f1: rnd(250, 600), Q: rnd(1.5, 3.5), vol: rnd(0.06, 0.14) * v, pan: pan + rnd(-0.3, 0.3), attack: 0.002 });
    }
  }
  // A small bell: inharmonic sine partials, higher ones fade first.
  function bell(f, t, vol, dur = 0.5, pan = 0) {
    tone({ t, f0: f, dur, vol, pan, attack: 0.002 });
    tone({ t, f0: f * 2.76, dur: dur * 0.45, vol: vol * 0.3, pan, attack: 0.001 });
    tone({ t, f0: f * 5.4, dur: dur * 0.2, vol: vol * 0.12, pan, attack: 0.001 });
  }
  // ---------- recorded one-shots ----------
  // Real CC0 recordings in sfx/ (sources and licences: sfx/SOURCES.md), fetched and decoded once at start. Each
  // effect layers a random take of each layer with a little pitch and level jitter, so no two swings or kills sound the
  // same. Until a file has loaded (or if it is missing) the old procedural sound plays instead.
  const SAMPLE_SETS = {
    bladeAir: ['blade-air-1', 'blade-air-2', 'blade-air-3'], // the swing through the air
    bladeRing: ['blade-ring-1', 'blade-ring-2', 'blade-ring-3'], // the steel ringing
    gun: ['gun-1', 'gun-2', 'gun-3'],
    shotgun: ['shotgun-1', 'shotgun-2'],
    flesh: ['flesh-1', 'flesh-2'], // the blade going in
    wet: ['wet-1', 'wet-2', 'wet-3'], // the wet splat
    squirt: ['squirt-1', 'squirt-2', 'squirt-3'], // the spray after it
    // footsteps and the world
    step: ['step-1', 'step-2', 'step-3'], stepWet: ['step-wet-1'], splash: ['splash-1', 'splash-2'],
    jump: ['jump-1', 'jump-2'], land: ['land-1', 'land-2', 'land-3'], roll: ['roll-1'], dash: ['dash-1', 'dash-2'],
    coin: ['coin-1', 'coin-2', 'coin-3'], pickup: ['pickup-1', 'pickup-2'], tvOn: ['tv-on'], tvOff: ['tv-off-1', 'tv-off-2'],
    clear: ['clear'], alert: ['alert'], beep: ['beep'], zap: ['zap-1', 'zap-2'], clang: ['clang'], ricochet: ['ricochet'],
    slowIn: ['slow-in'], heartbeat: ['heartbeat'], slowOut: ['slow-out'], bodyfall: ['bodyfall'], caught: ['caught'],
    roninTell: ['ronin-tell'], missile: ['missile'], boom: ['boom-1', 'boom-2'], rewind: ['rewind'],
    powerDown: ['power-down'], glitch: ['glitch-1', 'glitch-2', 'glitch-3'], drop: ['drop-1', 'drop-2'],
  };
  // Ambience beds (seamless loops): city rain replaces the noise hiss and sheet, a real neon tube replaces the buzz.
  const LOOP_FILES = { rain: 'rain-loop', hum: 'hum-loop' };
  const smp = {}; // file name -> AudioBuffer
  let samplesState = 'none';
  function loadSamples() {
    if (!ctx || samplesState !== 'none') return;
    samplesState = 'loading';
    const names = [...new Set([...Object.values(SAMPLE_SETS).flat(), ...Object.values(LOOP_FILES)])];
    let left = names.length;
    for (const n of names) {
      fetch('sfx/' + n + '.mp3').then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then((b) => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej)))
        .then((buf) => { smp[n] = buf; })
        .catch(() => { /* missing: the synth fallback covers it */ })
        .finally(() => { if (--left === 0) { samplesState = Object.keys(smp).length ? 'ready' : 'missing'; startBeds(); } });
    }
  }
  // Swap the procedural ambience for the recorded beds once they decode. The beds feed the same buses, so the room
  // presets (rain level, indoor muffle, hum level and crackle) and time slow keep working on them.
  let bedRain = null, bedHum = null;
  function startBeds() {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (smp[LOOP_FILES.rain] && !bedRain) {
      bedRain = loopSrc(smp[LOOP_FILES.rain], tk()); rainSrcs.push({ s: bedRain, rate: 1 });
      const g = gain(0); chain(bedRain, g, rainBus); g.gain.setTargetAtTime(0.62, t, 0.8);
      for (const n of [hissGain, sheetGain, rumbleGain]) if (n) { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(0, t, 0.8); }
    }
    if (smp[LOOP_FILES.hum] && !bedHum) {
      bedHum = loopSrc(smp[LOOP_FILES.hum], tk()); rainSrcs.push({ s: bedHum, rate: 1 });
      chain(bedHum, gain(12), humGain); // humGain runs at hum level x 0.035, set for the old saw buzz
      try { humOsc.disconnect(); humOsc2.disconnect(); } catch (e) { /* already off */ }
    }
    const dropBufs = SAMPLE_SETS.drop.map((n) => smp[n]).filter(Boolean);
    if (dropBufs.length) drops = dropBufs;
  }
  const has = (set) => SAMPLE_SETS[set].some((n) => smp[n]);
  // Play one random loaded take from a set. vol is linear gain (files are normalised to about -14 dBFS over their
  // loudest 100 ms), rate is the pitch factor. On the sfx bus the take follows time slow (pitch and length drop by tk).
  function sample(set, { t = now(), vol = 1, rate = 1, pan = 0, out = sfx || master } = {}) {
    if (!ctx) return false;
    const takes = SAMPLE_SETS[set].filter((n) => smp[n]);
    if (!takes.length) return false;
    const s = ctx.createBufferSource(); s.buffer = smp[takes[(Math.random() * takes.length) | 0]];
    s.playbackRate.value = rate * (out === sfx ? tk() : 1);
    chain(s, gain(vol), panner(pan), out);
    s.start(t);
    return true;
  }
  function drop(t, vol, rate, pan, out = amb) {
    const s = ctx.createBufferSource(); s.buffer = drops[(Math.random() * drops.length) | 0]; s.playbackRate.value = rate;
    chain(s, gain(vol), panner(pan), out); s.start(t);
  }

  // ---------- start: build the graph ----------
  function start() {
    if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    makeBuffers();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10; limiter.knee.value = 6; limiter.ratio.value = 8; limiter.attack.value = 0.003; limiter.release.value = 0.2;
    muteGain = gain(muted ? 0 : 1);
    master = gain(volume);
    chain(master, muteGain, limiter, ctx.destination);
    out = limiter;

    // world bus: ambience, chase and music. tapeLP closes in time slow. tapeNode is the shared tape detune (cents).
    tapeLP = filt('lowpass', 20000, 0.9);
    world = gain(1);
    chain(world, tapeLP, master);
    { // slow-time reverb: a 3.4 s dark tail, fed by the world bus and the sfx bus, silent until time slows
      const sr = ctx.sampleRate, n = Math.floor(sr * 3.4), ir = ctx.createBuffer(2, n, sr);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2); }
      const cv = ctx.createConvolver(); cv.buffer = ir;
      slowSend = gain(0); chain(slowSend, filt('highpass', 180, 0.7), cv, filt('lowpass', 5200, 0.6), gain(0.9), master);
      world.connect(slowSend);
      sfx = gain(1.35 * sfxVol); sfx.connect(master); sfx.connect(slowSend); // more punch on every effect; the limiter catches peaks
    }
    if (ctx.createConstantSource) { tapeNode = ctx.createConstantSource(); tapeNode.offset.value = 0; tapeNode.start(); }
    crunch = ctx.createWaveShaper();
    { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * 3.5) / Math.tanh(3.5); } crunch.curve = c; }
    crunch.connect(master);

    // ambience bus: everything here is muffled indoors
    muffle = filt('lowpass', room.muffle, 0.5);
    amb = gain(1);
    chain(amb, muffle, world);
    rainBus = gain(0);
    rainBus.connect(amb);

    // rain layer 1: broadband hiss, stereo (two decorrelated noise loops panned apart), slow gusts
    hissGain = gain(0.055);
    for (const [p, rate, off] of [[-0.6, 1, 0], [0.6, 0.93, 0.8]]) {
      const src = loopSrc(white, rate, off); rainSrcs.push({ s: src, rate });
      chain(src, filt('highpass', 1200, 0.5), filt('peaking', 4500, 0.8), panner(p), hissGain);
    }
    hissGain.connect(rainBus);
    const sheet = gain(0.05); sheetGain = sheet; // mid "sheet" of rain on pavement
    { const src = loopSrc(white, 0.71, 0.3); rainSrcs.push({ s: src, rate: 0.71 }); chain(src, filt('bandpass', 850, 0.6), sheet, rainBus); }
    const gust = ctx.createOscillator(); gust.frequency.value = 0.07;
    const gustAmt = gain(0.02); chain(gust, gustAmt, hissGain.gain); gust.start();
    const gust2 = ctx.createOscillator(); gust2.frequency.value = 0.113;
    const gustAmt2 = gain(0.015); chain(gust2, gustAmt2, sheet.gain); gust2.start();

    // rain layer 2: low rumble (distant rain, traffic, the city)
    rumbleGain = gain(0.28);
    { const src = loopSrc(brown, 1, 0); rainSrcs.push({ s: src, rate: 1 }); chain(src, filt('lowpass', 160, 0.7), rumbleGain, rainBus); }

    // neon hum: sawtooth at mains frequency, lowpassed, plus its second harmonic
    humGain = gain(0);
    humOsc = ctx.createOscillator(); humOsc.type = 'sawtooth'; humOsc.frequency.value = room.hz;
    humOsc2 = ctx.createOscillator(); humOsc2.type = 'sine'; humOsc2.frequency.value = room.hz * 2;
    chain(humOsc, filt('lowpass', 320, 1.5), humGain);
    chain(humOsc2, gain(0.6), humGain);
    humGain.connect(amb);
    humOsc.start(); humOsc2.start();
    if (tapeNode) { tapeNode.connect(humOsc.detune); tapeNode.connect(humOsc2.detune); }

    // chase loop: minor-second drone (always running, silent until a chase) and a scheduled pulse
    chaseBus = gain(1); chaseBus.connect(world);
    droneGain = gain(0);
    droneFilter = filt('lowpass', 180, 4);
    droneA = ctx.createOscillator(); droneA.type = 'sawtooth'; droneA.frequency.value = 55;
    droneB = ctx.createOscillator(); droneB.type = 'sawtooth'; droneB.frequency.value = 58.27;
    droneA.connect(droneFilter); droneB.connect(droneFilter);
    chain(droneFilter, droneGain, chaseBus);
    droneA.start(); droneB.start();
    if (tapeNode) { tapeNode.connect(droneA.detune); tapeNode.connect(droneB.detune); }

    buildMusic();
    loadTrack(); // music/main.mp3 (then boss.mp3 and ronin.mp3): replace the synth loop when present
    loadSamples(); // sfx/*.mp3: real recordings for the blade, guns and gore (the synth versions play until they land)

    const t = ctx.currentTime;
    nextDrop = t + 0.2; nextCrackle = t + 1; nextBeat = t + 0.1; nextStep = t + 0.25; mStep = 0;
    applyTape(true);
    applyRoom(true);
    rainBus.gain.setTargetAtTime(room.rain * RAIN_VOL, t, 1.2); // fade the rain in
    if (chase) setChase(true, true);
    timer = setInterval(tick, 60);

    // Save CPU when the tab is hidden.
    document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
    });
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  // ---------- scheduler: drops, crackle, chase pulse ----------
  const BEAT = 60 / 138 / 2; // eighth notes at 138 bpm
  // 16-step pulse pattern: 2 = accented thump, 1 = soft thump, 0 = tick only
  const PATTERN = [2, 0, 0, 1, 2, 0, 1, 0, 2, 0, 0, 1, 2, 0, 1, 1];
  function tick() {
    if (!ctx || ctx.state !== 'running') return;
    const ahead = ctx.currentTime + 0.18;
    // close drops: a Poisson process, panned around the listener
    while (nextDrop < ahead) {
      if (room.roofThuds) {
        drop(nextDrop, rnd(0.04, 0.12) * RAIN_VOL, rnd(0.25, 0.45) * tk(), rnd(-0.5, 0.5));
      } else {
        const close = Math.random() < 0.15; // now and then one lands right next to Kit
        drop(nextDrop, (close ? rnd(0.09, 0.16) : rnd(0.015, 0.06)) * RAIN_VOL, rnd(0.75, 1.3) * tk(), rnd(-0.9, 0.9));
      }
      nextDrop += -Math.log(1 - Math.random()) / Math.max(0.5, room.drops * tk());
    }
    // neon crackle: rarer when the hum is quiet; dips the hum like a flicker
    const hl = currentHum();
    while (nextCrackle < ahead) {
      if (hl > 0.05) {
        const s = ctx.createBufferSource(); s.buffer = crackle; s.playbackRate.value = rnd(0.7, 1.4);
        chain(s, filt('highpass', 2000, 0.7), gain(0.05 * hl), panner(rnd(-0.4, 0.4)), amb); s.start(nextCrackle);
        humGain.gain.setValueAtTime(hl * 0.035 * 0.3, nextCrackle);
        humGain.gain.setTargetAtTime(hl * 0.035, nextCrackle + 0.06, 0.03);
      }
      nextCrackle += rnd(0.4, 3.5) / Math.max(0.2, hl);
    }
    // music
    if (musicOn && trackState !== 'playing') {
      if (nextStep < ctx.currentTime) nextStep = ctx.currentTime + 0.03;
      while (nextStep < ahead) { musicStep(mStep, nextStep); nextStep += STEP16 / tk(); mStep++; }
    }
    // chase pulse (only without music: with music on, a chase intensifies the music instead)
    if (chaseLive && !musicOn) {
      if (nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + 0.02;
      while (nextBeat < ahead) {
        const step = PATTERN[beatIdx % PATTERN.length], t = nextBeat;
        if (step) tone({ t, f0: step === 2 ? 78 : 64, f1: 38, dur: 0.2, vol: step === 2 ? 0.34 : 0.18, out: chaseBus, attack: 0.004, tape: true });
        burst({ t, dur: 0.03, type: 'highpass', f0: 6500, vol: beatIdx % 2 ? 0.028 : 0.014, pan: beatIdx % 2 ? 0.3 : -0.3, out: chaseBus });
        if (beatIdx % 16 === 0) tone({ t, f0: 233, f1: 220, dur: BEAT * 7, type: 'sawtooth', vol: 0.025, out: chaseBus, attack: 0.05, lp: 900 });
        // drone filter opens on the accents
        if (step === 2) { droneFilter.frequency.setValueAtTime(420, t); droneFilter.frequency.setTargetAtTime(170, t, 0.08); }
        nextBeat += BEAT / tk(); beatIdx++;
      }
    }
  }

  function currentHum() { return humLevel == null ? room.hum : humLevel; }

  function applyRoom(instant) {
    if (!ctx) return;
    const t = ctx.currentTime, tc = instant ? 0.01 : 0.5;
    muffle.frequency.setTargetAtTime(room.muffle, t, tc);
    if (!instant) rainBus.gain.setTargetAtTime(room.rain * RAIN_VOL, t, tc);
    humOsc.frequency.setTargetAtTime(room.hz, t, tc);
    humOsc2.frequency.setTargetAtTime(room.hz * 2, t, tc);
    humGain.gain.setTargetAtTime(currentHum() * 0.035, t, tc);
  }

  // ---------- music ----------
  const BPM = 112, STEP16 = 60 / BPM / 4;
  // chords: [root midi (octave 3), third in semitones]. A: i VI iv V (Dm Bb Gm A). B: VI III VII V (Bb F C A).
  const PROG_A = [[50, 3], [46, 4], [43, 3], [45, 4]];
  const PROG_B = [[46, 4], [41, 4], [48, 4], [45, 4]];
  // bass per 16th: 0 rest, 1 root, 2 octave up, 5 fifth, 7 flat seventh (approach)
  const BASS = [
    [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1],
    [1, 0, 1, 2, 1, 0, 1, 1, 1, 0, 2, 1, 1, 0, 1, 5],
    [1, 0, 1, 1, 2, 0, 1, 1, 1, 0, 1, 1, 5, 0, 7, 2],
  ];
  // arp: indexes into chord tones [root, 3rd, 5th, oct, oct+3rd, oct+5th]
  const ARP = [
    [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 5, 4, 3, 2],
    [0, 2, 1, 3, 2, 4, 3, 5, 4, 2, 3, 1, 2, 0, 1, 2],
    [3, 2, 0, 2, 3, 4, 2, 4, 5, 4, 3, 2, 3, 1, 2, 0],
  ];

  function buildMusic() {
    musicOut = gain(musicOn ? MUSIC_VOL * musicVol * menuVol : 0); musicOut.connect(world);
    musicDry = gain(1); musicDry.connect(musicOut);
    duck = gain(1); duck.connect(musicDry); // sidechain pump: dipped on every kick
    // reverb: generated stereo impulse, 1.8 s exponential tail
    const sr = ctx.sampleRate, n = Math.floor(sr * 1.8), ir = ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
    const verb = ctx.createConvolver(); verb.buffer = ir;
    verbSend = gain(1); chain(verbSend, filt('highpass', 300, 0.7), verb, gain(0.32), musicOut);
    // dotted-eighth delay with a darkening feedback loop
    delay = ctx.createDelay(4); delay.delayTime.value = STEP16 * 3;
    delayIn = gain(0.28); delayIn.connect(delay);
    const fb = gain(0.36), fbLP = filt('lowpass', 2400, 0.6);
    chain(delay, fbLP, fb, delay); chain(delay, gain(0.8), panner(0.35), musicOut);
    padBus = gain(1); padBus.connect(duck); padBus.connect(verbSend);
    arpBus = gain(1); arpBus.connect(duck); arpBus.connect(delayIn); chain(arpBus, gain(0.25), verbSend);
    bassBus = gain(1); bassBus.connect(musicDry);
    drumBus = gain(1); drumBus.connect(musicDry);
    snareBus = gain(1); snareBus.connect(drumBus); chain(snareBus, gain(0.45), verbSend);
  }

  // One synth voice: oscillators -> lowpass (with an envelope) -> amp envelope -> pan -> out. Follows the tape.
  function voice({ t, midi, dur, types = ['sawtooth'], detunes = [0], vol, lp = 2000, lpEnd = lp, Q = 1, attack = 0.005, release = 0.08, pan = 0, out }) {
    const f = mtof(midi) * (tapeNode ? 1 : tk());
    const fl = filt('lowpass', lp, Q);
    if (lpEnd !== lp) { fl.frequency.setValueAtTime(lp, t); fl.frequency.exponentialRampToValueAtTime(Math.max(40, lpEnd), t + dur); }
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + Math.max(attack, dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    chain(fl, g, panner(pan), out);
    types.forEach((type, i) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detunes[i] || 0;
      if (tapeNode) tapeNode.connect(o.detune);
      o.connect(fl); o.start(t); o.stop(t + dur + 0.05);
    });
  }

  function kick(t, S) {
    const pk = tapeNode ? 1 : tk();
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150 * pk, t); o.frequency.exponentialRampToValueAtTime(44 * pk, t + 0.11 * S / STEP16);
    if (tapeNode) tapeNode.connect(o.detune);
    const g = gain(0); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.75, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34 * S / STEP16);
    chain(o, g, drumBus); o.start(t); o.stop(t + 0.4 * S / STEP16 + 0.05);
    burst({ t, dur: 0.014, type: 'highpass', f0: 2500 * tk(), vol: 0.09, out: drumBus });
    duck.gain.setValueAtTime(0.38, t); duck.gain.setTargetAtTime(1, t + 0.01, 0.09 * S / STEP16);
  }
  function snare(t, S, v) {
    const q = tk();
    burst({ t, dur: 0.17 * S / STEP16, f0: 1900 * q, f1: 1300 * q, Q: 0.7, vol: 0.26 * v, out: snareBus });
    burst({ t, dur: 0.09 * S / STEP16, type: 'highpass', f0: 5000 * q, vol: 0.08 * v, out: snareBus });
    tone({ t, f0: 205, f1: 150, dur: 0.09 * S / STEP16, type: 'triangle', vol: 0.16 * v, out: snareBus, tape: true });
  }
  function hat(t, S, v, open) {
    const q = tk();
    burst({ t, dur: (open ? 0.2 : 0.035) * S / STEP16, type: 'highpass', f0: (open ? 7000 : 8500) * q, vol: (open ? 0.05 : 0.045) * v, pan: open ? 0.15 : -0.15, out: drumBus });
  }

  function musicStep(n, t) {
    const S = STEP16 / tk(); // real length of one 16th now
    const s = n % 16, bar = Math.floor(n / 16), sec = bar % 16, cyc = Math.floor(bar / 16);
    const prog = sec >= 8 && sec < 12 ? PROG_B : PROG_A;
    const [root, third] = prog[sec % 4];
    const intro = cyc === 0 && sec < 2;
    const breakdown = cyc % 2 === 1 && (sec === 8 || sec === 9);
    const hot = chase; // a chase doubles the hats and opens the arp
    // drums
    if (s % 4 === 0 && !(breakdown && s !== 0) && !(intro && s !== 0)) kick(t, S);
    if (!intro && !breakdown && (s === 4 || s === 12)) snare(t, S, 1);
    if (sec === 15 && s >= 12 && s !== 12) snare(t, S, 0.4 + 0.2 * (s - 12)); // roll into the next cycle
    if (sec === 7 && (s === 14 || s === 15)) snare(t, S, 0.55);
    if (s % 4 === 2) hat(t, S, intro ? 0.6 : 1, s === 14 && bar % 2 === 1);
    else if (!intro && (s % 2 === 1 || hot)) hat(t, S, hot ? 0.75 : 0.45, false);
    // bass
    const bp = intro ? null : BASS[sec % 4 === 3 ? 2 : bar % 2];
    if (intro && s === 0) voice({ t, midi: root - 12, dur: S * 15, types: ['sawtooth', 'square'], detunes: [0, 6], vol: 0.11, lp: 300, lpEnd: 900, Q: 3, attack: 0.3, release: 0.4, out: bassBus });
    const bv = bp && bp[s];
    if (bv) {
      const off = bv === 2 ? 12 : bv === 5 ? 7 : bv === 7 ? 10 : 0;
      voice({ t, midi: root - 12 + off, dur: S * 0.92, types: ['sawtooth', 'square'], detunes: [0, 6], vol: 0.13, lp: 1500, lpEnd: 260, Q: 4, attack: 0.004, release: 0.03, out: bassBus });
    }
    // arp: enters after the intro; filter swells over 8 bars
    if (!intro && !(breakdown && s >= 8)) {
      const tones = [0, third, 7, 12, 12 + third, 19];
      const pat = ARP[sec < 8 ? bar % 2 : sec < 12 ? 2 : (bar + 1) % 2];
      const swell = 0.5 - 0.5 * Math.cos(((bar % 8) + s / 16) / 8 * Math.PI * 2);
      const cut = (hot ? 1600 : 700) + swell * 2600;
      voice({ t, midi: root + 12 + tones[pat[s]], dur: S * 1.3, types: ['square'], vol: 0.045, lp: cut, lpEnd: cut * 0.45, Q: 5, attack: 0.003, release: S * 0.6, pan: s % 2 ? 0.3 : -0.3, out: arpBus });
    }
    // pad: one detuned saw chord per bar (minor gets a 9th on top in the B section for colour)
    if (s === 0) {
      const notes = [root + 12, root + 12 + third, root + 19];
      if (sec >= 8 && sec < 12 && third === 3) notes.push(root + 26);
      for (const m of notes) voice({ t, midi: m, dur: S * 16, types: ['sawtooth', 'sawtooth'], detunes: [-9, 9], vol: 0.022, lp: 900, lpEnd: 1500, Q: 0.8, attack: S * 4, release: S * 5, out: padBus });
    }
  }

  // ---------- tape (time slow) ----------
  function applyTape(instant) {
    if (!ctx) return;
    const t = ctx.currentTime, down = kTarget < kSent;
    const tc = instant ? 0.005 : down ? 0.05 : 0.03; // ~0.15 s into the slow, ~0.09 s snapping back
    const q = Math.pow(kTarget, 0.7);
    if (tapeNode) tapeNode.offset.setTargetAtTime(1200 * Math.log2(q), t, tc);
    for (const r of rainSrcs) r.s.playbackRate.setTargetAtTime(r.rate * q, t, tc);
    // lowpass on the world bus: open at k=1, ~650 Hz at k=0.2
    const u = Math.max(0, Math.min(1, (kTarget - 0.2) / 0.8));
    tapeLP.frequency.setTargetAtTime(kTarget >= 0.999 ? 20000 : 650 * Math.pow(18000 / 650, u * u), t, tc);
    if (delay) delay.delayTime.setTargetAtTime(Math.min(3.9, STEP16 * 3 / q), t, tc * 2);
    if (slowSend) slowSend.gain.setTargetAtTime((1 - u) * 0.85, t, down ? 0.12 : 0.25); // the reverb swells in, then rings out
    for (const n in tr) if (tr[n].src) tr[n].src.playbackRate.setTargetAtTime(q, t, tc);
    kSent = kTarget;
  }
  function setTimeScale(k) {
    k = Math.max(0.2, Math.min(1, +k || 1));
    // JS-side smoothing for the scheduler (same time constants as the audio params)
    const tn = performance.now() / 1000, dt = kLast ? Math.min(0.1, tn - kLast) : 0;
    kLast = tn;
    kTarget = k;
    const tc = k < kS ? 0.05 : 0.03;
    kS = dt ? kS + (k - kS) * (1 - Math.exp(-dt / tc)) : k;
    if (Math.abs(kS - k) < 0.002) kS = k;
    if (ctx && Math.abs(kTarget - kSent) > 0.002) applyTape(false);
  }
  // Real tracks: music/main.mp3 is the main theme and loops everywhere; music/boss.mp3 takes over for
  // a boss fight and music/ronin.mp3 for the Ronin. Each is fetched and decoded once, played through musicOut (so it
  // follows mute, the music toggle, the tape lowpass, the slow-time pitch drop and the reverb), and scenes crossfade
  // over about 1.5 s. The main theme keeps its place while a fight track plays; a fight track starts from its top.
  // Missing files: the procedural loop keeps playing.
  const TRACKS = { main: 'music/main.mp3', boss: 'music/boss.mp3', ronin: 'music/ronin.mp3' };
  // The fight tracks are mastered quieter than the theme (EBU R128: main -4.7, ronin -6.8, boss -7.8 LUFS), so each gets
  // the difference back and the fights are as loud as the rest. e2e-music measures the three within 1.5 dB of each other.
  const TRACK_GAIN = { main: 1, ronin: 1.9, boss: 1.26 }; // set from the in-game measure (LUFS alone left ronin 2.2 dB under)
  const tr = {}; // name -> { state: none|loading|ready|missing, buf, src, g }
  let scene = 'main';
  const FADE = 0.45; // setTargetAtTime constant: ~95% of the way in 1.35 s
  function fetchTrack(name) {
    const t = tr[name] || (tr[name] = { state: 'none' });
    if (!ctx || t.state !== 'none') return;
    t.state = 'loading';
    fetch(TRACKS[name]).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then((b) => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej)))
      .then((buf) => {
        t.buf = buf; t.state = 'ready';
        if (name === 'main') for (const n of wanted) fetchTrack(n); // fight tracks asked for before the theme was in
        if (scene === name || (name === 'main' && tr[scene] && tr[scene].state === 'missing')) playTrack(name); // a fight with no track of its own keeps the theme
      })
      .catch(() => { t.state = 'missing'; if (name === 'main' && trackState !== 'playing') trackState = 'missing'; if (name !== 'main' && scene === name) playTrack('main'); }); // no fight track: the theme carries on
  }
  function playTrack(name) {
    const t = tr[name];
    if (!ctx || !t || !t.buf || !musicOut) return;
    const now0 = ctx.currentTime;
    if (!t.src) {
      t.g = gain(0); t.g.connect(musicOut);
      t.src = ctx.createBufferSource(); t.src.buffer = t.buf; t.src.loop = true;
      t.src.playbackRate.value = Math.pow(kTarget, 0.7);
      t.src.connect(t.g); t.src.start();
    }
    t.g.gain.cancelScheduledValues(now0); t.g.gain.setTargetAtTime(TRACK_VOL * (TRACK_GAIN[name] || 1), now0, FADE);
    trackState = 'playing';
  }
  function fadeTrack(name) {
    const t = tr[name];
    if (!ctx || !t || !t.src || (name === 'main' && tr[scene] && tr[scene].state === 'missing')) return;
    const now0 = ctx.currentTime;
    t.g.gain.cancelScheduledValues(now0); t.g.gain.setTargetAtTime(0, now0, FADE);
    if (name !== 'main') { const src = t.src, g = t.g; src.stop(now0 + 5 * FADE); src.onended = () => g.disconnect(); t.src = null; t.g = null; }
  }
  // A decoded track is raw PCM: the three are 11 min, about 250 MB at 48 kHz. So a fight track is fetched only when
  // the game says its fight is near (prefetch, from the floor before it) or its scene starts, not with the theme.
  const wanted = new Set();
  function prefetch(name) {
    if (!TRACKS[name] || name === 'main') return;
    wanted.add(name);
    if (tr.main && tr.main.state !== 'none' && tr.main.state !== 'loading') fetchTrack(name);
  }
  function loadTrack() { fetchTrack('main'); }
  function setScene(name) {
    if (!TRACKS[name]) name = 'main';
    if (name === scene) return;
    const old = scene; scene = name;
    if (!ctx) return;
    fadeTrack(old);
    const st = tr[name] && tr[name].state;
    if (st === 'ready') playTrack(name); else if (st === 'missing') playTrack('main'); else fetchTrack(name);
  }
  function setMusic(on) {
    on = !!on;
    if (on === musicOn && (!ctx || musicOut)) return;
    musicOn = on;
    if (!ctx || !musicOut) return;
    const t = ctx.currentTime;
    musicOut.gain.cancelScheduledValues(t);
    musicOut.gain.setTargetAtTime(on ? MUSIC_VOL * musicVol * menuVol : 0, t, on ? 0.05 : 0.35);
    if (on) { mStep = 0; nextStep = t + 0.08; }
  }

  // ---------- public controls ----------
  function setRoom(id, roomObj) {
    const preset = (roomObj && roomObj.ambience) || AMB[id] || (roomObj && roomObj.indoor ? INDOOR_AMB : DEFAULT_AMB);
    room = { id: id || 'unknown', ...DEFAULT_AMB, ...preset };
    humLevel = null;
    applyRoom(false);
  }
  function setChase(on, force) {
    on = !!on;
    if (on === chase && !force) return;
    chase = on;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (on) {
      if (!chaseLive) { beatIdx = 0; nextBeat = t + 0.03; }
      chaseLive = true;
      droneGain.gain.cancelScheduledValues(t);
      droneGain.gain.setTargetAtTime(0.06, t, 0.25);
      chaseBus.gain.cancelScheduledValues(t);
      chaseBus.gain.setTargetAtTime(1, t, 0.05);
    } else {
      droneGain.gain.cancelScheduledValues(t);
      droneGain.gain.setTargetAtTime(0, t, 0.6);
      chaseBus.gain.cancelScheduledValues(t);
      chaseBus.gain.setTargetAtTime(0, t, 0.5);
      // keep the pulse going while it fades, then stop scheduling it
      setTimeout(() => { if (!chase) { chaseLive = false; chaseBus.gain.setTargetAtTime(1, ctx.currentTime, 0.01); } }, 2200);
    }
  }
  // Music and SFX levels from the settings menu (0..1). The master level is setVolume.
  function setMix(m) {
    if (typeof m.music === 'number') musicVol = Math.max(0, Math.min(1, m.music));
    if (typeof m.sfx === 'number') sfxVol = Math.max(0, Math.min(1, m.sfx));
    if (!ctx) return;
    if (musicOut && musicOn) musicOut.gain.setTargetAtTime(MUSIC_VOL * musicVol * menuVol, ctx.currentTime, 0.05);
    if (sfx) sfx.gain.setTargetAtTime(1.35 * sfxVol, ctx.currentTime, 0.05);
  }
  function setVolume(v) {
    volume = Math.max(0, Math.min(1, +v || 0));
    if (master) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
    save();
  }
  function setMuted(m) {
    muted = !!m;
    if (muteGain) muteGain.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.03);
    save();
  }

  // Browsers only allow audio after a gesture: the first key or click starts it, M toggles mute.
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat && !e.metaKey) { setMuted(!muted); return; }
    if (!ctx || ctx.state !== 'running') start();
  });
  addEventListener('pointerdown', () => { if (!ctx || ctx.state !== 'running') start(); });

  const audio = {
    start, setRoom, setChase, setVolume, setMix, setMuted, setTimeScale,
    // Music on/off (on by default: it starts with start()). Turning it back on restarts the loop from bar 1.
    music(on = true) { setMusic(on); return musicOn; },
    // Which track plays: 'main', 'boss' or 'ronin' (crossfades; cheap to call every frame)
    musicScene(name) { setScene(name); },
    // The final mix as a MediaStream, for the F9 recorder (starts the sound if it hasn't started yet).
    recordTap() {
      start(); if (!ctx || !ctx.createMediaStreamDestination) return null;
      if (!tap) { tap = ctx.createMediaStreamDestination(); out.connect(tap); }
      return tap.stream;
    },
    // Title and menus: the same theme, quieter. Off as soon as a run starts.
    menu(on) {
      const v = on ? MENU_VOL : 1;
      if (v === menuVol) return;
      menuVol = v;
      if (ctx && musicOut && musicOn) musicOut.gain.setTargetAtTime(MUSIC_VOL * musicVol * menuVol, ctx.currentTime, 0.4);
    },
    // Fetch and decode a fight track ahead of its fight ('boss' or 'ronin'); cheap to call again
    prefetchMusic(name) { prefetch(name); },
    toggleMute() { setMuted(!muted); return muted; },
    get volume() { return volume; },
    get muted() { return muted; },
    // Neon hum override (0..1) for room hooks, e.g. louder next to a sign. setRoom resets it to the room's level.
    hum(level) { humLevel = Math.max(0, Math.min(1, level)); if (ctx) humGain.gain.setTargetAtTime(humLevel * 0.035, ctx.currentTime, 0.1); },

    step(wet) {
      if (!ctx) return;
      const t = now(), side = (foot = -foot) * 0.08;
      if (has('step')) { // recorded: a boot on concrete; in a puddle a wet squelch and a little splash on top
        sample('step', { t, vol: wet ? 0.3 : 0.26, rate: rnd(0.92, 1.08), pan: side });
        if (wet) { sample('stepWet', { t, vol: 0.32, rate: rnd(0.9, 1.1), pan: side }); sample('splash', { t: t + 0.01, vol: 0.1, rate: rnd(1.1, 1.3), pan: side }); }
        return;
      }
      if (wet) {
        burst({ t, dur: 0.09, f0: rnd(1500, 1900), f1: 650, Q: 1.4, vol: rnd(0.12, 0.17), pan: side });
        burst({ t: t + 0.015, dur: 0.12, type: 'highpass', f0: 3200, vol: 0.04, pan: side });
        drop(t + rnd(0.02, 0.06), rnd(0.03, 0.06), rnd(0.8, 1.2), side * 3, master);
      } else {
        burst({ t, dur: 0.045, f0: rnd(1900, 2500), f1: 1100, Q: 0.9, vol: rnd(0.05, 0.075), pan: side });
        tone({ t, f0: rnd(130, 160), f1: 70, dur: 0.05, vol: 0.06, pan: side });
      }
    },
    splash() {
      if (!ctx) return;
      const t = now();
      if (sample('splash', { t, vol: 0.4, rate: rnd(0.92, 1.08) })) return;
      burst({ t, dur: 0.28, f0: 2800, f1: 600, Q: 0.8, vol: 0.28 });
      burst({ t, dur: 0.4, type: 'lowpass', f0: 900, f1: 300, vol: 0.12, attack: 0.005 });
      const n = 3 + (Math.random() * 3 | 0);
      for (let i = 0; i < n; i++) drop(t + rnd(0.05, 0.35), rnd(0.03, 0.08), rnd(0.8, 1.4), rnd(-0.4, 0.4), master);
    },
    jump() { if (ctx && !sample('jump', { vol: 0.35, rate: rnd(0.95, 1.1) })) burst({ dur: 0.13, f0: 500, f1: 1500, Q: 1.2, vol: 0.06, attack: 0.02 }); },
    land() {
      if (!ctx) return;
      const t = now();
      if (sample('land', { t, vol: 0.5, rate: rnd(0.94, 1.06) })) return;
      burst({ t, dur: 0.06, type: 'bandpass', f0: 1100, Q: 0.9, vol: 0.09 }); // a shoe scuff
      burst({ t, dur: 0.05, type: 'lowpass', f0: 500, vol: 0.07 });
    },
    slide() {
      if (!ctx) return;
      const t = now();
      if (sample('roll', { t, vol: 0.5, rate: rnd(0.95, 1.08) })) return;
      burst({ t, dur: 0.36, f0: 1900, f1: 800, Q: 0.7, vol: 0.13, attack: 0.02 });
      burst({ t, dur: 0.3, type: 'highpass', f0: 4000, vol: 0.035, attack: 0.03 });
    },
    coin() {
      if (!ctx) return;
      const t = now();
      if (sample('coin', { t, vol: 0.45, rate: rnd(0.95, 1.08) })) return;
      burst({ t, dur: 0.05, type: 'highpass', f0: 5000, vol: 0.05 }); // purse rattle
      bell(1568, t + 0.02, 0.09, 0.45, -0.1);
      bell(2093, t + 0.09, 0.08, 0.6, 0.1);
    },
    pickup() { // a quick clack and a breath of air
      if (!ctx) return;
      const t = now();
      if (sample('pickup', { t, vol: 0.45, rate: rnd(0.95, 1.05) })) return;
      burst({ t, dur: 0.03, type: 'bandpass', f0: 2400, Q: 3, vol: 0.12, attack: 0.001 });
      burst({ t: t + 0.01, dur: 0.12, f0: 900, f1: 3000, Q: 1, vol: 0.06, attack: 0.01 });
    },
    // A room cleared: a deep hit and a rising swell (impact, not chimes).
    // CRT switching on: a static burst and a thin rising whine
    tvOn() {
      if (!ctx) return;
      const t = now();
      if (sample('tvOn', { t, vol: 0.4 })) return;
      burst({ t, dur: 0.22, type: 'bandpass', f0: 3000, f1: 1200, Q: 0.7, vol: 0.12, attack: 0.002 });
      tone({ t, f0: 6000, f1: 15000, dur: 0.35, type: 'sine', vol: 0.012 });
      tone({ t, f0: 60, f1: 120, dur: 0.12, vol: 0.12, attack: 0.002 });
    },
    // CRT switching off: a falling blip, a soft thump, the static dying
    tvOff() {
      if (!ctx) return;
      const t = now();
      if (sample('tvOff', { t, vol: 0.45 })) return;
      tone({ t, f0: 900, f1: 60, dur: 0.3, type: 'sine', vol: 0.07 });
      tone({ t: t + 0.02, f0: 110, f1: 40, dur: 0.25, vol: 0.18, attack: 0.002 });
      burst({ t, dur: 0.4, type: 'lowpass', f0: 4000, f1: 200, vol: 0.06, attack: 0.002 });
    },
    clear() {
      if (!ctx) return;
      const t = now();
      if (sample('clear', { t, vol: 0.7 })) return;
      tone({ t, f0: 70, f1: 40, dur: 0.5, vol: 0.4, attack: 0.003 });
      burst({ t, dur: 0.18, type: 'lowpass', f0: 1800, f1: 200, vol: 0.25, out: crunch, attack: 0.001 });
      burst({ t: t + 0.05, dur: 0.6, f0: 300, f1: 2400, Q: 1.5, vol: 0.06, attack: 0.3 });
    },
    suspicious() {
      if (!ctx) return;
      const t = now();
      tone({ t, f0: 440, f1: 470, dur: 0.1, type: 'triangle', vol: 0.06 });
      tone({ t: t + 0.11, f0: 523, f1: 600, dur: 0.16, type: 'triangle', vol: 0.07 });
    },
    // Missile lock-on: three fast rising beeps, the last one held (the launch follows 0.5 s later)
    lockOn() {
      if (!ctx) return;
      const t = now();
      if (has('beep')) { for (let i = 0; i < 3; i++) sample('beep', { t: t + i * 0.12, vol: 0.3, rate: 1 + i * 0.17 }); return; }
      for (let i = 0; i < 3; i++) tone({ t: t + i * 0.12, f0: 1320 + i * 220, f1: 1320 + i * 220, dur: i === 2 ? 0.2 : 0.07, type: 'square', vol: 0.05, lp: 6000 });
    },
    // Alert sting (short): a thump, a noise hit, and a dissonant stab that closes down fast.
    alert() {
      if (!ctx) return;
      const t = now();
      if (sample('alert', { t, vol: 0.95, rate: rnd(0.97, 1.03), out: master })) return;
      tone({ t, f0: 90, f1: 40, dur: 0.28, vol: 0.32 });
      burst({ t, dur: 0.14, type: 'lowpass', f0: 2600, f1: 400, vol: 0.2 });
      for (const [f, p] of [[466, -0.3], [494, 0.3], [698, 0]]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        const lp = filt('lowpass', 4000, 2); lp.frequency.setValueAtTime(4000, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.3);
        const g = gain(0); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.065, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
        chain(o, lp, g, panner(p), master); o.start(t); o.stop(t + 0.38);
      }
      tone({ t: t + 0.015, f0: 2637, f1: 2490, dur: 0.12, type: 'square', vol: 0.022, lp: 5000 });
    },

    // ---- combat one-shots ----
    // Slash: a metal scrape sweeping up,
    // a ringing blade (inharmonic partials, two of them detuned so they shimmer), and a thin air cut. Nothing low.
    slash() {
      if (!ctx) return;
      const t = now(), p = rnd(-0.25, 0.25), up = rnd(0.96, 1.08);
      if (has('bladeAir')) { // recorded: steel cutting the air, with the blade's ring on top
        sample('bladeAir', { t, vol: 0.8, rate: up, pan: p });
        sample('bladeRing', { t: t + 0.015, vol: 0.32, rate: rnd(0.97, 1.05), pan: p });
        burst({ t, dur: 0.012, type: 'highpass', f0: 6000, vol: 0.14, pan: p, attack: 0.0005 }); // the edge tick, kept
        return;
      }
      burst({ t, dur: 0.012, type: 'highpass', f0: 6000, vol: 0.3, pan: p, attack: 0.0005 }); // the edge: a hard tick
      burst({ t, dur: 0.09, f0: 2200 * up, f1: 7800 * up, Q: 6, vol: 0.28, pan: p, attack: 0.002 }); // the scrape out of the sheath
      burst({ t: t + 0.01, dur: 0.12, type: 'highpass', f0: 5200, vol: 0.12, pan: -p, attack: 0.004 }); // air
      const f = 3150 * up;
      for (const [r, v, d] of [[1, 0.1, 0.42], [1.006, 0.07, 0.42], [1.58, 0.06, 0.3], [2.31, 0.04, 0.2], [3.07, 0.025, 0.12]]) {
        tone({ t: t + 0.035, f0: f * r, f1: f * r * 0.985, dur: d, vol: v, pan: p, attack: 0.0015 });
      }
    },
    // Kill: a clean slice (a hiss that snaps shut) and then the guts: a wet squelch and a spatter of small splats as
    // the body opens. No thump, no coin dings.
    kill() {
      if (!ctx) return;
      const t = now(), p = rnd(-0.2, 0.2);
      if (has('flesh')) { // recorded: the blade going in, then the squirt
        sample('flesh', { t, vol: 0.75, rate: rnd(0.95, 1.1), pan: p });
        gore(t + 0.02, 1.1, p);
        return;
      }
      burst({ t, dur: 0.045, type: 'highpass', f0: 3800, vol: 0.34, pan: p, attack: 0.001 }); // the slice
      burst({ t, dur: 0.07, f0: 6000, f1: 2600, Q: 3, vol: 0.12, pan: p, attack: 0.001 });
      gore(t + 0.012, 1, p);
    },
    // Gore on its own (bodies landing, a cut half spurting): smaller.
    splat(v = 0.5) { if (ctx) gore(now(), v, rnd(-0.3, 0.3)); },
    // Zap: a live floor takes someone. Crackling arcs over a mains buzz.
    zap() {
      if (!ctx) return;
      const t = now();
      if (sample('zap', { t, vol: 0.6, rate: rnd(0.95, 1.05) })) return;
      for (let i = 0; i < 7; i++) burst({ t: t + i * rnd(0.018, 0.04), dur: rnd(0.015, 0.035), type: 'highpass', f0: rnd(2500, 5000), vol: rnd(0.08, 0.16), pan: rnd(-0.3, 0.3), attack: 0.001 });
      tone({ t, f0: 100, dur: 0.32, type: 'sawtooth', vol: 0.07, lp: 2200 });
      tone({ t, f0: 150, dur: 0.28, type: 'square', vol: 0.04, lp: 1600 });
    },
    // Gunshot: loud and hard. A crack, a clipped blast through the crunch bus and a room
    // tail. A world sound, so it pitches down in time slow.
    // ev: the 'shoot' event (ev.pellets = a shotgunner). Recorded takes.
    gunshot(ev) {
      if (!ctx) return;
      const t = now(), q = tk(), L = 1 / Math.sqrt(q), p = rnd(-0.3, 0.3);
      const set = ev && ev.pellets && has('shotgun') ? 'shotgun' : 'gun';
      if (has(set)) {
        sample(set, { t, vol: set === 'shotgun' ? 1.0 : 0.9, rate: rnd(0.95, 1.05), pan: p });
        tone({ t, f0: 110 * q, f1: 45 * q, dur: 0.12 * L, vol: 0.18, pan: p }); // a little chest thump under the take
        return;
      }
      burst({ t, dur: 0.035 * L, type: 'highpass', f0: 3000 * q, vol: 0.55, pan: p, attack: 0.0008 });
      burst({ t, dur: 0.07 * L, type: 'bandpass', f0: 1400 * q, Q: 0.8, vol: 0.5, pan: p, out: crunch, attack: 0.0008 });
      burst({ t, dur: 0.28 * L, type: 'lowpass', f0: 2400 * q, f1: 220 * q, vol: 0.42, pan: p, out: crunch, attack: 0.001 });
      tone({ t, f0: 150 * q, f1: 50 * q, dur: 0.16 * L, vol: 0.3, pan: p });
      burst({ t: t + 0.03 * L, dur: 0.6 * L, f0: 900 * q, f1: 200 * q, Q: 0.5, vol: 0.09, pan: -p, attack: 0.015 }); // room tail
    },
    // Deflect: a bullet hit back off the blade. A hard crack, a heavy clang body and a bright ringing ping on top,
    // with a short ricochet whine. Loud on purpose: the best moment in the game.
    deflect() {
      if (!ctx) return;
      const t = now(), f = rnd(2050, 2250), p = rnd(-0.2, 0.2);
      if (has('clang')) { // recorded: steel on steel and the round whining off
        sample('clang', { t, vol: 0.9, rate: rnd(0.95, 1.05), pan: p });
        sample('ricochet', { t: t + 0.02, vol: 0.4, rate: rnd(0.95, 1.1), pan: -p });
        return;
      }
      burst({ t, dur: 0.025, type: 'highpass', f0: 3500, vol: 0.45, pan: p, attack: 0.0007 });
      burst({ t, dur: 0.12, type: 'bandpass', f0: 900, Q: 1.2, vol: 0.32, pan: p, out: crunch, attack: 0.0008 });
      tone({ t, f0: 180, f1: 90, dur: 0.12, vol: 0.28, pan: p });
      for (const [r, v, d] of [[1, 0.16, 0.9], [1.004, 0.1, 0.9], [2.76, 0.08, 0.5], [4.1, 0.05, 0.3], [5.9, 0.03, 0.18]]) {
        tone({ t, f0: f * r, dur: d, vol: v, attack: 0.0008, pan: p + rnd(-0.1, 0.1) });
      }
      tone({ t: t + 0.03, f0: 3400, f1: 1700, dur: 0.22, type: 'sawtooth', vol: 0.03, lp: 7000, pan: -p }); // ricochet whine
    },
    // Time slow in: a deep whoosh falling away, a sub drop, then two heartbeat thumps.
    slowIn() {
      if (!ctx) return;
      const t = now();
      if (has('slowIn')) { // recorded: a deep slow-down sweep, then the heartbeat (on master: they don't slow themselves)
        sample('slowIn', { t, vol: 0.55, out: master });
        sample('heartbeat', { t: t + 0.25, vol: 0.6, out: master });
        return;
      }
      burst({ t, dur: 0.7, type: 'lowpass', f0: 5000, f1: 160, Q: 2.5, vol: 0.3, attack: 0.01 });
      burst({ t, dur: 0.35, f0: 3000, f1: 400, Q: 1, vol: 0.08 });
      tone({ t, f0: 240, f1: 38, dur: 0.75, vol: 0.32, attack: 0.01 });
      tone({ t, f0: 480, f1: 70, dur: 0.5, type: 'sawtooth', vol: 0.04, lp: 900 });
      for (const [d, v] of [[0.32, 0.45], [0.5, 0.3]]) tone({ t: t + d, f0: 70, f1: 34, dur: 0.18, vol: v, attack: 0.004 });
    },
    // Time slow out: a reversed whoosh that swells up and snaps shut.
    slowOut() {
      if (!ctx) return;
      const t = now(), d = 0.24;
      if (sample('slowOut', { t, vol: 0.55, out: master })) return;
      const s = ctx.createBufferSource(); s.buffer = white;
      const f = filt('bandpass', 300, 1.2); f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(5500, t + d);
      const g = gain(0); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + d); g.gain.linearRampToValueAtTime(0, t + d + 0.012);
      chain(s, f, g, master); s.start(t, rnd(0, 1.5), d + 0.05);
      tone({ t, f0: 50, f1: 260, dur: d + 0.01, vol: 0.14, attack: d * 0.9 });
      burst({ t: t + d, dur: 0.03, type: 'highpass', f0: 3500, vol: 0.18, attack: 0.001 }); // the snap
      tone({ t: t + d, f0: 1900, f1: 1400, dur: 0.06, type: 'triangle', vol: 0.05 });
    },
    // Death: a crunched impact, a falling growl, the world (music and rain) ducking out and back.
    death() {
      if (!ctx) return;
      const t = now();
      if (has('bodyfall')) {
        sample('flesh', { t, vol: 0.7, rate: rnd(0.9, 1.0) });
        gore(t + 0.01, 1.2, 0);
        sample('bodyfall', { t: t + 0.08, vol: 0.6 });
        world.gain.cancelScheduledValues(t); world.gain.setTargetAtTime(0.2, t, 0.05); world.gain.setTargetAtTime(1, t + 0.9, 0.35);
        setChase(false);
        return;
      }
      tone({ t, f0: 110, f1: 30, dur: 0.6, vol: 0.5 });
      burst({ t, dur: 0.35, type: 'lowpass', f0: 3000, f1: 200, vol: 0.4, out: crunch, attack: 0.001 });
      tone({ t: t + 0.02, f0: 320, f1: 55, dur: 0.9, type: 'sawtooth', vol: 0.12, lp: 1300 });
      gore(t + 0.01, 1.2, 0);
      world.gain.cancelScheduledValues(t);
      world.gain.setTargetAtTime(0.2, t, 0.05);
      world.gain.setTargetAtTime(1, t + 0.9, 0.35);
      setChase(false);
    },
    // The Ronin's time-slow tell: a sharp intake of air and a low pulse, 0.15 s (no bell).
    roninTell() {
      if (!ctx) return;
      const t = now();
      if (sample('roninTell', { t, vol: 0.75 })) return; // a blade drawn, about 0.5 s of rising scrape: the tell by ear
      burst({ t, dur: 0.12, f0: 6000, f1: 1800, Q: 2, vol: 0.18, attack: 0.005 });
      tone({ t, f0: 90, f1: 55, dur: 0.18, type: 'sine', vol: 0.35 });
      tone({ t, f0: 520, f1: 1900, dur: 0.48, type: 'sawtooth', vol: 0.09 }); // a rising whine across the whole 0.5 s tell, learnable by ear
    },
    // A missile leaving the tube: a hard pop, then a rising hiss of burning fuel.
    missile() {
      if (!ctx) return;
      const t = now();
      if (sample('missile', { t, vol: 0.6 })) return;
      burst({ t, dur: 0.05, type: 'lowpass', f0: 900, Q: 1, vol: 0.35, attack: 0.001 });
      burst({ t: t + 0.02, dur: 0.45, f0: 900, f1: 3800, Q: 1.5, vol: 0.16, attack: 0.03 });
    },
    // A missile going off: a thick boom with grit on top.
    boom() {
      if (!ctx) return;
      const t = now();
      if (sample('boom', { t, vol: 1.0, rate: rnd(0.95, 1.05) })) return;
      tone({ t, f0: 120, f1: 38, dur: 0.35, type: 'sine', vol: 0.5 });
      burst({ t, dur: 0.3, type: 'lowpass', f0: 1800, f1: 300, Q: 0.8, vol: 0.4, attack: 0.002 });
    },
    // Rewind: the tape whirring backward, pitch climbing, for d seconds.
    rewind(d = 0.5) {
      if (!ctx) return;
      const t = now();
      if (has('rewind')) { // recorded tape rewind, sped up to fit d
        const buf = smp.rewind, s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = Math.max(1, buf.duration / Math.max(0.15, d));
        const g = gain(0.45); g.gain.setValueAtTime(0.45, t + Math.max(0.05, d - 0.06)); g.gain.linearRampToValueAtTime(0, t + d);
        chain(s, g, master); s.start(t); s.stop(t + d + 0.02);
        return;
      }
      burst({ t, dur: d, f0: 600, f1: 4200, Q: 4, vol: 0.12, attack: 0.02, out: master });
      tone({ t, f0: 220, f1: 1300, dur: d, type: 'sawtooth', vol: 0.035, lp: 2500, out: master });
    },
    // Glitch: the replay jumping over a Sandevistan stretch, like a CRT tape skipping. A hard digital
    // click, a stutter of bit-crushed buzz chopped into 12-30 ms slices at random pitches, a falling square chirp and a
    // short burst of hiss. d is roughly how long it lasts (s). Not on the sfx bus: it never slows or reverbs.
    glitch(d = 0.28) {
      if (!ctx) return;
      const t = now();
      if (sample('glitch', { t, vol: 0.45, rate: rnd(0.95, 1.1), out: master })) return; // recorded digital glitch takes
      burst({ t, dur: 0.01, type: 'highpass', f0: 2500, vol: 0.3, attack: 0.0004, out: master }); // the cut
      let x = 0.012;
      while (x < d) {
        const sl = rnd(0.012, 0.03), f = [110, 220, 440, 880, 1760, 3520][(Math.random() * 6) | 0] * rnd(0.97, 1.03);
        if (Math.random() < 0.75) tone({ t: t + x, f0: f, dur: sl, type: 'square', vol: rnd(0.04, 0.08), lp: 6000, attack: 0.0008, out: master });
        if (Math.random() < 0.5) burst({ t: t + x, dur: sl, f0: rnd(1500, 6000), Q: 3, vol: rnd(0.05, 0.12), attack: 0.0008, out: master });
        x += sl + (Math.random() < 0.3 ? rnd(0.008, 0.02) : 0); // a few dropouts
      }
      tone({ t, f0: 1400, f1: 90, dur: d, type: 'square', vol: 0.035, lp: 3000, out: master }); // the tape slewing
      burst({ t: t + d * 0.6, dur: d * 0.6, type: 'highpass', f0: 4000, vol: 0.07, attack: 0.004, out: master }); // static
    },
    // Dash: a short burst of air. kind 'roll' (main.js passes the event type) is a body rolling on the ground.
    dash(kind) {
      if (!ctx) return;
      const t = now(), p = rnd(-0.2, 0.2);
      if (kind === 'roll' && sample('roll', { t, vol: 0.5, rate: rnd(0.95, 1.1), pan: p })) return;
      if (sample('dash', { t, vol: 0.4, rate: rnd(0.95, 1.08), pan: p })) return;
      burst({ t, dur: 0.12, f0: 700, f1: 2600, Q: 1.1, vol: 0.2, pan: p, attack: 0.004 });
      burst({ t, dur: 0.09, type: 'highpass', f0: 3500, vol: 0.06, pan: -p });
      tone({ t, f0: 180, f1: 90, dur: 0.07, vol: 0.1 });
    },
    // Meter empty: a two-note warning blip.
    emptyMeter() {
      if (!ctx) return;
      const t = now();
      if (sample('powerDown', { t, vol: 0.35, out: master })) return;
      tone({ t, f0: 880, dur: 0.07, type: 'square', vol: 0.06, lp: 3500, attack: 0.002 });
      tone({ t: t + 0.09, f0: 587, dur: 0.11, type: 'square', vol: 0.06, lp: 3000, attack: 0.002 });
    },
    caught() {
      if (!ctx) return;
      const t = now();
      if (has('caught')) { sample('caught', { t, vol: 0.6 }); setChase(false); return; }
      tone({ t, f0: 300, f1: 70, dur: 0.7, type: 'sawtooth', vol: 0.12, lp: 1200 });
      tone({ t, f0: 90, f1: 40, dur: 0.4, vol: 0.3 });
      setChase(false);
    },

    // Test hooks: the graph's state, and the output level (RMS after volume and mute, 0 when muted, silent or suspended).
    debug() {
      return {
        ctx: ctx ? ctx.state : 'none', room: room.id, chase, chaseLive, muted, volume, hum: currentHum(), muffle: room.muffle,
        music: musicOn, track: trackState, samples: samplesState, sampleCount: Object.keys(smp).length, scene, tracks: Object.fromEntries(Object.entries(tr).map(([k, v]) => [k, v.state + (v.src ? '+playing' : '')])), slowWet: slowSend ? slowSend.gain.value : 0, musicStep: mStep, timeScale: kTarget, tape: kS, lowpass: tapeLP ? tapeLP.frequency.value : 0,
      };
    },
    meter() {
      if (!ctx) return 0;
      if (!analyser) { analyser = ctx.createAnalyser(); analyser.fftSize = 1024; muteGain.connect(analyser); return 0; }
      const d = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(d);
      let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
      return Math.sqrt(s / d.length);
    },
  };
  // Replays: every one-shot below reports itself to audio.onSfx(name, args, time) when one is set, so the replay can record the
  // calls and fire them again with audio[name](...args) in sync. The Sandevistan in/out sounds are left out on purpose.
  // While the replay re-fires sounds it should clear onSfx (or ignore what comes back) so they aren't recorded twice.
  audio.sfxNames = ['step', 'splash', 'jump', 'land', 'slide', 'coin', 'pickup', 'tvOn', 'tvOff', 'clear', 'suspicious',
    'lockOn', 'alert', 'slash', 'kill', 'splat', 'zap', 'gunshot', 'deflect', 'death', 'roninTell', 'missile', 'boom',
    'dash', 'emptyMeter', 'caught'];
  audio.onSfx = null;
  for (const name of audio.sfxNames) {
    const fn = audio[name];
    if (typeof fn !== 'function') continue;
    audio[name] = function (...args) {
      if (audio.onSfx) { try { audio.onSfx(name, args.map((a) => (a && typeof a === 'object' ? { pellets: a.pellets } : a)), ctx ? ctx.currentTime : 0); } catch (e) { /* a bad hook never breaks the sound */ } }
      return fn.apply(audio, args);
    };
  }
  window.__audio = audio;
  return audio;
}
