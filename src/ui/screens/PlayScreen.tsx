import { useEffect, useState } from 'react';
import { useReadAloud } from '@/audio/speech';
import { playMove } from '@/audio/sound';
import { START_FEN } from '@/core/chess/position';
import { VOICES } from '@/core/coach/voices';
import { FULL_STRENGTH, MIN_STRENGTH, strengthName } from '@/core/play/opponent';
import type { ColorChar } from '@/core/types';
import { timeLeft, usePlay, type PlayConfig } from '@/store/play';
import { navigate } from '@/store/route';
import { useSettings } from '@/store/settings';
import { Board } from '@/ui/board/Board';
import { PlayerBar } from '@/ui/board/PlayerBar';
import { CoachGrid, HearButton, meet } from '@/ui/coach/CoachPicker';
import { BoardLayout } from '@/ui/common/BoardLayout';
import { CoachFace, Says } from '@/ui/common/Coach';
import { Dialog, Glyph, Slider } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { NAV_ART } from '@/ui/common/navArt';
import { PanelHead } from '@/ui/common/PanelHead';
import { useKeys } from '@/ui/common/useKeys';
import { SpeechButton, VoiceStatus } from '@/ui/common/Voice';
import { San } from '@/ui/panels/San';

const CLOCKS: { label: string; base: number | null; increment: number }[] = [
  { label: 'No clock', base: null, increment: 0 },
  { label: '3+2', base: 180, increment: 2 },
  { label: '5+0', base: 300, increment: 0 },
  { label: '10+0', base: 600, increment: 0 },
  { label: '15+10', base: 900, increment: 10 },
  { label: '30+0', base: 1800, increment: 0 },
];

const describeStrength = (r: number): string =>
  r < 700 ? 'New to the game: misses most threats'
    : r < 1100 ? 'Beginner: sees simple captures, hangs pieces'
      : r < 1500 ? 'Casual: plays like many online players'
        : r < 2000 ? 'Club player: solid, few free pieces'
          : r < 2500 ? 'Expert: punishes most errors'
            : r < FULL_STRENGTH ? 'Master: very hard to beat' : 'The engine with nothing held back';

/** Name, portrait and rating of whoever has this side. */
function sitter(config: PlayConfig, mine: boolean, me: string) {
  if (mine) return { name: me, rating: null };
  return { name: config.rival ? VOICES[config.rival].name : 'Computer', face: config.rival, rating: config.strength >= FULL_STRENGTH ? null : config.strength };
}

export default function PlayScreen() {
  const status = usePlay((s) => s.status);
  const startedAt = usePlay((s) => s.startedAt);
  const resume = usePlay((s) => s.resume);
  useEffect(() => resume(), [resume]);
  return status === 'setup' ? <Setup /> : <Game key={startedAt} />;
}

/** Who to play against: one of the coaches, or a computer that keeps quiet. */
function Rivals() {
  const { config: { rival }, setup } = usePlay();
  const coach = rival && VOICES[rival];
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <h2 className="label mb-0! font-sans">Opponent</h2>
        <button type="button" className="chip min-h-8!" aria-pressed={!rival} onClick={() => setup({ rival: null })}>Just the computer</button>
      </div>
      <CoachGrid label="Opponent" chosen={rival} onPick={(id) => { setup({ rival: id, strength: VOICES[id].rating }); meet(id); }} />
      {coach && (
        <div className="mt-2 flex items-center gap-3 rounded-lg bg-raised p-3" aria-live="polite">
          <p className="min-w-0 flex-1 text-[0.93rem] leading-snug"><strong className="block">{coach.role}</strong> <span className="text-muted">{coach.plays}. {coach.blurb}</span></p>
          <HearButton id={coach.id} short />
        </div>
      )}
      <VoiceStatus place="play" id={rival ?? undefined} />
    </div>
  );
}

function Setup() {
  const { config, setup, start } = usePlay();
  const me = useSettings((x) => x.usernames[0]) ?? 'You';
  const [color, setColor] = useState<ColorChar | 'random'>(config.color);
  const custom = config.initialFen !== START_FEN;
  const begin = () => start({ ...config, color: color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color } satisfies PlayConfig);
  const mine = color === 'b' ? 'b' : 'w';
  const usual = config.rival && VOICES[config.rival];
  const bar = (c: ColorChar) => <PlayerBar {...sitter(config, c === mine, me)} color={c} fen={config.initialFen} clock={config.base} />;
  return (
    <BoardLayout orientation={mine} top={bar(mine === 'w' ? 'b' : 'w')} bottom={bar(mine)} board={<Board still fen={config.initialFen} orientation={mine} lastMove={null} movable="none" />}>
      <PanelHead art={NAV_ART.play} title="Play the computer" />
      <div className="thin-scroll grid min-h-0 flex-1 content-start gap-5 px-4 py-4 roomy:overflow-y-auto">
        <Rivals />
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label className="label mb-0!" htmlFor="strength">Strength</label>
            <output className="font-display text-2xl font-extrabold" htmlFor="strength">{strengthName(config.strength)}</output>
          </div>
          <Slider id="strength" min={MIN_STRENGTH} max={FULL_STRENGTH} step={100} value={config.strength} onChange={(e) => setup({ strength: Number(e.target.value) })} className="mt-2 w-full" />
          <p className="text-sm text-muted">{describeStrength(config.strength)}{usual && usual.rating !== config.strength && `. ${usual.name} usually plays at ${strengthName(usual.rating).toLowerCase()}`}</p>
        </div>
        <fieldset>
          <legend className="label">Your pieces</legend>
          <div className="grid grid-cols-3 gap-1.5">
            {([['w', 'White'], ['b', 'Black'], ['random', 'Random']] as const).map(([v, label]) => (
              <button key={v} type="button" className="chip min-h-12! justify-center px-1!" aria-pressed={color === v} onClick={() => setColor(v)}>
                {v !== 'random' && <Glyph type="k" side={v} size={24} />}{label}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label">Clock</legend>
          <div className="grid grid-cols-3 gap-1.5">
            {CLOCKS.map((c) => (
              <button key={c.label} type="button" className="chip min-h-10! justify-center" aria-pressed={config.base === c.base && config.increment === c.increment} onClick={() => setup({ base: c.base, increment: c.increment })}>{c.label}</button>
            ))}
          </div>
        </fieldset>
        {custom && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-raised py-1.5 pr-1.5 pl-3">
            <p className="font-semibold">Starting from your position</p>
            <button type="button" className="chip" onClick={() => setup({ initialFen: START_FEN })}>Use the normal start</button>
          </div>
        )}
        <p className="text-sm text-muted">Finished games go to your list, ready to review.</p>
      </div>
      <div className="bg-panel px-4 pt-2 pb-4 wide:rounded-b-lg flat:sticky flat:bottom-0 flat:z-10"><button type="button" className="btn btn-solid btn-lg w-full" onClick={begin}>{usual ? `Play ${usual.name}` : 'Start game'}</button></div>
    </BoardLayout>
  );
}

/** Player bar with a running clock. Ticks on its own so the board does not re-render ten times a second. */
function ClockBar({ color }: { color: ColorChar }) {
  const s = usePlay();
  const [, tick] = useState(0);
  const mine = s.config.color === color;
  const active = s.status === 'playing' && s.fen.split(' ')[1] === color;
  useEffect(() => {
    if (!active || s.turnAt === null) return;
    const t = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(t);
  }, [active, s.turnAt]);
  const me = useSettings((x) => x.usernames[0]) ?? 'You';
  const left = timeLeft(s, color);
  return <PlayerBar {...sitter(s.config, mine, me)} color={color} fen={s.fen} clock={left === null ? null : left / 1000} active={active} note={!mine && s.thinking ? 'thinking' : undefined} />;
}

/** The last remark that was on the screen, so that nobody repeats themselves when the reader comes back to the game. */
let seen = 0;

/** What the opponent has to say. */
function Remark() {
  const rival = usePlay((s) => s.config.rival)!;
  const remark = usePlay((s) => s.remark);
  const upcoming = usePlay((s) => s.upcoming);
  const [old] = useState(seen);
  useEffect(() => { if (remark) seen = remark.n; }, [remark]);
  useReadAloud(remark && remark.n > old ? remark.text : null, 'play', { key: remark?.n, coach: rival, next: upcoming });
  return (
    <div className="border-b border-line px-4 py-3">
      <Says id={rival} live below={<VoiceStatus place="play" id={rival} />}><p className="flex min-h-11 items-center leading-snug">{remark?.text}</p></Says>
    </div>
  );
}

function Game() {
  const s = usePlay();
  const [asking, setAsking] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const last = s.moves.at(-1);
  const { rival, strength } = s.config;
  const name = rival ? VOICES[rival].name : 'The computer';
  useKeys({ f: s.flip });
  const rows: { n: number; white?: string; black?: string }[] = [];
  const offset = s.config.initialFen.split(' ')[1] === 'b' ? 1 : 0;
  s.moves.forEach((m, i) => {
    const slot = i + offset;
    const row = Math.floor(slot / 2);
    rows[row] ??= { n: Number(s.config.initialFen.split(' ')[5] ?? 1) + row };
    rows[row][slot % 2 ? 'black' : 'white'] = m.san;
  });
  const flipped = s.orientation === 'w' ? 'b' : 'w';
  return (
    <BoardLayout
      orientation={s.orientation}
      top={<ClockBar color={flipped} />}
      bottom={<ClockBar color={s.orientation} />}
      board={<Board fen={s.fen} orientation={s.orientation} lastMove={last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null} movable={s.status === 'playing' ? s.config.color : 'none'} onMove={s.move} onIllegal={() => playMove('illegal')} />}
    >
      <PanelHead art={NAV_ART.play} title={s.finish ? s.finish.reason : s.thinking ? `${name} is thinking` : 'Your move'} right={rival && <SpeechButton place="play" />} />
      {rival && <Remark />}
      <p className="border-b border-line px-4 py-2 text-center text-sm text-muted" role="status">{s.notice ?? `${name} plays at ${strengthName(strength).toLowerCase()}`}</p>
      <ol className="thin-scroll min-h-40 flex-1 overflow-y-auto py-2 flat:max-h-56" aria-label="Moves">
        {rows.map((r) => (
          <li key={r.n} className="grid grid-cols-[3rem_1fr_1fr] px-3 py-1 odd:bg-raised/45">
            <span className="num text-sm text-faint">{r.n}.</span>
            <span className="font-semibold">{r.white ? <San san={r.white} /> : '...'}</span>
            <span className="font-semibold">{r.black && <San san={r.black} />}</span>
          </li>
        ))}
      </ol>
      {s.status === 'playing' ? (
        asking ? (
          <div className="flex items-center gap-2 border-t border-line p-3">
            <span className="flex-1 font-semibold">Give up this game?</span>
            <button type="button" className="btn text-danger" onClick={() => { setAsking(false); s.resign(); }}>Resign</button>
            <button type="button" className="btn" onClick={() => setAsking(false)}>Keep playing</button>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-1.5 border-t border-line p-2">
            <button type="button" className="btn px-1!" disabled={s.moves.length < 1} onClick={s.takeback}><Icon name="back" size={17} />Undo</button>
            <button type="button" className="btn px-1!" onClick={() => void s.offerDraw()}>Draw</button>
            <button type="button" className="btn px-1!" onClick={() => setAsking(true)}><Icon name="flag" size={17} />Resign</button>
            <button type="button" className="btn px-1!" onClick={s.flip}><Icon name="flip" size={17} />Flip</button>
          </div>
        )
      ) : (
        <div className="grid gap-2 border-t border-line p-3"><EndButtons /></div>
      )}
      {s.finish && !dismissed && (
        <Dialog title={s.finish.reason} onClose={() => setDismissed(true)}>
          {rival && s.remark && <div className="mb-4 flex items-center gap-3.5"><CoachFace id={rival} size={72} /><p className="bubble flex-1">{s.remark.text}</p></div>}
          <p className="mb-4 text-muted">
            {s.moves.length < 2 ? 'The game was too short to save.' : `${s.moves.length < 3 ? 'One move' : `${Math.ceil(s.moves.length / 2)} moves`}, saved to your games.`}
          </p>
          <div className="grid gap-2"><EndButtons /></div>
        </Dialog>
      )}
    </BoardLayout>
  );
}

function EndButtons() {
  const { savedId, newGame, config, start } = usePlay();
  const again = () => start({ ...config, color: config.color === 'w' ? 'b' : 'w' });
  return (
    <>
      {savedId && <button type="button" className="btn btn-solid btn-lg" onClick={() => navigate({ screen: 'review', id: savedId })}>Review this game</button>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-lg" onClick={again}><Icon name="refresh" size={18} />Rematch</button>
        <button type="button" className="btn btn-lg" onClick={newGame}>New game</button>
      </div>
    </>
  );
}
