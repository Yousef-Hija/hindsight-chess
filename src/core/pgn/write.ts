/** PGN output: plain games, and reviewed games with symbols, evaluations, comments and lines. */
import { ERROR_LABELS, LABELS, type LabelId } from '@/config/labels';
import { START_FEN } from '../chess/position';
import { gameFens, playUcis } from '../chess/replay';
import { plainText } from '../coach/say';
import type { GameReview, Score } from '../review/types';
import type { GameRecord } from '../types';
import { pgnClock } from './time';

const two = (n: number): string => String(n).padStart(2, '0');

/** Date and time tags in UTC. */
export const pgnDate = (d: Date): { Date: string; UTCDate: string; UTCTime: string } => {
  const date = `${d.getUTCFullYear()}.${two(d.getUTCMonth() + 1)}.${two(d.getUTCDate())}`;
  return { Date: date, UTCDate: date, UTCTime: `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}` };
};

export interface PgnOptions {
  /** Symbols such as !! and ?, as numeric glyphs. */
  symbols: boolean;
  /** [%eval] on every move. */
  evals: boolean;
  /** [%clk] on every move that has a clock time. */
  clocks: boolean;
  /** What the coach says about the moves that matter. */
  comments: boolean;
  /** The best line after an error, and what a trap was about. */
  lines: boolean;
}

export const FULL_PGN: PgnOptions = { symbols: true, evals: true, clocks: true, comments: true, lines: true };

/** The seven tags every PGN starts with, in their fixed order. */
const ROSTER = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'] as const;
/** Half-moves shown of a line. */
const LINE_LENGTH = 8;
const WRAP = 80;
/** A space that a line must not break at. Becomes an ordinary one at the end. */
const GLUE = '\u00a0';

const tag = (name: string, value: string): string => `[${name} "${value.replace(/\s+/g, ' ').replace(/[\\"]/g, '\\$&')}"]`;
/** Braces end a comment and can't be escaped. */
const safe = (text: string): string => text.replace(/\{/g, '(').replace(/\}/g, ')').replace(/\s+/g, ' ').trim();
/** Evaluation as other chess software writes it: pawns from White's side, or #n for a mate. */
const evalText = (s: Score): string | null => (s.final !== undefined ? null : s.mate !== undefined ? `#${s.mate}` : ((s.cp ?? 0) / 100).toFixed(2));

/** Labels worth a sentence from the coach. The others would drown them. */
const NOTABLE: ReadonlySet<LabelId> = new Set(['brilliant', 'great', 'tricky', ...ERROR_LABELS]);

function headers(game: GameRecord, review: GameReview | null): string[] {
  const h = game.headers;
  const roster: Record<(typeof ROSTER)[number], string> = {
    Event: h.Event || '?', Site: h.Site || '?', Date: h.Date || game.date?.replaceAll('-', '.') || '????.??.??', Round: h.Round || '?',
    White: h.White || game.white.name || '?', Black: h.Black || game.black.name || '?', Result: game.result,
  };
  const rest: Record<string, string> = { ...h };
  for (const r of [...ROSTER, 'FEN', 'SetUp', 'Annotator']) delete rest[r];
  if (game.white.rating !== null) rest.WhiteElo ??= String(game.white.rating);
  if (game.black.rating !== null) rest.BlackElo ??= String(game.black.rating);
  if (game.timeControl.raw) rest.TimeControl ??= game.timeControl.raw;
  if (review?.opening) {
    rest.ECO ??= review.opening.eco;
    rest.Opening ??= review.opening.name;
  }
  const out = [...ROSTER.map((r) => tag(r, roster[r])), ...Object.entries(rest).filter(([, v]) => v).map(([k, v]) => tag(k, v))];
  if (game.initialFen !== START_FEN) out.push(tag('SetUp', '1'), tag('FEN', game.initialFen));
  if (review) out.push(tag('Annotator', 'Hindsight'), tag('WhiteAccuracy', review.sides.w.accuracy.toFixed(1)), tag('BlackAccuracy', review.sides.b.accuracy.toFixed(1)));
  return out;
}

/** Move numbers for the position in `fen`: "12." for White, "12..." for Black when a number is due. */
function numberFor(fen: string, due: boolean): string {
  const f = fen.split(' ');
  return f[1] === 'w' ? `${f[5]}.${GLUE}` : due ? `${f[5]}...${GLUE}` : '';
}

/** A side line from `fen`, without its brackets. The first move may carry a symbol. */
function sideLine(fen: string, ucis: readonly string[], symbol = '', note = ''): string {
  const moves = playUcis(fen, ucis.slice(0, LINE_LENGTH));
  let at = fen;
  let due = true;
  return moves.map((m, i) => {
    const text = `${numberFor(at, due)}${m.san}${i === 0 && symbol ? ` ${symbol}` : ''}${i === 0 && note ? ` {${GLUE}${safe(note)}${GLUE}}` : ''}`;
    due = i === 0 && Boolean(note);
    at = m.fen;
    return text;
  }).join(' ');
}

/** Wraps at 80 columns, as the PGN standard asks. */
function wrap(text: string): string {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > WRAP) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.join('\n').replaceAll(GLUE, ' ');
}

/**
 * A whole game as PGN. With a review it carries whatever `options` asks for.
 * `script` is the coach's text for each position, as `coachScript` returns it.
 */
export function writePgn(game: GameRecord, review: GameReview | null = null, options: PgnOptions = FULL_PGN, script: readonly string[] = []): string {
  const fens = gameFens(game);
  const parts: string[] = [];
  let due = true;
  const notes = (items: (string | null | undefined | false)[]): void => {
    const text = items.filter(Boolean).join(' ');
    if (!text) return;
    parts.push(`{${GLUE}${text}${GLUE}}`);
    due = true;
  };
  const variation = (text: string): void => {
    if (!text) return;
    parts.push(`(${GLUE}${text}${GLUE})`);
    due = true;
  };
  if (review && options.comments && script[0]) notes([safe(plainText(script[0]))]);
  game.moves.forEach((m, i) => {
    const r = review?.moves[i];
    parts.push(`${numberFor(fens[i], due)}${m.san}`);
    due = false;
    const nags = r && options.symbols ? [LABELS[r.label].nag] : review ? [] : (m.nags ?? []);
    for (const n of nags) if (n) parts.push(`$${n}`);
    const score = r && options.evals ? evalText(r.score) : null;
    const words = r && options.comments && (NOTABLE.has(r.label) || i === game.moves.length - 1) ? script[i + 1] : undefined;
    notes([
      score && `[%eval${GLUE}${score}]`, options.clocks && m.clock !== undefined && `[%clk${GLUE}${pgnClock(m.clock)}]`,
      m.comment && safe(m.comment), words && safe(plainText(words)),
    ]);
    if (!r || !review || !options.lines) return;
    if (ERROR_LABELS.has(r.label) && r.bestUci && r.bestUci !== r.uci) variation(sideLine(fens[i], r.bestLine.length ? r.bestLine : [r.bestUci]));
    // The reply a trap was waiting for, when the opponent played something else.
    const trap = review.moves[i - 1];
    const bait = trap?.label === 'tricky' && trap.trap?.sprung === false ? trap.trap.replies[0] : undefined;
    if (bait && bait.uci !== m.uci) variation(sideLine(fens[i], bait.line, bait.loss > 0.2 ? '$4' : '$2', 'The trap.'));
  });
  parts.push(game.result);
  return `${headers(game, review).join('\n')}\n\n${wrap(parts.join(' '))}\n`;
}

/** A file name such as "magnus-against-hikaru-2024-05-12". */
export function fileName(game: GameRecord): string {
  const clean = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}_]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase();
  return [clean(game.white.name) || 'white', 'against', clean(game.black.name) || 'black', game.date].filter(Boolean).join('-');
}
