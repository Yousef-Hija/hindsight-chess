/**
 * What a voiced coach is made of. Each one is a folder of data under coaches/: who the coach is, how the voice sounds, a picture,
 * and lines by situation. Nothing here knows any of them by name, so that a new coach needs no new code.
 */
import { isSituation, NEEDED, SITUATIONS, type Situation } from './situations';

/** How far the jokes go. Friendly teases the move, savage goes for the player. */
export type JokeLevel = 'off' | 'friendly' | 'savage';
export const JOKE_LEVELS: readonly JokeLevel[] = ['off', 'friendly', 'savage'];
/** `talk` is a plain word about the move. `rude` is one with swearing, said instead in savage mode. The other two are jokes. */
export type Tone = 'talk' | 'rude' | 'friendly' | 'savage';
const TONES: readonly Tone[] = ['talk', 'rude', 'friendly', 'savage'];
export const isJoke = (tone: Tone): boolean => tone === 'friendly' || tone === 'savage';
/** For a coach with two personalities: only the first one talks, only the other one, or they come and go. */
export type OtherMode = 'off' | 'on' | 'auto';
export const OTHER_MODES: readonly OtherMode[] = ['off', 'on', 'auto'];

/** A face that moves: shapes laid over the picture. */
export interface CoachPicture {
  file: string;
  /** The part of the picture to show, in its own pixels: "x y width height". */
  viewBox: string;
  /** Width and height of the picture in the same numbers, with where it starts. */
  place: [x: number, y: number, width: number, height: number];
  /** Closed eyes, shown for a blink. */
  lids?: Shape[];
  /** The open mouth, stretched downwards from `mouthLine` while the coach talks. */
  mouth?: Shape[];
  mouthLine?: number;
}

export interface Shape {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
}

/** Lines of one situation. Savage ones may be sorted by style, so that two of a kind don't follow each other. */
export interface LineGroup {
  talk?: string[];
  rude?: string[];
  friendly?: string[];
  savage?: string[] | Record<string, string[]>;
}

/** Who talks: a name, a face, a voice, and everything that is said with it. */
export interface Personality {
  name: string;
  /** What the coach is, in a few words: "Your funny friend". */
  role: string;
  /** How the coach thinks and talks. For whoever writes the lines. */
  personality: string;
  /** How the voice sounds, or how it was made. */
  voice: string;
  picture?: CoachPicture;
  /** Glows around the picture and the words while this personality talks: "#c0142c". */
  glow?: string;
  lines: Partial<Record<string, LineGroup>>;
}

/** The file coach.json in a coach's folder. */
export interface CoachFile extends Personality {
  /** Letters, digits and dashes. Also the name of the folder. */
  id: string;
  /** A second personality. The reader switches it on and off, or it takes over by itself, for example after a blunder. */
  other?: Personality;
  /** Words that an English voice doesn't know, as they are written in the lines, and how they are given to it. Only the recorder reads this. */
  say?: Record<string, string>;
  /** The files are put into the app encrypted, and a code opens them. */
  locked?: boolean;
  /** Not ready: left out of the app. */
  draft?: boolean;
}

/** One line, ready to be said. */
export interface Line {
  id: string;
  text: string;
  when: Situation;
  tone: Tone;
  /** For savage lines: the style, "roast" when nothing else is said. */
  style: string;
  /** The second personality says it. */
  other?: boolean;
  /** The clip, in the folder of its coach. */
  file: string;
}

export const DEFAULT_STYLE = 'roast';

type CoachLines = Pick<CoachFile, 'lines'> & { other?: Pick<Personality, 'lines'> };

/** Everything a coach is, one personality after the other. */
const personalities = <P>(coach: P & { other?: P }): readonly (readonly [P, boolean])[] => [[coach, false], ...(coach.other ? [[coach.other, true] as const] : [])];

/** All lines of a coach with their situations, in the order of the file. Ids are left to the caller, who has the hash function. */
export function linesOf(coach: CoachLines): Omit<Line, 'id' | 'file'>[] {
  const out: Omit<Line, 'id' | 'file'>[] = [];
  for (const [{ lines: all }, other] of personalities<Pick<Personality, 'lines'>>(coach)) for (const [when, group] of Object.entries(all)) {
    if (!group || !isSituation(when)) continue;
    for (const tone of TONES) {
      const lines = group[tone];
      if (!lines) continue;
      if (Array.isArray(lines)) out.push(...lines.map((text) => ({ text, when, tone, style: tone === 'savage' ? DEFAULT_STYLE : tone, other })));
      else for (const [style, some] of Object.entries(lines)) out.push(...some.map((text) => ({ text, when, tone, style, other })));
    }
  }
  return out;
}

/** What gives a line its id, and its clip a name: the same words from another coach are another clip. The id is the start of its SHA-256. */
export const lineKey = (coach: string, text: string): string => `${coach}|${text}`;
/** Digits of an id in the name of a clip, and in the app. */
export const [CLIP_DIGITS, ID_DIGITS] = [12, 8];

/** What is wrong with a coach's file, in plain words. Nothing when it is fine. */
export function problemsOf(coach: CoachFile): string[] {
  const out: string[] = [];
  if (!/^[a-z0-9-]+$/.test(coach.id ?? '')) out.push('"id" has to be small letters, digits and dashes.');
  const seen = new Map<string, string>();
  for (const [who, other] of personalities<Personality>(coach)) {
    const of = other ? ' of "other"' : '';
    for (const key of ['name', 'role', 'personality', 'voice'] as const) if (typeof who[key] !== 'string' || !who[key].trim()) out.push(`"${key}"${of} is missing.`);
    if (!who.lines || typeof who.lines !== 'object') out.push(`"lines"${of} is missing.`);
    if (who.glow !== undefined && !/^#[0-9a-f]{6}$/i.test(who.glow)) out.push(`"glow"${of} has to be a colour like "#c0142c".`);
    for (const [when, group] of Object.entries(who.lines ?? {})) {
      if (!isSituation(when)) {
        const near = Object.keys(SITUATIONS).filter((k) => k.includes(when.split('.')[0])).slice(0, 6);
        out.push(`There is no situation "${when}".${near.length ? ` Did you mean ${near.join(', ')}?` : ''}`);
        continue;
      }
      for (const tone of Object.keys(group ?? {})) if (!TONES.includes(tone as Tone)) out.push(`"${when}"${of} has "${tone}". Only ${TONES.join(', ')} are known.`);
    }
    // Either of them may have to talk through a whole game.
    if (!coach.draft) for (const when of NEEDED) if (!who.lines?.[when]?.talk?.length) out.push(`"${when}"${of} needs plain lines: without them there are moves with nothing to say.`);
  }
  if (out.some((p) => p.startsWith('"lines"'))) return out;
  for (const { text, when } of linesOf(coach)) {
    if (typeof text !== 'string' || !text.trim()) out.push(`"${when}" has an empty line.`);
    else if (seen.has(text)) out.push(`This line is there twice, in "${seen.get(text)}" and "${when}": ${text}`);
    else seen.set(text, when);
  }
  return out;
}

/** Lines that two coaches share. Each one is to have words of its own. */
export function sharedLines(coaches: readonly (Pick<CoachFile, 'id'> & CoachLines)[]): { text: string; coaches: string[] }[] {
  const owners = new Map<string, Set<string>>();
  for (const c of coaches) for (const { text } of linesOf(c)) {
    const key = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    owners.set(key, (owners.get(key) ?? new Set()).add(c.id));
  }
  return [...owners].filter(([, who]) => who.size > 1).map(([text, who]) => ({ text, coaches: [...who] }));
}

// ---- what the app loads --------------------------------------------------------------------------------

/** One personality as the app reads it: only lines with a clip, each with the name of its file. */
export interface PersonalityHead {
  name: string;
  role: string;
  personality: string;
  voice: string;
  /** `kind` is the ending the picture had: its name doesn't tell. */
  picture?: CoachPicture & { kind: string };
  glow?: string;
  /** By situation and tone. */
  lines: Record<string, Partial<Record<Tone, HeadLine[]>>>;
}
/** One coach as the app reads it. */
export interface CoachHead extends PersonalityHead {
  id: string;
  other?: PersonalityHead;
}
export type HeadLine = [id: string, text: string, file: string, style?: string];

/** The lines of a loaded coach. */
export function headLines(head: Pick<CoachHead, 'lines'> & { other?: Pick<PersonalityHead, 'lines'> }): Line[] {
  return personalities<Pick<PersonalityHead, 'lines'>>(head).flatMap(([{ lines }, other]) => Object.entries(lines).flatMap(([when, group]) =>
    isSituation(when) ? TONES.flatMap((tone) => (group[tone] ?? []).map(([id, text, file, style]) => ({ id, text, when, tone, style: style ?? (tone === 'savage' ? DEFAULT_STYLE : tone), other, file }))) : [],
  ));
}

/** One coach in public/coaches/index.json. A locked one says nothing about itself. */
export interface PackEntry {
  /** Folder under public/coaches, and what the app remembers the coach by. */
  id: string;
  head: string;
  /** For a locked coach: its coach.json, for whoever goes on working on it. The app doesn't read it. */
  source?: string;
  /** For an open coach: its name, to be offered without loading anything. */
  name?: string;
  role?: string;
  lock?: LockInfo;
}

export interface LockInfo {
  version: 1;
  /** Bytes in base64. The content key, wrapped with a key made from the code. */
  salt: string;
  rounds: number;
  key: string;
}

export interface PackIndex {
  version: 1;
  coaches: PackEntry[];
}
