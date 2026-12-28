// The voice: words as they are said, cut into pieces, turned into sounds, and made in the right order.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coachScript } from '@/core/coach/comment';
import { sentences, spokenText } from '@/core/coach/say';
import { COACH_ORDER, VOICES } from '@/core/coach/voices';
import { Dropped, VoiceDesk } from '@/core/speech/desk';
import { say } from '@/core/speech/model';
import { fromHalf, lineFor, packFor, packNow, playRate, STYLE_WIDTH, styleRow, type Line } from '@/core/speech/pack';
import { finish, kittenInput, kokoroInput, soundsOf } from '@/core/speech/sounds';
import { KITTEN_SIGNS, KOKORO_SIGNS } from '@/core/speech/vocab';
import { pauseAfter, pieces, sayable } from '@/core/speech/words';
import { newWords } from '@/ui/common/aloud';

describe('words as they are said', () => {
  it.each([
    ['You had 0:17 left.', 'You had 17 seconds left.'], ['You had 2:05 left.', 'You had 2 minutes 5 left.'], ['It took 1:00.', 'It took 1 minute.'], ['1:30:12 on the clock', '1 hour 30 on the clock'],
    ['It took 9 s.', 'It took 9 seconds'], ['You score 54% here.', 'You score 54 percent here.'], ['The bar shows −1.5.', 'The bar shows minus 1.5.'],
    ['a rook a to d1', 'a rook eigh to d1'], ['a rook a day', 'a rook a day'], ['A fianchetto in the Pirc Defense.', 'A fee an ketto in the Peerts Defense.'], ['The Grünfeld stays.', 'The Grünfeld stays.'], ['Gligorić was there', 'Gligorich was there'],
  ])('%s', (text, said) => expect(sayable(text)).toBe(said));
  it('changes whole words only', () => {
    expect(sayable('Melodies and gelatine')).toBe('Melodies and gelatine');
  });
});

describe('pieces of a text', () => {
  it('starts with something short, so there is soon something to hear', () => {
    expect(pieces('Now it is the Indian Defense, Accelerated London System.')).toEqual(['Now it is the Indian Defense,', 'Accelerated London System.']);
    expect(pieces('The books end here. It takes space in the centre, and that is all.')).toEqual(['The books end here.', 'It takes space in the centre, and that is all.']);
  });
  it('keeps a word or two together with what follows', () => {
    expect(pieces('Oof. That one hurts. Yes.')).toEqual(['Oof. That one hurts. Yes.']);
    expect(pieces('Hi! I am here!')).toEqual(['Hi! I am here!']);
  });
  it('cuts a very long sentence near its middle', () => {
    const long = `Well, ${Array.from({ length: 12 }, (_, i) => `the ${i + 1}th thing about this move`).join(', ')}.`;
    const cut = pieces(`A first sentence is here. ${long}`);
    expect(Math.max(...cut.map((p) => p.length))).toBeLessThanOrEqual(260);
    expect(cut.join(' ')).toBe(`A first sentence is here. ${long}`);
  });
  it('loses nothing of what the coaches write', () => {
    const { game, review } = JSON.parse(readFileSync(new URL('../e2e/fixtures/opera.json', import.meta.url), 'utf8'));
    for (const id of COACH_ORDER) for (const text of coachScript(game, review, id)) {
      const words = sayable(spokenText(text));
      expect(pieces(words).join(' ')).toBe(words);
      expect(words).not.toMatch(/\[\[|\]\]|[♔-♟]/);
    }
  });
  it('waits longer after a sentence than after a comma', () => {
    expect(pauseAfter('Yes.')).toBeGreaterThan(pauseAfter('Yes,'));
    expect(pauseAfter('“Really?”')).toBe(pauseAfter('Really?'));
  });
});

describe('sounds', () => {
  const upper = async (text: string) => text.toUpperCase();
  it('keep the punctuation, which is where a voice breathes', async () => {
    expect(await soundsOf('well, yes: take it!', 'en-us', upper)).toBe('WELL, YES: TAKE IT!');
    expect(await soundsOf('“so”', 'en-gb', upper)).toBe('“SO”');
    expect(await soundsOf('', 'en-us', upper)).toBe('');
  });
  it('become numbers with a stop at both ends', () => {
    const kokoro = kokoroInput('hæt.');
    expect(kokoro).toEqual([0, ...['h', 'æ', 't', '.'].map((c) => KOKORO_SIGNS.get(c)!), 0]);
    // An r that rolls is not in the model's alphabet.
    expect(kokoroInput('r')).toEqual([0, KOKORO_SIGNS.get('ɹ')!, 0]);
    const space = KITTEN_SIGNS.get(' ')!;
    expect(kittenInput('hæt.')).toEqual([0, ...['h', 'æ', 't'].map((c) => KITTEN_SIGNS.get(c)!), space, KITTEN_SIGNS.get('.')!, KITTEN_SIGNS.get('…')!, 0]);
  });
  it('are brought to one loudness, without the silence around them', () => {
    const tone = (level: number) => Float32Array.from({ length: 24000 }, (_, i) => (i > 6000 && i < 18000 ? level * Math.sin(i / 8) : 0));
    const loudness = (s: Float32Array) => Math.sqrt(s.reduce((sum, x) => sum + x * x, 0) / s.length);
    const [soft, loud] = [finish(tone(0.08)), finish(tone(0.5))];
    expect(soft.length).toBeLessThan(15000);
    expect(soft.length).toBeGreaterThan(12000);
    expect(loudness(soft)).toBeCloseTo(loudness(loud), 2);
    expect(Math.abs(soft[0])).toBeLessThan(0.01);
    expect(finish(new Float32Array(5000))).toHaveLength(0);
  });
});

describe('a line for a model', () => {
  it('talks slower by as much as playing it faster makes up for', () => {
    const cast = { voice: 'x', tune: 12, pace: 1.2 };
    expect(playRate(cast)).toBe(2);
    expect(lineFor('hi', cast, 'studio')).toEqual({ text: 'hi', voice: 'x', speed: 0.6 });
    expect(lineFor('hi', cast, 'light').speed).toBeCloseTo(0.48);
    expect(lineFor('hi', { ...cast, tune: 0 }, 'studio', 1.5).speed).toBeCloseTo(1.8);
    expect(lineFor('hi', { ...cast, tune: 0 }, 'studio', 9).speed).toBe(2);
  });
  it('takes the row of a voice that suits the length', () => {
    const pack = { voices: ['one', 'two'], rows: 3 };
    // 1, 2, 3 for the first voice and 4, 5, 6 for the second, at half precision.
    const half = [0x3c00, 0x4000, 0x4200, 0x4400, 0x4500, 0x4600];
    const styles = Uint16Array.from({ length: 6 * STYLE_WIDTH }, (_, i) => half[Math.floor(i / STYLE_WIDTH)]);
    expect(styleRow(styles, pack, 'two', 1)).toHaveLength(STYLE_WIDTH);
    expect([0, 1, 2, 99].map((n) => styleRow(styles, pack, 'two', n)[7])).toEqual([4, 5, 6, 6]);
    expect(() => styleRow(styles, pack, 'three', 1)).toThrow('three');
    expect([0x0000, 0xbc00, 0x0001].map(fromHalf)).toEqual([0, -1, 2 ** -24]);
  });
  it('gives each model what it reads, and cuts the noise at the end of a Kitten line', async () => {
    const asked: Record<string, { type: string; data: ArrayLike<unknown>; dims: number[] }>[] = [];
    class Tensor { constructor(readonly type: string, readonly data: ArrayLike<unknown>, readonly dims: number[]) {} }
    const run = async (feeds: (typeof asked)[number]) => { asked.push(feeds); return { sound: { data: Float32Array.from({ length: 24000 }, (_, i) => Math.sin(i / 8) / 4) } }; };
    const speaker = (id: 'studio' | 'light', voices: string[]) => ({ id, pack: { voices, rows: 1 }, styles: new Uint16Array(voices.length * STYLE_WIDTH), session: { outputNames: ['sound'], run } }) as never;
    const heard: string[] = [];
    const phonemize = async (text: string, accent: string) => { heard.push(accent); return text; };
    const long = await say(speaker('studio', ['bm_george']), { text: 'hot', voice: 'bm_george', speed: 1 }, Tensor as never, phonemize);
    const short = await say(speaker('light', ['bruno']), { text: 'hot', voice: 'bruno', speed: 0.8 }, Tensor as never, phonemize);
    expect(heard).toEqual(['en-gb', 'en-us']);
    expect(Object.keys(asked[0])).toEqual(['tokens', 'style', 'speed']);
    expect(Object.keys(asked[1])).toEqual(['input_ids', 'style', 'speed']);
    expect(asked[0].tokens).toMatchObject({ type: 'int64', dims: [1, 5] });
    expect(long.length - short.length).toBeGreaterThan(4500);
  });
});

describe('the pack for a device', () => {
  const computer = { phone: false, threads: true, cores: 8, memory: 8 };
  it('gives computers the studio voices, and everybody else the light ones', () => {
    expect(packFor(computer)).toBe('studio');
    for (const less of [{ phone: true }, { threads: false }, { cores: 2 }, { memory: 2 }]) expect(packFor({ ...computer, ...less })).toBe('light');
  });
  it('avoids what turned out to be too slow', () => {
    expect(packFor(computer, ['studio'])).toBe('light');
    expect(packFor({ ...computer, phone: true }, ['light'])).toBeNull();
    expect(packFor(computer, ['studio', 'light'])).toBeNull();
  });
  it('goes on with the small voices until the large ones are here', () => {
    expect(packNow('studio', [])).toBe('studio');
    expect(packNow('studio', ['light'])).toBe('light');
    expect(packNow('studio', ['studio', 'light'])).toBe('studio');
    expect(packNow('light', ['studio'])).toBe('light');
    expect(packNow(null, ['light'])).toBeNull();
  });
});

describe('the desk', () => {
  const line = (text: string): Line => ({ text, voice: 'v', speed: 1 });
  const desk = () => {
    const made: string[] = [];
    const work: boolean[] = [];
    const open: (() => void)[] = [];
    const d = new VoiceDesk((l) => { made.push(l.text); return new Promise((done) => open.push(() => done(new Float32Array(1)))); }, (busy) => work.push(busy));
    const step = async () => { open.shift()?.(); await new Promise((r) => setTimeout(r)); };
    return { d, made, work, step };
  };
  it('makes the most urgent line first, and none twice', async () => {
    const { d, made, step } = desk();
    void d.want(line('later'), 5);
    void d.want(line('soon'), 1);
    void d.want(line('last'), 9);
    await step();
    void d.want(line('last'), 0);
    for (let i = 0; i < 4; i++) await step();
    expect(made).toEqual(['soon', 'last', 'later']);
    await expect(d.want(line('soon'), 0)).resolves.toHaveLength(1);
    expect(made).toHaveLength(3);
  });
  it('forgets what is waiting when somebody else is to speak', async () => {
    const { d, made, step } = desk();
    const first = d.want(line('first'), 0);
    const second = d.want(line('second'), 1);
    await step().catch(() => {});
    const dropped = expect(second).rejects.toBeInstanceOf(Dropped);
    d.drop();
    await dropped;
    await step();
    await expect(first).resolves.toHaveLength(1);
    void d.want(line('second'), 0);
    await step();
    expect(made).toEqual(['first', 'second', 'second'].slice(0, made.length));
    d.close();
    await expect(d.want(line('third'), 0)).rejects.toBeInstanceOf(Dropped);
  });
  it('tells when it starts to work, and when all is done', async () => {
    const { d, work, step } = desk();
    void d.want(line('a'), 0);
    void d.want(line('b'), 1);
    await step();
    await step();
    expect(work).toEqual([true]);
    await step();
    expect(work).toEqual([true, false]);
    await d.want(line('a'), 0);
    expect(work).toHaveLength(2);
  });
  it('tries a line that failed again when it is wanted again', async () => {
    let n = 0;
    const d = new VoiceDesk(async () => { if (!n++) throw new Error('no'); return new Float32Array(2); });
    await expect(d.want(line('a'), 0)).rejects.toThrow('no');
    await expect(d.want(line('a'), 0)).resolves.toHaveLength(2);
  });
  it('keeps only so many', async () => {
    let n = 0;
    const d = new VoiceDesk(async () => { n++; return new Float32Array(1); }, undefined, 2);
    for (const t of ['a', 'b', 'c']) await d.want(line(t), 0);
    await d.want(line('c'), 0);
    expect(n).toBe(3);
    await d.want(line('a'), 0);
    expect(n).toBe(4);
  });
});

describe('the coaches', () => {
  it('each sound different', () => {
    for (const pack of ['studio', 'light'] as const) expect(new Set(COACH_ORDER.map((id) => `${VOICES[id].speech[pack].voice} ${VOICES[id].speech[pack].tune}`)).size).toBe(COACH_ORDER.length);
  });
  it('only use voices that the site has', () => {
    const script = readFileSync(new URL('../scripts/voices/build.mjs', import.meta.url), 'utf8');
    for (const id of COACH_ORDER) for (const pack of ['studio', 'light'] as const) expect(script, id).toContain(`'${VOICES[id].speech[pack].voice}'`);
  });
  it('have said hello for both packs', () => {
    for (const id of COACH_ORDER) for (const pack of ['studio', 'light']) {
      const file = new URL(`../public/samples/${pack}/${id}.mp3`, import.meta.url);
      expect(existsSync(file), `${pack}/${id}`).toBe(true);
      // Between one and ten seconds, at 6 kB a second.
      expect(statSync(file).size).toBeGreaterThan(6_000);
      expect(statSync(file).size).toBeLessThan(60_000);
    }
  });
});

describe('a bubble that changes', () => {
  it('is read from the first new sentence on', () => {
    expect(newWords('', 'White to move. Find the best move.')).toBe('White to move. Find the best move.');
    expect(newWords('White to move.', 'White to move. Look at the king.')).toBe('Look at the king.');
    expect(newWords('White to move. Look at the king.', 'White to move.')).toBe('');
    expect(newWords('Not that one. Try again.', 'Well done. [[14. Nf3]] wins a pawn.')).toBe('Well done. [[14. Nf3]] wins a pawn.');
  });
  it('is cut at the end of a sentence, not at the point after a number', () => {
    expect(sentences('After [[14. Nf3]] White is better. Or [[14... Qe7]]!')).toEqual(['After [[14. Nf3]] White is better.', 'Or [[14... Qe7]]!']);
  });
});
