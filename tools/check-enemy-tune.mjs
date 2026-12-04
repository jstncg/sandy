// Enemy speed-up, Dec 4 late (Justin: "make enemies much more aware ... swing faster and shoot faster ... but dont speed
// it up too much"). Every tell, recovery and cooldown is 15-25% shorter than the Dec 4 pm values, and every bullet flies
// at the same speed, so the 1x deflect window is unchanged. Usage: node tools/check-enemy-tune.mjs
import { ENEMY_KINDS, ENEMY_TUNE } from '../src/game/enemies.js';
const BEFORE = {
  thug: { windup: 0.16, recover: 0.16 }, parry: { windup: 0.24, recover: 0.45 }, brute: { windup: 0.48, recover: 0.42 },
  gunman: { aim: 0.18, cool: 0.42, bullet: 500 }, shotgunner: { aim: 0.24, cool: 0.68, bullet: 330 }, turret: { aim: 0.32, cool: 1.3, bullet: 380 },
};
let fails = 0, checks = 0;
const check = (name, pass, detail) => { checks++; if (pass !== true) fails++; console.log(`${pass === true ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const rows = [];
for (const [kind, was] of Object.entries(BEFORE)) for (const [k, v] of Object.entries(was)) {
  const now = ENEMY_KINDS[kind][k], cut = 1 - now / v;
  rows.push({ kind, k, was: v, now, cut: Math.round(cut * 100) });
  if (k === 'bullet') check(`${kind} bullets fly as fast as before (deflect window unchanged)`, now === v, { was: v, now });
  else check(`${kind} ${k} is 15-25% quicker`, cut >= 0.15 && cut <= 0.25, { was: v, now, cut: Math.round(cut * 100) + '%' });
}
check('they notice Kit at least as fast as before', ENEMY_TUNE.NOTICE <= 0.07, { NOTICE: ENEMY_TUNE.NOTICE });
console.table(rows);
if (checks < 16) { fails++; console.log('FAIL: too few checks'); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exitCode = fails ? 1 : 0;
