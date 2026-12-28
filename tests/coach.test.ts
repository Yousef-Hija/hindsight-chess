import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyMove, parseFen, uciToMove } from '@/core/chess/position';
import { coachScript, reasonFor } from '@/core/coach/comment';
import { diagnose, ideaOf, joinList, materialWords } from '@/core/coach/ideas';
import { act, deeds, plainText, splitMoves, spokenMove, spokenText, standing } from '@/core/coach/say';
import { gameStory } from '@/core/coach/story';
import { COACH_ORDER, VOICES } from '@/core/coach/voices';
import { meritOf } from '@/core/coach/ideas';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { LABEL_ORDER } from '@/config/labels';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../e2e/fixtures/${name}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
const club = fixture('club');
const opera = fixture('opera');

describe('ideas', () => {
  it('names a fork and what it wins', () => {
    const idea = ideaOf('r3k3/ppp2ppp/8/3N4/8/8/PPP2PPP/4K3 w q - 0 1', ['d5c7', 'e8d7', 'c7a8'], { cp: 500 })!;
    expect(idea).toMatchObject({ san: 'Nxc7+', mate: null, motif: { kind: 'fork' } });
    expect(act(idea)).toBe('forks the king and the rook on a8 and wins a rook and a pawn');
  });
  it('knows a mate in one from a longer one', () => {
    const back = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
    expect(act(ideaOf(back, ['a1a8'], { mate: 1 }))).toBe('is mate on the back rank');
    const ladder = ideaOf('k7/8/2R5/1R6/8/8/8/6K1 w - - 0 1', ['c6c7', 'a8b8', 'c7h7'], { mate: 3 })!;
    expect(act(ladder)).toContain('forces mate in three');
  });
  it('claims no material the line does not win', () => {
    const even = ideaOf('4k3/8/8/3r4/8/8/8/3RK3 w - - 0 1', ['d1d5'], { cp: 500 })!;
    expect(even.gain).toBe(5);
    const trade = ideaOf('3rk3/8/8/3r4/8/8/8/3RK3 w - - 0 1', ['d1d5', 'd8d5'], { cp: 0 })!;
    expect(trade.gain).toBe(0);
    expect(trade.wins).toBeNull();
  });
  it('names material the way players do', () => {
    const w = 0;
    const words = (a: string, b: string) => materialWords(parseFen(a), parseFen(b), w);
    expect(words('r3k3/8/8/8/8/8/8/4KB2 w - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 1')).toBe('the exchange');
    expect(words('n3k3/p7/8/8/8/8/8/4K3 w - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 1')).toBe('a piece and a pawn');
    expect(words('4k3/8/8/8/8/8/8/4K3 w - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 1')).toBeNull();
    expect(joinList(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('spoken moves', () => {
  it.each([
    ['Nf3', 'knight to f3'], ['exd5', 'e-pawn takes d5'], ['O-O', 'castling kingside'], ['O-O-O+', 'castling queenside, check'], ['e4', 'e4'],
    ['Qxg7#', 'queen takes g7, checkmate'], ['e8=Q+', 'e8, promoting to a queen, check'], ['Nbd7', 'knight b to d7'], ['R1xe2', 'rook 1 takes e2'], ['Qh4e1', 'queen h4 to e1'], ['14... Qxb2', 'queen takes b2'], ['3. e5', 'e5'],
  ])('%s', (san, words) => expect(spokenMove(san)).toBe(words));
  it('leaves no notation in what is read out', () => {
    expect(spokenText('It misses [[Nxe5]], which wins a pawn.')).toBe('It misses knight takes e5, which wins a pawn.');
    expect(spokenText('[[Bxh7+]] was the move. Then [[Qh5+]].')).toBe('bishop takes h7 was the move. Then queen to h5, check.');
    expect(plainText('Then [[Qh5+]].')).toBe('Then Qh5+.');
    expect(splitMoves('a [[Nf3]] b')).toEqual([{ text: 'a ' }, { san: 'Nf3' }, { text: ' b' }]);
  });
});

describe('comments', () => {
  const broken = /undefined|null|NaN|\{|\}|\s{2}|\bit it\b|\bthe the\b| ,|\[\[\]\]|[^.!?]$/;
  it.each(COACH_ORDER)('%s has a whole sentence for every move', (coach) => {
    for (const { game, review } of [club, opera]) {
      const script = coachScript(game, review, coach);
      expect(script).toHaveLength(game.moves.length + 1);
      for (const text of script) expect(plainText(text)).not.toMatch(broken);
      expect(coachScript(game, review, coach)).toEqual(script);
    }
  });
  it('gives each coach their own words', () => {
    expect(new Set(COACH_ORDER.map((id) => coachScript(club.game, club.review, id).join(' '))).size).toBe(COACH_ORDER.length);
  });
  it('has opening words for every label, except for Ledger, who gets to the point', () => {
    expect(Object.keys(VOICES.ledger.open)).toHaveLength(0);
    for (const id of COACH_ORDER.filter((c) => c !== 'ledger')) for (const label of LABEL_ORDER) if (label !== 'book' && label !== 'forced') expect(VOICES[id].open[label]?.length, `${id} ${label}`).toBeGreaterThan(0);
  });
  it('explains the queen sacrifice of the Opera Game', () => {
    const i = opera.review.moves.findIndex((m) => m.label === 'brilliant');
    const text = plainText(coachScript(opera.game, opera.review, 'marlow')[i + 1]);
    expect(text).toMatch(/queen/);
    expect(text).toMatch(/mate/);
  });
  it('says why an error was one', () => {
    for (const m of club.review.moves.filter((x) => ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(x.label))) {
      expect(diagnose(club.review, m.index).theme).toBeTruthy();
      expect(plainText(reasonFor(club.game, club.review, m.index))).toMatch(/[.!]$/);
    }
  });
  it('never describes a recapture as winning a piece for free', () => {
    for (const { review } of [club, opera]) for (const m of review.moves) {
      const merit = meritOf(review, m.index);
      if (merit.recapture && !merit.idea?.mate) expect(deeds(merit).join(' ')).not.toMatch(/for free/);
    }
  });
});

describe('story', () => {
  it.each(COACH_ORDER)('%s names three different things to work on, for either side', (coach) => {
    for (const { game, review } of [club, opera]) for (const side of ['w', 'b'] as const) {
      const s = gameStory(game, review, coach, side);
      expect(s.work).toHaveLength(3);
      expect(new Set(s.work.map((w) => w.id)).size).toBe(3);
      for (const w of s.work) for (const p of w.plies) expect(review.moves[p - 1].color).toBe(side);
      expect(s.parts.at(-1)!.title).toBe('The end');
    }
  });
  it('tells how the Opera Game ended', () => {
    const s = gameStory(opera.game, opera.review, 'marlow');
    expect(plainText(s.parts.at(-1)!.text)).toBe('17. Rd8# was checkmate.');
    expect(plainText(s.parts.map((p) => p.text).join(' '))).toContain('Philidor');
  });
  it('orders the words for a position from won to lost', () => {
    expect([0.97, 0.8, 0.6, 0.5, 0.3, 0.1, 0.01].map(standing)).toEqual(['completely winning', 'winning', 'better', 'level', 'worse', 'losing', 'lost']);
    expect(applyMove(parseFen('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'), uciToMove('e2e4')).turn).toBe(1);
  });
});
