/**
 * Keeps this device and the server in step. A round first gets everything that is new there and then sends everything that is
 * new here. The server takes changes only from a device that knows all the others, so nothing is ever overwritten unseen.
 */
import { breather } from '@/core/breathe';
import type { GameReview } from '@/core/review/types';
import { statusOf } from '@/core/stats/digest';
import type { GameRecord } from '@/core/types';
import type { Db, Step, StoreName, Touch } from '@/db/db';
import { awayKey, marksOf, newMark, SHARED_STORES, type Mark } from '@/db/marks';
import { strayKey, type Kind } from './docs';
import { canonical, hashOf, pack, TooNew, unpack } from './pack';

/** A document on its way here. Reviews are only announced, with their size in the place of their data. */
export interface Doc {
  k: string;
  i: string;
  r: number;
  d?: string | null;
  n?: number;
}

export interface Portion {
  docs: Doc[];
  /** How far this portion goes, and how far there is to go. */
  rev: number;
  head: number;
  name: string;
  bytes: number;
  most: number;
}

export interface Change {
  k: string;
  i: string;
  d: string | null;
}

/** Too large for one document, no room left in the account, or none on the whole server. */
export type Refusal = 'large' | 'full' | 'crowded';

export interface Sent {
  rev: number;
  bytes: number;
  refused: { k: string; i: string; why: Refusal }[];
}

export interface Remote {
  pull: (since: number) => Promise<Portion>;
  /** As many as fit into one answer, in the order that was asked for. */
  fetch: (kind: string, ids: string[]) => Promise<{ i: string; r: number; d: string }[]>;
  /** Null when another device was faster and has to be heard first. */
  push: (since: number, changes: Change[]) => Promise<Sent | null>;
}

export interface Progress {
  way: 'in' | 'out';
  done: number;
  of: number;
}

export interface Hooks {
  /** Entries that are different now because of another device. */
  changed: (touched: Touch[]) => void | Promise<void>;
  progress: (p: Progress) => void;
}

export interface Round {
  name: string;
  /** What the account takes on the server, and what it may take. */
  bytes: number;
  most: number;
  refused: ReadonlyMap<string, Refusal>;
}

/** What a device remembers of a document as the server has it. */
interface Note {
  /** Tells whether this device would send anything else by now. Without one the server doesn't have the document. */
  hash?: string;
  /** What a merge has to know about it. */
  base?: unknown;
  /** Deleted, here or on another device. */
  gone?: true;
  /** For reviews, which come on their own. */
  rev?: number;
}
interface Away {
  id: string;
  rev: number;
}
interface Stray {
  doc: string;
}

const STATE = 'state';
/** The hash of something that has only been announced, or can't be read. It is like no other. */
const UNSEEN = '?';
const EVERYTHING: StoreName[] = [...SHARED_STORES, 'archives', 'marks', 'sync'];
/** What another device should have first. */
const ORDER = ['me', 'settings', 'link', 'plan', 'rating', 'mix', 'game', 'puzzles', 'answers', 'solves', 'runs', 'feats', 'review'];
/** The most in one request: documents, and characters. */
const MANY = 200;
const LONG = 900_000;
const FEW = 40;
/** Games whose reviews every device has at hand. The others come when they are opened. */
const RECENT = 200;

const split = (doc: string): [kind: string, id: string] => {
  const at = doc.indexOf('/');
  return [doc.slice(0, at), doc.slice(at + 1)];
};

/** Marks everything in the storage, because the server doesn't have it yet. */
export async function markAll(db: Db): Promise<void> {
  for (const store of SHARED_STORES) {
    const marks = marksOf(store, await db.keys(store));
    if (marks.length) await db.putMany('marks', marks.map((m) => [m.doc, m]));
  }
}

export function createSync({ db, remote, kinds, hooks }: { db: Db; remote: Remote; kinds: Record<string, Kind>; hooks: Hooks }) {
  /** What the server doesn't take. Tried again when there is more room, or the next time that the page opens. */
  const refused = new Map<string, Refusal>();
  let facts = { name: '', bytes: 0, most: 0 };

  const textOf = (kind: Kind, content: unknown): string | undefined => {
    const out = kind.out(content);
    return out === undefined ? undefined : canonical(out);
  };
  const noteOf = (kind: Kind, content: unknown, text: string): Note => ({ hash: hashOf(text), ...(kind.base ? { base: kind.base(content) } : {}) });
  /** What the device has of a document: its content, the mark of a change, and the note about the server. */
  const lookUp = async (step: Step, doc: string): Promise<{ kind: Kind; id: string; here: unknown; mark?: Mark; note?: Note }> => {
    const [k, id] = split(doc);
    const [here, mark, note] = await Promise.all([kinds[k].read(step, id), step.get<Mark>('marks', doc), step.get<Note>('sync', doc)]);
    return { kind: kinds[k], id, here, mark, note };
  };

  /**
   * Brings together what the server says and what is here. `there` is null for a document that was deleted. In doubt, work is
   * kept: a review is made in minutes and deleted in a second.
   */
  const settle = async (step: Step, doc: string, there: unknown, rev: number): Promise<Touch[]> => {
    const { kind, id, here, mark, note } = await lookUp(step, doc);
    const mine = here === undefined ? undefined : textOf(kind, here);
    const differs = mine === undefined || hashOf(mine) !== note?.hash;
    const changed = here === undefined ? !!mark && !!note?.hash : (!!mark || !!kind.watched) && differs;
    // A game that is there and says that it was reviewed needs its review.
    const wanted = !!kind.part && (await step.get<GameRecord>('games', id))?.review.state === 'done';
    const isReview = doc.startsWith('review/');
    if (there === null) {
      step.put('sync', doc, { gone: true } satisfies Note);
      if (here !== undefined) {
        // Made here without knowing what was deleted, or after it.
        const fresh = changed && (!note?.hash || !!kind.anew?.(here, note.base));
        if (fresh || (wanted && (changed || isReview))) {
          if (!mark) step.put('marks', doc, newMark(doc));
          return [];
        }
      }
      step.delete('marks', doc);
      return here === undefined ? [] : kind.write(step, id, undefined, here);
    }
    const theirs = textOf(kind, there)!;
    step.put('sync', doc, { ...noteOf(kind, there, theirs), rev } satisfies Note);
    // Deleted here. The mark will tell the server.
    if (changed && here === undefined && !kind.anew?.(there, note?.base) && !(wanted && isReview)) return [];
    const next = changed && here !== undefined ? kind.merge(here, there, note?.base) : there;
    const text = textOf(kind, next);
    if (next === there || text === theirs) step.delete('marks', doc);
    return mine !== undefined && text === mine ? [] : kind.write(step, id, next, here);
  };

  const read = async (doc: { k: string; i: string; d: string }): Promise<unknown> => {
    try {
      return kinds[doc.k].into(await unpack(doc.d), doc.i) ?? undefined;
    } catch (e) {
      // Whatever is damaged is left alone. Only something newer than the app ends the round, before it is lost on this device.
      if (e instanceof TooNew) throw e;
      return undefined;
    }
  };

  const tell = async (touched: Touch[]): Promise<void> => {
    if (touched.length) await hooks.changed(touched);
  };

  const since = async (): Promise<number> => (await db.get<{ since: number }>('sync', STATE))?.since ?? 0;

  /** Gets everything that is new on the server. */
  const pull = async (): Promise<void> => {
    let from = await since();
    const start = from;
    for (;;) {
      const p = await remote.pull(from);
      facts = { name: p.name, bytes: p.bytes, most: p.most };
      if (p.head < from) {
        // The server was set back to an older state, so everything here is news to it.
        await db.clear('sync');
        await markAll(db);
        from = 0;
        continue;
      }
      if (!p.docs.length && p.rev === from) return;
      const known = p.docs.filter((d) => kinds[d.k]);
      const contents = await Promise.all(known.map((d) => (typeof d.d === 'string' ? read({ k: d.k, i: d.i, d: d.d }) : null)));
      const touched = await db.change(EVERYTHING, async (step) => {
        const take = async (d: Doc, content: unknown): Promise<Touch[]> => {
          const doc = `${d.k}/${d.i}`;
          if (kinds[d.k].part && (d.d === null || !(await step.get('games', d.i)))) step.put('sync', strayKey(doc), { doc } satisfies Stray);
          if (d.n !== undefined) {
            const rev = (await step.get<Note>('sync', doc))?.rev ?? 0;
            if (rev < d.r) {
              step.put('sync', awayKey(d.i), { id: d.i, rev: d.r } satisfies Away);
              step.put('sync', doc, { hash: UNSEEN, rev } satisfies Note);
            }
            return [];
          }
          if (content === undefined) {
            // The server has something that this version can't read. Nothing here may take it for missing.
            step.put('sync', doc, { hash: UNSEEN, rev: d.r } satisfies Note);
            return [];
          }
          if (d.k === 'review') step.delete('sync', awayKey(d.i));
          return settle(step, doc, content, d.r);
        };
        const all = known.map((d, i) => [d, contents[i]] as const);
        const some = async (part: boolean): Promise<Touch[]> => (await Promise.all(all.filter(([d]) => !!kinds[d.k].part === part).map((x) => take(...x)))).flat();
        // Games first, because what belongs to them depends on what they say.
        const lists = [...(await some(false)), ...(await some(true))];
        step.put('sync', STATE, { since: p.rev });
        return lists;
      });
      await tell(touched);
      from = p.rev;
      if (p.head - start > MANY) hooks.progress({ way: 'in', done: from - start, of: p.head - start });
      if (from >= p.head) return;
    }
  };

  /** Now that everything has come, looks for what is left without its game, and for games that speak of a review that was deleted. */
  const tidy = async (): Promise<void> => {
    const strays = await db.change(['sync'], (step) => step.range<Stray>('sync', strayKey(''), strayKey('\uffff')));
    if (!strays.length) return;
    await tell(await db.change(EVERYTHING, async (step) => {
      const touched: Touch[] = [];
      for (const { doc } of strays) {
        step.delete('sync', strayKey(doc));
        const { kind, id, here, note } = await lookUp(step, doc);
        const game = `game/${id}`;
        const [owner, deleted, about] = [await step.get<GameRecord>('games', id), await step.get('marks', game), await step.get<Note>('sync', game)];
        const isReview = doc.startsWith('review/');
        if (!owner) {
          if (about?.hash && !deleted) continue;
          if (isReview) step.delete('sync', awayKey(id));
          // The server has no use for it either.
          if (note?.hash) step.put('marks', doc, newMark(doc));
          if (here !== undefined) touched.push(...(await kind.write(step, id, undefined, here)));
        } else if (isReview && owner.review.state === 'done' && !(await step.get('sync', awayKey(id)))) {
          const review = here as GameReview | undefined;
          if (review?.at === owner.review.at) continue;
          step.put('games', id, { ...owner, review: review ? statusOf(review, owner.review.seen) : { state: 'none' } } satisfies GameRecord);
          step.put('marks', game, newMark(game));
          touched.push({ store: 'games', keys: [id] });
        }
      }
      return touched;
    }));
  };

  const awayOnes = (): Promise<Away[]> => db.change(['sync'], (step) => step.range<Away>('sync', awayKey(''), awayKey('\uffff')));

  /** Fetches reviews, if the server has them. */
  const bring = async (ids: readonly string[]): Promise<void> => {
    let left = [...new Set(ids)];
    while (left.length) {
      const asked = left.slice(0, FEW);
      const announced = await db.getMany<Away>('sync', asked.map(awayKey));
      const docs = await remote.fetch('review', asked);
      const contents = await Promise.all(docs.map((d) => read({ k: 'review', ...d })));
      // The answer keeps the order, so whatever is missing before its last review doesn't exist.
      const reached = docs.length ? asked.indexOf(docs.at(-1)!.i) + 1 : asked.length;
      const revs = new Map(docs.map((d) => [d.i, d.r]));
      const touched = await db.change(EVERYTHING, async (step) => {
        const lists = await Promise.all(docs.map(async (d, i) => (contents[i] !== undefined && (await step.get('games', d.i)) ? settle(step, `review/${d.i}`, contents[i], d.r) : [])));
        await Promise.all(asked.slice(0, reached).map(async (id, i) => {
          // A newer one may have been announced while this one was on its way.
          if (((await step.get<Away>('sync', awayKey(id)))?.rev ?? 0) <= Math.max(revs.get(id) ?? 0, announced[i]?.rev ?? 0)) step.delete('sync', awayKey(id));
        }));
        return lists.flat();
      });
      left = left.slice(reached);
      await tell(touched);
    }
  };

  /** Two devices have reviewed the same game. Which review counts can only be told with both at hand. */
  const compare = async (): Promise<void> => {
    const marked = new Set((await db.keys('marks')).filter((doc) => doc.startsWith('review/')).map((doc) => split(doc)[1]));
    if (!marked.size) return;
    const both = new Set((await db.keys('reviews')).filter((id) => marked.has(id)));
    await bring((await awayOnes()).map((a) => a.id).filter((id) => both.has(id)));
  };

  /** Everything that has to go out, in a good order for whoever is waiting for it. */
  const waiting = async (): Promise<string[]> => {
    const docs = (await db.keys('marks')).filter((doc) => !refused.has(doc) && kinds[split(doc)[0]]);
    const played = new Map(docs.length > 1 ? (await db.all<GameRecord>('games')).map((g) => [g.id, g.playedAt]) : []);
    const rank = new Map(docs.map((doc) => { const [k, id] = split(doc); return [doc, [ORDER.indexOf(k), -(played.get(id) ?? 0)]]; }));
    docs.sort((a, b) => rank.get(a)![0] - rank.get(b)![0] || rank.get(a)![1] - rank.get(b)![1]);
    return [...Object.keys(kinds).filter((k) => kinds[k].watched).map((k) => `${k}/${k}`), ...docs];
  };

  interface Outgoing extends Change {
    doc: string;
    mark?: Mark;
    note: Note;
  }

  /** Forgets marks on documents that the server has already, unless they have changed again in the meantime. */
  const clear = async (list: { doc: string; mark?: Mark; note?: Note }[], state?: { since: number }): Promise<void> => {
    await db.change(['marks', 'sync'], async (step) => {
      await Promise.all(list.map(async ({ doc, mark, note }) => {
        if (note) step.put('sync', doc, note);
        if (note?.gone && doc.startsWith('review/')) step.delete('sync', awayKey(split(doc)[1]));
        if (mark && (await step.get<Mark>('marks', doc))?.at === mark.at) step.delete('marks', doc);
      }));
      if (state) step.put('sync', STATE, state);
    });
  };

  /** Sends what has changed here. False when another device was faster. */
  const push = async (): Promise<boolean> => {
    const queue = await waiting();
    const all = queue.length;
    const pause = breather();
    while (queue.length) {
      const large = queue[0].startsWith('review/');
      const part = queue.splice(0, large ? FEW : MANY);
      const found = await db.change(EVERYTHING, async (step) => {
        const list = await Promise.all(part.map(async (doc) => ({ doc, ...(await lookUp(step, doc)) })));
        const kept = await Promise.all(list.map(async ({ doc, id, here, note }) => {
          if (here !== undefined || !note?.hash || !doc.startsWith('review/') || (await step.get<GameRecord>('games', id))?.review.state !== 'done') return false;
          // Deleted here together with its game. But the game is back, and says that another device has reviewed it.
          step.put('sync', awayKey(id), { id, rev: note.rev ?? 0 } satisfies Away);
          step.put('sync', doc, { hash: UNSEEN, rev: 0 } satisfies Note);
          step.delete('marks', doc);
          return true;
        }));
        return list.filter((_, i) => !kept[i]);
      });
      const nothing: { doc: string; mark?: Mark }[] = [];
      const ready: Outgoing[] = [];
      for (const { doc, kind, id, here, mark, note } of found) {
        const [k] = split(doc);
        // Nobody could do anything with it as long as there is no room for its game.
        if (kind.part && refused.has(`game/${id}`)) continue;
        if (here === undefined) {
          // Nobody else has heard of it, so nobody has to forget it.
          if (note?.hash) ready.push({ doc, k, i: id, d: null, mark, note: { gone: true } });
          else nothing.push({ doc, mark });
          continue;
        }
        const text = textOf(kind, here);
        if (text === undefined) continue;
        if (hashOf(text) === note?.hash) nothing.push({ doc, mark });
        else ready.push({ doc, k, i: id, d: await pack(text), mark, note: noteOf(kind, here, text) });
        await pause();
      }
      if (nothing.some((n) => n.mark)) await clear(nothing);
      while (ready.length) {
        let size = 0;
        const fits = ready.findIndex((c) => (size += c.d?.length ?? 0) > LONG);
        const now = ready.splice(0, fits < 0 ? ready.length : Math.max(1, fits));
        const sent = await remote.push(await since(), now.map(({ k, i, d }) => ({ k, i, d })));
        if (!sent) return false;
        const back = new Map(sent.refused.map((r) => [`${r.k}/${r.i}`, r.why]));
        for (const [doc, why] of back) refused.set(doc, why);
        await clear(now.filter((c) => !back.has(c.doc)).map((c) => ({ ...c, note: { ...c.note, rev: sent.rev } })), { since: sent.rev });
        // Something was deleted, so what didn't fit before may fit now.
        if (sent.bytes < facts.bytes) for (const [doc, why] of refused) if (why === 'full') refused.delete(doc);
        facts.bytes = sent.bytes;
        if (all > MANY) hooks.progress({ way: 'out', done: all - queue.length - ready.length, of: all });
      }
    }
    return true;
  };

  return {
    round: async (): Promise<Round> => {
      do {
        await pull();
        await tidy();
        await compare();
      } while (!(await push()));
      return { ...facts, refused };
    },
    bring,
    /** Fetches the reviews of the latest games, a few at a time. */
    bringRecent: async (goOn: () => boolean): Promise<void> => {
      const away = new Set((await awayOnes()).map((a) => a.id));
      if (!away.size) return;
      const games = (await db.all<GameRecord>('games')).filter((g) => g.review.state === 'done').sort((a, b) => b.playedAt - a.playedAt).slice(0, RECENT);
      const ids = games.map((g) => g.id).filter((id) => away.has(id));
      while (ids.length && goOn()) await bring(ids.splice(0, FEW / 2));
    },
    /** Whether the server has a review that isn't here yet, or a newer one. */
    isAway: async (id: string): Promise<boolean> => (await db.get('sync', awayKey(id))) !== undefined,
    /** How many documents haven't been sent yet. */
    unsent: (): Promise<number> => db.count('marks'),
  };
}

export type Sync = ReturnType<typeof createSync>;
