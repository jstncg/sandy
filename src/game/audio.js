// Procedural Web Audio: rain bed, neon hum, footsteps, splashes, coins, alert sting. No sound files.
export function createAudio() {
  let ctx = null, master = null, rainGain = null, humGain = null;
  function start() {
    if (ctx) { ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination);
    // rain: filtered noise, two bands
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.5 + last * 3; }
    for (const [type, freq, gain] of [['lowpass', 900, 0.22], ['bandpass', 5200, 0.05]]) {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.playbackRate.value = type === 'lowpass' ? 1 : 1.3;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(f); f.connect(g); g.connect(master); src.start();
      if (!rainGain) rainGain = g;
    }
    // neon hum
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 60;
    const hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 180;
    humGain = ctx.createGain(); humGain.gain.value = 0;
    o.connect(hf); hf.connect(humGain); humGain.connect(master); o.start();
  }
  function blip(freq, dur, type = 'square', vol = 0.15, slide = 0) {
    if (!ctx) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, freq, vol) {
    if (!ctx) return;
    const t = ctx.currentTime, n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = ctx.createBufferSource(); s.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2;
    const g = ctx.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(master); s.start();
  }
  return {
    start,
    step(wet) { noise(0.05, wet ? 1800 : 700, wet ? 0.25 : 0.08); },
    splash() { noise(0.18, 2400, 0.35); },
    jump() { noise(0.06, 900, 0.1); },
    land() { noise(0.08, 500, 0.18); },
    slide() { noise(0.3, 1400, 0.18); },
    coin() { blip(1320, 0.08, 'square', 0.08); setTimeout(() => blip(1760, 0.12, 'square', 0.07), 70); },
    pickup() { [660, 880, 1100, 1320].forEach((f, i) => setTimeout(() => blip(f, 0.12, 'triangle', 0.12), i * 70)); },
    suspicious() { blip(520, 0.12, 'triangle', 0.08, 120); },
    alert() { blip(220, 0.35, 'sawtooth', 0.12, 260); noise(0.2, 300, 0.2); },
    caught() { blip(300, 0.6, 'sawtooth', 0.15, -220); },
    hum(level) { if (humGain) humGain.gain.setTargetAtTime(Math.min(0.05, level * 0.05), ctx.currentTime, 0.1); },
  };
}
