// Dev tool: print a room's tiles with px rulers, for placing zones, enemies and props.
// Usage: node tools/room-ascii.mjs <roomId> [x0 y0 x1 y1]   (px; default: whole room)
// Legend: # solid  = one-way  ^ hazard (zap)  . air  S lantern  E/L base enemy  C checkpoint  P start  0-9 exit
// Left ruler = row y in px (the TOP of that tile row; a floor surface on row r is at y = r*8). Top ruler = x in px / 10.
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const [id, ...box] = process.argv.slice(2);
const log = console.log; console.log = () => {};
const { ROOMS } = await import(path.join(root, 'src/game/rooms/index.js'));
console.log = log;
if (!ROOMS[id]) { console.error('unknown room; known: ' + Object.keys(ROOMS).join(' ')); process.exit(1); }
const room = ROOMS[id]();
const [x0, y0, x1, y1] = box.length === 4 ? box.map(Number) : [0, 0, room.w, room.h];
const tx0 = Math.max(0, Math.floor(x0 / 8)), tx1 = Math.min(room.tw, Math.ceil(x1 / 8));
const ty0 = Math.max(0, Math.floor(y0 / 8)), ty1 = Math.min(room.th, Math.ceil(y1 / 8));
console.log(`${id} "${room.name}" ${room.w}x${room.h} px (${room.tw}x${room.th} tiles). Showing x ${tx0 * 8}..${tx1 * 8}, y ${ty0 * 8}..${ty1 * 8}`);
let ruler = '      ';
for (let tx = tx0; tx < tx1; tx++) ruler += (tx * 8) % 80 === 0 ? String((tx * 8) / 10).padEnd(10, ' ').slice(0, 1) : ' ';
// a full number every 80 px (10 tiles)
let nums = '      ';
for (let tx = tx0; tx < tx1; tx++) if ((tx * 8) % 80 === 0) { nums = nums.padEnd(6 + tx - tx0, ' ') + (tx * 8); }
console.log(nums);
for (let ty = ty0; ty < ty1; ty++) console.log(String(ty * 8).padStart(5, ' ') + ' ' + room.rows[ty].slice(tx0, tx1));
console.log(`exits: ${JSON.stringify((room.exits || []).map((e) => ({ to: e.to, x0: e.x0, x1: e.x1, y0: e.y0, y1: e.y1 })))}`);
console.log(`start: ${JSON.stringify(room.start)}  hazards (zap tiles): ${(room.hazards || []).length}  lanterns: ${JSON.stringify((room.grapplePoints || []).map((g) => [g.x, g.y]))}`);
