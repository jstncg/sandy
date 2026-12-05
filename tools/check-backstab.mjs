// Roll-behind grace (Justin, Dec 5: "a more generous hitbox for rolling behind the enemy and hitting them so its a bit
// easier to do the roll and slice behind"). Calls enemies.js trackBackstab/slashBlockedBy: after Kit crosses to a guarded
// man's other side, a cut from there lands for BACKSTAB.GRACE s even if he has turned to face Kit; Kit overlapping his
// middle counts as behind. Usage: node tools/check-backstab.mjs
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const log = console.log; console.log = console.warn = () => {};
const { trackBackstab, slashBlockedBy, BACKSTAB } = await import(path.join(root, 'src/game/enemies.js'));
console.log = log;
let fails = 0, checks = 0; const MIN_CHECKS = 7;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const dt = 1 / 60;
const kit = (x) => ({ x, y: 304, caught: false });
// Kit rolls from 30 px in front of the man (he faces Kit) to `end` px behind him at 180 px/s; then `turn` frames later he faces Kit again
function rollPast(kind, end, turnFrames, waitFrames) {
  const e = { kind, x: 200, y: 304, w: kind === 'brute' ? 12 : 8, h: kind === 'brute' ? 38 : 30, facing: 1, dead: false, act: 'chase' }, p = kit(230);
  for (let x = 230; x >= 200 - end; x -= 3) { p.x = x; trackBackstab([e], p, dt); }
  let f = 0; for (; f < waitFrames; f++) { if (f === turnFrames) e.facing = -1; trackBackstab([e], p, dt); }
  if (turnFrames <= waitFrames) e.facing = -1;
  return { blocked: slashBlockedBy(e, p), backT: +(e.backT || 0).toFixed(2) };
}
for (const kind of ['brute', 'parry']) {
  let r = rollPast(kind, 10, 0, 6);
  check(`${kind}: rolled past him, he turned round at once, a cut 0.1 s later lands`, r.blocked === null, r);
  r = rollPast(kind, 10, 0, Math.round((BACKSTAB.GRACE - 0.05) * 60));
  check(`${kind}: ...and still lands ${(BACKSTAB.GRACE - 0.05).toFixed(2)} s later`, r.blocked === null, r);
  r = rollPast(kind, 10, 0, Math.round((BACKSTAB.GRACE + 0.1) * 60));
  check(`${kind}: after the grace (${BACKSTAB.GRACE} s) his guard is back`, r.blocked !== null, r);
}
{ // overlap: Kit 1 px in front of his centre (old rule: blocked)
  const e = { kind: 'brute', x: 200, y: 304, w: 12, h: 38, facing: 1, dead: false }, p = kit(201);
  check(`Kit overlapping his middle (1 px into his front half) counts as behind; ${BACKSTAB.OVERLAP + 1} px in front is blocked`, slashBlockedBy(e, p) === null && slashBlockedBy(e, kit(200 + BACKSTAB.OVERLAP + 1)) === 'block', { at1: slashBlockedBy(e, p) });
}
{ // walking up to his face never gets the grace
  const e = { kind: 'brute', x: 200, y: 304, w: 12, h: 38, facing: 1, dead: false }, p = kit(240);
  for (let x = 240; x >= 212; x -= 2) { p.x = x; trackBackstab([e], p, dt); }
  check('Kit in front who never got past him is blocked', slashBlockedBy(e, p) === 'block', { backT: e.backT });
}
if (checks < MIN_CHECKS) { console.log(`FAIL  only ${checks} checks ran`); process.exit(1); }
console.log(fails ? `${fails} FAILED of ${checks}` : `ALL ${checks} PASSED`);
process.exit(fails ? 1 : 0);
