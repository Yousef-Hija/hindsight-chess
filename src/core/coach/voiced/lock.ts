/**
 * The lock on a coach whose voice and face are not for everybody. The files on the website are encrypted, and a code that
 * friends pass on opens them. Runs in the browser and in the scripts that make the files.
 */
import type { LockInfo } from './pack';

type Bytes = Uint8Array<ArrayBuffer>;

/** Letters and digits that can't be mistaken for each other. Five bits each. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 12;
/** Makes every guess slow. */
const ROUNDS = 600_000;
const IV = 12;

export class WrongCode extends Error {}

const toBase64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b));
const fromBase64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));

/** A code as somebody typed it: small letters, spaces and dashes don't matter, and look-alikes are read as what they must be. */
export const tidyCode = (typed: string): string => typed.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
export const isCode = (typed: string): boolean => tidyCode(typed).length === CODE_LENGTH && [...tidyCode(typed)].every((c) => ALPHABET.includes(c));
/** In groups of four, the way it is passed on. */
export const showCode = (code: string): string => tidyCode(code).replace(/.{4}(?=.)/g, '$&-');
export const newCode = (): string => showCode([...randomBytes(CODE_LENGTH)].map((b) => ALPHABET[b & 31]).join(''));

async function codeKey(code: string, salt: Bytes, rounds: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(tidyCode(code)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** The key for the files. It can be used, and kept by the browser, but not read out again. */
export const fileKey = (raw: Bytes, extractable = false): Promise<CryptoKey> => crypto.subtle.importKey('raw', raw, 'AES-GCM', extractable, ['encrypt', 'decrypt']);

/** Puts a key for the files behind a code. */
export async function makeLock(code: string, raw: Bytes, rounds = ROUNDS): Promise<LockInfo> {
  const salt = randomBytes(16);
  return { version: 1, salt: toBase64(salt), rounds, key: toBase64(await seal(await codeKey(code, salt, rounds), raw)) };
}

/** The bytes of the key for the files, for the scripts. */
export async function openLock(lock: LockInfo, code: string): Promise<Bytes> {
  if (!isCode(code)) throw new WrongCode('That code is not complete');
  try {
    return await unseal(await codeKey(code, fromBase64(lock.salt), lock.rounds), fromBase64(lock.key));
  } catch {
    throw new WrongCode('That code does not open the lock');
  }
}

/** Encrypts a file. What it was encrypted with, apart from the key, stands at its front. */
export async function seal(key: CryptoKey, data: Bytes): Promise<Bytes> {
  const iv = randomBytes(IV);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(IV + body.length);
  out.set(iv);
  out.set(body, IV);
  return out;
}

/** Decrypts a file. Fails when a single bit of it was changed on the way. */
export async function unseal(key: CryptoKey, file: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: file.subarray(0, IV) }, key, file.subarray(IV)));
}

async function through(data: Bytes, stream: CompressionStream | DecompressionStream): Promise<Bytes> {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
}
export const zip = (data: Bytes): Promise<Bytes> => through(data, new CompressionStream('gzip'));
export const unzip = (data: Bytes): Promise<Bytes> => through(data, new DecompressionStream('gzip'));
