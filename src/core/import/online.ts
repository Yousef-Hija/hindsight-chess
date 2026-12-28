/**
 * Imports games by username from the public Chess.com and Lichess APIs. Both allow cross-origin reads,
 * so this runs straight from the browser with no server in between.
 */
import { breather } from '../breathe';
import { parsePgn, toRecord } from '../pgn/parse';
import { plural } from '../plural';
import type { ColorChar, GameRecord, SpeedClass } from '../types';

export type Site = 'chesscom' | 'lichess';
export type ResultFilter = 'any' | 'win' | 'loss' | 'draw';

export interface ImportFilters {
  /** Inclusive local dates, YYYY-MM-DD. */
  from?: string;
  to?: string;
  speeds: SpeedClass[];
  color: ColorChar | 'any';
  result: ResultFilter;
  max: number;
}

export interface ImportOptions {
  fetch?: typeof fetch;
  signal?: AbortSignal;
  /** Called with everything matched so far. */
  onProgress?: (games: GameRecord[], note: string) => void;
}

export class ImportError extends Error {
  constructor(message: string, readonly kind: 'not-found' | 'rate-limit' | 'network' | 'server' | 'input') {
    super(message);
  }
}

export const SITE_NAMES: Record<Site, string> = { chesscom: 'Chess.com', lichess: 'Lichess' };

export function outcomeFor(g: Pick<GameRecord, 'result'>, color: ColorChar): Exclude<ResultFilter, 'any'> | 'unknown' {
  if (g.result === '1/2-1/2') return 'draw';
  if (g.result === '*') return 'unknown';
  return (g.result === '1-0') === (color === 'w') ? 'win' : 'loss';
}

/** Applies every filter to a parsed record. The APIs filter some of this, but not all of it. `at` is the time that the site goes by. */
export function matches(g: GameRecord, f: ImportFilters, at = g.playedAt): boolean {
  if (!g.moves.length) return false;
  if (f.speeds.length && !f.speeds.includes(g.timeControl.speed)) return false;
  if (f.color !== 'any' && g.userColor !== f.color) return false;
  if (f.result !== 'any' && (!g.userColor || outcomeFor(g, g.userColor) !== f.result)) return false;
  if (f.from && at < midnight(f.from)) return false;
  if (f.to && at >= midnight(f.to, 1)) return false;
  return true;
}

/** Local midnight at the start of a YYYY-MM-DD date, or some days later. Not every day has 24 hours. */
export function midnight(date: string, later = 0): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + later).getTime();
}

export async function importGames(site: Site, username: string, filters: ImportFilters, options: ImportOptions = {}): Promise<GameRecord[]> {
  const name = username.trim();
  if (!/^[\w-]{2,40}$/.test(name)) throw new ImportError('Usernames use letters, numbers, dashes and underscores.', 'input');
  return site === 'chesscom' ? fromChesscom(name, filters, options) : fromLichess(name, filters, options);
}

const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((done, fail) => {
  const timer = setTimeout(done, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); fail(signal.reason); }, { once: true });
});

/** Runs a step that reads an answer. What breaks there is the connection, unless the reader stopped it. */
export async function reading<T>(site: Site, options: ImportOptions, step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (e) {
    if (options.signal?.aborted || e instanceof ImportError) throw e;
    throw new ImportError(`The connection to ${SITE_NAMES[site]} broke off. Try again in a moment.`, 'network');
  }
}

export async function request(url: string, site: Site, username: string, options: ImportOptions, headers?: Record<string, string>): Promise<Response> {
  const call = options.fetch ?? fetch;
  for (let attempt = 0; ; attempt++) {
    options.signal?.throwIfAborted();
    let res: Response;
    try {
      res = await call(url, { signal: options.signal, headers });
    } catch (e) {
      if (options.signal?.aborted) throw e;
      throw new ImportError(
        `Couldn't reach ${SITE_NAMES[site]}. Check your connection. If this page is blocked from calling other sites, download the games as PGN there and upload the file here.`,
        'network',
      );
    }
    if (res.ok) return res;
    if (res.status === 404) throw new ImportError(`${SITE_NAMES[site]} has no player called "${username}".`, 'not-found');
    if (res.status === 429) {
      // Lichess wants a full minute of silence. Chess.com only wants one request at a time.
      if (site === 'lichess' || attempt >= 2) throw new ImportError(`${SITE_NAMES[site]} is limiting requests. Wait a minute and try again.`, 'rate-limit');
      await pause((options.fetch ? 1 : 1500) * (attempt + 1), options.signal);
      continue;
    }
    throw new ImportError(`${SITE_NAMES[site]} answered with an error (${res.status}). Try again in a moment.`, 'server');
  }
}

/** A game in the monthly lists of Chess.com. */
export interface ChesscomGame {
  url: string;
  pgn?: string;
  rules: string;
  /** Seconds since 1970. */
  end_time?: number;
  time_class?: string;
  rated?: boolean;
  /** Only for games that someone reviewed there. */
  accuracies?: { white: number; black: number };
}

export const CHESSCOM_SPEEDS: Record<string, SpeedClass> = { bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', daily: 'correspondence' };

/** A listed game as a record. Null for variants and for games without moves. */
export function chesscomRecord(g: ChesscomGame, username: string): GameRecord | null {
  if (g.rules !== 'chess' || !g.pgn) return null;
  const [parsed] = parsePgn(g.pgn);
  return parsed ? toRecord(parsed, 'chesscom', { usernames: [username], url: g.url, endedAt: g.end_time && g.end_time * 1000 }) : null;
}

/** The months in a list of archives, newest first: "2026-12". The addresses end in /YYYY/MM. */
export const archiveMonths = (archives: readonly string[]): { url: string; key: string }[] => archives
  .flatMap((url) => { const m = /(\d{4})\/(\d{2})$/.exec(url); return m ? [{ url, key: `${m[1]}-${m[2]}` }] : []; })
  .sort((a, b) => (a.key < b.key ? 1 : -1));

const monthOf = (at: number): string => new Date(at).toISOString().slice(0, 7);

async function fromChesscom(username: string, f: ImportFilters, options: ImportOptions): Promise<GameRecord[]> {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(username.toLowerCase())}/games`;
  const load = async <T>(url: string): Promise<T> => {
    const res = await request(url, 'chesscom', username, options);
    return reading('chesscom', options, () => res.json() as Promise<T>);
  };
  const { archives = [] } = await load<{ archives?: string[] }>(`${base}/archives`);
  const months = archiveMonths(archives).filter((m) => (!f.from || m.key >= monthOf(midnight(f.from))) && (!f.to || m.key <= monthOf(midnight(f.to, 1) - 1)));
  const out: GameRecord[] = [];
  // A busy month has hundreds of games.
  const breathe = breather();
  for (const month of months) {
    if (out.length >= f.max) break;
    options.onProgress?.([...out], `Reading ${month.key}`);
    const { games = [] } = await load<{ games?: ChesscomGame[] }>(month.url);
    for (const g of games.reverse()) {
      await breathe();
      options.signal?.throwIfAborted();
      const record = chesscomRecord(g, username);
      if (!record) continue;
      // Chess.com has its own idea of speeds, but none of "classical".
      const speed = CHESSCOM_SPEEDS[g.time_class ?? ''];
      const wanted = !f.speeds.length || f.speeds.includes(speed ?? record.timeControl.speed) || (record.timeControl.speed === 'classical' && f.speeds.includes('classical'));
      if (wanted && matches(record, { ...f, speeds: [] })) out.push(record);
      if (out.length >= f.max) break;
    }
  }
  options.onProgress?.([...out], 'Done');
  return out;
}

interface LichessGame {
  id: string;
  variant: string;
  pgn?: string;
  createdAt?: number;
  lastMoveAt?: number;
  /** Hundredths of a second left after each move. The PGN only has whole seconds. */
  clocks?: number[];
}

const LICHESS_SPEEDS = { bullet: 'ultraBullet,bullet', blitz: 'blitz', rapid: 'rapid', classical: 'classical', correspondence: 'correspondence' };

async function fromLichess(username: string, f: ImportFilters, options: ImportOptions): Promise<GameRecord[]> {
  const q = new URLSearchParams({ clocks: 'true', opening: 'true', evals: 'false', pgnInJson: 'true' });
  // Results are filtered here, not there. With that filter on, read until there are enough.
  if (f.result === 'any') q.set('max', String(f.max));
  if (f.from) q.set('since', String(midnight(f.from)));
  if (f.to) q.set('until', String(midnight(f.to, 1) - 1));
  if (f.color !== 'any') q.set('color', f.color === 'w' ? 'white' : 'black');
  // Naming the speeds also leaves out the variants.
  const speeds = (Object.keys(LICHESS_SPEEDS) as (keyof typeof LICHESS_SPEEDS)[]).filter((s) => !f.speeds.length || f.speeds.includes(s));
  q.set('perfType', speeds.map((s) => LICHESS_SPEEDS[s]).join(','));
  const res = await request(`https://lichess.org/api/games/user/${encodeURIComponent(username)}?${q}`, 'lichess', username, options, {
    Accept: 'application/x-ndjson',
  });
  const out: GameRecord[] = [];
  let seen = 0;
  const take = (line: string) => {
    if (!line.trim() || out.length >= f.max) return;
    seen++;
    const g = JSON.parse(line) as LichessGame;
    if ((g.variant !== 'standard' && g.variant !== 'fromPosition') || !g.pgn) return;
    const [parsed] = parsePgn(g.pgn);
    if (!parsed) return;
    if (g.clocks && g.clocks.length >= parsed.moves.length) parsed.moves.forEach((m, i) => { m.clock = Math.round(g.clocks![i] / 10) / 10; });
    const record = toRecord(parsed, 'lichess', { usernames: [username], url: `https://lichess.org/${g.id}`, endedAt: g.lastMoveAt });
    // Lichess sorts speeds by its own rules, and it has already applied that filter. It picks dates by the start of the game.
    if (matches(record, { ...f, speeds: [] }, g.createdAt)) out.push(record);
  };
  await reading('lichess', options, async () => {
    if (!res.body) return (await res.text()).split('\n').forEach(take);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      lines.forEach(take);
      options.onProgress?.([...out], `Read ${plural(seen, 'game')}${out.length < seen ? `, ${out.length} of them fit` : ''}`);
      if (done) break;
      if (out.length >= f.max) {
        await reader.cancel();
        break;
      }
    }
    take(buffer);
  });
  options.onProgress?.([...out], 'Done');
  return out;
}
