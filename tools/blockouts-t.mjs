// Writes docs/blockouts/t5.txt, t6.txt, t7.txt (stage 4) from src/game/rooms/t-geo.js, the one source the art
// builders in district-t.js also paint from. Then run tools/blockouts-to-js.mjs. Usage: node tools/blockouts-t.mjs
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { T_GEO, geoRows } = await import(path.join(root, 'src/game/rooms/t-geo.js'));
for (const [id, g] of Object.entries(T_GEO)) {
  const txt = [`# room: ${id}`, `# name: ${g.name}`, '# district: Triad Tower', `# size: ${g.tw}x${g.th}`, '---', ...geoRows(g), '---', ...g.notes.map((l) => '# ' + l), ''].join('\n');
  fs.writeFileSync(path.join(root, 'docs/blockouts', id + '.txt'), txt);
  console.log('wrote', id, g.tw + 'x' + g.th);
}
