import { useReadAloud } from '@/audio/speech';
import { moveNumber } from '@/core/chess/replay';
import { CoachText } from '@/ui/common/Coach';
import { useSession, type Variation } from '@/store/session';
import { Icon } from '@/ui/common/Icon';
import type { LiveState } from '@/ui/common/useLive';
import { depthText, EngineLines } from '@/ui/panels/EngineLines';
import { San } from '@/ui/panels/San';

/** The side line on the board: a best line, a trap, or the reader's own moves, with the engine running. */
export function LinePanel({ variation: v, fen, live, note }: { variation: Variation; fen: string; live: LiveState; note?: string | null }) {
  const { leaveVariation, step, play, setAutoplay } = useSession.getState();
  const autoplay = useSession((s) => s.autoplay);
  const done = v.at >= v.moves.length;
  useReadAloud(note ?? null, 'review');
  return (
    <section aria-label={v.title} className="border-b border-line">
      <div className="px-4 pt-3 pb-2">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-lg">{v.title}</h2>
          <button type="button" className="btn min-h-9!" onClick={leaveVariation}><Icon name="back" size={18} />Return to game</button>
        </div>
        {note && <p className="mt-1.5"><CoachText text={note} /></p>}
        <p className="mt-2 flex flex-wrap items-center gap-y-0.5 text-[1.02rem]">
          {v.moves.map((m, i) => {
            const before = i ? v.moves[i - 1].fen : v.baseFen;
            const number = m.color === 'w' || i === 0 ? moveNumber(before) : '';
            return (
              <button key={i} type="button" aria-current={i + 1 === v.at ? 'step' : undefined} onClick={() => { setAutoplay(false); step(i + 1 - v.at); }}
                className="flex items-center rounded-md px-1 py-0.5 font-semibold hover:bg-raised aria-[current=step]:bg-chosen">
                {number && <span className="num mr-0.5 text-sm font-normal opacity-60">{number}</span>}<San san={m.san} />
              </button>
            );
          })}
          {v.kind !== 'explore' && (
            <button type="button" className="btn btn-quiet ml-1 min-h-8! px-2! text-sm" onClick={() => { if (done) step(-v.moves.length); setAutoplay(!autoplay); }}>
              <Icon name={autoplay ? 'pause' : done ? 'refresh' : 'play'} size={16} />{autoplay ? 'Pause' : done ? 'Again' : 'Play it out'}
            </button>
          )}
        </p>
      </div>
      <EngineLines fen={fen} live={live} count={3} onPlay={(ucis) => ucis.forEach((u) => play(u))} />
      <p className="num border-t border-line px-3 py-1 text-sm text-muted">{depthText(live) || 'Starting the engine'}</p>
    </section>
  );
}
