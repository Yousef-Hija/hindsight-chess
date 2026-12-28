/**
 * What the name, the password and the recovery code of an online account look like. The app imports this file too: if both
 * sides did not agree to the letter, nobody could sign in.
 */

export const MAX_NAME = 24;
export const MIN_PASSWORD = 8;
/** In bytes. More does not fit into the hash that Supabase Auth keeps. */
const MAX_PASSWORD = 72;

/** A name as it is shown: single spaces, and nothing that can not be seen or that turns the text around. */
export const tidyName = (name: string): string =>
  name.normalize('NFC').replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '').replace(/[\s\p{Cc}]+/gu, ' ').trim();

/** A name as it is compared. "Sam Lee", "sam lee" and "ＳＡＭ  ＬＥＥ" are one and the same. Empty when the name can not be used. */
export const nameKey = (name: string): string =>
  [...tidyName(name).normalize('NFKC').toLowerCase().normalize('NFKC').replace(/[\p{Cf}\ufe00-\ufe0f]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, 96).join('');

export async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Supabase Auth knows people by their mail address. Nobody is asked for one here, so it gets one made from the name. Domains
 * that end in ".invalid" are reserved: they will never exist, and no mail can ever end up with a stranger.
 */
export const addressOf = async (name: string): Promise<string> => `${(await sha256(`hindsight-name:${nameKey(name)}`)).slice(0, 40)}@hindsight.invalid`;

export type PasswordProblem = 'short' | 'long' | 'easy';

/** What people try first, without the digits around it. */
const COMMON = new Set(
  ('password passwort passw0rd p@ssw0rd passwd pass qwerty qwertz azerty iloveyou loveyou sunshine princess football baseball basketball soccer superman batman '
    + 'spiderman pokemon minecraft fortnite starwars trustno whatever welcome letmein computer internet samsung google facebook admin administrator master monkey dragon '
    + 'shadow secret login test testing changeme default killer freedom summer winter spring autumn michael jennifer jordan charlie liverpool chelsea arsenal barcelona '
    + 'chess chesscom checkmate checkmat stockfish lichess grandmaster queen king knight bishop rook pawn hindsight').split(' '),
);
const ROWS = ['12345678901234567890', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm', 'qwertzuiopasdfghjklyxcvbnm', '1q2w3e4r5t6y7u8i9o0p', '1qaz2wsx3edc4rfv5tgb'];

/** Why a password will not do. Null when it does. */
export function passwordProblem(password: string, name: string): PasswordProblem | null {
  if ([...password].length < MIN_PASSWORD) return 'short';
  if (new TextEncoder().encode(password).length > MAX_PASSWORD) return 'long';
  const p = password.toLowerCase();
  const turned = [...p].reverse().join('');
  const word = p.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  const own = nameKey(name).replaceAll(' ', '');
  const easy = new Set(p).size < 4 || COMMON.has(word) || ROWS.some((r) => r.includes(p) || r.includes(turned)) || (own.length > 2 && (p === own || word === own));
  return easy ? 'easy' : null;
}

/** Without letters that look like digits, so that a code can be written down and read again. */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 20;

/** A new recovery code with 100 random bits: "K7QW-M3XP-RT9H-ZBDV-2F6N". */
export function newCode(): string {
  const letters = [...crypto.getRandomValues(new Uint8Array(CODE_LENGTH))].map((b) => LETTERS[b & 31]).join('');
  return letters.match(/.{4}/g)!.join('-');
}

/** A code as somebody typed it, without spaces and dashes and with the usual mix-ups put right. Null when it can not be one. */
export function readCode(typed: string): string | null {
  const code = typed.normalize('NFKC').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : null;
}

/** What is kept of a recovery code. */
export const codeHash = (code: string): Promise<string> => sha256(`hindsight-code:${readCode(code)}`);
