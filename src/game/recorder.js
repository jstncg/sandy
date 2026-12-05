// Cmd+R (or F9) records the game: a 1920x1080 copy of each frame at 60 fps plus the game's own sound, saved to Downloads when
// Cmd+R (or F9) is pressed again. The copy keeps the encoder at a size every browser handles (a full-screen Retina canvas is too
// big for some H.264 encoders, which then hand back an empty file). Only a small red dot shows while recording, and it
// is a page element, so it isn't in the video.
const TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const OW = 1920, OH = 1080;

export function initRecorder(canvas, audio) {
  const off = { frame() {} };
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return off;
  let rec = null, chunks = [], dot = null, copy = null, c2 = null;
  const start = (types = TYPES) => {
    copy = document.createElement('canvas'); copy.width = OW; copy.height = OH;
    c2 = copy.getContext('2d'); c2.fillStyle = '#000'; c2.fillRect(0, 0, OW, OH);
    const stream = copy.captureStream(60);
    const sound = audio.recordTap && audio.recordTap();
    if (sound) for (const t of sound.getAudioTracks()) stream.addTrack(t.clone());
    const type = types.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    chunks = [];
    rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 16e6, audioBitsPerSecond: 192e3 } : {});
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onerror = (e) => console.warn('recorder error', e.error || e);
    rec.onstop = () => {
      for (const t of stream.getTracks()) t.stop();
      const mime = rec.mimeType || type || 'video/webm', blob = new Blob(chunks, { type: mime });
      chunks = []; rec = null; copy = null; c2 = null;
      if (!blob.size) { console.warn('recorder: nothing was recorded'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `sandy-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${mime.includes('mp4') ? 'mp4' : 'webm'}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    };
    rec.start(1000); // a chunk a second; the browser keeps big recordings on disk, not in memory
    const mine = rec;
    setTimeout(() => { // no data after 2.5 s: this encoder isn't working here, so start over as WebM
      if (rec !== mine || chunks.length || !type.includes('mp4')) return;
      rec.onstop = null; rec.stop(); for (const t of stream.getTracks()) t.stop(); rec = null; if (dot) dot.remove(); dot = null;
      start(TYPES.filter((t) => t.includes('webm')));
    }, 2500);
    dot = document.createElement('div');
    dot.style.cssText = 'position:fixed;top:10px;right:10px;width:10px;height:10px;border-radius:50%;background:#e22;pointer-events:none;z-index:9';
    document.body.appendChild(dot);
  };
  const stop = () => { if (dot) dot.remove(); dot = null; if (rec.state !== 'inactive') { rec.requestData(); rec.stop(); } };
  // capture phase + stopImmediatePropagation: Cmd+R must not reload the page or reach the game as R (rewind)
  addEventListener('keydown', (e) => {
    if (!(e.code === 'F9' || (e.metaKey && e.code === 'KeyR'))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    if (rec) stop(); else start();
  }, true);
  return {
    // called right after each frame is drawn, while the WebGL picture is still there to copy
    frame() {
      if (!c2) return;
      const s = Math.min(OW / canvas.width, OH / canvas.height), w = canvas.width * s, h = canvas.height * s;
      c2.drawImage(canvas, (OW - w) / 2, (OH - h) / 2, w, h);
    },
  };
}
