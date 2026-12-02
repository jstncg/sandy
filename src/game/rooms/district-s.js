// District art for rooms s1..sN. Owned by this district's builder (docs/DISTRICT-BUILD.md).
// Until it is built, rooms use the default dressing from dress.js.
import { dressRoom } from './dress.js';

export function dress(room, id) {
  return dressRoom(room, 'stacks', { seed: id.charCodeAt(1) * 13 + id.charCodeAt(0) });
}
