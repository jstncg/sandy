// Scoreboard names: one rule set shared by the game (src/game/scores.js) and the Worker (worker/index.js).
// A name is 3-12 letters or digits (the pixel font has no other glyphs worth showing). The filter folds look-alike
// digits and squashes repeated letters, then looks for blocked roots in the name, so SH1TTT and XXFUUCKXX are both out.
export const NAME_MIN = 3, NAME_MAX = 12;
const FOLD = { 0: 'O', 1: 'I', 3: 'E', 4: 'A', 5: 'S', 7: 'T', 8: 'B', 9: 'G', 2: 'Z', 6: 'G' };
// Roots matched anywhere in the name. Roots that sit inside normal words (ASS in PASS, RAPE in GRAPE, COCK in PEACOCK)
// are matched whole only.
const ROOTS = ['FUCK', 'FUK', 'FCK', 'SHIT', 'CUNT', 'BITCH', 'WHORE', 'SLUT', 'DICK', 'PUSSY', 'PENIS', 'VAGINA',
  'NIGGER', 'NIGGA', 'NIGA', 'FAGGOT', 'FAGOT', 'RETARD', 'TRANNY', 'KIKE', 'CHINK', 'GOOK', 'WETBACK', 'BEANER',
  'DYKE', 'RAPIST', 'NAZI', 'HITLER', 'KKK', 'PEDO', 'PORN', 'JIZZ', 'BOOB', 'TITS', 'DILDO', 'MOLEST', 'NONCE', 'TWAT',
  'WANK', 'BASTARD', 'KILLYOURSELF', 'KYS'];
const WHOLE = ['ASS', 'FAG', 'HOE', 'TIT', 'NIG', 'JEW', 'GAY', 'COCK', 'COON', 'SPIC', 'PAKI', 'RAPE', 'SEX', 'CUM',
  'ANAL', 'ANUS'];
const RESERVED = ['ADMIN', 'MOD', 'MODERATOR', 'SANDY', 'KIT', 'SYSTEM', 'NULL', 'UNDEFINED', 'ANON', 'ANONYMOUS', 'OFFLINE'];

export function cleanName(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, NAME_MAX); }
const digits = (s) => s.split('').map((c) => FOLD[c] || c).join('');
const squash = (s) => s.replace(/(.)\1+/g, '$1'); // FUUUCK -> FUCK
const doubled = (r) => /(.)\1/.test(r);
// null when the name is fine, else the reason shown under the box
export function nameProblem(raw) {
  const s = cleanName(raw);
  if (s !== String(raw || '').toUpperCase()) return 'LETTERS AND NUMBERS ONLY';
  if (s.length < NAME_MIN) return 'AT LEAST ' + NAME_MIN + ' CHARACTERS';
  if (/^[0-9]+$/.test(s)) return 'NEEDS A LETTER';
  const a = digits(s), b = squash(a); // look-alike digits folded; then repeats squashed
  if (RESERVED.includes(s) || RESERVED.includes(a)) return 'THAT NAME IS RESERVED';
  // a root with a double letter (PUSSY) is matched as written; a squashed name only matches roots without one
  for (const r of ROOTS) if (a.includes(r) || (!doubled(r) && b.includes(r)) || (doubled(r) && squash(r).length >= 5 && b.includes(squash(r)))) return 'PICK ANOTHER NAME';
  if (WHOLE.includes(a) || WHOLE.includes(b)) return 'PICK ANOTHER NAME';
  return null;
}
