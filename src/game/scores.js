// Speedrun leaderboard (Justin, Dec 4: "people can sign up with a username and then they will appear on the
// scoreboard", "a global leaderboard everytime", then "it should just be a timer for speed. theres no score"). Pick a
// name once on the title (no password: the server hands back a token kept in localStorage), every stage start opens a
// run on the server, every stage clear sends its time, and the boards show on the title, each stage's results card and
// the end card. The only number in play is the clock, top left.
// The API is worker/index.js on the same origin. With no server (local file server, tests) it all quietly says OFFLINE.
// ?scoresmock fills the boards with made-up rows (mockups and UI tests), ?signup shows the sign-up box under ?test.
import { NAME_MAX, cleanName, nameProblem } from './names.js';

export const STAGE_COUNT = 6; // 1-4 the districts, 5 the Collector, 6 the ??? (the Ronin), as worker/index.js
const KEY = 'sandy-player', SKIP = 'sandy-signup-skipped';
const MAG = [255, 110, 210], WHITE = [235, 230, 225], DIM = [140, 135, 150], YEL = [255, 210, 90], RED = [255, 70, 80];
const TEAL = [90, 230, 220], GOLD = [255, 205, 110], PANEL = [8, 7, 12];

export const ordinal = (n) => n + ((n % 100 >= 11 && n % 100 <= 13) ? 'TH' : ['TH', 'ST', 'ND', 'RD'][n % 10] || 'TH');
export function fmtClock(ms) {
  if (!(ms >= 0)) return '--:--';
  const s = Math.floor(ms / 1000), cs = Math.floor((ms % 1000) / 100);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, '0');
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + ss : m + ':' + ss + '.' + cs;
}

export function createScores(params) {
  const mock = params.has('scoresmock'), test = params.has('test');
  const S = {
    me: load(), status: 'idle', entry: null, overall: null, stage: {}, run: null, last: null, err: null,
    skipped: (() => { try { return !!localStorage.getItem(SKIP); } catch (e) { return false; } })(),
  };
  if (mock) mockBoards(S);
  function load() { try { const p = JSON.parse(localStorage.getItem(KEY) || 'null'); return p && p.name && p.token ? p : null; } catch (e) { return null; } }
  function save() { try { if (S.me) localStorage.setItem(KEY, JSON.stringify(S.me)); else localStorage.removeItem(KEY); } catch (e) { /* storage off */ } }
  async function call(path, body) {
    if (mock) return mockCall(S, path, body);
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch('/api/' + path, body
        ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal }
        : { headers: S.me ? { 'x-sandy-token': S.me.token } : {}, signal: ctl.signal });
      const ct = r.headers.get('content-type') || '';
      if (!ct.includes('json')) return { offline: true };
      const j = await r.json();
      return r.ok ? j : { error: j.error || 'ERROR', code: r.status };
    } catch (e) { return { offline: true }; } finally { clearTimeout(t); }
  }

  // ---------- boards ----------
  async function refreshOverall() { const j = await call('board'); if (j.offline) S.status = 'offline'; else if (!j.error) { S.overall = j; S.status = 'ok'; } }
  async function refreshStage(n) { const j = await call('board?stage=' + n); if (!j.offline && !j.error) S.stage[n] = j; }
  // the LEADERBOARD page (Justin, Dec 5): the full run and every stage's board, the Collector and ??? included
  function refreshAll() { refreshOverall(); for (let n = 1; n <= STAGE_COUNT; n++) refreshStage(n); }
  // the record on one board, for the page's list: the fastest full run (all stages) or the stage's fastest time
  function record(key) {
    if (key === 'run') { const O = S.overall, r = O && O.top && O.top[0]; return r && r.stages >= (O.stages || 5) ? r.time : null; }
    const B = S.stage[key], r = B && B.time && B.time[0]; return r ? r.time : null;
  }

  // ---------- runs ----------
  function startRun(stage) {
    S.run = null; S.last = null;
    if (!S.me) return;
    const run = { stage, id: null };
    S.run = run;
    call('start', { token: S.me.token, stage }).then((j) => { if (j.run) run.id = j.run; if (j.code === 401) signedOut(); });
    refreshStage(stage);
  }
  // A cleared stage. r: { timeMs }. The card shows "sending" until the board comes back.
  function finishRun(stage, r) {
    const last = { stage, ...r, state: S.me ? 'sending' : 'nosignup', best: null };
    S.last = last;
    const run = S.run; S.run = null;
    if (!S.me) { refreshStage(stage); return; }
    if (!run || run.stage !== stage || !run.id) { last.state = mock ? 'sent' : 'offline'; refreshStage(stage); return; }
    call('finish', { token: S.me.token, run: run.id, stage, time: Math.round(r.timeMs) }).then((j) => {
      if (j.offline) { last.state = 'offline'; return; }
      if (j.error) { last.state = 'rejected'; last.err = j.error; if (j.code === 401) signedOut(); refreshStage(stage); return; }
      last.state = 'sent'; if (j.board) S.stage[stage] = j.board;
      refreshOverall();
    });
  }
  function signedOut() { S.me = null; save(); }

  // ---------- sign-up box ----------
  function needsSignup() { return !S.me && !S.skipped && (!test || params.has('signup')); }
  function openEntry(mode) { S.entry = { mode: mode || (S.me ? 'rename' : 'signup'), text: S.me && mode !== 'signup' ? S.me.name : '', err: null, busy: false, t: 0, sel: 0 }; }
  function closeEntry(skipped) {
    if (skipped && !S.me) { S.skipped = true; try { localStorage.setItem(SKIP, '1'); } catch (e) { /* storage off */ } }
    S.entry = null;
  }
  async function submitEntry() {
    const E = S.entry;
    if (!E || E.busy) return;
    const why = nameProblem(E.text);
    if (why) { E.err = why; E.shake = 0.3; return; }
    E.busy = true; E.err = null;
    const j = E.mode === 'rename' && S.me ? await call('rename', { token: S.me.token, name: E.text }) : await call('signup', { name: E.text });
    E.busy = false;
    if (j.offline) { E.err = 'LEADERBOARD OFFLINE. TRY LATER'; return; }
    if (j.error) { E.err = j.error; E.shake = 0.3; if (j.code === 401) { signedOut(); E.mode = 'signup'; } return; }
    S.me = { name: j.name, token: j.token || S.me.token }; save();
    S.entry = null; S.welcome = 2.5;
    refreshOverall();
  }
  // typed characters come from their own listener: game input tracks key codes, a name needs the characters
  addEventListener('keydown', (e) => {
    const E = S.entry;
    if (!E || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[a-zA-Z0-9]$/.test(e.key)) { if (E.text.length < NAME_MAX) E.text = cleanName(E.text + e.key); E.err = null; e.preventDefault(); }
    else if (e.key === 'Backspace') { E.text = E.text.slice(0, -1); E.err = null; e.preventDefault(); }
  });
  const BOX = { x: 120, y: 92, w: 240, h: 92 };
  const entryBtns = () => [{ id: 'ok', s: S.entry && S.entry.mode === 'rename' ? 'SAVE' : 'JOIN', x: BOX.x + 30, y: BOX.y + 66, w: 80, h: 15 },
    { id: 'skip', s: S.entry && S.entry.mode === 'rename' ? 'CANCEL' : 'SKIP', x: BOX.x + BOX.w - 110, y: BOX.y + 66, w: 80, h: 15 }];
  // Returns true while the box is open (the menu underneath gets no input).
  function updateEntry(input, dt) {
    if (!S.entry && needsSignup()) openEntry('signup');
    const E = S.entry;
    if (!E) { if (S.welcome > 0) S.welcome -= dt; return false; }
    E.t += dt; if (E.shake > 0) E.shake -= dt;
    const bs = entryBtns(), mx = input.mouse.x, my = input.mouse.y;
    const hov = bs.findIndex((b) => mx >= b.x && mx < b.x + b.w && my >= b.y && my < b.y + b.h);
    if (hov >= 0) E.sel = hov;
    if (input.pressed.has('Tab') || input.pressed.has('ArrowLeft') || input.pressed.has('ArrowRight')) E.sel = 1 - E.sel;
    if (input.pressed.has('Escape')) { closeEntry(true); return true; }
    if (input.pressed.has('Enter') || input.pressed.has('NumpadEnter') || (input.mouse.clicked && hov >= 0)) {
      const id = input.pressed.has('Enter') || input.pressed.has('NumpadEnter') ? (E.sel === 1 && !E.text ? 'skip' : 'ok') : bs[hov].id;
      if (id === 'skip') closeEntry(true); else submitEntry();
    }
    return true;
  }

  // ---------- drawing (ui: { hud, drawText, textWidth, bigText, W, H, time }) ----------
  function panel(ui, x, y, w, h, a = 225) { ui.hud.rect(x, y, w, h, PANEL, a); ui.hud.rect(x, y, w, 1, [60, 30, 64]); ui.hud.rect(x, y + h - 1, w, 1, [60, 30, 64]); }
  const right = (ui, s, x, y, c) => ui.drawText(ui.hud, s, x - ui.textWidth(s), y, c);
  const center = (ui, s, cx, y, c) => ui.drawText(ui.hud, s, Math.floor(cx - ui.textWidth(s) / 2), y, c);
  function drawEntry(ui) {
    const E = S.entry; if (!E) return;
    ui.hud.rect(0, 0, ui.W, ui.H, [4, 3, 8], 170);
    const sx = E.shake > 0 ? Math.round(Math.sin(E.t * 90) * 3) : 0, b = BOX;
    panel(ui, b.x + sx, b.y, b.w, b.h, 245);
    center(ui, E.mode === 'rename' ? 'CHANGE YOUR NAME' : 'PICK A NAME FOR THE LEADERBOARD', ui.W / 2, b.y + 9, MAG);
    // the field: big letters, a blinking caret
    const fx = b.x + 30 + sx, fy = b.y + 22, fw = b.w - 60;
    ui.hud.rect(fx, fy, fw, 20, [18, 12, 22]); ui.hud.rect(fx, fy + 19, fw, 1, E.err ? RED : MAG);
    const tw = ui.textWidth(E.text) * 2, tx = Math.floor(ui.W / 2 - tw / 2) + sx;
    if (E.text) ui.bigText(ui.hud, E.text, tx, fy + 4, 2, WHITE);
    else center(ui, 'TYPE A NAME', ui.W / 2 + sx, fy + 7, [90, 84, 100]);
    if (Math.floor(E.t * 2.5) % 2 === 0 && E.text.length < NAME_MAX) ui.hud.rect(tx + tw + 1, fy + 4, 2, 11, MAG);
    const note = E.busy ? 'CHECKING...' : E.err || (NAME_MAX - E.text.length) + ' LEFT. LETTERS AND NUMBERS. NO PASSWORD';
    center(ui, note, ui.W / 2, fy + 25, E.err ? RED : DIM);
    entryBtns().forEach((bt, i) => {
      const sel = E.sel === i;
      ui.hud.rect(bt.x + sx, bt.y, bt.w, bt.h, sel ? [40, 20, 46] : [16, 10, 20], 240);
      if (sel) { ui.hud.rect(bt.x + sx, bt.y, bt.w, 1, MAG); ui.hud.rect(bt.x + sx, bt.y + bt.h - 1, bt.w, 1, MAG); }
      center(ui, bt.s, bt.x + sx + bt.w / 2, bt.y + 5, sel ? WHITE : [200, 195, 210]);
    });
    center(ui, 'ENTER: OK    ESC: ' + (E.mode === 'rename' ? 'CANCEL' : 'PLAY WITHOUT A NAME'), ui.W / 2, b.y + b.h + 6, DIM);
  }
  // The full-run board (title and end card): each player's best on stages 1-5 added up; most stages first.
  function drawOverall(ui, x, y, w, rows = 10, more = false) {
    const h = 30 + rows * 9 + 14 + (more ? 10 : 0);
    panel(ui, x, y, w, h);
    center(ui, 'FASTEST FULL RUN', x + w / 2, y + 6, MAG);
    const cN = x + 14, cS = x + w - 44, cT = x + w - 6;
    ui.drawText(ui.hud, 'NAME', cN, y + 17, DIM); right(ui, 'STAGES', cS, y + 17, DIM); right(ui, 'TIME', cT, y + 17, DIM);
    const O = S.overall, top = (O && O.top) || [], all = (O && O.stages) || 5;
    if (!O) center(ui, S.status === 'offline' ? 'OFFLINE' : 'LOADING...', x + w / 2, y + 40, DIM);
    else if (!top.length) center(ui, 'NO TIMES YET. BE FIRST', x + w / 2, y + 40, DIM);
    top.slice(0, rows).forEach((r, i) => {
      const yy = y + 27 + i * 9, mine = S.me && r.name.toUpperCase() === S.me.name.toUpperCase();
      if (mine) ui.hud.rect(x + 2, yy - 2, w - 4, 9, [46, 22, 52]);
      const c = mine ? WHITE : i === 0 ? GOLD : [200, 195, 210];
      right(ui, String(i + 1), x + 10, yy, i === 0 ? GOLD : DIM);
      ui.drawText(ui.hud, r.name, cN, yy, c); right(ui, r.stages + '/' + all, cS, yy, r.stages >= all ? c : DIM); right(ui, fmtClock(r.time), cT, yy, c);
    });
    const fy = y + h - 11 - (more ? 10 : 0);
    if (S.me) {
      const m = O && O.me;
      center(ui, m ? 'YOU: ' + ordinal(m.rank) + '   ' + m.stages + '/' + all + ' STAGES   ' + fmtClock(m.time) : S.me.name + ': NO STAGES CLEARED YET', x + w / 2, fy, TEAL);
    } else center(ui, 'NOT SIGNED UP: PICK A NAME IN THE MENU', x + w / 2, fy, YEL);
    if (more) center(ui, 'CLICK FOR EVERY STAGE', x + w / 2, y + h - 11, DIM);
    return h;
  }
  // The stage card's board: this stage's fastest times, then where this run's best landed (or why it didn't).
  function drawStage(ui, n, x, y, w = 200, rows = 8) {
    const B = S.stage[n], L = S.last && S.last.stage === n ? S.last : null, h = 16 + rows * 9 + 2;
    panel(ui, x, y, w, h, 200);
    center(ui, 'FASTEST', x + w / 2, y + 5, TEAL);
    const list = (B && B.time) || [];
    if (!B) center(ui, S.status === 'offline' ? 'OFFLINE' : 'LOADING...', x + w / 2, y + 30, DIM);
    else if (!list.length) center(ui, 'NO TIMES YET', x + w / 2, y + 30, DIM);
    list.slice(0, rows).forEach((r, i) => {
      const yy = y + 16 + i * 9, mine = S.me && r.name.toUpperCase() === S.me.name.toUpperCase();
      if (mine) ui.hud.rect(x + 2, yy - 2, w - 4, 9, [46, 22, 52]);
      const c = mine ? WHITE : i === 0 ? GOLD : [200, 195, 210];
      right(ui, String(i + 1), x + 12, yy, i === 0 ? GOLD : DIM);
      ui.drawText(ui.hud, r.name, x + 18, yy, c);
      right(ui, fmtClock(r.time), x + w - 8, yy, c);
    });
    const m = B && B.me, fy = y + h + 5;
    let s = '', c = TEAL;
    if (!L) s = '';
    else if (L.state === 'nosignup') { s = 'PICK A NAME IN THE MENU TO GET ON THE BOARD'; c = YEL; }
    else if (L.state === 'sending') { s = 'SENDING...'; c = DIM; }
    else if (L.state === 'offline') { s = 'LEADERBOARD OFFLINE: NOT RECORDED'; c = DIM; }
    else if (L.state === 'rejected') { s = 'NOT RECORDED: ' + (L.err || 'ERROR'); c = RED; }
    else if (m) s = 'YOUR BEST: ' + fmtClock(m.time) + '   ' + ordinal(m.rank) + ' IN THE WORLD';
    if (s) center(ui, s, x + w / 2, fy, c);
  }
  // One board in full on the LEADERBOARD page: key 'run' (the full run) or a stage number. Top 10, then where you are.
  function drawBoard(ui, key, title, x, y, w, rows = 10) {
    const run = key === 'run', B = run ? S.overall : S.stage[key], h = 30 + rows * 10 + 16, all = (run && B && B.stages) || 5;
    panel(ui, x, y, w, h, 235);
    center(ui, title, x + w / 2, y + 6, run ? MAG : TEAL);
    const cN = x + 22, cS = x + w - 62, cT = x + w - 8;
    ui.drawText(ui.hud, 'NAME', cN, y + 18, DIM); if (run) right(ui, 'STAGES', cS, y + 18, DIM); right(ui, 'TIME', cT, y + 18, DIM);
    const list = (B && (run ? B.top : B.time)) || [];
    if (!B) center(ui, S.status === 'offline' ? 'OFFLINE' : 'LOADING...', x + w / 2, y + 50, DIM);
    else if (!list.length) center(ui, 'NO TIMES YET. BE FIRST', x + w / 2, y + 50, DIM);
    list.slice(0, rows).forEach((r, i) => {
      const yy = y + 30 + i * 10, mine = S.me && r.name.toUpperCase() === S.me.name.toUpperCase();
      if (mine) ui.hud.rect(x + 2, yy - 2, w - 4, 10, [46, 22, 52]);
      const c = mine ? WHITE : i === 0 ? GOLD : [200, 195, 210];
      right(ui, String(i + 1), x + 14, yy, i === 0 ? GOLD : DIM);
      ui.drawText(ui.hud, r.name, cN, yy, c);
      if (run) right(ui, r.stages + '/' + all, cS, yy, r.stages >= all ? c : DIM);
      right(ui, fmtClock(r.time), cT, yy, c);
    });
    const m = B && B.me, fy = y + h - 12;
    if (!S.me) center(ui, 'NOT SIGNED UP: PICK A NAME IN THE MENU', x + w / 2, fy, YEL);
    else if (m) center(ui, 'YOU: ' + ordinal(m.rank) + '   ' + (run ? m.stages + '/' + all + ' STAGES   ' : '') + fmtClock(m.time), x + w / 2, fy, TEAL);
    else center(ui, S.me.name + (run ? ': NO STAGES CLEARED YET' : ': NOT CLEARED YET'), x + w / 2, fy, TEAL);
    return h;
  }
  // During play: the stage clock, top left. Nothing else (no score: Justin, Dec 4).
  function drawHud(ui, timeMs) {
    ui.bigText(ui.hud, fmtClock(timeMs), 8, 8, 2, WHITE);
  }
  function drawWelcome(ui) {
    if (!(S.welcome > 0) || !S.me) return;
    const a = Math.min(1, S.welcome);
    center(ui, 'YOU ARE ' + S.me.name + ' ON THE LEADERBOARD', ui.W / 2, 56, TEAL.map((v) => Math.round(v * a)));
  }

  if (!test || mock) refreshOverall();
  return { S, startRun, finishRun, refreshOverall, refreshStage, openEntry, updateEntry, drawEntry, drawOverall, drawStage, drawBoard, refreshAll, record, drawHud, drawWelcome, needsSignup, fmtClock };
}

// ---------- made-up rows for ?scoresmock ----------
const FAKE = ['NEONRAT', 'KOWSEOKID', 'RAINDROP', 'SLICE9', 'MOTHMAN', 'TOFUBLADE', 'GOMGOM', 'HKNIGHT', 'YUZU', 'LANTERN', 'OCTOPUS', 'BOOTS'];
function mockBoards(S) {
  S.overall = { stages: 5, top: FAKE.slice(0, 10).map((name, i) => ({ name, stages: 5 - (i >> 2), time: 610000 + i * 41000 - (i >> 2) * 150000 })), me: null };
  for (let n = 1; n <= 6; n++) S.stage[n] = { stage: n, time: FAKE.slice(0, 10).map((name, i) => ({ name, time: 71000 + i * 4300 + n * 900 })), me: null };
  S.status = 'ok';
}
function mockCall(S, path, body) {
  if (path === 'signup' || path === 'rename') return Promise.resolve({ name: body.name, token: 'mock'.padEnd(48, '0') });
  if (path === 'start') return Promise.resolve({ run: 'mock' });
  if (path === 'finish') {
    const B = S.stage[body.stage], me = { name: S.me.name, time: body.time };
    B.time = [...B.time, me].sort((a, b) => a.time - b.time).slice(0, 10);
    B.me = { ...me, rank: B.time.indexOf(me) + 1 || 11 };
    S.overall.me = { name: S.me.name, stages: 1, time: body.time, rank: 7 };
    return Promise.resolve({ ok: true, board: B });
  }
  return Promise.resolve({ error: 'MOCK' });
}
