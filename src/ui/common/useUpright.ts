import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { calm } from './calm';

/** Narrow in the sense of styles.css, and high enough for a board with some words below it. */
const UPRIGHT = matchMedia('(max-width: 39.99rem) and (min-height: 32rem), (max-width: 63.99rem) and (min-height: 34rem)');

const watch = (changed: () => void) => {
  UPRIGHT.addEventListener('change', changed);
  return () => UPRIGHT.removeEventListener('change', changed);
};

/** Whether this is a phone or a tablet held upright, or a window of that shape. */
export const useUpright = (): boolean => useSyncExternalStore(watch, () => UPRIGHT.matches);

/** What stays free below the board, at least: a few words and a row of buttons. */
const ROOM = 190;

type Part = RefObject<HTMLDivElement | null>;

/**
 * Keeps the board in view on a page that is longer than the window, beside a `foot` that sticks to the bottom. A new `view` starts at the top of
 * the page if the board fits below its head. Otherwise the head is just out of sight, and in a small window the bars above the board are too.
 * `shows` is what is on the board: whoever changes it with a tap in the panel below gets the board back into view. Returns what the panel needs.
 */
export function useBoardInView({ page, stage, foot }: { page: Part; stage: Part; foot: Part }, view: string | undefined, shows: string | undefined) {
  const upright = useUpright();
  const main = () => (upright && view ? page.current?.closest('main') : null);
  const topOf = (el: HTMLElement): number => {
    const start = el.getBoundingClientRect().top - el.scrollTop;
    const all = stage.current?.getBoundingClientRect();
    const board = stage.current?.querySelector('.board')?.getBoundingClientRect();
    const room = el.clientHeight - Math.max(ROOM, foot.current?.offsetHeight ?? 0);
    if (!all || !board || all.bottom - start <= room) return 0;
    return Math.max(all.top - start - 8, Math.min(board.bottom - start - room, board.top - start - 4));
  };
  useLayoutEffect(() => {
    const el = main();
    if (!el) return;
    const top = topOf(el);
    const { style } = page.current!;
    // A short page has to be long enough for that.
    style.minHeight = top ? `${el.clientHeight + top}px` : '';
    el.scrollTo(0, top);
    return () => {
      style.minHeight = '';
    };
  }, [upright, view]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = useRef(shows);
  const before = useRef(shows);
  now.current = shows;
  const remember = () => {
    before.current = now.current;
  };
  const bringBack = () => {
    const el = main();
    if (!el) return;
    requestAnimationFrame(() => {
      const top = topOf(el);
      if (now.current !== before.current && el.scrollTop > top + 1) el.scrollTo({ top, behavior: calm() ? 'auto' : 'smooth' });
    });
  };
  return { onPointerDownCapture: remember, onKeyDownCapture: remember, onClick: bringBack };
}
