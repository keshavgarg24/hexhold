/** Crockford base32: no I, L, O or U, so codes survive being read aloud. */
export const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const PREFIX = 'HX';
const BODY = 7;

// Luhn mod N: catches any single mistyped character and most swapped pairs.
function checkCharacter(body: string): string {
  const n = CODE_ALPHABET.length;
  let factor = 2;
  let sum = 0;
  for (let i = body.length - 1; i >= 0; i--) {
    const addend = factor * CODE_ALPHABET.indexOf(body[i] as string);
    sum += Math.floor(addend / n) + (addend % n);
    factor = factor === 2 ? 1 : 2;
  }
  return CODE_ALPHABET[(n - (sum % n)) % n] as string;
}

const format = (code: string) => `${PREFIX}-${code.slice(0, 4)}-${code.slice(4)}`;

export function makeGameId(random: (max: number) => number): string {
  const body = Array.from({ length: BODY }, () => CODE_ALPHABET[random(CODE_ALPHABET.length)]).join('');
  return format(body + checkCharacter(body));
}

const lookalikes = (value: string) => value.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');

/** Returns the canonical form of a typed game ID, or null if it cannot be right. */
export function parseGameId(input: string): string | null {
  let code = input.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (code.startsWith(PREFIX) && code.length === PREFIX.length + BODY + 1) code = code.slice(PREFIX.length);
  code = lookalikes(code);
  if (code.length !== BODY + 1 || [...code].some((c) => !CODE_ALPHABET.includes(c))) return null;
  return checkCharacter(code.slice(0, BODY)) === code[BODY] ? format(code) : null;
}

export const RECOVERY_GROUPS = 5;

export function makeRecoveryKey(random: (max: number) => number): string {
  return Array.from({ length: RECOVERY_GROUPS }, () =>
    Array.from({ length: 4 }, () => CODE_ALPHABET[random(CODE_ALPHABET.length)]).join(''),
  ).join('-');
}

export const normalizeRecoveryKey = (input: string) => lookalikes(input.replace(/[^0-9A-Za-z]/g, ''));

export const NAME_MIN = 3;
export const NAME_MAX = 18;
const RESERVED = new Set([
  'admin',
  'administrator',
  'moderator',
  'mod',
  'hexhold',
  'system',
  'support',
  'staff',
  'official',
]);

/** Names are plain ASCII so two players can never look alike through foreign lookalike letters. */
export function nameProblem(name: string): string | null {
  if (name.length < NAME_MIN || name.length > NAME_MAX)
    return `Names are ${NAME_MIN} to ${NAME_MAX} characters.`;
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name))
    return 'Start with a letter, then letters, numbers or underscores.';
  if (/__|_$/.test(name)) return 'Underscores cannot be doubled or end a name.';
  if (RESERVED.has(name.toLowerCase())) return 'That name is reserved.';
  return null;
}

export const nameKey = (name: string) => name.toLowerCase().replace(/_/g, '');
