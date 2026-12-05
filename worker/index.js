// Sandy's speedrun leaderboard API. The game itself is on GitHub Pages and calls this cross-origin; any other path on
// the old sandy.ryulabs.co address redirects there.
// Time only.
// Storage: one D1 database (binding DB, free tier). Tables are made on first use, so a deploy needs no migration step.
//   POST /api/signup  { name }                 -> { name, token }   a name is claimed once (no password)
//   POST /api/rename  { token, name }          -> { name }
//   POST /api/start   { token, stage }         -> { run }           the server notes when the stage began
//   POST /api/finish  { token, run, stage, time } -> { board }      time in ms
//   GET  /api/board   [?stage=N]  (x-sandy-token) -> a stage's fastest times, or the full-run board
// Light guards (it's a game, not a bank): name rules + word filter (src/game/names.js), per-IP rate limits,
// a finish must use an unused run of its own that was opened at least `time` ago.
import { cleanName, nameProblem } from '../src/game/names.js';

const STAGES = 6; // 1-4 the districts, 5 the Collector, 6 the ??? fight in the sewers
const RUN_STAGES = 5; // a full run: stages 1-5 (??? is a bonus board of its own)
const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS players (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, token TEXT NOT NULL UNIQUE, ip TEXT, created INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, player INTEGER NOT NULL, stage INTEGER NOT NULL, started INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS best (player INTEGER NOT NULL, stage INTEGER NOT NULL, time INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player, stage))',
  'CREATE INDEX IF NOT EXISTS best_time ON best (stage, time)',
  'CREATE TABLE IF NOT EXISTS hits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset INTEGER NOT NULL)',
];
// per IP: [max requests, window seconds]
const RATE = { signup: [10, 3600], rename: [10, 3600], start: [120, 600], finish: [60, 600], board: [300, 600] };
const SLACK_MS = 3000; // network and frame jitter between the game clock and the server clock
const TOP = 10;

let ready = null;
const schema = (db) => (ready ||= db.batch(SCHEMA.map((s) => db.prepare(s))).catch((e) => { ready = null; throw e; }));

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (error, status = 400) => json({ error }, status);
const now = () => Date.now();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const randomId = (n = 24) => hex(crypto.getRandomValues(new Uint8Array(n)));
const stageOk = (n) => Number.isInteger(n) && n >= 1 && n <= STAGES;

async function limited(env, ip, kind) {
  const [max, win] = RATE[kind], t = Math.floor(now() / 1000);
  const row = await env.DB.prepare('INSERT INTO hits (k, n, reset) VALUES (?1, 1, ?2) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN reset < ?3 THEN 1 ELSE n + 1 END, reset = CASE WHEN reset < ?3 THEN ?2 ELSE reset END RETURNING n')
    .bind(kind + ':' + ip, t + win, t).first();
  return row && row.n > max;
}
async function player(env, token) {
  if (typeof token !== 'string' || token.length !== 48) return null;
  return env.DB.prepare('SELECT id, name FROM players WHERE token = ?').bind(await sha(token)).first();
}
async function stageBoard(env, stage, me) {
  const top = await env.DB.prepare('SELECT p.name, b.time FROM best b JOIN players p ON p.id = b.player WHERE b.stage = ? ORDER BY b.time ASC, b.at ASC LIMIT ?').bind(stage, TOP).all();
  const out = { stage, time: top.results, me: null };
  if (me) {
    const b = await env.DB.prepare('SELECT time FROM best WHERE player = ? AND stage = ?').bind(me.id, stage).first();
    if (b) out.me = { name: me.name, time: b.time, rank: (await env.DB.prepare('SELECT COUNT(*) AS n FROM best WHERE stage = ? AND time < ?').bind(stage, b.time).first()).n + 1 };
  }
  return out;
}
// The full-run board: each player's best on stages 1-5 added up. Most stages cleared first, then the lowest total.
async function runBoard(env, me) {
  const sql = 'SELECT b.player, p.name, COUNT(*) AS stages, SUM(b.time) AS time FROM best b JOIN players p ON p.id = b.player WHERE b.stage <= ' + RUN_STAGES + ' GROUP BY b.player';
  const top = await env.DB.prepare('SELECT name, stages, time FROM (' + sql + ') ORDER BY stages DESC, time ASC LIMIT ?').bind(TOP).all();
  const out = { stages: RUN_STAGES, top: top.results, me: null };
  if (me) {
    const m = await env.DB.prepare('SELECT COUNT(*) AS stages, SUM(time) AS time FROM best WHERE player = ? AND stage <= ' + RUN_STAGES).bind(me.id).first();
    if (m && m.stages) {
      const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM (' + sql + ') WHERE stages > ?1 OR (stages = ?1 AND time < ?2)').bind(m.stages, m.time).first();
      out.me = { name: me.name, stages: m.stages, time: m.time, rank: r.n + 1 };
    }
  }
  return out;
}

async function api(req, env, ctx, path) {
  await schema(env.DB);
  const ip = await sha('sandy:' + (req.headers.get('cf-connecting-ip') || 'local'));
  const kind = path.slice(5);
  if (!RATE[kind]) return fail('NOT FOUND', 404);
  if (await limited(env, ip, kind)) return fail('SLOW DOWN', 429);
  if (Math.random() < 0.02) ctx.waitUntil(env.DB.batch([ // housekeeping now and then
    env.DB.prepare('DELETE FROM hits WHERE reset < ?').bind(Math.floor(now() / 1000)),
    env.DB.prepare('DELETE FROM runs WHERE started < ?').bind(now() - 86400000),
  ]));
  if (kind === 'board') {
    if (req.method !== 'GET') return fail('GET ONLY', 405);
    const me = await player(env, req.headers.get('x-sandy-token'));
    const stage = new URL(req.url).searchParams.get('stage');
    if (stage == null) return json(await runBoard(env, me));
    if (!stageOk(+stage)) return fail('NO SUCH STAGE');
    return json(await stageBoard(env, +stage, me));
  }
  if (req.method !== 'POST') return fail('POST ONLY', 405);
  let b; try { b = await req.json(); } catch { return fail('BAD REQUEST'); }
  if (!b || typeof b !== 'object') return fail('BAD REQUEST');
  if (kind === 'signup' || kind === 'rename') {
    const name = cleanName(b.name), why = typeof b.name === 'string' && b.name.length <= 12 ? nameProblem(b.name) : 'LETTERS AND NUMBERS ONLY';
    if (why) return fail(why);
    const me = kind === 'rename' ? await player(env, b.token) : null;
    if (kind === 'rename' && !me) return fail('SIGN UP FIRST', 401);
    if (me && me.name.toUpperCase() === name) return json({ name });
    const taken = await env.DB.prepare('SELECT 1 FROM players WHERE name = ?').bind(name).first();
    if (taken) return fail('NAME TAKEN', 409);
    if (me) { await env.DB.prepare('UPDATE players SET name = ? WHERE id = ?').bind(name, me.id).run(); return json({ name }); }
    const token = randomId();
    try { await env.DB.prepare('INSERT INTO players (name, token, ip, created) VALUES (?, ?, ?, ?)').bind(name, await sha(token), ip, now()).run(); }
    catch { return fail('NAME TAKEN', 409); } // lost a race for the same name
    return json({ name, token }, 201);
  }
  const me = await player(env, b.token);
  if (!me) return fail('SIGN UP FIRST', 401);
  const stage = b.stage;
  if (!stageOk(stage)) return fail('NO SUCH STAGE');
  if (kind === 'start') {
    const run = randomId(16);
    await env.DB.prepare('INSERT INTO runs (id, player, stage, started) VALUES (?, ?, ?, ?)').bind(run, me.id, stage, now()).run();
    return json({ run });
  }
  // finish
  const time = b.time;
  if (!Number.isInteger(time) || time < 1000 || time > 7200000) return fail('BAD TIME');
  const run = typeof b.run === 'string' ? await env.DB.prepare('SELECT player, stage, started, used FROM runs WHERE id = ?').bind(b.run).first() : null;
  if (!run || run.player !== me.id || run.stage !== stage) return fail('UNKNOWN RUN');
  const used = await env.DB.prepare('UPDATE runs SET used = 1 WHERE id = ? AND used = 0').bind(b.run).run();
  if (run.used || !used.meta || used.meta.changes !== 1) return fail('RUN ALREADY SENT', 409);
  if (time > now() - run.started + SLACK_MS) return fail('CLOCK MISMATCH', 422); // the stage can't have taken longer than the run has existed
  await env.DB.prepare('INSERT INTO best (player, stage, time, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(player, stage) DO UPDATE SET at = CASE WHEN ?3 < time THEN ?4 ELSE at END, time = MIN(time, ?3)')
    .bind(me.id, stage, time, now()).run();
  return json({ ok: true, board: await stageBoard(env, stage, me) });
}

const SITE = 'https://jstncg.github.io/sandy/';
const CORS = {
  'access-control-allow-origin': 'https://jstncg.github.io', 'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-sandy-token', 'access-control-max-age': '86400',
};

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      let res;
      try { res = await api(req, env, ctx, url.pathname); } catch (e) { console.error(e); res = fail('SERVER ERROR', 500); }
      for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
      return res;
    }
    if (url.hostname === 'sandy.ryulabs.co') return Response.redirect(SITE + url.pathname.slice(1) + url.search, 301);
    return env.ASSETS.fetch(req);
  },
};
