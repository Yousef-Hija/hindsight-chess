import { readdirSync, readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { LABELS } from '@/config/labels';
import { START_FEN } from '@/core/chess/position';
import { coachScript } from '@/core/coach/comment';
import { parsePgn, toRecord } from '@/core/pgn/parse';
import { fileName, FULL_PGN, writePgn } from '@/core/pgn/write';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';

const dir = new URL('../e2e/fixtures/', import.meta.url);
const all = readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as { game: GameRecord; review: GameReview });
const { game, review } = JSON.parse(readFileSync(new URL('trap.json', dir), 'utf8')) as { game: GameRecord; review: GameReview };
const full = (g: GameRecord, r: GameReview) => writePgn(g, r, FULL_PGN, coachScript(g, r, 'marlow'));
const TRAP = review.moves.findIndex((m) => m.label === 'tricky');

describe('annotated PGN', () => {
  it('reads back as the same game', () => {
    for (const x of all) {
      const back = parsePgn(full(x.game, x.review))[0];
      expect(back.problem).toBeUndefined();
      expect(back.moves.map((m) => m.uci)).toEqual(x.game.moves.map((m) => m.uci));
      expect(back.result).toBe(x.game.result);
      expect(back.moves.map((m) => m.clock)).toEqual(x.game.moves.map((m) => m.clock));
      expect(back.moves.map((m) => m.nags?.[0])).toEqual(x.review.moves.map((m) => LABELS[m.label].nag));
    }
  });
  it('is understood by other software', () => {
    for (const x of all) {
      const chess = new Chess();
      chess.loadPgn(full(x.game, x.review));
      expect(chess.history()).toEqual(x.game.moves.map((m) => m.san));
      expect(chess.getHeaders()).toMatchObject({ Annotator: 'Hindsight', WhiteAccuracy: x.review.sides.w.accuracy.toFixed(1) });
    }
  });
  it('keeps to 80 columns and to plain characters', () => {
    for (const x of all) for (const line of full(x.game, x.review).split('\n')) {
      if (!line.startsWith('[')) expect(line.length).toBeLessThanOrEqual(80);
      expect(line).not.toMatch(/\[\[|\]\]|undefined|NaN|\u00a0/);
      // A move number, a bracket or a command is never parted from what belongs to it.
      if (!line.startsWith('[')) expect(line).not.toMatch(/(\d\.|[({]|%\w+)$/);
    }
  });
  it('writes evaluations from the side of White, and mates as #n', () => {
    const text = full(game, review).replace(/\n/g, ' ');
    const evals = [...text.matchAll(/\[%eval ([^\]]+)\]/g)].map((m) => m[1]);
    const expected = review.moves.filter((m) => m.score.final === undefined).map((m) => (m.score.mate !== undefined ? `#${m.score.mate}` : ((m.score.cp ?? 0) / 100).toFixed(2)));
    expect(evals).toEqual(expected);
  });
  it('gives the best line after an error', () => {
    const i = review.moves.findIndex((m) => m.label === 'blunder' || m.label === 'mistake');
    const text = full(game, review).replace(/\n/g, ' ');
    expect(text).toContain(`( ${review.positions[i].fen.split(' ')[5]}${review.moves[i].color === 'w' ? '.' : '...'} ${review.moves[i].bestSan}`);
  });
  it('shows the trap when the opponent did not step into it', () => {
    const trap = review.moves[TRAP].trap!;
    const bait = trap.replies[0];
    expect(bait.uci).not.toBe(game.moves[TRAP + 1].uci);
    expect(full(game, review)).not.toContain('The trap.');
    const seen: GameReview = { ...review, moves: review.moves.map((m) => (m.index === TRAP ? { ...m, trap: { ...trap, sprung: false } } : m)) };
    const text = full(game, seen).replace(/\n/g, ' ');
    expect(text).toMatch(new RegExp(`\\( 17\\. ${bait.san.replace('+', '\\+')} \\$[24] \\{ The trap\\. \\} 17\\.\\.\\. \\S+`));
    expect(parsePgn(full(game, seen))[0].moves).toHaveLength(game.moves.length);
  });
  it('leaves out what is not wanted', () => {
    const bare = writePgn(game, review, { symbols: false, evals: false, clocks: false, comments: false, lines: false });
    expect(bare.split('\n\n')[1]).not.toMatch(/[{}()$]/);
    const symbols = writePgn(game, review, { symbols: true, evals: false, clocks: false, comments: false, lines: false });
    expect(symbols).toMatch(/\$[1-6]/);
    expect(symbols.split('\n\n')[1]).not.toMatch(/[{}()]/);
  });
});

describe('plain PGN', () => {
  it('survives odd names, comments and set-up positions', () => {
    const src = '[White "Ann \\"The Rook\\" B\\\\C"]\n[Black "?"]\n[Result "*"]\n[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 7"]\n\n7... Kd7 {a comment} 8. e4 $1 *';
    const g = toRecord(parsePgn(src)[0], 'pgn');
    const text = writePgn(g);
    const back = toRecord(parsePgn(text)[0], 'pgn');
    expect(back.white.name).toBe('Ann "The Rook" B\\C');
    expect(back.initialFen).toBe('4k3/8/8/8/8/8/4P3/4K3 b - - 0 7');
    expect(back.moves).toMatchObject([{ san: 'Kd7', comment: 'a comment' }, { san: 'e4', nags: [1] }]);
    expect(text).toContain('7... Kd7 { a comment } 8. e4 $1 *');
  });
  it('is recognised as the same game when it comes back', () => {
    const moves = '1. e4 e5 2. Nf3 *';
    for (const tags of ['', '[White "?"]\n[Date "????.??.??"]', '[White "Ann"]\n[Black "Bert"]\n[Site "https://lichess.org/abcd1234"]\n[UTCDate "2026.05.04"]\n[UTCTime "10:20:30"]', '[Date "2026.05.??"]\n[Link "https://www.chess.com/game/live/5"]']) {
      const g = toRecord(parsePgn(`${tags}\n\n${moves}`)[0], 'pgn');
      expect(toRecord(parsePgn(writePgn(g))[0], 'file').id, tags).toBe(g.id);
    }
    expect(toRecord(parsePgn(full(game, review))[0], 'file').id).toBe(toRecord(parsePgn(writePgn(game))[0], 'file').id);
  });
  it('does not claim a set-up for the normal start', () => {
    expect(game.initialFen).toBe(START_FEN);
    expect(writePgn(game)).not.toContain('FEN');
    expect(writePgn(game)).not.toContain('Annotator');
  });
  it('names files after the players', () => {
    expect(fileName({ ...game, white: { name: 'José Raúl', rating: null }, black: { name: '***', rating: null }, date: '2024-05-12' })).toBe('jose-raul-against-black-2024-05-12');
  });
});
