/**
 * How documents travel: one byte for the format, then compressed text, all of it as base64. The same content always gives the
 * same text, so a device can tell from a short number whether something has really changed.
 */

/** To be raised when an older version of the app could not make sense of a document any more. */
export const FORMAT = 1;

/** Another device already uses a newer version of the app. */
export class TooNew extends Error {}

/** JSON with the parts of every object in one order. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** Tells texts apart. Not a secret, and not proof against anybody who tries. After "cyrb53" by bryc, in the public domain. */
export function hashOf(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Browsers before about 2023 can't do this. */
export function canPack(): boolean {
  try {
    return Boolean(new CompressionStream('deflate-raw') && new DecompressionStream('deflate-raw'));
  } catch {
    return false;
  }
}

const through = async (bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** Packs a canonical text. */
export async function pack(text: string): Promise<string> {
  const packed = await through(new TextEncoder().encode(text), new CompressionStream('deflate-raw'));
  let out = String.fromCharCode(FORMAT);
  // A call takes only so many arguments.
  for (let i = 0; i < packed.length; i += 0x8000) out += String.fromCharCode(...packed.subarray(i, i + 0x8000));
  return btoa(out);
}

/** What was packed. Throws when it is damaged, and TooNew when only a newer version can read it. */
export async function unpack(data: string): Promise<unknown> {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  if (bytes[0] > FORMAT) throw new TooNew('Made by a newer version');
  return JSON.parse(new TextDecoder().decode(await through(bytes.subarray(1), new DecompressionStream('deflate-raw'))));
}

/** Rows as columns. What every row has comes as a list, the rest with the number of its row. Repeats next to each other pack better. */
export interface Columns {
  n: number;
  all: Record<string, unknown[]>;
  some: Record<string, [row: number, value: unknown][]>;
}

export function toColumns(rows: readonly object[]): Columns {
  const by = new Map<string, [number, unknown][]>();
  rows.forEach((row, i) => {
    for (const [key, value] of Object.entries(row)) {
      if (value === undefined) continue;
      const column = by.get(key);
      if (column) column.push([i, value]);
      else by.set(key, [[i, value]]);
    }
  });
  const out: Columns = { n: rows.length, all: {}, some: {} };
  for (const [key, cells] of by) {
    if (cells.length === rows.length) out.all[key] = cells.map(([, value]) => value);
    else out.some[key] = cells;
  }
  return out;
}

/** Null for something that can't have been rows. */
export function toRows(c: Columns): Record<string, unknown>[] | null {
  if (!c || !Number.isInteger(c.n) || c.n < 0 || c.n > 100_000 || typeof c.all !== 'object' || typeof c.some !== 'object') return null;
  const rows = Array.from({ length: c.n }, (): Record<string, unknown> => ({}));
  for (const [key, column] of Object.entries(c.all ?? {})) {
    if (!Array.isArray(column) || column.length !== c.n) return null;
    column.forEach((value, i) => { rows[i][key] = value; });
  }
  for (const [key, cells] of Object.entries(c.some ?? {})) {
    if (!Array.isArray(cells)) return null;
    for (const cell of cells) {
      if (!Array.isArray(cell) || !rows[cell[0] as number]) return null;
      rows[cell[0] as number][key] = cell[1];
    }
  }
  return rows;
}

/** Numbers with six decimals at most. Nobody can see more, and they pack much better. */
export function rounded(value: unknown): unknown {
  if (typeof value === 'number') return Number.isInteger(value) ? value : Math.round(value * 1e6) / 1e6;
  if (Array.isArray(value)) return value.map(rounded);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rounded(v)]));
  return value;
}
