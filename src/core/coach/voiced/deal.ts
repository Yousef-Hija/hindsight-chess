/**
 * Deals the lines of a voiced coach over a game. A line comes back only after its whole group has been said, also across games.
 * Jokes come at the chosen rate, at the moments that ask for one, and never one after another.
 */
import { DEFAULT_STYLE, isJoke, type JokeLevel, type Line, type Tone } from './pack';
import { situationInfo, type Situation } from './situations';

/** One comment in so many is a joke. */
export const JOKE_EVERY: Record<JokeLevel, number> = { off: 0, friendly: 8, savage: 3 };
/** Comments that go by before a small group that is through starts again, as long as there is anything else to say. */
const PAUSE = 200;
/** In a group of this size every line has been away for long enough without it. */
const LARGE = 30;
/** How often the most telling remark is made, and how often the next best when that one isn't. */
const TELLING = 0.72;
/** Within so many half-moves the same kind of remark is made only when there is no other. */
const NEAR = 4;
/** In savage mode a plain remark with swearing is this much likelier than one without. */
const RUDE = 3;

/** The first personality has the plain names: what was heard before there was a second one still counts. */
const groupOf = (l: Pick<Line, 'when' | 'tone' | 'other'>): string => `${l.other ? '2|' : ''}${l.when}|${l.tone}`;

/** All lines of one coach by situation and tone. */
export class LineBook {
  private readonly groups = new Map<string, Line[]>();
  /** There is a second personality. */
  readonly two: boolean;
  /** There are plain remarks with swearing, which come only in savage mode. */
  readonly swears: boolean;
  constructor(readonly lines: readonly Line[]) {
    for (const l of lines) this.groups.set(groupOf(l), [...(this.groups.get(groupOf(l)) ?? []), l]);
    this.two = lines.some((l) => l.other);
    this.swears = lines.some((l) => l.tone === 'rude');
  }
  group(when: Situation, tone: Tone, other = false): readonly Line[] {
    return this.groups.get(groupOf({ when, tone, other })) ?? [];
  }
}

/** What was said so far, by group. Kept between games. */
export interface HeardData {
  /** Comments in all. */
  count: number;
  /** The last of them was a joke. */
  joke?: boolean;
  groups: Record<string, { ids: string[]; late?: string[]; done?: number }>;
}
export const NOTHING_HEARD: HeardData = { count: 0, groups: {} };

/** Remembers which lines were said in the present round of each group. */
export class Heard {
  private readonly sets = new Map<string, Set<string>>();
  constructor(private data: HeardData, private readonly save: (d: HeardData) => void = () => {}) {}

  /** The last thing said was a joke, so the next one isn't. */
  get joked(): boolean {
    return this.data.joke ?? false;
  }
  private round(group: string): Set<string> {
    let set = this.sets.get(group);
    if (!set) this.sets.set(group, (set = new Set(this.data.groups[group]?.ids)));
    return set;
  }
  has(l: Line): boolean {
    return this.round(groupOf(l)).has(l.id);
  }
  /** Said near the end of the last round, so it had better wait a little in this one. */
  late(l: Line): boolean {
    return this.data.groups[groupOf(l)]?.late?.includes(l.id) ?? false;
  }
  /** The group is small, and was through not long ago. */
  resting(when: Situation, tone: Tone, other = false): boolean {
    const { done, late = [] } = this.data.groups[groupOf({ when, tone, other })] ?? {};
    return done !== undefined && this.data.count - done < PAUSE && late.length < LARGE / 3;
  }
  /** With the last line of a group its next round begins. */
  add(l: Line, book: LineBook): void {
    const group = groupOf(l);
    const round = this.round(group);
    const count = this.data.count + 1;
    const was = this.data.groups[group];
    let entry: HeardData['groups'][string] = { ...was, ids: round.has(l.id) ? (was?.ids ?? []) : [...(was?.ids ?? []), l.id] };
    round.add(l.id);
    if (book.group(l.when, l.tone, l.other).every((x) => round.has(x.id))) {
      entry = { ids: [], late: entry.ids.slice(-Math.ceil(entry.ids.length / 3)), done: count };
      round.clear();
    }
    this.data = { count, joke: isJoke(l.tone), groups: { ...this.data.groups, [group]: entry } };
    this.save(this.data);
  }
}

export interface Comment {
  line: Line;
  joke: boolean;
}

interface Slot {
  joke: boolean;
  /** The second personality talks here. */
  other: boolean;
  plain?: Line;
  fun?: Line;
}

export interface TalkOptions {
  /** What is true at each position. */
  truths: readonly (readonly Situation[])[];
  book: LineBook;
  heard: Heard;
  jokes: JokeLevel;
  /** The first position that may get a joke. */
  jokesFrom?: number;
  /** Where the second personality talks. Without this, nowhere. */
  other?: readonly boolean[];
  /** The one who takes over may say so. */
  entrances?: boolean;
  /** From 0 up to 1. Tests hand in one that can be repeated. */
  random?: () => number;
}

/** What counts as a joke at each level, the first choice first. */
const FUN: Record<JokeLevel, readonly Tone[]> = { off: [], friendly: ['friendly'], savage: ['savage', 'friendly'] };

/** Plain remarks at each level. */
const PLAIN: Record<JokeLevel, readonly Tone[]> = { off: ['talk'], friendly: ['talk'], savage: ['rude', 'talk'] };

const BAD: ReadonlySet<string> = new Set(['blunder', 'mistake', 'gift.missed', 'win.missed', 'mate.missed', 'mate1.missed', 'mate.allowed', 'their.blunder', 'their.miss']);

// ---- two personalities -------------------------------------------------------------------------------

/** What calls the second personality, and how surely: your mistakes, and a bad end. */
const CALLS: Partial<Record<Situation, number>> = {
  'mate1.missed': 0.9, 'hung.queen': 0.9, blunder: 0.8, 'mate.missed': 0.8, 'lead.lost': 0.8, 'lost.thrown': 0.8, 'win.missed': 0.6, mated: 0.6, mistake: 0.55, lost: 0.5, 'gift.missed': 0.45, inaccuracy: 0.15,
};
/** Mistakes that it can point at when it arrives. */
const SLIPS: ReadonlySet<Situation> = new Set<Situation>(['blunder', 'mistake', 'win.missed', 'mate.missed', 'mate1.missed', 'gift.missed']);
/** What may send it away before its time. */
const CALMS: ReadonlySet<Situation> = new Set<Situation>(['brilliant', 'great', 'comeback', 'won']);
/** After so many half-moves it gets bored, and may come without a reason at any of the next. */
const [BORED, WHIM] = [10, 0.15];
/** It stays for this many half-moves, give or take. Each mistake makes it stay longer. */
const [STAY, MORE] = [6, 2];
/** Somebody who has only just come doesn't leave yet. */
const SETTLED = 3;

/** Where the second personality takes over by itself, and where the first one is back. */
export function comeAndGo(truths: readonly (readonly Situation[])[], random: () => number = Math.random): boolean[] {
  let here = false;
  let since = 0;
  let stay = 0;
  return truths.map((names, ply) => {
    if (!ply) return false;
    since++;
    const call = Math.max(0, ...names.map((s) => CALLS[s] ?? 0));
    if (!here) {
      if (random() < (since < SETTLED ? 0 : Math.max(call, since > BORED ? WHIM : 0))) [here, since, stay] = [true, 0, STAY - 2 + Math.floor(random() * 5)];
    } else if (call > 0.3) stay += MORE;
    else if (since >= stay || (since >= SETTLED && names.some((s) => CALMS.has(s)) && random() < 0.5)) [here, since] = [false, 0];
    return here;
  });
}

// ---- one game ----------------------------------------------------------------------------------------

/** What a coach says during one game. */
export class Talk {
  private readonly slots: Slot[];
  private readonly random: () => number;
  private readonly fun: readonly Tone[];
  /** Where each line that was handed out stands. */
  private readonly out = new Map<string, number>();
  /** What was said in this game, the newest last. When a group starts again halfway through, these lines still wait. */
  private readonly before = new Set<string>();
  private here = -1;
  private now: Comment | null = null;
  private readonly counted = new WeakSet<Comment>();
  /** How many comments were really said, and how many of them were jokes. */
  private count = 0;
  private jokes = 0;

  constructor(private readonly o: TalkOptions) {
    this.random = o.random ?? Math.random;
    this.fun = FUN[o.jokes];
    this.slots = o.truths.map((_, ply) => ({ joke: false, other: o.other?.[ply] ?? false }));
    for (const ply of this.placeJokes()) this.slots[ply].joke = true;
  }

  /** What is true at a position, also about who talks. */
  private truths(ply: number): readonly Situation[] {
    const names = this.o.truths[ply];
    if (!this.o.entrances || !ply || this.slots[ply].other === this.slots[ply - 1].other) return names;
    return [...names, 'enter', ...(names.some((s) => SLIPS.has(s)) ? (['enter.mistake'] as const) : [])];
  }

  /** Situations at a position with jokes that weren't all told just now. */
  private funny(ply: number, tone: Tone): Situation[] {
    const { other } = this.slots[ply];
    return this.truths(ply).filter((s) => this.o.book.group(s, tone, other).length && !this.o.heard.resting(s, tone, other));
  }
  /** The jokes for a position: the best kind there is any of. */
  private toneAt(ply: number): Tone | undefined {
    return this.fun.find((tone) => this.funny(ply, tone).length);
  }

  /** Spreads the jokes over the game: one in every stretch, at its best moment, with a plain comment on either side. */
  private placeJokes(): Set<number> {
    const { jokes, jokesFrom: first = 0 } = this.o;
    const at = new Set<number>();
    if (!this.fun.length) return at;
    const n = this.slots.length - first;
    const many = Math.floor(n / JOKE_EVERY[jokes] + this.random());
    const asks = this.o.truths.map((names, ply) => {
      const tone = this.toneAt(ply);
      if (!tone) return -1;
      const weight = Math.max(...this.funny(ply, tone).map((s) => situationInfo(s).weight));
      return (weight > 50 ? 3 : weight >= 6 ? 2 : weight >= 3 ? 1 : 0) + (names.some((s) => BAD.has(s)) ? 1.5 : 0) + this.random() * 3;
    });
    for (let k = 0; k < many; k++) {
      const [from, to] = [first + Math.round((k * n) / many), first + Math.round(((k + 1) * n) / many)];
      let best = -1;
      for (let ply = from; ply < to; ply++) if (asks[ply] >= 0 && !at.has(ply - 1) && (best < 0 || asks[ply] > asks[best])) best = ply;
      if (best >= 0) at.add(best);
    }
    return at;
  }

  /** What is said at a position from now on. Asked again for the same one, it is the same comment. */
  enter(ply: number): Comment | null {
    if (ply === this.here) return this.now;
    if (!this.slots[ply]) return null;
    // What was shown a moment ago counts, and so does what was heard last.
    const joked = this.now?.joke || this.o.heard.joked;
    this.here = ply;
    this.now = this.choose(ply, joked);
    return this.now;
  }

  /** Who talks at a position: the second personality, or not. */
  otherAt(ply: number): boolean {
    return this.slots[ply]?.other ?? false;
  }

  /** Calls the second personality, which stays for a while, or sends it away until it comes again by itself. */
  turn(ply: number): void {
    const to = !this.otherAt(ply);
    for (let p = ply; p < this.slots.length && (to ? p < ply + STAY : this.slots[p].other); p++) this.slots[p].other = to;
    if (ply === this.here) this.here = -1;
  }

  /** Everything in one go, to be said from the first to the last. */
  whole(): (Comment | null)[] {
    let joked = this.o.heard.joked;
    return this.slots.map((_, ply) => {
      const c = this.choose(ply, joked);
      joked = c?.joke ?? joked;
      return c;
    });
  }

  private choose(ply: number, joked: boolean): Comment | null {
    // Whoever jumps from one highlight to the next would hear hardly anything but jokes.
    const due = this.jokes < this.count / JOKE_EVERY[this.o.jokes] + 1;
    if (this.slots[ply].joke && due && !joked) {
      const line = this.line(ply, 'fun');
      if (line) return { line, joke: true };
    }
    const line = this.line(ply, 'plain');
    return line ? { line, joke: false } : null;
  }

  /** A comment was said, or stood on the screen long enough to be read. Usually it is the present one. */
  said(comment: Comment | null = this.now): void {
    if (!comment || this.counted.has(comment)) return;
    this.counted.add(comment);
    // One that had to come back is the newest again.
    this.before.delete(comment.line.id);
    this.before.add(comment.line.id);
    this.count++;
    if (comment.joke) this.jokes++;
    this.o.heard.add(comment.line, this.o.book);
  }

  /** This comment was heard, or read. */
  wasSaid(comment: Comment): boolean {
    return this.counted.has(comment);
  }

  /** Everything that may be said when a position is shown next: two lines where a joke is planned, as it gives way after another. */
  upcoming(ply: number): Line[] {
    const slot = this.slots[ply];
    if (!slot) return [];
    if (ply === this.here) return this.now ? [this.now.line] : [];
    return [slot.joke ? this.line(ply, 'fun') : undefined, this.line(ply, 'plain')].filter((l) => l !== undefined);
  }

  /** The line in a slot. One that has been said in the meantime makes room for another. */
  private line(ply: number, kind: 'plain' | 'fun'): Line | undefined {
    const slot = this.slots[ply];
    const held = slot[kind];
    // Somebody else may have taken over since it was planned.
    if (held && !this.o.heard.has(held) && (held.other ?? false) === slot.other && this.truths(ply).includes(held.when)) return held;
    if (held) this.out.delete(held.id);
    const tone = this.toneAt(ply);
    const line = kind === 'plain' ? this.pick(ply, PLAIN[this.o.jokes]) : tone && this.pick(ply, [tone]);
    slot[kind] = line;
    if (line) this.out.set(line.id, ply);
    return line;
  }

  private pick(ply: number, tones: readonly Tone[]): Line | undefined {
    const { book, heard } = this.o;
    const { other } = this.slots[ply];
    const plain = tones.includes('talk');
    const near = this.nearby(ply);
    const truths = this.truths(ply);
    const groups = tones.flatMap((tone) => truths.flatMap((when) => {
      const open = book.group(when, tone, other).filter((l) => !heard.has(l));
      const all = open.filter((l) => !this.before.has(l.id));
      const { weight, rest = 0 } = situationInfo(when);
      const gap = near.get(when);
      if (!all.length || (gap !== undefined && gap < rest)) return [];
      return [{ when, tone, weight, all, free: all.filter((l) => !this.out.has(l.id)), again: gap !== undefined && gap <= NEAR && weight > 1, resting: heard.resting(when, tone, other) }];
    }));
    const ready = groups.filter((g) => g.free.length);
    const fresh = ready.filter((g) => !g.resting);
    // Rather no joke at all than one from the last game.
    const pool = fresh.some((g) => !g.again) ? fresh.filter((g) => !g.again) : fresh.length || !plain ? fresh : ready;
    if (pool.length) {
      const { free, tone } = this.among(pool);
      return this.draw(free, ply, tone);
    }
    // Everything left is planned for another move of this game. That one will find something else.
    const rest = plain ? groups : groups.filter((g) => !g.resting);
    const taken = rest.length ? this.among(rest).all : [];
    // A short plain group can be through within one game. A joke is never told twice in it.
    if (!taken.length && plain) return this.oldest(ply);
    const far = [...taken].sort((a, b) => Math.abs((this.out.get(b.id) ?? ply) - ply) - Math.abs((this.out.get(a.id) ?? ply) - ply))[0];
    if (far) this.release(far);
    return far;
  }

  /** Everything that fits was said in this game: the one that was said longest ago, of those that are still to come in this round. */
  private oldest(ply: number): Line | undefined {
    const { book, heard } = this.o;
    const said = [...this.before];
    const all = this.truths(ply).flatMap((when) => (situationInfo(when).rest ? [] : book.group(when, 'talk', this.slots[ply].other).filter((l) => !heard.has(l))));
    return all.sort((a, b) => said.indexOf(a.id) - said.indexOf(b.id))[0];
  }

  private release(l: Line): void {
    const slot = this.slots[this.out.get(l.id) ?? -1];
    if (slot?.plain === l) slot.plain = undefined;
    if (slot?.fun === l) slot.fun = undefined;
    this.out.delete(l.id);
  }

  /** How far away the next remark of each kind is. */
  private nearby(ply: number): Map<Situation, number> {
    const out = new Map<Situation, number>();
    for (let d = 12; d > 0; d--) for (const at of [ply - d, ply + d]) {
      const slot = this.slots?.[at];
      const l = slot && (slot.joke ? slot.fun : slot.plain);
      if (l) out.set(l.when, d);
    }
    return out;
  }

  /** The most telling kind most of the time. Among equals, the one with more left to say. */
  private among<G extends { weight: number; tone: Tone; all: readonly Line[] }>(groups: readonly G[]): G {
    const weights = [...new Set(groups.map((g) => g.weight))].sort((a, b) => b - a);
    const level = weights.find((_, i) => i === weights.length - 1 || this.random() < TELLING)!;
    const pool = groups.filter((g) => g.weight === level);
    const share = (g: G) => Math.sqrt(g.all.length) * (g.tone === 'rude' ? RUDE : 1);
    let left = this.random() * pool.reduce((n, g) => n + share(g), 0);
    return pool.find((g) => (left -= share(g)) < 0) ?? pool[pool.length - 1];
  }

  /** Any line of a group, but not one from the end of the last round, and not the style of the joke next to it. */
  private draw(lines: readonly Line[], ply: number, tone: Tone): Line {
    const some = (from: readonly Line[], ok: (l: Line) => boolean) => (from.some(ok) ? from.filter(ok) : from);
    let from = some(lines, (l) => !this.o.heard.late(l));
    if (tone === 'savage') {
      const styles = new Set([-6, -5, -4, -3, -2, 2, 3, 4, 5, 6].map((d) => this.slots[ply + d]?.fun?.style).filter((x) => x !== undefined && x !== DEFAULT_STYLE));
      const enough = [-4, -3, -2, 2, 3, 4].some((d) => this.slots[ply + d]?.fun?.style === DEFAULT_STYLE) && this.random() < 0.5;
      from = some(from, (l) => !styles.has(l.style) && !(enough && l.style === DEFAULT_STYLE));
    }
    return from[Math.floor(this.random() * from.length)];
  }
}
