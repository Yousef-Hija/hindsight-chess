/** Reading aloud what stands in a speech bubble, so that the words on the screen and the words that are heard can't drift apart. */
import { useEffect, useMemo, useState, type RefObject } from 'react';
import { useReadAloud, type Place } from '@/audio/speech';
import { Phrases } from '@/core/coach/phrases';
import { sentence, sentences } from '@/core/coach/say';
import { VOICES, type Mood } from '@/core/coach/voices';
import { useSettings } from '@/store/settings';

/** Elements that end a sentence. */
const BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'DIV', 'LI']);

/** The words in a part of the page, with its moves marked. `data-say` holds other words to be said instead, or none. */
export function wordsIn(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? '';
  // Pictures have names, too, but nobody would say them.
  if (!(node instanceof HTMLElement) || node.tagName === 'BUTTON') return '';
  const { say, san } = node.dataset;
  if (say !== undefined) return say;
  if (san !== undefined) return `[[${san}]]`;
  const inner = [...node.childNodes].map(wordsIn).join('');
  return BLOCKS.has(node.tagName) && inner.trim() ? `${sentence(inner)} ` : inner;
}

/** What is new in a text: everything after the sentences it has in common with the one before. */
export function newWords(before: string, now: string): string {
  const [old, next] = [sentences(before), sentences(now)];
  const from = next.findIndex((s, i) => s !== old[i]);
  return from < 0 ? '' : next.slice(from).join(' ');
}

/** Reads a bubble whenever its words change, and then only what is new. */
export function useBubbleAloud(ref: RefObject<HTMLElement | null>, place: Place | undefined): void {
  const [said, setSaid] = useState({ all: '', fresh: '', n: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!place || !el) return;
    const read = () => {
      const all = wordsIn(el).replace(/\s+/g, ' ').trim();
      setSaid((s) => (s.all === all ? s : { all, fresh: newWords(s.all, all), n: s.n + 1 }));
    };
    read();
    const watcher = new MutationObserver(read);
    watcher.observe(el, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['data-say'] });
    return () => watcher.disconnect();
  }, [ref, place]);
  useReadAloud(said.fresh || null, place ?? 'puzzles', { key: said.n });
}

const deal = new Phrases(String(Date.now()));

/** A few words of the reader's coach about how something went. They stay the same as long as `key` does. */
export function useRemark(mood: Mood | null, key: string): string | null {
  const coach = useSettings((s) => s.coach);
  return useMemo(() => {
    const words = mood && VOICES[coach].open[mood];
    return words?.length ? deal.pick(`${coach} ${mood}`, words) : null;
  }, [coach, mood, key]); // eslint-disable-line react-hooks/exhaustive-deps
}
