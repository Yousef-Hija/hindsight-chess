import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { playClip, stopSpeaking, useHushed, useSpeaking } from '@/audio/speech';
import type { Remark } from '@/core/coach/voiced/review';
import { useSettings } from '@/store/settings';
import type { VoicedCoach } from '@/store/voiced';

/** A comment counts as heard, or read, after this long. Somebody who has gone on by then gets it another time. */
const HEARD_MS = 700;
/** Moves that follow each other faster than this are being skipped. */
const SKIPPING_MS = 250;
/** While they are, the coach waits this long before every word, and isn't cut off at each of them. */
const REST_MS = 120;

let movedAt = -Infinity;

export interface Said {
  /** Says it once more. */
  again: () => void;
  /** It is being said. */
  talking: boolean;
  /** The clip didn't arrive. */
  broken: boolean;
}

/** Says a remark in the moment it appears, once, and stops when it is gone. `delay` is for the first one on a new screen. */
export function useSaid(coach: VoicedCoach, remark: Remark | null, delay = 0): Said {
  const on = useSettings((s) => s.speech);
  const hushed = useHushed();
  const wasOn = useRef(on);
  const [broken, setBroken] = useState<string | null>(null);
  const comment = remark?.comment;
  const line = comment?.line;
  /** The remark of the last render: a new object each time, although it is about the same comment. */
  const now = useRef(remark);
  now.current = remark;
  const play = (rest = 0, started?: () => void) => {
    if (!line) return;
    const { file, id } = line;
    void playClip(() => coach.clips.sound(file).then((s) => (setBroken(null), s), (e) => {
      setBroken(id);
      throw e;
    }), coach.id, { rest, started });
  };
  // Before the browser paints, so that the words start together with the move.
  useLayoutEffect(() => {
    const r = now.current;
    const switchedOn = on && !wasOn.current;
    wasOn.current = on;
    if (!r || hushed) return;
    const t = performance.now();
    const rest = delay || (t - movedAt < SKIPPING_MS ? REST_MS : 0);
    movedAt = t;
    let heard = 0;
    const count = () => {
      heard = window.setTimeout(r.said, HEARD_MS);
    };
    if (on && (!r.old || switchedOn)) play(rest, count);
    // Where nothing can be heard, the words are read.
    else count();
    return () => {
      clearTimeout(heard);
      stopSpeaking();
    };
  }, [coach, comment, on, hushed, delay]); // eslint-disable-line react-hooks/exhaustive-deps
  const talking = useSpeaking((s) => s.speaking && s.coach === coach.id);
  return { again: () => play(), talking, broken: broken !== null && broken === line?.id };
}

/** Has the clips ready that may be needed in a moment, and fetches the others for later. The most likely ones come first. */
export function useClips(coach: VoicedCoach, soon: () => string[], later: () => string[], key: string | number): void {
  const on = useSettings((s) => s.speech);
  useEffect(() => {
    if (!on) return;
    coach.clips.ready(soon());
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!saving) coach.clips.keep(later());
  }, [coach, on, key]); // eslint-disable-line react-hooks/exhaustive-deps
}
