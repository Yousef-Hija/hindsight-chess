/** Where the voiced coaches live, and how their files are read. Shared by the scripts next to this one. */
import { createHash, createHmac } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIP_DIGITS, lineKey, linesOf, problemsOf, sharedLines, type CoachFile, type PackIndex } from '@/core/coach/voiced/pack';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
/** What people write: a folder for each coach. Tests have one of their own. */
export const COACHES = process.env.COACHES_FROM ?? join(root, 'coaches');
/** What the app loads. */
export const PUBLIC = process.env.COACHES_TO ?? join(root, 'public/coaches');
export const INDEX = join(PUBLIC, 'index.json');

export type Bytes = Uint8Array<ArrayBuffer>;
export const read = (file: string): Bytes => new Uint8Array(readFileSync(file));
const hex = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('hex');
export const lineId = (coach: string, text: string): string => hex(lineKey(coach, text)).slice(0, CLIP_DIGITS);
/** A name that says nothing without the key, and changes whenever the content does. */
export const hiddenName = (key: Uint8Array, id: string, data: Uint8Array): string => createHmac('sha256', key).update(`${id}|${hex(data)}`).digest('hex').slice(0, 16);

export const readIndex = (): PackIndex => (existsSync(INDEX) ? (JSON.parse(readFileSync(INDEX, 'utf8')) as PackIndex) : { version: 1, coaches: [] });

export interface CoachFolder {
  folder: string;
  coach: CoachFile;
}

/** Every coach under coaches/, checked. Whatever is wrong is said at once, not one thing at a time. */
export function readCoaches(): CoachFolder[] {
  const found: CoachFolder[] = [];
  const problems: string[] = [];
  for (const name of existsSync(COACHES) ? readdirSync(COACHES) : []) {
    const file = join(COACHES, name, 'coach.json');
    if (!existsSync(file)) continue;
    try {
      const coach = JSON.parse(readFileSync(file, 'utf8')) as CoachFile;
      if (coach.id !== name) problems.push(`${name}: "id" has to be the name of the folder.`);
      problems.push(...problemsOf(coach).map((p) => `${name}: ${p}`));
      for (const picture of [coach.picture, coach.other?.picture]) if (picture && !existsSync(join(COACHES, name, picture.file))) problems.push(`${name}: the picture ${picture.file} isn't there.`);
      found.push({ folder: join(COACHES, name), coach });
    } catch (e) {
      problems.push(`${name}/coach.json can't be read: ${(e as Error).message}`);
    }
  }
  if (!problems.length) for (const { text, coaches } of sharedLines(found.map((f) => f.coach))) problems.push(`${coaches.join(' and ')} share a line. Each coach needs its own: "${text}"`);
  if (problems.length) {
    console.error(problems.slice(0, 40).join('\n') + (problems.length > 40 ? `\nAnd ${problems.length - 40} more.` : ''));
    process.exit(1);
  }
  return found;
}

export interface ClipLine extends Omit<ReturnType<typeof linesOf>[number], 'id'> {
  id: string;
  /** The recording, if it is there. */
  clip: string | null;
}

/** The lines of a coach with their recordings. */
export function clipsOf({ folder, coach }: CoachFolder): ClipLine[] {
  const there = new Set(existsSync(join(folder, 'clips')) ? readdirSync(join(folder, 'clips')) : []);
  return linesOf(coach).map((l) => {
    const id = lineId(coach.id, l.text);
    return { ...l, id, clip: there.has(`${id}.mp3`) ? join(folder, 'clips', `${id}.mp3`) : null };
  });
}
