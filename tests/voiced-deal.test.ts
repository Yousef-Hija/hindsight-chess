// The lines of a voiced coach: dealt without repeats, with jokes at the right rate, and packed and locked for the website.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { comeAndGo, Heard, LineBook, NOTHING_HEARD, Talk, type Comment, type HeardData } from '@/core/coach/voiced/deal';
import { fileKey, isCode, makeLock, newCode, openLock, randomBytes, seal, showCode, tidyCode, unseal, unzip, WrongCode, zip } from '@/core/coach/voiced/lock';
import { headLines, linesOf, problemsOf, sharedLines, type CoachFile, type CoachHead, type JokeLevel, type Line, type OtherMode, type PackIndex, type Personality, type Tone } from '@/core/coach/voiced/pack';
import { ReviewTalk, summarySteps, truthsOf } from '@/core/coach/voiced/review';
import { NEEDED, SITUATIONS, type Situation } from '@/core/coach/voiced/situations';
import type { GameReview } from '@/core/review/types';
import type { ColorChar, GameRecord } from '@/core/types';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../e2e/fixtures/${name}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
const games = ['club', 'opera', 'trap', 'brilliant'].map(fixture);

/** Numbers that look random and are the same in every run. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let ids = 0;
const some = (n: number, when: Situation, tone: Tone = 'talk', style: string = tone === 'savage' ? 'roast' : tone): Line[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${ids++}`, text: `${when} ${tone} ${style} ${i}`, when, tone, style, file: `${when}-${tone}-${style}-${i}` }));
/** A coach with lines for everything. */
const everything = new LineBook((Object.keys(SITUATIONS) as Situation[]).flatMap((s) => [...some(6, s), ...some(3, s, 'friendly'), ...some(4, s, 'savage'), ...some(2, s, 'savage', 'news')]));
/** One with so many that nothing has to be held back. */
const rich = new LineBook((Object.keys(SITUATIONS) as Situation[]).flatMap((s) => [...some(40, s), ...some(40, s, 'friendly'), ...some(40, s, 'savage')]));
/** One with nothing but what a coach has to have. */
const least = new LineBook(NEEDED.flatMap((s) => some(2, s)));

const keep = (): { heard: () => Heard; data: () => HeardData } => {
  let data = NOTHING_HEARD;
  // Each game reads what was stored after the one before, as text.
  return { heard: () => new Heard(JSON.parse(JSON.stringify(data)) as HeardData, (d) => (data = d)), data: () => data };
};

/** Everything a coach says about a game, from the greeting to the end of the summary. */
function tell(which: (typeof games)[number], you: ColorChar, book: LineBook, heard: Heard, jokes: JokeLevel, random: () => number): Comment[] {
  const { game, review } = which;
  const talk = new ReviewTalk({ game, review, you, book, heard, jokes, random });
  const out: Comment[] = [];
  for (let ply = 0; ply <= review.moves.length; ply++) {
    const ready = talk.clipsAt(ply);
    const r = talk.at(ply);
    expect(r, `${game.id} ${ply}`).not.toBeNull();
    // What is said was asked for a move earlier, so that it is there in time.
    expect(ready).toContain(r!.comment.line.file);
    expect(r!.old).toBe(false);
    r!.said();
    expect(talk.at(ply)).toMatchObject({ comment: r!.comment, old: true });
    out.push(r!.comment);
  }
  for (const { remark, title } of talk.summary(you)) {
    // Only a coach with hardly any lines leaves a step without words, and it has a title and facts to show all the same.
    if (!remark) expect([title !== undefined, book]).toEqual([true, least]);
    remark?.said();
    if (remark) out.push(remark.comment);
  }
  return out;
}

describe('one game', () => {
  it.each(['off', 'friendly', 'savage'] as const)('has something true to say everywhere, and nothing twice: %s', (jokes) => {
    for (const g of games) for (const you of ['w', 'b'] as const) for (const book of [rich, everything, least]) {
      const said = tell(g, you, book, new Heard(NOTHING_HEARD), jokes, dice(3));
      const facts = [...truthsOf(g.game, g.review, you).slice(1), ...summarySteps(g.game, g.review, you).map((s) => s.truths)].filter((f, i) => i < g.review.moves.length || book !== least || f.some((s) => NEEDED.includes(s)));
      expect(said).toHaveLength(facts.length + 1);
      said.slice(1).forEach((c, i) => expect(facts[i]).toContain(c.line.when));
      if (book === rich) expect(new Set(said.map((c) => c.line.id)).size).toBe(said.length);
      expect(said.every((c) => c.joke === (c.line.tone !== 'talk'))).toBe(true);
      if (jokes === 'off') expect(said.some((c) => c.joke)).toBe(false);
      if (jokes === 'friendly') expect(said.some((c) => c.line.tone === 'savage')).toBe(false);
    }
  });
  it('the same comment stands when somebody comes back, and another one when a new review begins', () => {
    const { game, review } = games[0];
    const { heard } = keep();
    const h = heard();
    const talk = new ReviewTalk({ game, review, you: 'w', book: everything, heard: h, jokes: 'savage', random: dice(1) });
    const first = talk.at(5)!;
    first.said();
    talk.at(6)!.said();
    expect(talk.at(6)!.old).toBe(true);
    // Said once, it is over: a second visit finds something else to say, or the same if there is nothing.
    expect(talk.at(5)!.comment.line.id).not.toBe(first.comment.line.id);
    const again = new ReviewTalk({ game, review, you: 'w', book: everything, heard: h, jokes: 'savage', random: dice(1) });
    expect(again.at(5)!.comment.line.id).not.toBe(first.comment.line.id);
  });
  it('a comment that was only flicked past is still new', () => {
    const { game, review } = games[0];
    const { heard, data } = keep();
    const talk = new ReviewTalk({ game, review, you: 'w', book: everything, heard: heard(), jokes: 'off', random: dice(1) });
    const at = [1, 2, 3, 4].map((ply) => talk.at(ply)!.comment.line.id);
    expect(data().count).toBe(0);
    expect([1, 2, 3, 4].map((ply) => talk.at(ply)!.comment.line.id)).toEqual(at);
  });
});

describe('many games', () => {
  /** Review after review with what was kept in between. */
  const series = (book: LineBook, jokes: JokeLevel, n: number): Comment[] => {
    const { heard } = keep();
    const random = dice(11);
    return Array.from({ length: n }, (_, i) => tell(games[i % games.length], i % 2 ? 'b' : 'w', book, heard(), jokes, random)).flat();
  };
  it.each([['many', rich], ['few', everything], ['hardly any', least]] as const)('no line comes back before its whole group was heard: %s lines', (_, book) => {
    for (const jokes of ['off', 'savage'] as const) {
      const heard = new Map<string, Set<string>>();
      for (const { line } of series(book, jokes, 24)) {
        const group = `${line.when}|${line.tone}`;
        const round = heard.get(group) ?? new Set();
        expect(round.has(line.id), line.text).toBe(false);
        round.add(line.id);
        heard.set(group, round.size === book.group(line.when, line.tone).length ? new Set() : round);
      }
    }
  });
  it.each([['friendly', 8], ['savage', 3]] as const)('%s: one in %i is a joke, and never two in a row', (jokes, every) => {
    const said = series(rich, jokes, 24);
    const funny = said.filter((c) => c.joke).length;
    expect(said.length / funny).toBeGreaterThan(every * 0.9);
    expect(said.length / funny).toBeLessThan(every * 1.12);
    expect(said.some((c, i) => c.joke && said[i + 1]?.joke)).toBe(false);
  });
  it('skipping from one highlight to the next is no flood of jokes', () => {
    const { game, review } = games[1];
    const random = dice(5);
    const talk = new ReviewTalk({ game, review, you: 'w', book: everything, heard: new Heard(NOTHING_HEARD), jokes: 'savage', random });
    // Back and forth over the whole game, in big steps.
    const said = Array.from({ length: 120 }, (_, i) => talk.at(1 + ((i * 7) % review.moves.length))!).map((r) => (r.said(), r.comment));
    expect(said.filter((c) => c.joke).length).toBeLessThanOrEqual(120 / 3 + 1);
    expect(said.some((c, i) => c.joke && said[i + 1]?.joke)).toBe(false);
  });
  it('a joke that is due after a joke gives way to the plain line that was made ready beside it', () => {
    const book = new LineBook([...some(5, 'good'), ...some(5, 'good', 'savage')]);
    const heard = new Heard({ count: 9, joke: true, groups: {} });
    const talk = new Talk({ truths: [['good'], ['good'], ['good']], book, heard, jokes: 'savage', random: () => 0.99 });
    const two = [0, 1, 2].map((ply) => talk.upcoming(ply)).find((l) => l.length === 2)!;
    expect(two.map((l) => l.tone)).toEqual(['savage', 'talk']);
    expect(talk.enter([0, 1, 2].find((ply) => talk.upcoming(ply).length === 2)!)!.line).toBe(two[1]);
  });
  it('a small group of jokes rests before it starts again', () => {
    const [one] = some(1, 'good', 'savage');
    const book = new LineBook([...some(300, 'good'), one]);
    const heard = new Heard(NOTHING_HEARD);
    const at: number[] = [];
    for (let g = 0, n = 0; g < 30; g++) {
      const talk = new Talk({ truths: Array.from({ length: 20 }, () => ['good'] as const), book, heard, jokes: 'savage', random: dice(g + 1) });
      for (let ply = 0; ply < 20; ply++, n++) {
        if (talk.enter(ply)!.joke) at.push(n);
        talk.said();
      }
    }
    expect(at.length).toBeGreaterThan(1);
    expect(Math.min(...at.slice(1).map((x, i) => x - at[i]))).toBeGreaterThanOrEqual(200);
  });
  it('two savage lines near each other are not in the same style', () => {
    const book = new LineBook([...some(200, 'good'), ...some(40, 'good', 'savage'), ...['news', 'nature', 'parent', 'trailer', 'breakup'].flatMap((x) => some(40, 'good', 'savage', x))]);
    const talk = new Talk({ truths: Array.from({ length: 90 }, () => ['good'] as const), book, heard: new Heard(NOTHING_HEARD), jokes: 'savage', random: dice(2) });
    const styles: string[] = [];
    for (let ply = 0; ply < 90; ply++) {
      const c = talk.enter(ply)!;
      if (c.joke) styles.push(c.line.style);
      talk.said();
    }
    expect(styles.length).toBeGreaterThan(25);
    expect(styles.filter((s, i) => s !== 'roast' && s === styles[i + 1])).toEqual([]);
    expect(new Set(styles).size).toBe(6);
  });
  it('spoilt notes about what was heard do no harm', () => {
    const talk = new Talk({ truths: [['good']], book: new LineBook(some(2, 'good')), heard: new Heard({ count: 1, groups: { 'good|talk': { ids: ['gone', 'gone too'] } } }), jokes: 'off' });
    expect(talk.enter(0)!.line.when).toBe('good');
  });
});

describe('two personalities', () => {
  const SITUATION = Object.keys(SITUATIONS) as Situation[];
  const second = (lines: readonly Line[]): Line[] => lines.map((l) => ({ ...l, id: `2${l.id}`, text: `other ${l.text}`, file: `2${l.file}`, other: true }));
  const both = new LineBook([...rich.lines, ...second(rich.lines)]);
  /** Coaches whose file has all kinds of plain lines. */
  const rough = new LineBook(SITUATION.flatMap((s) => [...some(12, s), ...some(12, s, 'rude'), ...some(12, s, 'savage')]));
  const review = (g: (typeof games)[number], other: OtherMode, random = dice(4), jokes: JokeLevel = 'savage') => new ReviewTalk({ ...g, you: 'w', book: both, heard: new Heard(NOTHING_HEARD), jokes, other, random });
  /** Who said what, from the greeting to the last word. */
  const played = (g: (typeof games)[number], talk: ReviewTalk, you: ColorChar = 'w') => {
    const moves = Array.from({ length: g.review.moves.length + 1 }, (_, ply) => {
      const ready = talk.clipsAt(ply);
      const r = talk.at(ply)!;
      expect(ready).toContain(r.comment.line.file);
      expect(r.comment.line.other ?? false).toBe(talk.otherAt(ply));
      r.said();
      return r.comment;
    });
    return { moves, summary: talk.summary(you).map(({ remark }) => remark!.comment) };
  };

  it('off and on: only one of them talks, from the greeting to the last word', () => {
    for (const g of games) for (const [mode, is] of [['off', false], ['on', true]] as const) {
      const { moves, summary } = played(g, review(g, mode));
      expect([...moves, ...summary].every((c) => (c.line.other ?? false) === is)).toBe(true);
      expect([...moves, ...summary].some((c) => c.line.when.startsWith('enter'))).toBe(false);
    }
  });
  it('a coach with one personality is alone in every mode', () => {
    for (const mode of ['off', 'on', 'auto'] as const) {
      const talk = new ReviewTalk({ ...games[0], you: 'w', book: everything, heard: new Heard(NOTHING_HEARD), jokes: 'savage', other: mode, random: dice(4) });
      for (let ply = 0; ply <= games[0].review.moves.length; ply++) expect([talk.otherAt(ply), talk.at(ply)!.comment.line.other]).toEqual([false, undefined]);
      expect(talk.summary('w').every((s) => s.remark && !s.remark.comment.line.other)).toBe(true);
    }
  });
  it('by itself: the second one comes with a mistake, stays for a while, goes again, and each says so', () => {
    let [turns, words, atSlip] = [0, 0, 0];
    for (let seed = 1; seed <= 12; seed++) for (const g of games) {
      const talk = review(g, 'auto', dice(seed));
      const facts = truthsOf(g.game, g.review, 'w');
      const { moves } = played(g, talk);
      expect([talk.otherAt(0), talk.otherAt(1)]).toEqual([false, false]);
      moves.forEach((c, ply) => {
        const turned = ply > 0 && talk.otherAt(ply) !== talk.otherAt(ply - 1);
        if (c.line.when.startsWith('enter')) expect(turned).toBe(true);
        if (!turned) return;
        turns++;
        if (c.line.when.startsWith('enter')) words++;
        if (talk.otherAt(ply) && facts[ply].some((s) => ['blunder', 'mistake', 'win.missed', 'mate.missed', 'lost', 'gift.missed'].includes(s))) atSlip++;
        if (c.line.when === 'enter.mistake') expect(facts[ply].some((s) => ['blunder', 'mistake', 'win.missed', 'mate.missed', 'mate1.missed', 'gift.missed'].includes(s))).toBe(true);
      });
    }
    expect(turns).toBeGreaterThan(60);
    expect(words / turns).toBeGreaterThan(0.5);
    expect(atSlip).toBeGreaterThan(15);
  });
  it('comes and goes in stretches, not at every move', () => {
    const quiet = Array.from({ length: 400 }, () => ['good'] as const);
    const at = comeAndGo(quiet, dice(9));
    const runs = at.reduce<{ on: boolean; n: number }[]>((r, on) => (r.at(-1)?.on === on ? r.with(-1, { on, n: r.at(-1)!.n + 1 }) : [...r, { on, n: 1 }]), []);
    expect(at[0]).toBe(false);
    expect(runs.length).toBeGreaterThan(20);
    for (const { on, n } of runs.slice(1, -1)) expect(n).toBeGreaterThanOrEqual(on ? 3 : 10);
    expect(Math.max(...runs.filter((r) => r.on).map((r) => r.n))).toBeLessThanOrEqual(9);
    // A blunder calls it nearly every time, and a brilliant move may send it away early.
    const calls = Array.from({ length: 200 }, (_, i) => comeAndGo([['intro'], ['good'], ['good'], ['good'], ['blunder', 'hung.queen']], dice(i))[4]).filter(Boolean).length;
    expect(calls).toBeGreaterThan(160);
  });
  it('called and sent away by hand', () => {
    const quiet = Array.from({ length: 40 }, (): readonly Situation[] => ['good']);
    const talk = new Talk({ truths: quiet, book: both, heard: new Heard(NOTHING_HEARD), jokes: 'off', other: quiet.map(() => false), entrances: true, random: dice(2) });
    expect(talk.enter(5)!.line.other).toBeUndefined();
    talk.said();
    talk.turn(5);
    const called = talk.enter(5)!;
    expect([called.line.other, called.line.when]).toEqual([true, 'enter']);
    talk.said();
    expect(Array.from({ length: 14 }, (_, ply) => talk.otherAt(ply)).lastIndexOf(true)).toBe(10);
    expect(talk.enter(6)!.line.other).toBe(true);
    talk.turn(6);
    expect(talk.enter(6)!.line.other).toBeUndefined();
    expect(Array.from({ length: 40 }, (_, ply) => talk.otherAt(ply)).filter(Boolean)).toHaveLength(1);
  });
  it('what was heard counts for each of them alone', () => {
    const [a, b] = [some(1, 'good'), some(2, 'best')];
    const book = new LineBook([...a, ...b, ...second([...a, ...b])]);
    const heard = new Heard(NOTHING_HEARD);
    heard.add(book.group('best', 'talk')[0], book);
    expect(heard.has(book.group('best', 'talk', true)[0])).toBe(false);
    expect(heard.has(book.group('best', 'talk')[0])).toBe(true);
    // Notes from before there was a second personality still count for the first.
    const old = new Heard({ count: 1, joke: false, groups: { 'best|talk': { ids: [b[0].id] } } });
    expect([old.has(book.group('best', 'talk')[0]), old.has(book.group('best', 'talk', true)[0])]).toEqual([true, false]);
  });
  it('swears only in savage mode, and mostly then', () => {
    for (const jokes of ['off', 'friendly', 'savage'] as const) {
      const { heard } = keep();
      const said = games.flatMap((g, i) => tell(g, i % 2 ? 'b' : 'w', rough, heard(), jokes, dice(i)));
      const rude = said.filter((c) => c.line.tone === 'rude').length;
      if (jokes !== 'savage') expect(rude).toBe(0);
      else expect(rude / said.filter((c) => !c.joke).length).toBeGreaterThan(0.5);
      expect(said.filter((c) => c.line.tone === 'rude').every((c) => !c.joke)).toBe(true);
    }
  });
});

describe('the file of a coach', () => {
  const coach = (lines: CoachFile['lines'], over: Partial<CoachFile> = {}): CoachFile => ({ id: 'ada', name: 'Ada', role: 'r', personality: 'p', voice: 'v', lines, ...over });
  const complete = Object.fromEntries(NEEDED.map((s) => [s, { talk: [`About ${s}.`] }]));
  it('is fine with a plain line for all that is needed', () => expect(problemsOf(coach(complete))).toEqual([]));
  it('names what is missing, wrong or there twice', () => {
    expect(problemsOf(coach({ good: { talk: ['Hi.'] } })).join()).toMatch(/"blunder" needs plain lines/);
    expect(problemsOf(coach({ good: { talk: ['Hi.'] } }, { draft: true }))).toEqual([]);
    expect(problemsOf(coach({ ...complete, 'fork.fund': { talk: ['x'] } })).join()).toMatch(/no situation "fork\.fund"\. Did you mean .*fork\.found/);
    expect(problemsOf(coach({ ...complete, great: { talk: ['Same.'], shy: ['x'] } as never })).join()).toMatch(/"great" has "shy"/);
    expect(problemsOf(coach({ ...complete, great: { talk: ['Same.'] }, good: { talk: ['Same.', ' '] } })).join()).toMatch(/there twice.*Same\.|empty line/);
    expect(problemsOf(coach(complete, { id: 'Ada B', name: '' }))).toHaveLength(2);
  });
  it('a second personality needs all that the first one does, and words of its own', () => {
    const dark: Personality = { name: 'Dark Ada', role: 'r', personality: 'p', voice: 'v', glow: '#c0142c', lines: Object.fromEntries(NEEDED.map((s) => [s, { talk: [`Darkness, and ${s}.`], rude: [`Damn ${s}.`] }])) };
    expect(problemsOf(coach(complete, { other: dark }))).toEqual([]);
    expect(problemsOf(coach(complete, { other: { ...dark, role: ' ', glow: 'red' } })).join()).toMatch(/"role" of "other" is missing.*"glow" of "other"/);
    expect(problemsOf(coach(complete, { other: { ...dark, lines: { good: { talk: ['Hm.'] } } } })).join()).toMatch(/"blunder" of "other" needs plain lines/);
    expect(problemsOf(coach(complete, { other: { ...dark, lines: { ...dark.lines, good: { talk: ['About good.'] } } } })).join()).toMatch(/there twice.*About good\./);
    expect(problemsOf(coach(complete, { other: { name: 'x' } as never })).join()).toMatch(/"lines" of "other" is missing/);
    const lines = linesOf(coach({ good: { talk: ['a'] } }, { other: { ...dark, lines: { good: { rude: ['b'] } } } }));
    expect(lines.map((l) => [l.text, l.tone, l.other])).toEqual([['a', 'talk', false], ['b', 'rude', true]]);
    expect(sharedLines([coach(complete, { other: dark }), coach({ good: { talk: ['Damn good!'] } }, { id: 'bo' })])).toEqual([{ text: 'damn good', coaches: ['ada', 'bo'] }]);
  });
  it('sorts savage lines by style, or not', () => {
    const lines = linesOf(coach({ good: { talk: ['a'], friendly: ['b'], savage: { news: ['c'], roast: ['d'] } }, best: { savage: ['e'] } }));
    expect(lines.map((l) => [l.when, l.tone, l.style, l.text])).toEqual([['good', 'talk', 'talk', 'a'], ['good', 'friendly', 'friendly', 'b'], ['good', 'savage', 'news', 'c'], ['good', 'savage', 'roast', 'd'], ['best', 'savage', 'roast', 'e']]);
  });
  it('shares no line with another coach, not even with other signs', () => {
    const [a, b] = [coach({ good: { talk: ['Well, that was good!'] } }), coach({ best: { savage: ['Well that was good.'] } }, { id: 'bo' })];
    expect(sharedLines([a, b])).toEqual([{ text: 'well that was good', coaches: ['ada', 'bo'] }]);
    expect(sharedLines([a, a])).toEqual([]);
  });
});

describe('the coaches in this repository', () => {
  const folder = new URL('../coaches/', import.meta.url).pathname;
  // One with a lock is only on the computer of whoever made it.
  const all = readdirSync(folder).filter((name) => existsSync(join(folder, name, 'coach.json'))).map((name) => JSON.parse(readFileSync(join(folder, name, 'coach.json'), 'utf8')) as CoachFile);
  it('have a line for all that is needed, and none in common', () => {
    expect(all.map((c) => c.id)).toContain('example');
    for (const c of all) expect(problemsOf({ ...c, draft: false }), c.id).toEqual([]);
    expect(sharedLines(all)).toEqual([]);
  });
});

describe('the lock', () => {
  const text = (b: Uint8Array) => new TextDecoder().decode(b);
  const bytes = (t: string) => new TextEncoder().encode(t);
  it('opens with the code, however it is typed, and with no other', async () => {
    const code = newCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
    const raw = randomBytes(32);
    const lock = await makeLock(code, raw, 1000);
    for (const typed of [code, code.toLowerCase(), code.replaceAll('-', ' '), ` ${code.replaceAll('-', '')} `]) expect(await openLock(lock, typed)).toEqual(raw);
    const other = showCode((tidyCode(code)[0] === '7' ? '8' : '7') + tidyCode(code).slice(1));
    await expect(openLock(lock, other)).rejects.toThrow(WrongCode);
    await expect(openLock(lock, 'abc')).rejects.toThrow(WrongCode);
    expect(JSON.stringify(lock)).not.toContain(tidyCode(code));
  });
  it('reads look-alikes as what they must be', () => {
    expect(tidyCode('oil1-abcd-0000')).toBe('0111ABCD0000');
    expect(isCode('oil1-abcd-0000')).toBe(true);
    expect(isCode('uuuu-abcd-0000')).toBe(false);
    expect(isCode('abcd-0000')).toBe(false);
  });
  it('gives back what was locked, and notices every change', async () => {
    const key = await fileKey(randomBytes(32));
    const data = bytes('A clip of somebody’s voice, '.repeat(40));
    const file = await seal(key, await zip(data));
    expect(file.length).toBeLessThan(data.length);
    expect(text(await unzip(await unseal(key, file)))).toBe(text(data));
    file[file.length >> 1] ^= 1;
    await expect(unseal(key, file)).rejects.toThrow();
    await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow();
  });
});

describe('npm run coaches', () => {
  const root = mkdtempSync(join(tmpdir(), 'coaches-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  /** Coaches in a folder of their own, and the app they go into. */
  const place = (name: string) => {
    const [from, to] = [join(root, name, 'from'), join(root, name, 'to')];
    const run = (script: string, args: string[] = [], folders = { from, to }): string =>
      execFileSync('npx', ['tsx', `scripts/coaches/${script}.ts`, ...args], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, COACHES_FROM: folders.from, COACHES_TO: folders.to } });
    const write = (id: string, coach: Partial<CoachFile>) => {
      mkdirSync(join(from, id, 'clips'), { recursive: true });
      const lines = Object.fromEntries(NEEDED.map((s) => [s, { talk: [`${id} about ${s}.`] }]));
      writeFileSync(join(from, id, 'coach.json'), JSON.stringify({ id, name: id.toUpperCase(), role: 'r', personality: 'p', voice: 'v', lines: { ...lines, good: { talk: [`${id} likes it.`], savage: { news: [`${id} is shocked.`] } } }, ...coach }));
    };
    const index = () => JSON.parse(readFileSync(join(to, 'index.json'), 'utf8')) as PackIndex;
    /** Records everything on the list. */
    const record = (id: string) => {
      for (const line of run('pack', ['--list', id]).split('\n').filter((l) => /^\w+\.mp3 /.test(l))) writeFileSync(join(from, id, 'clips', line.split(' ')[0]), `sound of ${line.slice(line.lastIndexOf('  ') + 2)}`);
    };
    return { from, to, run, write, index, record };
  };
  const { from, to, run, write, index, record } = place('one');
  /** What a script says when it refuses. */
  const refusal = (of: () => string): string => {
    try {
      return `went through: ${of()}`;
    } catch (e) {
      return (e as { stderr: string }).stderr;
    }
  };

  it('packs an open and a locked coach, and gets the locked one back with its code', () => {
    write('open', {});
    write('shut', { locked: true, picture: { file: 'face.png', viewBox: '0 0 9 9', place: [0, 0, 9, 9] } });
    writeFileSync(join(from, 'shut', 'face.png'), 'a face');
    write('later', { draft: true, lines: { good: { talk: ['Not yet.'] } } });
    record('open');
    record('shut');
    const said = run('pack');
    expect(said).toMatch(/OPEN: \d+ lines/);
    expect(said).not.toMatch(/without a recording|LATER/);
    const { coaches } = index();
    expect(coaches).toHaveLength(2);
    const open = coaches.find((c) => c.name === 'OPEN')!;
    const shut = coaches.find((c) => c !== open)!;
    // Nothing that can be seen says whose the locked one is.
    expect(Object.keys(shut).sort()).toEqual(['head', 'id', 'lock', 'source']);
    expect(shut.id).toMatch(/^[0-9a-f]{8}$/);
    const files = readdirSync(join(to, shut.id));
    expect(files.every((f) => /^[0-9a-f]{16}\.bin$/.test(f))).toBe(true);
    const code = readFileSync(join(from, 'shut', 'code.txt'), 'utf8').trim();
    const all = [JSON.stringify(shut), ...files.map((f) => readFileSync(join(to, shut.id, f), 'latin1'))].join('\n');
    for (const secret of ['shut', 'SHUT', 'sound of', 'a face', tidyCode(code), code]) expect(all).not.toContain(secret);
    const head = JSON.parse(readFileSync(join(to, open.id, open.head), 'utf8')) as CoachHead;
    const lines = headLines(head);
    expect(lines).toHaveLength(NEEDED.length + 1);
    for (const l of lines) expect(readFileSync(join(to, open.id, l.file), 'utf8')).toBe(`sound of ${l.text}`);
    expect(lines.find((l) => l.tone === 'savage')).toMatchObject({ when: 'good', style: 'news', text: 'open is shocked.' });

    // On another computer.
    const elsewhere = join(root, 'elsewhere');
    expect(run('open', [code.toLowerCase()], { from: elsewhere, to })).toMatch(/clips, and all lines/);
    for (const f of ['coach.json', 'face.png', 'code.txt']) expect(readFileSync(join(elsewhere, 'shut', f), 'utf8')).toBe(readFileSync(join(from, 'shut', f), 'utf8'));
    expect(readdirSync(join(elsewhere, 'shut', 'clips')).sort()).toEqual(readdirSync(join(from, 'shut', 'clips')).sort());
    expect(run('open', [newCode()], { from: elsewhere, to })).toMatch(/opens none/);
  }, 60_000);

  it('packs both personalities with their pictures, and gets them back', () => {
    const two = place('two');
    const dark = { name: 'BOTH AT NIGHT', role: 'r', personality: 'p', voice: 'v', glow: '#c0142c', picture: { file: 'night.png', viewBox: '0 0 9 9', place: [0, 0, 9, 9] }, lines: Object.fromEntries(NEEDED.map((s) => [s, { talk: [`the night about ${s}.`], rude: [`the damn night about ${s}.`] }])) } as unknown as Personality;
    two.write('both', { locked: true, picture: { file: 'day.png', viewBox: '0 0 9 9', place: [0, 0, 9, 9] }, other: dark });
    writeFileSync(join(two.from, 'both', 'day.png'), 'a face by day');
    // Without its picture, nothing is packed.
    expect(refusal(() => two.run('pack'))).toMatch(/both: the picture night\.png isn't there/);
    writeFileSync(join(two.from, 'both', 'night.png'), 'a face by night');
    expect(two.run('pack', ['--list', 'both'])).toMatch(/other, good, rude {2}the damn night about good\./);
    two.record('both');
    expect(two.run('pack')).toMatch(new RegExp(`BOTH: ${NEEDED.length * 3 + 1} lines`));
    const code = readFileSync(join(two.from, 'both', 'code.txt'), 'utf8').trim();
    const back = join(root, 'back');
    two.run('open', [code], { from: back, to: two.to });
    for (const f of ['coach.json', 'day.png', 'night.png']) expect(readFileSync(join(back, 'both', f), 'utf8')).toBe(readFileSync(join(two.from, 'both', f), 'utf8'));
    expect(readdirSync(join(back, 'both', 'clips')).sort()).toEqual(readdirSync(join(two.from, 'both', 'clips')).sort());
    // Packed again from there, the app has the same files.
    const before = readdirSync(join(two.to, two.index().coaches[0].id)).sort();
    expect(two.run('pack', [], { from: back, to: two.to })).toMatch(/ 0 new files, 0 old ones removed/);
    expect(readdirSync(join(two.to, two.index().coaches[0].id)).sort()).toEqual(before);
  }, 60_000);

  it('changes only what has changed, and leaves a coach alone whose folder is elsewhere', () => {
    const before = index();
    const shut = before.coaches.find((c) => c.lock)!;
    const files = readdirSync(join(to, shut.id)).sort();
    expect(run('pack')).toMatch(/SHUT: .* 0 new files, 0 old ones removed/);
    expect(index()).toEqual(before);
    expect(readdirSync(join(to, shut.id)).sort()).toEqual(files);
    // One recording is gone: its line is left out, and counted.
    const [clip] = readdirSync(join(from, 'open', 'clips'));
    rmSync(join(from, 'open', 'clips', clip));
    rmSync(join(from, 'shut'), { recursive: true });
    expect(run('pack')).toMatch(/OPEN: .* 1 without a recording left out/);
    expect(index().coaches.find((c) => c.lock)).toEqual(shut);
    expect(existsSync(join(to, shut.id, shut.head))).toBe(true);
  }, 60_000);

  it('says what is wrong instead of packing it', () => {
    write('copycat', { lines: Object.fromEntries(NEEDED.map((s) => [s, { talk: [`open about ${s}.`] }])) });
    expect(refusal(() => run('pack'))).toMatch(/open and copycat share a line|copycat and open share a line/);
    rmSync(join(from, 'copycat'), { recursive: true });
  }, 60_000);

  it('puts coaches with the same code behind one lock, and gives all of them another one', () => {
    const friends = place('friends');
    const code = (id: string, now?: string): string => {
      const file = join(friends.from, id, 'code.txt');
      if (now) writeFileSync(file, now);
      return readFileSync(file, 'utf8').trim();
    };
    const open = (typed: string, folder: string) => friends.run('open', [typed], { from: join(root, folder), to: friends.to });
    for (const id of ['ada', 'bo', 'kim']) {
      friends.write(id, { locked: true });
      friends.record(id);
    }
    friends.run('pack');
    // Bo gets Ada's code later, however it is written, and Kim keeps one of their own.
    const first = code('ada');
    friends.run('pack', ['--remove', friends.index().coaches[1].id]);
    code('bo', first.toLowerCase().replaceAll('-', ''));
    friends.run('pack');
    const [ada, kim, bo] = friends.index().coaches;
    expect(bo.lock).toEqual(ada.lock);
    expect(kim.lock!.key).not.toBe(ada.lock!.key);
    const said = open(first, 'two');
    expect(said).toMatch(/coaches\/ada: .*coaches\/bo: /s);
    expect(said).not.toContain('kim');

    friends.run('pack', ['--new-code', 'bo']);
    expect(code('bo')).not.toBe(first);
    expect(code('ada')).toBe(code('bo'));
    expect(code('kim')).not.toBe(code('bo'));
    const now = friends.index().coaches;
    expect(now).toHaveLength(3);
    expect(now).toContainEqual(kim);
    expect(readdirSync(friends.to).sort()).toEqual(['index.json', ...now.map((c) => c.id)].sort());
    expect(open(first, 'three')).toMatch(/opens none/);
    expect(open(code('ada'), 'three')).toMatch(/coaches\/ada: .*coaches\/bo: |coaches\/bo: .*coaches\/ada: /s);

    // A coach whose folder is elsewhere isn't thrown away with the old code.
    rmSync(join(friends.from, 'ada'), { recursive: true });
    expect(refusal(() => friends.run('pack', ['--new-code', 'bo']))).toMatch(/also opens ada, who would be lost/);
    expect(friends.index().coaches).toEqual(now);
  }, 60_000);
});
