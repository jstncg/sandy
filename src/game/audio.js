// Procedural Web Audio. No sound files, no libraries: every sound is noise, oscillators and envelopes.
//
// Graph:  rain bed + drops + neon hum -> amb (room muffle lowpass) -\
//         chase loop (drone + pulse)  -> chaseBus -------------------+-> master (volume) -> mute -> limiter -> out
//         one-shots (steps, splashes, coin, alert ...) -------------/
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
  let rainBus = null, hissGain = null, rumbleGain = null, humGain = null, humOsc = null, humOsc2 = null;
  let droneGain = null, droneFilter = null, droneA = null, droneB = null;
  let white = null, brown = null, drops = [], crackle = null, timer = 0;
  let room = { id: 'market', ...DEFAULT_AMB }, humLevel = null;
  let chase = false, chaseLive = false, nextBeat = 0, beatIdx = 0, nextDrop = 0, nextCrackle = 0;
  let volume = 0.8, muted = false, foot = 1;

  // Per-viewer preference only: mute and volume survive a reload when storage works.
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (s) { if (typeof s.volume === 'number') volume = Math.max(0, Math.min(1, s.volume)); muted = !!s.muted; }
  } catch (e) { /* storage blocked: defaults */ }
  const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify({ volume, muted })); } catch (e) { /* ignore */ } };

  const rnd = (a, b) => a + Math.random() * (b - a);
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
  function burst({ t = now(), dur, type = 'bandpass', f0, f1 = f0, Q = 1, vol, pan = 0, out = master, attack = 0.002 }) {
    if (!ctx) return;
    const s = ctx.createBufferSource(); s.buffer = white; s.playbackRate.value = rnd(0.9, 1.1);
    const f = filt(type, f0, Q);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    chain(s, f, g, panner(pan), out);
    s.start(t, rnd(0, 1.7), dur + 0.05);
  }
  // A pitched tone with an envelope and optional glide.
  function tone({ t = now(), dur, type = 'sine', f0, f1 = f0, vol, pan = 0, out = master, attack = 0.003, lp = 0 }) {
    if (!ctx) return;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (lp) chain(o, filt('lowpass', lp), g, panner(pan), out); else chain(o, g, panner(pan), out);
    o.start(t); o.stop(t + dur + 0.05);
  }
  // A small bell: inharmonic sine partials, higher ones fade first.
  function bell(f, t, vol, dur = 0.5, pan = 0) {
    tone({ t, f0: f, dur, vol, pan, attack: 0.002 });
    tone({ t, f0: f * 2.76, dur: dur * 0.45, vol: vol * 0.3, pan, attack: 0.001 });
    tone({ t, f0: f * 5.4, dur: dur * 0.2, vol: vol * 0.12, pan, attack: 0.001 });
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

    // ambience bus: everything here is muffled indoors
    muffle = filt('lowpass', room.muffle, 0.5);
    amb = gain(1);
    chain(amb, muffle, master);
    rainBus = gain(0);
    rainBus.connect(amb);

    // rain layer 1: broadband hiss, stereo (two decorrelated noise loops panned apart), slow gusts
    hissGain = gain(0.055);
    for (const [p, rate, off] of [[-0.6, 1, 0], [0.6, 0.93, 0.8]]) {
      chain(loopSrc(white, rate, off), filt('highpass', 1200, 0.5), filt('peaking', 4500, 0.8), panner(p), hissGain);
    }
    hissGain.connect(rainBus);
    const sheet = gain(0.05); // mid "sheet" of rain on pavement
    chain(loopSrc(white, 0.71, 0.3), filt('bandpass', 850, 0.6), sheet, rainBus);
    const gust = ctx.createOscillator(); gust.frequency.value = 0.07;
    const gustAmt = gain(0.02); chain(gust, gustAmt, hissGain.gain); gust.start();
    const gust2 = ctx.createOscillator(); gust2.frequency.value = 0.113;
    const gustAmt2 = gain(0.015); chain(gust2, gustAmt2, sheet.gain); gust2.start();

    // rain layer 2: low rumble (distant rain, traffic, the city)
    rumbleGain = gain(0.28);
    chain(loopSrc(brown, 1, 0), filt('lowpass', 160, 0.7), rumbleGain, rainBus);

    // neon hum: sawtooth at mains frequency, lowpassed, plus its second harmonic
    humGain = gain(0);
    humOsc = ctx.createOscillator(); humOsc.type = 'sawtooth'; humOsc.frequency.value = room.hz;
    humOsc2 = ctx.createOscillator(); humOsc2.type = 'sine'; humOsc2.frequency.value = room.hz * 2;
    chain(humOsc, filt('lowpass', 320, 1.5), humGain);
    chain(humOsc2, gain(0.6), humGain);
    humGain.connect(amb);
    humOsc.start(); humOsc2.start();

    // chase loop: minor-second drone (always running, silent until a chase) and a scheduled pulse
    chaseBus = gain(1); chaseBus.connect(master);
    droneGain = gain(0);
    droneFilter = filt('lowpass', 180, 4);
    droneA = ctx.createOscillator(); droneA.type = 'sawtooth'; droneA.frequency.value = 55;
    droneB = ctx.createOscillator(); droneB.type = 'sawtooth'; droneB.frequency.value = 58.27;
    droneA.connect(droneFilter); droneB.connect(droneFilter);
    chain(droneFilter, droneGain, chaseBus);
    droneA.start(); droneB.start();

    const t = ctx.currentTime;
    nextDrop = t + 0.2; nextCrackle = t + 1; nextBeat = t + 0.1;
    applyRoom(true);
    rainBus.gain.setTargetAtTime(room.rain, t, 1.2); // fade the rain in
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
        drop(nextDrop, rnd(0.04, 0.12), rnd(0.25, 0.45), rnd(-0.5, 0.5));
      } else {
        const close = Math.random() < 0.15; // now and then one lands right next to Kit
        drop(nextDrop, close ? rnd(0.09, 0.16) : rnd(0.015, 0.06), rnd(0.75, 1.3), rnd(-0.9, 0.9));
      }
      nextDrop += -Math.log(1 - Math.random()) / Math.max(0.5, room.drops);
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
    // chase pulse
    if (chaseLive) {
      if (nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + 0.02;
      while (nextBeat < ahead) {
        const step = PATTERN[beatIdx % PATTERN.length], t = nextBeat;
        if (step) tone({ t, f0: step === 2 ? 78 : 64, f1: 38, dur: 0.2, vol: step === 2 ? 0.34 : 0.18, out: chaseBus, attack: 0.004 });
        burst({ t, dur: 0.03, type: 'highpass', f0: 6500, vol: beatIdx % 2 ? 0.028 : 0.014, pan: beatIdx % 2 ? 0.3 : -0.3, out: chaseBus });
        if (beatIdx % 16 === 0) tone({ t, f0: 233, f1: 220, dur: BEAT * 7, type: 'sawtooth', vol: 0.025, out: chaseBus, attack: 0.05, lp: 900 });
        // drone filter opens on the accents
        if (step === 2) { droneFilter.frequency.setValueAtTime(420, t); droneFilter.frequency.setTargetAtTime(170, t, 0.08); }
        nextBeat += BEAT; beatIdx++;
      }
    }
  }

  function currentHum() { return humLevel == null ? room.hum : humLevel; }

  function applyRoom(instant) {
    if (!ctx) return;
    const t = ctx.currentTime, tc = instant ? 0.01 : 0.5;
    muffle.frequency.setTargetAtTime(room.muffle, t, tc);
    if (!instant) rainBus.gain.setTargetAtTime(room.rain, t, tc);
    humOsc.frequency.setTargetAtTime(room.hz, t, tc);
    humOsc2.frequency.setTargetAtTime(room.hz * 2, t, tc);
    humGain.gain.setTargetAtTime(currentHum() * 0.035, t, tc);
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
    if (e.code === 'KeyM' && !e.repeat) { setMuted(!muted); return; }
    if (!ctx || ctx.state !== 'running') start();
  });
  addEventListener('pointerdown', () => { if (!ctx || ctx.state !== 'running') start(); });

  const audio = {
    start, setRoom, setChase, setVolume, setMuted,
    toggleMute() { setMuted(!muted); return muted; },
    get volume() { return volume; },
    get muted() { return muted; },
    // Neon hum override (0..1) for room hooks, e.g. louder next to a sign. setRoom resets it to the room's level.
    hum(level) { humLevel = Math.max(0, Math.min(1, level)); if (ctx) humGain.gain.setTargetAtTime(humLevel * 0.035, ctx.currentTime, 0.1); },

    step(wet) {
      if (!ctx) return;
      const t = now(), side = (foot = -foot) * 0.08;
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
      burst({ t, dur: 0.28, f0: 2800, f1: 600, Q: 0.8, vol: 0.28 });
      burst({ t, dur: 0.4, type: 'lowpass', f0: 900, f1: 300, vol: 0.12, attack: 0.005 });
      const n = 3 + (Math.random() * 3 | 0);
      for (let i = 0; i < n; i++) drop(t + rnd(0.05, 0.35), rnd(0.03, 0.08), rnd(0.8, 1.4), rnd(-0.4, 0.4), master);
    },
    jump() { if (ctx) burst({ dur: 0.13, f0: 500, f1: 1500, Q: 1.2, vol: 0.06, attack: 0.02 }); },
    land() {
      if (!ctx) return;
      const t = now();
      tone({ t, f0: 110, f1: 45, dur: 0.12, vol: 0.22 });
      burst({ t, dur: 0.07, type: 'lowpass', f0: 700, vol: 0.12 });
    },
    slide() {
      if (!ctx) return;
      const t = now();
      burst({ t, dur: 0.36, f0: 1900, f1: 800, Q: 0.7, vol: 0.13, attack: 0.02 });
      burst({ t, dur: 0.3, type: 'highpass', f0: 4000, vol: 0.035, attack: 0.03 });
    },
    coin() {
      if (!ctx) return;
      const t = now();
      burst({ t, dur: 0.05, type: 'highpass', f0: 5000, vol: 0.05 }); // purse rattle
      bell(1568, t + 0.02, 0.09, 0.45, -0.1);
      bell(2093, t + 0.09, 0.08, 0.6, 0.1);
    },
    pickup() {
      if (!ctx) return;
      const t = now();
      [784, 988, 1175, 1568, 1976].forEach((f, i) => bell(f, t + i * 0.065, 0.075, 0.6, (i - 2) * 0.12));
      for (const f of [392, 494, 587]) tone({ t: t + 0.05, f0: f, dur: 1.1, type: 'triangle', vol: 0.03, attack: 0.08 });
    },
    suspicious() {
      if (!ctx) return;
      const t = now();
      tone({ t, f0: 440, f1: 470, dur: 0.1, type: 'triangle', vol: 0.06 });
      tone({ t: t + 0.11, f0: 523, f1: 600, dur: 0.16, type: 'triangle', vol: 0.07 });
    },
    // Alert sting: low boom, a noise hit, and a dissonant stab that closes down.
    alert() {
      if (!ctx) return;
      const t = now();
      tone({ t, f0: 85, f1: 34, dur: 0.55, vol: 0.4 });
      burst({ t, dur: 0.25, type: 'lowpass', f0: 2400, f1: 300, vol: 0.25 });
      for (const [f, p] of [[466, -0.3], [494, 0.3], [698, 0]]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        const lp = filt('lowpass', 3500, 2); lp.frequency.setValueAtTime(3500, t); lp.frequency.exponentialRampToValueAtTime(400, t + 0.6);
        const g = gain(0); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
        chain(o, lp, g, panner(p), master); o.start(t); o.stop(t + 0.75);
      }
      tone({ t: t + 0.02, f0: 2637, f1: 2490, dur: 0.25, type: 'square', vol: 0.025, lp: 5000 });
    },
    caught() {
      if (!ctx) return;
      const t = now();
      tone({ t, f0: 300, f1: 70, dur: 0.7, type: 'sawtooth', vol: 0.12, lp: 1200 });
      tone({ t, f0: 90, f1: 40, dur: 0.4, vol: 0.3 });
      setChase(false);
    },

    // Test hooks: the graph's state, and the output level (RMS after volume and mute, 0 when muted, silent or suspended).
    debug() {
      return { ctx: ctx ? ctx.state : 'none', room: room.id, chase, chaseLive, muted, volume, hum: currentHum(), muffle: room.muffle };
    },
    meter() {
      if (!ctx) return 0;
      if (!analyser) { analyser = ctx.createAnalyser(); analyser.fftSize = 1024; muteGain.connect(analyser); return 0; }
      const d = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(d);
      let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
      return Math.sqrt(s / d.length);
    },
  };
  window.__audio = audio;
  return audio;
}
