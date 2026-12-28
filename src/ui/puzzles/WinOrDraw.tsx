/** King and pawn against king: a position, two buttons, and the reason. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { playMove } from '@/audio/sound';
import { endingFeat, QUIZ } from '@/core/endgames/catalog';
import { openAnalysis } from '@/store/analysis';
import { useFeats } from '@/store/feats';
import { navigate } from '@/store/route';
import { Board } from '@/ui/board/Board';
import { BoardLayout } from '@/ui/common/BoardLayout';
import { Glyph, NavArt } from '@/ui/common/bits';
import { Says } from '@/ui/common/Coach';
import { Icon } from '@/ui/common/Icon';
import { NAV_ART } from '@/ui/common/navArt';
import { PanelHead } from '@/ui/common/PanelHead';
import { useKeys } from '@/ui/common/useKeys';
import { SpeechButton } from '@/ui/common/Voice';
import { umpire, type Question } from '@/workers/endgames';
import { ART } from './art';
import { ENDING_SPREAD } from './EndgamePages';
import { LevelTag } from './LevelTag';
import { OutcomeMark } from './PuzzleCard';

/** Right answers in a row that count as passed. */
const PASS = 5;

export function WinOrDraw() {
  const [q, setQ] = useState<Question | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [score, setScore] = useState({ right: 0, asked: 0, row: 0 });
  const [since, setSince] = useState(0);
  const best = useFeats((s) => s.feats.get(endingFeat(QUIZ.id))?.row ?? 0);
  /** Only the latest request counts. */
  const asked = useRef(0);
  const next = useCallback(() => {
    const mine = ++asked.current;
    setQ(null);
    setAnswer(null);
    setError(null);
    umpire.quiz().then((x) => { if (mine === asked.current) { setQ(x); setSince(performance.now()); } }).catch((e: Error) => mine === asked.current && setError(e.message));
  }, []);
  useEffect(() => {
    next();
    return () => void asked.current++;
  }, [next]);
  const say = (wins: boolean) => {
    if (!q || answer !== null) return;
    const right = wins === q.wins;
    const row = right ? score.row + 1 : 0;
    setAnswer(wins);
    setScore({ right: score.right + (right ? 1 : 0), asked: score.asked + 1, row });
    playMove(right ? 'solved' : 'failed');
    useFeats.getState().record(endingFeat(QUIZ.id), row >= PASS ? 'good' : right ? 'help' : 'bad', performance.now() - since, { row });
  };
  const close = () => navigate({ screen: 'puzzles', id: 'endgames' });
  useKeys({ w: () => say(true), d: () => say(false), n: () => answer !== null && next(), ' ': () => answer !== null && next(), Escape: close });
  const [fen, setFen] = useState<string>(QUIZ.fen);
  if (q && q.fen !== fen) setFen(q.fen);
  const white = q?.fen.split(' ')[1] !== 'b';
  const right = q && answer === q.wins;
  return (
    <BoardLayout orientation="w" board={<Board fen={fen} orientation="w" movable="none" />}>
      <PanelHead art={ART.endgames} title={QUIZ.name} left={<button type="button" className="btn btn-quiet btn-icon" aria-label="Close" title="Close" onClick={close}><Icon name="close" /></button>} right={<SpeechButton place="puzzles" />} />
      <div className="thin-scroll grid min-h-0 flex-1 content-start gap-4 p-4 roomy:overflow-y-auto">
        <LevelTag rating={QUIZ.rating} spread={ENDING_SPREAD} estimate />
        <Says live aloud="puzzles">
          {error ? <p>{error}. <button type="button" className="font-semibold underline underline-offset-3" onClick={next}>Try again</button></p>
            : !q ? <p data-say="">The next position is on its way.</p>
              : answer === null ? (
                <div data-say={score.asked ? '' : undefined}>
                  <p className="flex items-center gap-2 text-[1.08rem] font-bold"><Glyph type="k" side={white ? 'w' : 'b'} size={22} />{white ? 'White' : 'Black'} to move</p>
                  <p className="mt-1">With best play on both sides: does White win, or is it a draw?</p>
                </div>
              ) : (
                <>
                  <p className="flex items-center gap-2 text-[1.12rem] font-bold"><OutcomeMark result={right ? 'good' : 'bad'} size={26} />{right ? 'Right' : 'No'}, {q.wins ? 'White wins' : 'it is a draw'}</p>
                  <p className="mt-1 text-muted">{q.why}</p>
                </>
              )}
        </Says>
        <dl className="grid grid-cols-3 gap-2 text-center">
          {([['Right', `${score.right} of ${score.asked}`], ['In a row', String(score.row)], ['Best row', String(Math.max(best, score.row))]] as const).map(([name, value]) => (
            <div key={name} className="rounded-lg bg-raised px-2 py-2"><dt className="text-sm text-muted">{name}</dt><dd className="num text-xl font-bold">{value}</dd></div>
          ))}
        </dl>
        {best < PASS && score.row < PASS && <p className="text-sm text-muted">{PASS} right answers in a row and this one is done.</p>}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line bg-panel p-3 flat:sticky flat:bottom-0 flat:z-10">
        {answer === null ? (
          <>
            <button type="button" className="btn btn-solid btn-lg flex-1" disabled={!q} onClick={() => say(true)}>White wins</button>
            <button type="button" className="btn btn-lg flex-1" disabled={!q} onClick={() => say(false)}>Draw</button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-solid flex-1" onClick={next}>Next position</button>
            <button type="button" className="btn" onClick={() => q && openAnalysis(q.fen)}><NavArt svg={NAV_ART.analysis!} size={20} />Analyse</button>
          </>
        )}
      </div>
    </BoardLayout>
  );
}
