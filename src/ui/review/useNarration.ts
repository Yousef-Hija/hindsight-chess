import { useCallback, useEffect, useRef, useState } from 'react';
import { prepare, speak, stopSpeaking, useHushed, useWay } from '@/audio/speech';
import type { CoachId } from '@/core/coach/voices';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';

/** One sentence of a story: where it stands on the page, and the position it is about. */
export interface Told { text: string; place: string; ply?: number }

/** The sound of the move on the board gets out of the way of the words. */
const MOVE_MS = 300;

/**
 * Tells a story from top to bottom and shows every move it mentions on the board. It starts by itself when the coach
 * may talk, and stops as soon as the reader goes to a move of their own choice.
 */
export function useNarration(told: readonly Told[], coach: CoachId): { place: string | null; saying: string | null; wanted: boolean; toggle: () => void } {
  const on = useSettings((s) => s.speech);
  const way = useWay();
  const [asked, setAsked] = useState(false);
  const [now, setNow] = useState<Told | null>(null);
  const run = useRef(0);
  const shown = useRef<number | null>(null);
  const hushed = useHushed();
  const wanted = on || asked;

  const stop = useCallback(() => {
    run.current++;
    shown.current = null;
    setNow(null);
    stopSpeaking();
  }, []);

  const start = useCallback(async () => {
    const mine = ++run.current;
    const going = () => mine === run.current;
    prepare(told.slice(0, 2).map((t) => t.text), coach);
    for (const [i, t] of told.entries()) {
      setNow(t);
      if (t.ply !== undefined && t.ply !== useSession.getState().ply) {
        shown.current = t.ply;
        useSession.getState().goto(t.ply);
        await new Promise((r) => setTimeout(r, MOVE_MS));
        if (!going()) return;
      }
      const whole = speak(t.text, coach);
      prepare(told.slice(i + 1, i + 3).map((x) => x.text), coach);
      if (!(await whole) || !going()) break;
    }
    if (going()) {
      setNow(null);
      setAsked(false);
    }
  }, [told, coach]);

  useEffect(() => {
    if (!wanted || hushed) return;
    const t = setTimeout(() => void start(), 500);
    return () => {
      clearTimeout(t);
      stop();
    };
  }, [wanted, hushed, way, start, stop]);

  useEffect(() => useSession.subscribe((s, was) => {
    if (s.ply !== was.ply && shown.current !== null && s.ply !== shown.current) stop();
  }), [stop]);

  const toggle = () => {
    if (now) {
      stop();
      setAsked(false);
    } else if (wanted) void start();
    else setAsked(true);
  };
  return { place: now?.place ?? null, saying: now?.text ?? null, wanted, toggle };
}
