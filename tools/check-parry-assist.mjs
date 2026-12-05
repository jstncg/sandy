// Parry aim assist (Justin, Dec 5: "aiming perfectly is way too difficult and forces them to stand still"; "very
// forgiving, like if ur mouse is in the general direction"). Calls enemies.js deflectBullets on test rooms: a returned
// shot goes to its shooter when the slash points anywhere in his half, to another man within ASSIST.CONE degrees, never
// to a man behind a wall, and straight along the slash when nobody is in the cone. Usage: node tools/check-parry-assist.mjs
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const log = console.log; console.log = console.warn = () => {};
const { deflectBullets, ASSIST } = await import(path.join(root, 'src/game/enemies.js'));
console.log = log;
let fails = 0, checks = 0; const MIN_CHECKS = 6;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const tw = 80, th = 40, tiles = new Uint8Array(tw * th); for (let x = 0; x < tw; x++) tiles[38 * tw + x] = tiles[39 * tw + x] = 1;
const open = { tw, th, w: tw * 8, h: th * 8, tiles, hazards: [] };
const walled = { ...open, tiles: tiles.slice() }; for (let y = 20; y < 38; y++) walled.tiles[y * tw + 30] = 1; // a wall at x 240-248
const man = (x, kind = 'gunman') => ({ kind, x, y: 304, h: 28, dead: false });
// Kit at x 160 facing right; a shot from `from` arrives at his blade (x 170, y 290); he slashes at angle `deg` (0 = right, 90 = down)
function parry(deg, targets, from, rm = open) {
  const b = { x: 170, y: 290, vx: -200, vy: 0, owner: 'enemy', kind: 'bullet', from };
  const a = deg * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
  deflectBullets([b], () => true, dx, dy, [], targets, rm);
  const ang = Math.atan2(b.vy, b.vx) * 180 / Math.PI;
  return { to: b.assist ? targets.indexOf(b.assist) : -1, ang: +ang.toFixed(1), speed: +Math.hypot(b.vx, b.vy).toFixed(0) };
}
const shooter = man(330), other = man(250, 'thug');
let r = parry(-80, [shooter], shooter); check('slash pointed nearly straight up (80 deg off): the shot still goes back to its shooter', r.to === 0, r);
r = parry(85, [shooter], shooter); check('slash pointed nearly straight down (85 deg off): back to the shooter', r.to === 0, r);
r = parry(180, [shooter], shooter); check('slash pointed straight away from him: no assist, the shot follows the slash', r.to === -1 && Math.abs(Math.abs(r.ang) - 180) < 0.5, r);
r = parry(-55, [shooter, man(230, 'thug')], shooter); check('two men: the shooter wins unless the slash is clearly closer to the other', r.to === 0, r);
const up = { ...man(200, 'thug'), y: 200 }; // a man up on a ledge, up and to the right
r = parry(-68, [shooter, up], shooter); check('slash pointed right at another man: the shot goes to him', r.to === 1, r);
r = parry(10, [man(330), man(260)], null); check('a shot with no shooter goes to the man nearest the slash in the cone', r.to >= 0, r);
r = parry(0, [man(330)], null, walled); check('never sent at a man behind a wall', r.to === -1, r);
check(`the cone is wide: ${ASSIST.CONE} deg for anyone, ${ASSIST.SHOOTER} deg for the shooter`, ASSIST.CONE >= 60 && ASSIST.SHOOTER >= 85, ASSIST);
if (checks < MIN_CHECKS) { console.log(`FAIL  only ${checks} checks ran`); process.exit(1); }
console.log(fails ? `${fails} FAILED of ${checks}` : `ALL ${checks} PASSED`);
process.exit(fails ? 1 : 0);
