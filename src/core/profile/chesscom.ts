/** What Chess.com tells everybody about a player: the profile, the ratings, and the games of every month. */
import { breather } from '../breathe';
import { archiveMonths, CHESSCOM_SPEEDS, chesscomRecord, ImportError, reading, request, type ChesscomGame, type ImportOptions } from '../import/online';
import type { OpeningBook } from '../openings/book';
import { briefOf, type Brief } from '../stats/brief';
import type { GameRecord, SpeedClass } from '../types';

export interface SiteProfile {
  /** Written the way the player writes it. */
  name: string;
  url: string;
  title?: string;
  /** Two letters, as Chess.com has them. */
  country?: string;
  /** Milliseconds. */
  joined?: number;
  league?: string;
}

export interface SpeedStats {
  rating: number;
  /** When the last game was. */
  at: number;
  best?: { rating: number; at: number };
  win: number;
  draw: number;
  loss: number;
}

export interface SiteStats {
  speeds: Partial<Record<SpeedClass, SpeedStats>>;
  /** The best puzzle rating, and the best score against the clock. */
  puzzles?: number;
  rush?: number;
  fide?: number;
}

const PLAYER = 'https://api.chess.com/pub/player/';
const NAME = /^[\w-]{2,40}$/;

async function load<T>(path: string, name: string, options: ImportOptions): Promise<T> {
  if (!NAME.test(name)) throw new ImportError('Usernames use letters, numbers, dashes and underscores.', 'input');
  const res = await request(`${PLAYER}${encodeURIComponent(name.toLowerCase())}${path}`, 'chesscom', name, options);
  return reading('chesscom', options, () => res.json() as Promise<T>);
}

/** The name in somebody's address, or the text itself. People paste both. */
export const nameIn = (text: string): string => (/chess\.com\/(?:member|stats|games\/archive|@)\/?([\w-]+)/i.exec(text)?.[1] ?? text).trim().replace(/^@/, '');

interface RawProfile { username?: string; url?: string; title?: string; country?: string; joined?: number; league?: string }

export async function readProfile(name: string, options: ImportOptions = {}): Promise<SiteProfile> {
  const raw = await load<RawProfile>('', name, options);
  const url = raw.url ?? `https://www.chess.com/member/${name}`;
  // Only the address keeps capital letters.
  const shown = url.split('/').pop() ?? '';
  const plain = raw.username ?? name;
  return {
    name: shown.toLowerCase() === plain.toLowerCase() ? shown : plain, url: /^https:\/\/www\.chess\.com\//.test(url) ? url : `https://www.chess.com/member/${plain}`,
    ...(raw.title ? { title: raw.title } : {}), ...(raw.country ? { country: raw.country.split('/').pop() } : {}),
    ...(raw.joined ? { joined: raw.joined * 1000 } : {}), ...(raw.league ? { league: raw.league } : {}),
  };
}

interface RawSpeed { last?: { rating?: number; date?: number }; best?: { rating?: number; date?: number }; record?: { win?: number; loss?: number; draw?: number } }
interface RawStats { [key: `chess_${string}`]: RawSpeed | undefined; tactics?: { highest?: { rating?: number } }; puzzle_rush?: { best?: { score?: number } }; fide?: number }

export async function readStats(name: string, options: ImportOptions = {}): Promise<SiteStats> {
  const raw = await load<RawStats>('/stats', name, options);
  const speeds: SiteStats['speeds'] = {};
  for (const [key, speed] of Object.entries(CHESSCOM_SPEEDS)) {
    const s = raw[`chess_${key}`];
    if (!s?.last?.rating) continue;
    speeds[speed] = {
      rating: s.last.rating, at: (s.last.date ?? 0) * 1000, win: s.record?.win ?? 0, draw: s.record?.draw ?? 0, loss: s.record?.loss ?? 0,
      ...(s.best?.rating ? { best: { rating: s.best.rating, at: (s.best.date ?? 0) * 1000 } } : {}),
    };
  }
  const puzzles = raw.tactics?.highest?.rating;
  const rush = raw.puzzle_rush?.best?.score;
  return { speeds, ...(puzzles ? { puzzles } : {}), ...(rush ? { rush } : {}), ...(raw.fide ? { fide: raw.fide } : {}) };
}

/** Every month with games, newest first: "2026-12". */
export async function readMonths(name: string, options: ImportOptions = {}): Promise<string[]> {
  const { archives = [] } = await load<{ archives?: string[] }>('/games/archives', name, options);
  return archiveMonths(archives).map((m) => m.key);
}

export interface MonthGames {
  /** Oldest first. */
  briefs: Brief[];
  /** The newest games in full, newest first. */
  games: GameRecord[];
}

/** The games of one month. Keeps up to `keep` of them in full: a busy month has hundreds. */
export async function readMonth(name: string, key: string, book: OpeningBook | null, keep: number, options: ImportOptions = {}): Promise<MonthGames> {
  const { games: list = [] } = await load<{ games?: ChesscomGame[] }>(`/games/${key.replace('-', '/')}`, name, options);
  const briefs: Brief[] = [];
  const games: GameRecord[] = [];
  const breathe = breather();
  for (const g of list.toSorted((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0))) {
    await breathe();
    options.signal?.throwIfAborted();
    const record = chesscomRecord(g, name);
    if (!record) continue;
    const brief = briefOf(record, book, { speed: CHESSCOM_SPEEDS[g.time_class ?? ''], rated: g.rated ?? true, ...(g.accuracies ? { accuracies: g.accuracies } : {}) });
    if (!brief) continue;
    briefs.push(brief);
    if (games.length < keep) games.push(record);
  }
  return { briefs: briefs.reverse(), games };
}

/** Codes for places that have no country code of their own. */
const PLACES: Record<string, string> = { XA: 'Canary Islands', XB: 'Basque Country', XC: 'Catalonia', XE: 'England', XG: 'Galicia', XK: 'Kosovo', XS: 'Scotland', XW: 'Wales' };

/** "Norway" for "NO", or nothing when there is no such place. */
export function countryName(code: string): string {
  if (PLACES[code]) return PLACES[code];
  if (code === 'XX') return '';
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }).of(code);
    return name ?? '';
  } catch {
    return '';
  }
}
