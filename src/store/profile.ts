/** The reader's account on Chess.com: what the site tells about it, and a short account of every game in it. */
import { create } from 'zustand';
import { ImportError } from '@/core/import/online';
import { readMonth, readMonths, readProfile, readStats, type SiteProfile, type SiteStats } from '@/core/profile/chesscom';
import { fromGames, RATING } from '@/core/puzzles/rating';
import { BRIEF_VERSION, type Brief } from '@/core/stats/brief';
import { getDb } from '@/db/db';
import { deletedGames, forgetDeleted } from '@/db/marks';
import { openingBook } from '@/workers/services';
import { claimName } from './derived';
import { useLibrary } from './library';
import { firstLook } from './online';
import { usePractice } from './practice';
import { useReviews } from './reviews';

export interface Link {
  name: string;
  profile: SiteProfile;
  stats: SiteStats;
  /** When everything was read last. 0 until that has worked once. */
  at: number;
  /** Months with games, newest first: "2026-12". */
  months: string[];
  /** How many of them are wanted, from the newest on. */
  wanted: number;
  /** New games go to the library, and are reviewed there. */
  add: boolean;
  review: boolean;
  /** Another device has looked up to this day. What was played before is in the library, or was taken out of it. */
  since?: number;
}

/** An account of which only the name is known. The rest comes with the first look. */
export const newLink = ({ name, add, review }: Pick<Link, 'name' | 'add' | 'review'>): Link => ({
  name, profile: { name, url: `https://www.chess.com/member/${name}` }, stats: { speeds: {} }, at: 0, months: [], wanted: YEAR, add, review,
});

interface StoredMonth {
  key: string;
  version: number;
  /** It was over when it was read, so nothing can be missing. */
  done: boolean;
  briefs: Brief[];
}

export interface Found {
  profile: SiteProfile;
  stats: SiteStats;
}

interface ProfileState {
  loaded: boolean;
  link: Link | null;
  /** From the months read so far, oldest first. */
  briefs: Brief[];
  /** What is being read, with the share that is done. `quiet` for a look that nobody asked for. */
  busy: { note: string; done: number; quiet: boolean } | null;
  error: string | null;
  /** New games that the last look brought to the library. The very first look has none, because everything is new then. */
  news: string[];
  load: () => Promise<void>;
  /** Looks a player up. Throws an ImportError with a sentence for the reader. */
  find: (name: string, signal?: AbortSignal) => Promise<Found>;
  connect: (found: Found, options: { add: boolean; review: boolean }) => Promise<void>;
  /** Looks for new games. Without `force` only when the last look was a while ago. */
  refresh: (force?: boolean) => Promise<void>;
  /** Reads a year more. */
  older: () => Promise<void>;
  /** Ends what is being read. What is there by then stays, and older months can be read later. */
  stop: () => void;
  /** Fetches one game in full and puts it into the library. Throws an ImportError with a sentence for the reader. */
  fetchGame: (id: string) => Promise<void>;
  change: (options: Partial<Pick<Link, 'add' | 'review'>>) => void;
  /** Links the account from a backup, unless there is one. Its games come with the next look. */
  adopt: (link: Pick<Link, 'name' | 'add' | 'review'>) => Promise<void>;
  /** Forgets the account. Games in the library stay. */
  disconnect: () => Promise<void>;
  /** Takes over what another device or another tab has changed. */
  take: () => Promise<void>;
}

export const LINK_KEY = 'chesscom';
const YEAR = 12;
/** Games that go to the library when an account is linked, and how many of them are reviewed at once. */
export const FIRST_GAMES = 30;
export const FIRST_REVIEWS = 10;
/** The most that one look adds later on. */
const NEW_GAMES = 60;
const LOOK_EVERY = 60 * 60_000;
const DAY = 86_400_000;

const monthKey = (key: string): string => `chesscom-${key}`;
/** The end of a month, and a day for the site to catch up. */
const isOver = (key: string, now: number): boolean => { const [y, m] = key.split('-').map(Number); return now > Date.UTC(y, m, 1) + DAY; };
const byTime = (a: Brief, b: Brief): number => a.at - b.at;

/** What a look at the site brings to the library. */
interface Haul {
  /** Games that were known before. */
  known: ReadonlySet<string>;
  /** The most games to add, and to review. */
  games: number;
  reviews: number;
  /** The first look was cut short: its newest months are read again, because the games themselves are not in the store. */
  again: boolean;
  /** Games from before this moment were dealt with on another device. */
  since: number;
}
const NOTHING: Haul = { known: new Set(), games: 0, reviews: 0, again: false, since: 0 };

let control: AbortController | null = null;
let running: Promise<void> | null = null;

export const useProfile = create<ProfileState>((set, get) => {
  const keep = async (link: Link): Promise<void> => {
    set({ link });
    await (await getDb()).put('meta', LINK_KEY, link);
  };
  /** Links an account. Games that were deleted before may come again now. */
  const begin = async (link: Link): Promise<void> => {
    await forgetDeleted(await getDb());
    await keep(link);
  };

  /**
   * Reads the wanted months that are missing or may have grown, newest first. Games go to the library month by month, so
   * a visit that is cut short loses nothing. Returns the ids of the games that were added.
   */
  const readMissing = async (link: Link, signal: AbortSignal, haul: Haul): Promise<string[]> => {
    const db = await getDb();
    const keys = link.months.slice(0, link.wanted);
    const stored = await db.getMany<StoredMonth>('archives', keys.map(monthKey));
    const book = await openingBook().catch(() => null);
    const added: string[] = [];
    let reviews = haul.reviews;
    for (const [i, key] of keys.entries()) {
      const left = haul.games - added.length;
      if (stored[i]?.done && stored[i].version === BRIEF_VERSION && !(haul.again && left > 0)) continue;
      set((s) => ({ busy: { note: `Reading ${monthName(key)}`, done: (i + 0.3) / keys.length, quiet: s.busy?.quiet ?? false } }));
      const month = await readMonth(link.name, key, book, Math.max(0, left), { signal });
      signal.throwIfAborted();
      // What was deleted on purpose doesn't come back.
      const gone = await deletedGames(db, month.games.map((g) => g.id));
      const fresh = month.games.filter((g) => !haul.known.has(g.id) && !gone.has(g.id) && g.playedAt >= haul.since);
      if (fresh.length) {
        const saved = await useLibrary.getState().add(fresh);
        added.push(...saved.map((g) => g.id));
        const review = saved.filter((g) => g.review.state !== 'done' && g.moves.length > 1).slice(0, reviews);
        reviews -= review.length;
        if (review.length) useReviews.getState().startMany(review.map((g) => g.id), 'fast');
      }
      // Without the book the openings have no names, so the month is read again another time.
      await db.put<StoredMonth>('archives', monthKey(key), { key, version: book ? BRIEF_VERSION : 0, done: isOver(key, Date.now()), briefs: month.briefs });
      const ids = new Set(month.briefs.map((b) => b.id));
      set((s) => ({ briefs: [...s.briefs.filter((b) => !ids.has(b.id)), ...month.briefs].sort(byTime) }));
    }
    return added;
  };

  /** Asks for ratings and months, then reads what is missing. */
  const look = async (signal: AbortSignal): Promise<void> => {
    const old = get().link!;
    const known = new Set(old.at ? get().briefs.map((b) => b.id) : []);
    const stats = await readStats(old.name, { signal });
    const months = await readMonths(old.name, { signal });
    // New months would push the oldest ones out of the wanted number otherwise.
    const link = { ...old, stats, months, wanted: old.months.length ? old.wanted + Math.max(0, months.length - old.months.length) : YEAR };
    await keep(link);
    const before = !!old.at || !!old.since;
    const news = await readMissing(link, signal, { known, games: old.add ? (before ? NEW_GAMES : FIRST_GAMES) : 0, reviews: old.review ? FIRST_REVIEWS : 0, again: !old.at, since: old.at || !old.since ? 0 : old.since - DAY });
    await keep({ ...get().link!, at: Date.now() });
    set({ news: before ? news : [] });
  };

  /** One thing at a time. What was read before an error stays. */
  const run = (work: (signal: AbortSignal) => Promise<void>, quiet = false): Promise<void> => {
    const before = running ?? Promise.resolve();
    const mine = before.then(async () => {
      const own = new AbortController();
      control = own;
      set({ error: null, busy: { note: 'Asking Chess.com', done: 0, quiet } });
      try {
        await work(own.signal);
      } catch (e) {
        if (!own.signal.aborted) set({ error: e instanceof ImportError ? e.message : 'Something went wrong while reading your games. Try again in a moment.' });
        // Whoever stops has enough for now: the months that are there become the wanted ones.
        const { link } = get();
        if (own.signal.aborted && link) {
          const stored = await (await getDb()).getMany<StoredMonth>('archives', link.months.slice(0, link.wanted).map(monthKey));
          const gap = stored.findIndex((m) => !m);
          await keep({ ...link, wanted: gap < 0 ? stored.length : gap, at: Date.now() });
        }
      } finally {
        control = null;
        set({ busy: null });
      }
    });
    running = mine;
    void mine.finally(() => { if (running === mine) running = null; });
    return mine;
  };

  return {
    loaded: false,
    link: null,
    briefs: [],
    busy: null,
    error: null,
    news: [],
    load: async () => {
      if (get().loaded) return;
      const db = await getDb();
      const link = await db.get<Link>('meta', LINK_KEY);
      const months = link ? await db.all<StoredMonth>('archives') : [];
      set((s) => (s.loaded ? s : { loaded: true, link: s.link ?? link ?? null, briefs: s.link ? s.briefs : months.flatMap((m) => m.briefs).sort(byTime) }));
    },
    find: async (name, signal) => {
      const profile = await readProfile(name, { signal });
      return { profile, stats: await readStats(profile.name, { signal }) };
    },
    connect: async ({ profile, stats }, { add, review }) => {
      await get().load();
      if (get().link) await get().disconnect();
      await run(async (signal) => {
        await useLibrary.getState().load();
        await claimName(profile.name);
        await begin({ name: profile.name, profile, stats, at: 0, months: [], wanted: YEAR, add, review });
        // Puzzles start at a level that fits the games.
        const practice = usePractice.getState();
        await practice.load();
        const speed = mainSpeed(stats);
        if (speed && !usePractice.getState().placed) practice.place(fromGames(stats.speeds[speed]!.rating), RATING.deviationGuess);
        await look(signal);
      });
    },
    refresh: async (force = false) => {
      await get().load();
      if (!get().link || get().busy || (!force && Date.now() - get().link!.at < LOOK_EVERY)) return running ?? undefined;
      return run(async (signal) => {
        await useLibrary.getState().load();
        await look(signal);
      }, !force && get().link!.at > 0);
    },
    older: async () => {
      if (!get().link) return;
      return run(async (signal) => {
        const link = { ...get().link!, wanted: Math.min(get().link!.months.length, get().link!.wanted + YEAR) };
        await keep(link);
        await readMissing(link, signal, NOTHING);
      });
    },
    stop: () => control?.abort(),
    fetchGame: async (id) => {
      const { link } = get();
      const month = (await (await getDb()).all<StoredMonth>('archives')).find((m) => m.briefs.some((b) => b.id === id));
      const game = link && month && (await readMonth(link.name, month.key, null, Infinity)).games.find((g) => g.id === id);
      if (!game) throw new ImportError('Chess.com no longer has this game.', 'not-found');
      await useLibrary.getState().load();
      await useLibrary.getState().add([game]);
    },
    change: (options) => {
      const { link } = get();
      if (link) void keep({ ...link, ...options });
    },
    adopt: async (choice) => {
      await get().load();
      if (get().link) return;
      await begin(newLink(choice));
      // Nobody has to wait for it, and without a connection it is tried again another time.
      void get().refresh();
    },
    disconnect: async () => {
      control?.abort();
      await running;
      set({ link: null, briefs: [], news: [], error: null });
      const db = await getDb();
      await db.delete('meta', [LINK_KEY]);
      await db.clear('archives');
    },
    take: async () => {
      const known = get().loaded;
      await get().load();
      // Not before it is known which games are there already.
      const ask = (): void => void firstLook().then(() => get().refresh());
      if (!known) return ask();
      const db = await getDb();
      const link = (await db.get<Link>('meta', LINK_KEY)) ?? null;
      const old = get().link;
      if (!link && !old) return;
      if (link && link.name === old?.name) return set({ link: { ...old, add: link.add, review: link.review } });
      control?.abort();
      await running;
      // The other account may have stored something until it was stopped.
      await db.clear('archives');
      if (link) await db.put('meta', LINK_KEY, link, true);
      else await db.delete('meta', [LINK_KEY], true);
      set({ link, briefs: [], news: [], error: null });
      ask();
    },
  };
});

const MONTH = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "December 2026" for "2026-12". */
export const monthName = (key: string): string => { const [y, m] = key.split('-').map(Number); return MONTH.format(Date.UTC(y, m - 1, 1)); };

/** The rating that says most: the speed with the most games. Daily chess only counts when there is nothing else. */
export function mainSpeed(stats: SiteStats): keyof SiteStats['speeds'] | null {
  const all = Object.entries(stats.speeds) as [keyof SiteStats['speeds'], NonNullable<SiteStats['speeds'][keyof SiteStats['speeds']]>][];
  const live = all.filter(([speed]) => speed !== 'correspondence');
  const n = (s: { win: number; draw: number; loss: number }) => s.win + s.draw + s.loss;
  return (live.length ? live : all).sort((a, b) => n(b[1]) - n(a[1]))[0]?.[0] ?? null;
}
