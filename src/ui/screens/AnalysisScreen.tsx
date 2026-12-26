import { useEffect, useMemo, useState } from 'react';
import { playMove } from '@/audio/sound';
import { START_FEN } from '@/core/chess/position';
import { fenAt, onMainLine, pathTo, ROOT } from '@/core/chess/tree';
import { checkFen } from '@/core/pgn/parse';
import { useAnalysis } from '@/store/analysis';
import { usePlay } from '@/store/play';
import { navigate } from '@/store/route';
import { useSettings } from '@/store/settings';
import { Board } from '@/ui/board/Board';
import { BoardLayout } from '@/ui/common/BoardLayout';
import { Icon } from '@/ui/common/Icon';
import { lineArrows } from '@/ui/board/lineArrows';
import { useKeys } from '@/ui/common/useKeys';
import { useLive } from '@/ui/common/useLive';
import { depthText, EngineLines } from '@/ui/panels/EngineLines';
import { TreeView } from '@/ui/panels/TreeView';
import { openingBook } from '@/workers/services';

export default function AnalysisScreen() {
  const s = useAnalysis();
  const { bestArrow, evalBar } = useSettings();
  const fen = fenAt(s.tree, s.at);
  const live = useLive(fen, { enabled: s.engine, multipv: Math.max(3, s.lines) });
  const node = s.at === ROOT ? null : s.tree.nodes[s.at];
  const [opening, setOpening] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const fens = [s.tree.rootFen, ...pathTo(s.tree, s.at).map((n) => n.fen)];
    openingBook().then((b) => { if (live) { const o = b.identify(fens); setOpening(o ? `${o.eco} ${o.name}` : null); } }, () => {});
    return () => { live = false; };
  }, [s.tree, s.at]);
  const arrows = useMemo(() => (s.engine && bestArrow && live.result ? lineArrows(live.result.lines.slice(0, s.lines)) : []), [s.engine, bestArrow, live.result, s.lines]);
  useKeys({ ArrowLeft: s.back, ArrowRight: s.forward, ArrowUp: s.start, ArrowDown: s.end, f: s.flip, e: () => s.setEngine(!s.engine) });
  return (
    <BoardLayout
      orientation={s.orientation}
      score={evalBar && s.engine ? (live.result?.score ?? null) : undefined}
      board={<Board fen={fen} orientation={s.orientation} lastMove={node} arrows={arrows} movable="both" onMove={(uci) => s.play([uci])} onIllegal={() => playMove('illegal')} />}
    >
      <header className="flex items-center gap-2 border-b border-line py-2 pr-2 pl-4">
        <div className="flex-1">
          <h1 className="text-lg">Analysis</h1>
          <p className="truncate text-sm text-muted">{opening ?? 'Any position, with the engine running'}</p>
        </div>
        <button type="button" className="btn" aria-pressed={s.engine} onClick={() => s.setEngine(!s.engine)}>Engine</button>
      </header>
      {s.engine && (
        <div className="border-b border-line">
          <EngineLines fen={fen} live={live} count={s.lines} onPlay={s.play} />
          <div className="flex items-center gap-2 border-t border-line px-3 py-1 text-sm text-muted">
            <span className="num flex-1">{depthText(live) || 'Starting'}</span>
            <button type="button" className="btn btn-quiet btn-icon min-h-8! w-8!" aria-label="Fewer lines" disabled={s.lines <= 1} onClick={() => s.setLines(s.lines - 1)}><Icon name="down" size={16} /></button>
            <span className="num">{s.lines} {s.lines === 1 ? 'line' : 'lines'}</span>
            <button type="button" className="btn btn-quiet btn-icon min-h-8! w-8!" aria-label="More lines" disabled={s.lines >= 5} onClick={() => s.setLines(s.lines + 1)}><Icon name="up" size={16} /></button>
          </div>
        </div>
      )}
      <div className="min-h-32 flex-1 overflow-hidden flat:*:max-h-72"><TreeView tree={s.tree} at={s.at} onPick={s.goto} /></div>
      {node && (
        <div className="flex gap-1 border-t border-line px-2 py-1 text-sm">
          {!onMainLine(s.tree, s.at) && <button type="button" className="btn btn-quiet min-h-8!" onClick={() => s.promote(s.at)}>Make main line</button>}
          <button type="button" className="btn btn-quiet min-h-8!" onClick={() => s.remove(s.at)}>Delete from here</button>
        </div>
      )}
      <FenRow fen={fen} />
      <div className="flex border-t border-line" role="group" aria-label="Move through the line">
        {([['first', 'Start', s.start, s.at === ROOT], ['prev', 'Previous move', s.back, s.at === ROOT], ['next', 'Next move', s.forward, false], ['last', 'End of line', s.end, false], ['flip', 'Flip board', s.flip, false]] as const).map(([icon, label, run, off]) => (
          <button key={icon} type="button" className="btn btn-quiet h-12 flex-1 px-0!" aria-label={label} title={label} disabled={off} onClick={run}><Icon name={icon} size={24} /></button>
        ))}
      </div>
    </BoardLayout>
  );
}

function FenRow({ fen }: { fen: string }) {
  const load = useAnalysis((s) => s.load);
  const [text, setText] = useState(fen);
  const [shown, setShown] = useState(fen);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  if (shown !== fen) {
    setShown(fen);
    setText(fen);
    setError(null);
    setCopied(false);
  }
  const submit = () => {
    if (text.trim() === fen) return;
    const check = checkFen(text);
    if (check.ok) load(check.fen);
    else setError(check.error);
  };
  return (
    <div className="border-t border-line p-2">
      <div className="flex gap-1.5">
        <input id="fen" className="field min-h-9! font-mono text-[12.5px]!" aria-label="FEN of this position" spellCheck={false} value={text} onChange={(e) => { setText(e.target.value); setError(null); }}
          onKeyDown={(e) => e.key === 'Enter' && submit()} onFocus={(e) => e.target.select()} />
        {text.trim() !== fen ? (
          <button type="button" className="btn min-h-9!" onClick={submit}>Open</button>
        ) : (
          <button type="button" className="btn btn-icon min-h-9!" aria-label="Copy FEN" title="Copy FEN" onClick={() => void navigator.clipboard?.writeText(fen).then(() => setCopied(true), () => {})}><Icon name={copied ? 'check' : 'copy'} size={18} /></button>
        )}
      </div>
      {error && <p role="alert" className="mt-1 text-sm text-danger">That FEN can't be used: {error}.</p>}
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <button type="button" className="btn min-h-9! flex-1 text-sm" onClick={() => load(START_FEN, 'w')}>Start position</button>
        <button type="button" className="btn min-h-9! flex-1 text-sm" onClick={() => { usePlay.getState().setup({ initialFen: fen, color: fen.split(' ')[1] as 'w' | 'b' }); navigate({ screen: 'play' }); }}>Play from here</button>
      </div>
    </div>
  );
}
