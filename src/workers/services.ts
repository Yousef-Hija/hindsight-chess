/** Things that load once and are shared by every screen: the opening book and the evaluation cache. */
import { ENGINE } from '@/config/engine';
import { EvalCache } from '@/core/engine/cache';
import { OpeningBook, type BookData } from '@/core/openings/book';
import { getDb } from '@/db/db';

let book: Promise<OpeningBook> | null = null;

export function openingBook(): Promise<OpeningBook> {
  book ??= fetch(new URL('data/openings.json', document.baseURI))
    .then((r) => {
      if (!r.ok) throw new Error(`Opening data: HTTP ${r.status}`);
      return r.json() as Promise<BookData>;
    })
    .then((d) => new OpeningBook(d));
  book.catch(() => (book = null));
  return book;
}

let cache: Promise<EvalCache> | null = null;

export function evalCache(): Promise<EvalCache> {
  cache ??= getDb().then((db) => new EvalCache(db, ENGINE.id));
  return cache;
}
