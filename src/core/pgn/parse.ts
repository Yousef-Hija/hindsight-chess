import { Chess, validateFen } from 'chess.js';
import { breather } from '../breathe';
import { applyMove, isCheckmate, moveToUci, parseFen, START_FEN, toFen, uciToMove, type Move, type Position } from '../chess/position';
import { moveFor, sanFor } from '../chess/san';
import type { ColorChar, GameMove, GameRecord, GameResult, GameSource } from '../types';
import { fillTimeSpent, parseClock, parseTimeControl } from './time';

export interface ParsedGame {
  headers: Record<string, string>;
  initialFen: string;
  moves: GameMove[];
  result: GameResult;
  /** Set when the movetext stopped making sense. The moves before it are kept. */
  problem?: string;
}

const RESULTS = new Set(['1-0', '0-1', '1/2-1/2', '*']);

type Token =
  | { kind: 'san'; text: string }
  | { kind: 'nag'; value: number }
  | { kind: 'comment'; text: string }
  | { kind: 'open' }
  | { kind: 'close' }
  | { kind: 'result'; text: GameResult };

const SUFFIX_NAG: Record<string, number> = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };

/** Splits PGN text holding any number of games into raw game chunks. */
export function splitGames(text: string): string[] {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const games: string[] = [];
  let current: string[] = [];
  let sawMoves = false;
  let depth = 0; // inside a { } comment, where "[" at line start is not a tag
  for (const line of lines) {
    const isTag = depth === 0 && /^\s*\[\s*[A-Za-z0-9_]+\s+"/.test(line);
    if (isTag && sawMoves) {
      games.push(current.join('\n'));
      current = [];
      sawMoves = false;
    }
    current.push(line);
    if (!isTag) {
      if (line.trim() && !line.startsWith('%')) sawMoves = true;
      for (const ch of line) {
        if (ch === '{' && depth === 0) depth = 1;
        else if (ch === '}') depth = 0;
      }
    }
  }
  if (current.some((l) => l.trim())) games.push(current.join('\n'));
  return games.filter((g) => g.trim());
}

function parseHeaders(chunk: string): { headers: Record<string, string>; body: string } {
  const headers: Record<string, string> = {};
  const re = /^\s*\[\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*\]\s*/;
  let rest = chunk;
  for (let m = re.exec(rest); m; m = re.exec(rest)) {
    headers[m[1]] = m[2].replace(/\\(["\\])/g, '$1').trim();
    rest = rest.slice(m[0].length);
  }
  return { headers, body: rest };
}

function tokenize(body: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const n = body.length;
  while (i < n) {
    const ch = body[i];
    if (/\s/.test(ch)) {
      i++;
    } else if (ch === '{') {
      const end = body.indexOf('}', i);
      out.push({ kind: 'comment', text: body.slice(i + 1, end < 0 ? n : end).replace(/\s+/g, ' ').trim() });
      i = end < 0 ? n : end + 1;
    } else if (ch === ';' || (ch === '%' && (i === 0 || body[i - 1] === '\n'))) {
      const end = body.indexOf('\n', i);
      if (ch === ';') out.push({ kind: 'comment', text: body.slice(i + 1, end < 0 ? n : end).trim() });
      i = end < 0 ? n : end + 1;
    } else if (ch === '(') {
      out.push({ kind: 'open' });
      i++;
    } else if (ch === ')') {
      out.push({ kind: 'close' });
      i++;
    } else if (ch === '$') {
      const m = /^\$(\d+)/.exec(body.slice(i, i + 6));
      if (m) out.push({ kind: 'nag', value: Number(m[1]) });
      i += m ? m[0].length : 1;
    } else {
      let j = i;
      while (j < n && !/[\s{}();$]/.test(body[j])) j++;
      let word = body.slice(i, j);
      i = Math.max(j, i + 1);
      if (RESULTS.has(word)) {
        out.push({ kind: 'result', text: word as GameResult });
        continue;
      }
      if (word === '1/2' || word === '½-½') {
        out.push({ kind: 'result', text: '1/2-1/2' });
        continue;
      }
      word = word.replace(/^\d*\.+/, '');
      if (!word || /^\d+$/.test(word) || word === 'e.p.' || word === 'ep') continue;
      const suffix = /(!!|\?\?|!\?|\?!|!|\?)$/.exec(word);
      if (suffix) word = word.slice(0, -suffix[0].length);
      if (word) out.push({ kind: 'san', text: word });
      if (suffix) out.push({ kind: 'nag', value: SUFFIX_NAG[suffix[0]] });
    }
  }
  return out;
}

/** Zeros for castling, figurines and stray decorations are all common in the wild. */
function normaliseSan(san: string): string {
  return san
    .replace(/^0-0-0/, 'O-O-O')
    .replace(/^0-0/, 'O-O')
    .replace(/[♔♚]/g, 'K')
    .replace(/[♕♛]/g, 'Q')
    .replace(/[♖♜]/g, 'R')
    .replace(/[♗♝]/g, 'B')
    .replace(/[♘♞]/g, 'N')
    .replace(/[♙♟]/g, '')
    .replace(/[+#]+$/, '');
}

function applyComment(text: string, move: GameMove | undefined): void {
  if (!move) return;
  const clk = /\[%clk\s+([\d:.]+)\s*\]/.exec(text);
  const emt = /\[%emt\s+([\d:.]+)\s*\]/.exec(text);
  if (clk) move.clock = parseClock(clk[1]);
  if (emt) move.spent = parseClock(emt[1]);
  // "[%timestamp n]" is tenths of a second spent on the move.
  const stamp = /\[%timestamp\s+(\d+)\s*\]/.exec(text);
  if (stamp && move.spent === undefined) move.spent = Number(stamp[1]) / 10;
  const prose = text.replace(/\[%[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
  if (prose) move.comment = move.comment ? `${move.comment} ${prose}` : prose;
}

export function parseGame(chunk: string): ParsedGame {
  const { headers, body } = parseHeaders(chunk);
  const fenTag = headers.FEN;
  let initialFen = START_FEN;
  if (fenTag) {
    const check = checkFen(fenTag);
    if (!check.ok) return { headers, initialFen, moves: [], result: '*', problem: `The FEN tag is not valid: ${check.error}` };
    initialFen = check.fen;
  }
  let pos = parseFen(initialFen);
  const moves: GameMove[] = [];
  let result: GameResult = RESULTS.has(headers.Result) ? (headers.Result as GameResult) : '*';
  let depth = 0;
  let problem: string | undefined;
  for (const t of tokenize(body)) {
    if (t.kind === 'open') depth++;
    else if (t.kind === 'close') depth = Math.max(0, depth - 1);
    if (depth > 0) continue;
    if (t.kind === 'comment') applyComment(t.text, moves.at(-1));
    else if (t.kind === 'nag') {
      const last = moves.at(-1);
      if (last) (last.nags ??= []).push(t.value);
    } else if (t.kind === 'result') {
      if (result === '*') result = t.text;
      break;
    } else if (t.kind === 'san') {
      if (t.text === '--' || t.text === 'Z0') {
        problem = `Null move at ${moveLabel(pos)}. Moves after it were left out.`;
        break;
      }
      const san = normaliseSan(t.text);
      const move = moveFor(pos, san) ?? unusualMove(pos, san);
      if (!move) {
        problem = `"${t.text}" is not a legal move at ${moveLabel(pos)}. Moves after it were left out.`;
        break;
      }
      moves.push({ san: sanFor(pos, move), uci: moveToUci(move) });
      pos = applyMove(pos, move);
    }
  }
  if (result === '*' && isCheckmate(pos)) result = pos.turn === 0 ? '0-1' : '1-0';
  return { headers, initialFen, moves, result, problem };
}

/** chess.js also reads long, ambiguous and otherwise loose notation. */
function unusualMove(pos: Position, text: string): Move | null {
  try {
    const m = new Chess(toFen(pos)).move(text, { strict: false });
    return uciToMove(m.from + m.to + (m.promotion ?? ''));
  } catch {
    return null;
  }
}

const moveLabel = (pos: Position): string => `move ${pos.full}${pos.turn === 0 ? '' : '...'}`;

export function parsePgn(text: string): ParsedGame[] {
  return splitGames(text).map(parseGame);
}

/** Reads a file of any size without holding up the page. */
export async function readPgn(text: string, onProgress?: (done: number, total: number) => void): Promise<ParsedGame[]> {
  const chunks = splitGames(text);
  const breathe = breather();
  const out: ParsedGame[] = [];
  for (const chunk of chunks) {
    out.push(parseGame(chunk));
    const pause = breathe();
    if (!pause) continue;
    onProgress?.(out.length, chunks.length);
    await pause;
  }
  return out;
}

/** Accepts full FENs and the short forms people paste (piece placement only, missing counters). */
export function checkFen(input: string): { ok: true; fen: string } | { ok: false; error: string } {
  const parts = input.trim().split(/\s+/);
  const defaults = ['', 'w', '-', '-', '0', '1'];
  const fen = defaults.map((d, i) => parts[i] ?? d).join(' ');
  const check = validateFen(fen);
  if (!check.ok) return { ok: false, error: (check.error ?? 'not a valid position').replace(/^Invalid FEN:\s*/i, '') };
  try {
    parseFen(fen);
    const chess = new Chess(fen);
    // The side that just moved must not be in check.
    const flipped = fen.split(' ');
    flipped[1] = flipped[1] === 'w' ? 'b' : 'w';
    flipped[3] = '-';
    if (new Chess(flipped.join(' '), { skipValidation: true }).inCheck()) return { ok: false, error: 'the side to move could capture the king' };
    return { ok: true, fen: chess.fen() };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'not a valid position' };
  }
}

export const looksLikeFen = (text: string): boolean =>
  /^\s*(?:[pnbrqkPNBRQK1-8]{1,8}\/){7}[pnbrqkPNBRQK1-8]{1,8}(?:\s|$)/.test(text);

// ---- records ------------------------------------------------------------------------------

const rating = (text: string | undefined): number | null => {
  const n = Number.parseInt(text ?? '', 10);
  return Number.isFinite(n) && n > 0 && n < 4000 ? n : null;
};

/** The text of a tag, or nothing when it only says "unknown". */
const known = (text: string | undefined): string | undefined => (text && !/^[?.]+$/.test(text) ? text : undefined);

interface Moment {
  /** YYYY-MM-DD, as written. */
  day: string;
  at: number;
  /** Whether the time of day is known too. Without one it counts as noon. */
  exact: boolean;
  /** How much of the day the file knows. What it doesn't counts as the first. */
  sure: 'day' | 'month' | 'year';
}

function moment(date: string | undefined, time: string | undefined): Moment | null {
  const m = /^(\d{4})[.\-/](\d{2}|\?\?)[.\-/](\d{2}|\?\?)$/.exec(date ?? '');
  if (!m) return null;
  const day = `${m[1]}-${m[2] === '??' ? '01' : m[2]}-${m[3] === '??' ? '01' : m[3]}`;
  const exact = /^\d{2}:\d{2}:\d{2}$/.test(time ?? '');
  const at = Date.parse(`${day}T${exact ? time : '12:00:00'}Z`);
  return Number.isNaN(at) ? null : { day, at, exact, sure: m[2] === '??' ? 'year' : m[3] === '??' ? 'month' : 'day' };
}

export const startOf = (h: Record<string, string>): Moment | null => moment(known(h.UTCDate) ?? known(h.Date) ?? h.EndDate, h.UTCTime);

/** The calendar day where the reader is. */
function localDay(at: number): string {
  const d = new Date(at);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

/** Deterministic id, so importing the same game twice, or one that this app exported, updates it instead of duplicating it. */
export function gameId(g: ParsedGame): string {
  const h = g.headers;
  const text = [known(h.White) ?? 'White', known(h.Black) ?? 'Black', known(h.UTCDate) ?? known(h.Date), h.UTCTime ?? h.StartTime, h.Link ?? known(h.Site), g.initialFen, g.moves.map((m) => m.uci).join('')].join('|');
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ text.charCodeAt(i), 0x5bd1e995);
    b ^= b >>> 13;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

export function toRecord(
  g: ParsedGame,
  source: GameSource,
  options: { usernames?: string[]; userColor?: ColorChar | null; now?: number; url?: string; endedAt?: number } = {},
): GameRecord {
  const h = g.headers;
  const now = options.now ?? Date.now();
  const start = startOf(h);
  const end = moment(h.EndDate, h.EndTime);
  // A game belongs to the day it ended. For daily games that can be weeks after the start.
  const at = options.endedAt ?? (end?.exact ? end.at : start?.exact ? start.at : undefined);
  const timeControl = parseTimeControl(h.TimeControl);
  const moves = g.moves.map((m) => ({ ...m }));
  // In daily games Chess.com writes how long a reply took where the clock belongs, and in the wrong unit. There is no clock to show.
  if (timeControl.speed === 'correspondence') for (const m of moves) delete m.clock;
  fillTimeSpent(moves, timeControl);
  const mine = new Set((options.usernames ?? []).map((u) => u.trim().toLowerCase()).filter(Boolean));
  const white = known(h.White) ?? 'White';
  const black = known(h.Black) ?? 'Black';
  const userColor =
    options.userColor !== undefined ? options.userColor : mine.has(white.toLowerCase()) ? 'w' : mine.has(black.toLowerCase()) ? 'b' : null;
  const link = [options.url, h.Link, h.Site].find((u) => /^https?:\/\//.test(u ?? ''));
  const opening = h.Opening && h.Opening !== '?' ? h.Opening : openingFromUrl(h.ECOUrl);
  return {
    id: gameId(g),
    source,
    url: link,
    headers: h,
    white: { name: white, rating: rating(h.WhiteElo), title: h.WhiteTitle },
    black: { name: black, rating: rating(h.BlackElo), title: h.BlackTitle },
    result: g.result,
    termination: h.Termination && h.Termination !== 'Normal' ? h.Termination : undefined,
    date: at === undefined ? start?.day ?? null : localDay(at),
    playedAt: at ?? start?.at ?? now,
    importedAt: now,
    timeControl,
    eco: /^[A-E]\d\d/.test(h.ECO ?? '') ? h.ECO : undefined,
    opening,
    initialFen: g.initialFen,
    moves,
    userColor,
    review: { state: 'none' },
  };
}

/** Chess.com puts the opening name in a URL slug, often with the moves that follow: "Three-Knights-Opening-3...Bc5-4.Nxe5". */
function openingFromUrl(url: string | undefined): string | undefined {
  const slug = url?.split('/openings/')[1];
  if (!slug) return undefined;
  let name = slug;
  try {
    name = decodeURIComponent(slug);
  } catch {
    // Damaged escapes stay as they are.
  }
  return name.replace(/(-|\.\.\.)\d+\..*$/, '').replace(/-/g, ' ').trim() || undefined;
}
