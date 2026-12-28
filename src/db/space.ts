/**
 * Who is signed in, and which part of the browser's storage belongs to them. Read once when the page opens: to change
 * accounts the page loads again. `public/theme.js` reads the same list before the first paint.
 */
import type { PieceChar } from '@/core/chess/position';

export const REGISTRY_KEY = 'hindsight-accounts';

/** What is kept of a password: enough to check it, not to read it. */
export interface Lock {
  salt: string;
  hash: string;
  rounds: number;
}

/** The picture of an account: a piece on a colour, or a photo as a small data URL. */
export interface Face {
  piece: PieceChar;
  color: string;
  photo?: string;
}

export interface Account {
  id: string;
  name: string;
  face: Face;
  /** The name of its part of the storage. The first account has an empty one: it took over what was there before accounts. */
  space: string;
  made: number;
  /** When it was last signed in to. */
  seen: number;
  lock?: Lock;
  /** Stays signed in after the browser is closed, although it has a password. */
  stay: boolean;
  /** Set for an account that all devices share. */
  online?: Online;
}

export interface Online {
  /** The id of the account on the server. */
  user: string;
  /**
   * The password has to be typed again. `there`: the server has signed this device out, because the password was changed or
   * the account was closed. `here`: the account was opened without a connection, so the server hasn't let it in yet.
   */
  ended?: 'there' | 'here';
  /** The recovery code was shown here, but nobody has said that it is in a safe place. */
  codeOpen?: true;
}

export interface Registry {
  active: string | null;
  /** The part that belongs to whoever isn't signed in. */
  guest: string;
  accounts: Account[];
}

const PIECES = 'pnbrqk';
const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** A picture from the list or from a file, with the usual values where it holds something else. */
export function knownFace(raw: unknown): Face {
  const { piece, color, photo } = (raw ?? {}) as Partial<Record<keyof Face, unknown>>;
  return {
    piece: isText(piece) && piece.length === 1 && PIECES.includes(piece) ? (piece as PieceChar) : 'n',
    color: isText(color) && /^#[0-9a-f]{6}$/i.test(color) ? color : '#5d8a3a',
    ...(isText(photo) && /^data:image\/(png|jpeg|webp);base64,/.test(photo) ? { photo } : {}),
  };
}

function knownAccount(raw: unknown): Account | null {
  const a = raw as Partial<Account> | null;
  if (!a || !isText(a.id) || !isText(a.name) || typeof a.space !== 'string') return null;
  const face = knownFace(a.face);
  const lock = a.lock && isText(a.lock.salt) && isText(a.lock.hash) && a.lock.rounds > 0 ? { lock: { salt: a.lock.salt, hash: a.lock.hash, rounds: a.lock.rounds } } : {};
  const ended = a.online?.ended;
  const online = isText(a.online?.user) ? { online: { user: a.online.user, ...(ended === 'there' || ended === 'here' ? { ended } : {}), ...(a.online.codeOpen ? { codeOpen: true as const } : {}) } } : {};
  return { id: a.id, name: a.name, face, space: a.space, made: Number(a.made) || 0, seen: Number(a.seen) || 0, stay: a.stay === true, ...lock, ...online };
}

/** The list as it was stored. Whatever can't be read is left out. */
export function readRegistry(text: string | null): Registry {
  try {
    const raw = JSON.parse(text ?? '') as Partial<Registry>;
    const accounts = (Array.isArray(raw.accounts) ? raw.accounts : []).map(knownAccount).filter((a) => a !== null);
    return { active: accounts.some((a) => a.id === raw.active) ? raw.active! : null, guest: typeof raw.guest === 'string' ? raw.guest : '', accounts };
  } catch {
    return { active: null, guest: '', accounts: [] };
  }
}

/** localStorage throws where a browser blocks it. */
export function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export const loadRegistry = (): Registry => readRegistry(stored(REGISTRY_KEY));

export const spaceOf = (r: Registry): string => r.accounts.find((a) => a.id === r.active)?.space ?? r.guest;

const atStart = loadRegistry();
/** The part of the storage that this page works with. */
export const SPACE: string = spaceOf(atStart);
/** Whether that part belongs to an account that other devices share. */
export const SHARED: boolean = atStart.accounts.some((a) => a.id === atStart.active && a.online);

/** The name of something in a part of the storage. */
export const spaced = (name: string, space = SPACE): string => (space ? `${name}-${space}` : name);
