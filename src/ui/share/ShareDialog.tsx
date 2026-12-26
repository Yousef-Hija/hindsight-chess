import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LABELS } from '@/config/labels';
import { coachScript } from '@/core/coach/comment';
import { fileName, writePgn, type PgnOptions } from '@/core/pgn/write';
import type { GameReview } from '@/core/review/types';
import { moveName } from '@/core/review/view';
import type { ColorChar, GameRecord } from '@/core/types';
import type { Look } from '@/share/art';
import { CARD_SIZE, cardPly, drawCard, toBlob } from '@/share/card';
import { canCopyImages, canShare, copyImage, download, fileSize, share } from '@/share/deliver';
import { makeFilm, type Film } from '@/share/film';
import { labelColors, useSettings, type ShareSettings } from '@/store/settings';
import { useBoardTheme } from '@/ui/board/useLook';
import { Icon, type IconName } from '@/ui/common/Icon';
import { Dialog, Pick, Progress, Toggle } from '@/ui/common/bits';
import { isDark } from '@/ui/theme';

type Tab = 'picture' | 'gif' | 'pgn';
const TABS: [Tab, string, IconName][] = [['picture', 'Picture', 'image'], ['gif', 'GIF', 'film'], ['pgn', 'PGN', 'list']];

interface Props {
  game: GameRecord;
  review: GameReview | null;
  /** The position on the board right now, in half-moves. */
  ply: number;
  orientation: ColorChar;
  onClose: () => void;
}

function useShare(): [ShareSettings, (patch: Partial<ShareSettings>) => void] {
  const { share: current, set } = useSettings();
  return [current, (patch) => set({ share: { ...useSettings.getState().share, ...patch } })];
}

/** The theme for pictures: chosen here, or whatever the app shows. */
function useInk(): 'dark' | 'light' {
  const { theme, share: s } = useSettings();
  if (s.theme) return s.theme;
  return theme === 'system' ? (isDark() ? 'dark' : 'light') : theme;
}

/** Boards in pictures look like those on the screen. */
function useShareLook(): Look {
  const theme = useBoardTheme();
  const { pieces, pieceSize, labelStyle, labelPalette, labelColors: own } = useSettings();
  return useMemo(() => ({ theme, pieces, pieceSize, labelStyle, colors: labelColors({ labelPalette, labelColors: own }) }), [theme, pieces, pieceSize, labelStyle, labelPalette, own]);
}

/** A blob URL that lives as long as the blob is shown. */
function useUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

/** A button that says for a moment that it worked. */
function CopyButton({ label, copy, disabled }: { label: string; copy: () => Promise<void>; disabled?: boolean }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const t = setTimeout(() => setState('idle'), 2500);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <button type="button" className="btn" disabled={disabled} onClick={() => void copy().then(() => setState('done'), () => setState('failed'))}>
      <Icon name={state === 'done' ? 'check' : 'copy'} size={18} />
      <span aria-live="polite">{state === 'done' ? 'Copied' : state === 'failed' ? 'Copying was blocked' : label}</span>
    </button>
  );
}

function FileButtons({ blob, name, title, children }: { blob: Blob | null; name: string; title: string; children?: ReactNode }) {
  const sharing = blob !== null && canShare(blob, name);
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn btn-solid" disabled={!blob} onClick={() => blob && download(blob, name)}><Icon name="download" size={18} />Download</button>
      {children}
      {sharing && <button type="button" className="btn" onClick={() => void share(blob, name, title).catch(() => {})}><Icon name="share" size={18} />Send to an app</button>}
    </div>
  );
}

const title = (game: GameRecord): string => `${game.white.name} against ${game.black.name}`;

function PictureTab({ game, review, ply, orientation }: Props & { review: GameReview }) {
  const [s, set] = useShare();
  const look = useShareLook();
  const coach = useSettings((o) => o.coach);
  const theme = useInk();
  const [at, setAt] = useState(ply || cardPly(review));
  const [blob, setBlob] = useState<Blob | null>(null);
  const [failed, setFailed] = useState(false);
  const url = useUrl(blob);
  useEffect(() => {
    let live = true;
    drawCard(game, review, { format: s.format, theme, ply: at, orientation, look, coach })
      .then((c) => toBlob(c)).then((b) => live && setBlob(b), () => live && setFailed(true));
    return () => { live = false; };
  }, [game, review, s.format, theme, at, orientation, look, coach]);
  const stops = useMemo(() => {
    const plies = new Set([...review.moments.map((i) => i + 1), cardPly(review), review.moves.length]);
    if (ply) plies.add(ply);
    return [...plies].sort((a, b) => a - b).map((p) => ({ ply: p, text: `${moveName(review, p - 1)}, ${LABELS[review.moves[p - 1].label].name.toLowerCase()}${p === ply ? ' (on the board now)' : p === review.moves.length ? ' (last move)' : ''}` }));
  }, [review, ply]);
  const [w, h] = CARD_SIZE[s.format];
  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="grid place-items-center rounded-lg bg-raised p-3">
        {failed ? <p className="p-8 text-center text-muted">This browser can't draw the picture.</p>
          : url ? <img src={url} width={w} height={h} className="h-auto max-h-[56dvh] w-auto max-w-full rounded" alt={`Review of ${title(game)}: White ${review.sides.w.accuracy.toFixed(1)}, Black ${review.sides.b.accuracy.toFixed(1)} accuracy`} />
            : <p className="p-8 text-muted">Drawing the picture</p>}
      </div>
      <div>
        <Pick legend="Shape" value={s.format} options={[['wide', 'Wide'], ['tall', 'Tall']]} onChange={(format) => set({ format })} />
        <Pick legend="Colours" value={theme} options={[['dark', 'Dark'], ['light', 'Light']]} onChange={(t) => set({ theme: t })} />
        <label className="label mt-2" htmlFor="card-ply">Position</label>
        <select id="card-ply" className="field" value={at} onChange={(e) => setAt(Number(e.target.value))}>
          {stops.map((o) => <option key={o.ply} value={o.ply}>{o.text}</option>)}
        </select>
        <div className="mt-5">
          <FileButtons blob={blob} name={`${fileName(game)}.png`} title={title(game)}>
            {canCopyImages() && <CopyButton label="Copy" disabled={!blob} copy={() => copyImage(blob!)} />}
          </FileButtons>
        </div>
      </div>
    </div>
  );
}

function GifTab({ game, review, orientation }: Props & { review: GameReview }) {
  const [s, set] = useShare();
  const look = useShareLook();
  const theme = useInk();
  const [film, setFilm] = useState<Film | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const run = useRef<AbortController | null>(null);
  const url = useUrl(film?.blob ?? null);
  useEffect(() => () => run.current?.abort(), []);
  const change = (patch: Partial<ShareSettings>) => {
    run.current?.abort();
    setFilm(null);
    setProgress(null);
    set(patch);
  };
  // 0 stands for all of them, so the choice also fits the next game.
  const all = review.moments.length;
  const counts = [3, 5].filter((n) => n < all);
  const count = counts.includes(s.gifCount) ? s.gifCount : 0;
  const make = async () => {
    const control = new AbortController();
    run.current = control;
    setFailed(null);
    setFilm(null);
    setProgress(0);
    try {
      setFilm(await makeFilm(game, review, { size: s.gifSize, theme, count: count || all, speed: s.gifSpeed, best: s.gifBest, orientation, look }, setProgress, control.signal));
    } catch (e) {
      if (!control.signal.aborted) setFailed(e instanceof Error ? e.message : 'The GIF could not be made');
    }
    if (run.current === control) setProgress(null);
  };
  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="grid min-h-52 place-items-center rounded-lg bg-raised p-3">
        {url && film ? (
          <figure className="text-center">
            <img src={url} width={film.width} height={film.height} className="mx-auto h-auto max-h-[56dvh] w-auto max-w-full rounded" alt={`Key moments of ${title(game)}`} />
            <figcaption className="num mt-2 text-sm text-muted">{fileSize(film.blob.size)}, {Math.round(film.ms / 1000)} seconds</figcaption>
          </figure>
        ) : progress !== null ? (
          <div className="w-full max-w-60 text-center">
            <Progress value={progress} label="Making the GIF" />
            <p className="mt-2 mb-3 text-sm text-muted">Making the GIF</p>
            <button type="button" className="btn" onClick={() => { run.current?.abort(); setProgress(null); }}>Cancel</button>
          </div>
        ) : (
          <div className="max-w-64 text-center">
            <p className="mb-4 text-muted">{all ? 'The moments that decided the game, one after the other.' : 'This game has no key moments, so the GIF shows its last position.'}</p>
            <button type="button" className="btn btn-solid btn-lg" onClick={() => void make()}><Icon name="film" size={20} />Make the GIF</button>
            {failed && <p role="alert" className="mt-3 text-sm text-danger">{failed}.</p>}
          </div>
        )}
      </div>
      <div>
        {counts.length > 0 && <Pick legend="Key moments" value={String(count)} options={[...counts.map((n): [string, string] => [String(n), `Top ${n}`]), ['0', `All ${all}`]]} onChange={(n) => change({ gifCount: Number(n) })} />}
        <Pick legend="Speed" value={s.gifSpeed} options={[['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]} onChange={(gifSpeed) => change({ gifSpeed })} />
        <Pick legend="Size" value={String(s.gifSize)} options={[['480', 'Small'], ['640', 'Medium'], ['800', 'Large']]} onChange={(n) => change({ gifSize: Number(n) })} />
        <Pick legend="Colours" value={theme} options={[['dark', 'Dark'], ['light', 'Light']]} onChange={(t) => change({ theme: t })} />
        <Toggle id="gif-best" label="Show better moves" checked={s.gifBest} onChange={(gifBest) => change({ gifBest })} />
        {film && <div className="mt-3"><FileButtons blob={film.blob} name={`${fileName(game)}.gif`} title={title(game)} /></div>}
      </div>
    </div>
  );
}

const PGN_TOGGLES: [keyof PgnOptions, string, string][] = [
  ['symbols', 'Symbols', 'Marks such as !! and ? on the moves'],
  ['comments', 'Coach comments', 'On the moves that matter'],
  ['lines', 'Better lines', 'After every error'],
  ['evals', 'Evaluations', 'Read by most chess programs'],
];

function PgnTab({ game, review }: Props) {
  const [s, set] = useShare();
  const coach = useSettings((x) => x.coach);
  const clocks = game.moves.some((m) => m.clock !== undefined);
  const text = useMemo(() => writePgn(game, review, s.pgn, review && s.pgn.comments ? coachScript(game, review, coach) : []), [game, review, s.pgn, coach]);
  const blob = useMemo(() => new Blob([text], { type: 'application/x-chess-pgn' }), [text]);
  const toggle = (key: keyof PgnOptions) => (on: boolean) => set({ pgn: { ...s.pgn, [key]: on } });
  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_15rem]">
      <textarea readOnly value={text} aria-label="PGN of this game" spellCheck={false} className="field thin-scroll h-[46dvh] resize-none font-mono text-[12.5px]! leading-relaxed" onFocus={(e) => e.target.select()} />
      <div>
        {review && PGN_TOGGLES.map(([key, label, hint]) => <Toggle key={key} id={`pgn-${key}`} label={label} hint={hint} checked={s.pgn[key]} onChange={toggle(key)} />)}
        {clocks && <Toggle id="pgn-clocks" label="Clock times" checked={s.pgn.clocks} onChange={toggle('clocks')} />}
        <div className="mt-3">
          <FileButtons blob={blob} name={`${fileName(game)}.pgn`} title={title(game)}>
            <CopyButton label="Copy" copy={() => navigator.clipboard.writeText(text)} />
          </FileButtons>
        </div>
      </div>
    </div>
  );
}

export default function ShareDialog(props: Props) {
  const { review } = props;
  const [tab, setTab] = useState<Tab>(review ? 'picture' : 'pgn');
  return (
    <Dialog title="Share" onClose={props.onClose} wide>
      {review ? (
        <div role="tablist" aria-label="What to share" className="mb-4 flex gap-1.5">
          {TABS.map(([id, label, icon]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className="chip" onClick={() => setTab(id)}><Icon name={icon} size={17} />{label}</button>
          ))}
        </div>
      ) : <p className="mb-4 text-muted">Pictures and comments become available once the game is reviewed.</p>}
      {review && tab === 'picture' ? <PictureTab {...props} review={review} /> : review && tab === 'gif' ? <GifTab {...props} review={review} /> : <PgnTab {...props} />}
    </Dialog>
  );
}
