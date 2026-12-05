// F9 records the game: the canvas at 60 fps plus the game's own sound, saved to Downloads when F9 is pressed again.
// Only a small red dot shows while recording, and it is a page element, so it isn't in the video.
const TYPES = ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'];

export function initRecorder(canvas, audio) {
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) return;
  let rec = null, chunks = [], dot = null;
  const start = () => {
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    const stream = canvas.captureStream(60);
    const sound = audio.recordTap && audio.recordTap();
    if (sound) for (const t of sound.getAudioTracks()) stream.addTrack(t.clone());
    chunks = [];
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 20e6, audioBitsPerSecond: 192e3 });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: rec.mimeType }), a = document.createElement('a');
      chunks = [];
      a.href = URL.createObjectURL(blob);
      a.download = `sandy-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${rec.mimeType.includes('mp4') ? 'mp4' : 'webm'}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      for (const t of stream.getTracks()) t.stop();
      rec = null;
    };
    rec.start(1000); // a chunk a second; the browser keeps big recordings on disk, not in memory
    dot = document.createElement('div');
    dot.style.cssText = 'position:fixed;top:10px;right:10px;width:10px;height:10px;border-radius:50%;background:#e22;pointer-events:none;z-index:9';
    document.body.appendChild(dot);
  };
  const stop = () => { if (dot) dot.remove(); dot = null; rec.stop(); };
  addEventListener('keydown', (e) => {
    if (e.code !== 'F9' || e.repeat) return;
    e.preventDefault();
    if (rec) stop(); else start();
  });
}
