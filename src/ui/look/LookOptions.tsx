import { useState, type CSSProperties } from 'react';
import { LABEL_ORDER, LABELS, type LabelId } from '@/config/labels';
import { ACCENTS, BACKDROPS, LABEL_PALETTES, LOOKS, type BackdropId, type LabelPaletteId } from '@/config/look';
import {
  DEFAULT_SETTINGS, labelColors, useSettings, type AnimationSpeed, type BadgeRule, type Coordinates, type Notation, type PieceSize, type ThemeMode,
} from '@/store/settings';
import { Board } from '@/ui/board/Board';
import { PIECE_SETS, type PieceSetId } from '@/ui/board/pieceArt';
import { BOARD_THEMES, boardTheme, LAST_MOVE, SURFACES, type BoardThemeId, type SurfaceId } from '@/ui/board/themes';
import { useBoardTheme } from '@/ui/board/useLook';
import { LabelIcon, Pick, Toggle } from '@/ui/common/bits';
import { labelBadge, LABEL_STYLES, type LabelStyle } from '@/ui/common/labelArt';
import { ColorChoice, ColorWell } from './ColorChoice';
import { Sample } from './Sample';

type Tab = 'themes' | 'board' | 'pieces' | 'labels' | 'page';
const TABS: [Tab, string][] = [['themes', 'Themes'], ['board', 'Board'], ['pieces', 'Pieces'], ['labels', 'Labels'], ['page', 'Page']];

/** Paul Morphy gives up a knight, Paris 1858. Every kind of piece is on the board. */
const SCENE = { fen: 'rn2kb1r/p3qppp/2p2n2/1N2p1B1/2B1P3/1Q6/PPP2PPP/R3K2R b KQkq - 0 10', move: { from: 'c3', to: 'b5' }, answer: { from: 'e7', to: 'b4' } };

const HIGHLIGHTS: [string, string][] = [['Yellow', LAST_MOVE], ['Green', '#8fce3c'], ['Teal', '#2fc5b0'], ['Blue', '#3aa0ff'], ['Purple', '#a46bff'], ['Orange', '#ff9a3c']];
const ARROWS: [string, string][] = [['Orange', '#ffaa00'], ['Green', '#8fbf4d'], ['Blue', '#52b0dc'], ['Red', '#eb6150'], ['Purple', '#9a6be8']];

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(6.4rem,1fr))] gap-1';
const keys = <T extends string>(record: Record<T, unknown>): T[] => Object.keys(record) as T[];

function Themes() {
  const s = useSettings();
  return (
    <>
      <p className="-mb-3 text-sm text-muted">Sets the board, pieces, badges, accent and background in one go. You can change each of them afterwards.</p>
      <div className={GRID}>
        {LOOKS.map(({ label, ...look }) => (
          <button key={label} type="button" className="swatch" aria-pressed={s.board === look.board && s.pieces === look.pieces && s.labelStyle === look.labelStyle && s.accent === look.accent && s.backdrop === look.backdrop} onClick={() => s.set(look)}>
            <span className="overflow-hidden rounded-[5px]">
              <Sample theme={boardTheme({ board: look.board, customBoard: s.customBoard })} pieces={look.pieces} label="brilliant" labelStyle={look.labelStyle} size={96} />
              <span className="mt-0.5 block h-1.5 rounded-full" style={{ background: look.accent }} />
            </span>
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

function BoardTab() {
  const s = useSettings();
  const own = s.customBoard;
  const setOwn = (patch: Partial<typeof own>) => s.set({ board: 'custom', customBoard: { ...own, ...patch } });
  return (
    <>
      <fieldset>
        <legend className="label">Board</legend>
        <div className={GRID}>
          {([...keys(BOARD_THEMES), 'custom'] as BoardThemeId[]).map((id) => {
            const theme = boardTheme({ board: id, customBoard: own });
            return <button key={id} type="button" className="swatch" aria-pressed={s.board === id} onClick={() => s.set({ board: id })}><Sample theme={theme} size={76} />{theme.label}</button>;
          })}
        </div>
      </fieldset>
      <fieldset className="rounded-lg bg-raised px-3! pt-1! pb-3!">
        <legend className="sr-only">Your own board</legend>
        <p className="label pt-2">Your own board</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="flex items-center gap-2"><ColorWell label="Light squares" value={own.light} onChange={(light) => setOwn({ light })} />Light</span>
          <span className="flex items-center gap-2"><ColorWell label="Dark squares" value={own.dark} onChange={(dark) => setOwn({ dark })} />Dark</span>
          <label className="flex items-center gap-2">Surface
            <select className="field w-auto!" value={own.surface} onChange={(e) => setOwn({ surface: e.target.value as SurfaceId | 'plain' })}>
              <option value="plain">Plain</option>
              {keys(SURFACES).map((id) => <option key={id} value={id}>{SURFACES[id]}</option>)}
            </select>
          </label>
        </div>
      </fieldset>
      <Pick<Coordinates> legend="Coordinates" value={s.coordinates} onChange={(coordinates) => s.set({ coordinates })} options={[['inside', 'On the board'], ['outside', 'Beside it'], ['off', 'Off']]} />
      <ColorChoice legend="Last move" auto="Board's own" value={s.highlight} colors={HIGHLIGHTS} onChange={(highlight) => s.set({ highlight })} />
      <ColorChoice legend="Arrows you draw" value={s.arrow} colors={ARROWS} onChange={(arrow) => s.set({ arrow })} />
      <Toggle id="legal" label="Show legal moves" checked={s.legalHints} onChange={(legalHints) => s.set({ legalHints })} />
    </>
  );
}

function Pieces() {
  const s = useSettings();
  const theme = useBoardTheme();
  return (
    <>
      <fieldset>
        <legend className="label">Pieces</legend>
        <div className={GRID}>
          {keys(PIECE_SETS).map((id: PieceSetId) => (
            <button key={id} type="button" className="swatch" aria-pressed={s.pieces === id} onClick={() => s.set({ pieces: id })}><Sample theme={theme} pieces={id} size={96} />{PIECE_SETS[id].label}</button>
          ))}
        </div>
      </fieldset>
      <Pick<PieceSize> legend="Size" value={s.pieceSize} onChange={(pieceSize) => s.set({ pieceSize })} options={[['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']]} />
      <Pick<AnimationSpeed> legend="Animation" value={s.animation} onChange={(animation) => s.set({ animation })} options={[['off', 'Off'], ['fast', 'Fast'], ['normal', 'Normal'], ['slow', 'Slow']]} />
      <Pick<Notation> legend="Moves are written with" value={s.notation} onChange={(notation) => s.set({ notation })} options={[['figurine', 'Pictures of pieces'], ['letters', 'Letters']]} />
    </>
  );
}

function Labels({ show, onShow }: { show: LabelId; onShow: (id: LabelId) => void }) {
  const s = useSettings();
  const colors = labelColors(s);
  return (
    <>
      <fieldset>
        <legend className="label">Badges</legend>
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
          {keys(LABEL_STYLES).map((id: LabelStyle) => (
            <button key={id} type="button" className="swatch" aria-pressed={s.labelStyle === id} onClick={() => s.set({ labelStyle: id })}>
              <span className="flex gap-1.5 py-1.5">
                {(['brilliant', 'best', 'blunder'] as const).map((l) => <svg key={l} width="26" height="26" viewBox="0 0 100 100" className="overflow-visible" aria-hidden="true" dangerouslySetInnerHTML={{ __html: labelBadge(l, `var(--label-${l})`, id) }} />)}
              </span>
              {LABEL_STYLES[id]}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">Colours</legend>
        <div className="grid gap-1 sm:grid-cols-3">
          {keys(LABEL_PALETTES).map((id: LabelPaletteId) => (
            <button key={id} type="button" className="swatch content-start" title={LABEL_PALETTES[id].hint} aria-pressed={s.labelPalette === id && !Object.keys(s.labelColors).length} onClick={() => s.set({ labelPalette: id, labelColors: {} })}>
              <span className="flex h-6 w-full overflow-hidden rounded-[5px]" aria-hidden="true">{LABEL_ORDER.map((l) => <span key={l} className="flex-1" style={{ background: LABEL_PALETTES[id].colors[l] }} />)}</span>
              {LABEL_PALETTES[id].label}
            </button>
          ))}
        </div>
        <ul className="mt-2 grid gap-x-5 sm:grid-cols-2">
          {LABEL_ORDER.map((id) => (
            <li key={id} className="flex items-center gap-2">
              <button type="button" className="flex flex-1 items-center gap-2.5 rounded-md px-1.5 py-1 text-left font-medium hover:bg-raised aria-pressed:bg-raised" aria-pressed={show === id} title={`Show ${LABELS[id].name} on the board`} onClick={() => onShow(id)}><LabelIcon id={id} size={24} />{LABELS[id].name}</button>
              <ColorWell label={`Colour of ${LABELS[id].name}`} size={28} value={colors[id]} onChange={(color) => { onShow(id); s.set({ labelColors: { ...s.labelColors, [id]: color } }); }} />
            </li>
          ))}
        </ul>
      </fieldset>
      <Pick<BadgeRule> legend="Badges on the board" value={s.badges} onChange={(badges) => s.set({ badges })} options={[['all', 'Every move'], ['key', 'Special moves and errors'], ['off', 'None']]} />
      <Toggle id="label-squares" label="Squares take the colour of the label" checked={s.labelSquares} onChange={(labelSquares) => s.set({ labelSquares })} />
    </>
  );
}

function Page() {
  const s = useSettings();
  return (
    <>
      <Pick<ThemeMode> legend="Dark or light" value={s.theme} onChange={(theme) => s.set({ theme })} options={[['dark', 'Dark'], ['light', 'Light'], ['system', 'Match device']]} />
      <ColorChoice legend="Buttons and switches" value={s.accent} colors={ACCENTS} onChange={(accent) => s.set({ accent })} />
      <fieldset>
        <legend className="label">Background</legend>
        <div className={GRID}>
          {keys(BACKDROPS).map((id: BackdropId) => (
            <button key={id} type="button" className="swatch" aria-pressed={s.backdrop === id} onClick={() => s.set({ backdrop: id })}>
              <span className="backdrop block h-14 w-full rounded-[5px] ring-1 ring-line" data-backdrop={id} />{BACKDROPS[id]}
            </button>
          ))}
        </div>
      </fieldset>
    </>
  );
}

/** Everything about how the app looks, beside a board that shows it at once. The board and the tabs stay in view while the choices scroll. `lift` covers the space above them, `--sample` is the board's size where it stands above the choices. */
export function LookOptions({ lift = '0.5rem' }: { lift?: string }) {
  const s = useSettings();
  const [tab, setTab] = useState<Tab>('themes');
  const [label, setLabel] = useState<LabelId>('brilliant');
  const [undo, setUndo] = useState<Partial<typeof DEFAULT_SETTINGS> | null>(null);
  const reset = () => {
    const names = ['theme', 'accent', 'backdrop', 'board', 'customBoard', 'pieces', 'pieceSize', 'coordinates', 'highlight', 'arrow', 'legalHints', 'animation', 'labelStyle', 'labelPalette', 'labelColors', 'badges', 'labelSquares', 'notation'] as const;
    setUndo(Object.fromEntries(names.map((n) => [n, s[n]])));
    s.set(Object.fromEntries(names.map((n) => [n, DEFAULT_SETTINGS[n]])));
  };
  const undoOrReset = undo
    ? <button type="button" className="btn btn-quiet w-full text-sm" onClick={() => { s.set(undo); setUndo(null); }}>Undo the reset</button>
    : <button type="button" className="btn btn-quiet w-full text-sm" onClick={reset}>Reset the look</button>;
  return (
    <div className="grid content-start side:grid-cols-[min(17rem,calc(88dvh-9.75rem))_minmax(0,1fr)] side:gap-x-5" style={{ '--lift': lift, '--sample': 'min(11.5rem, 30dvh)' } as CSSProperties}>
      <div className="sticky top-[calc(var(--lift)*-1)] z-10 mt-[calc(var(--lift)*-1)] bg-panel pt-[var(--lift)] tabs:pb-2 side:self-start">
        <div className="mx-auto tabs:max-w-[var(--sample)]">
          <Board still fen={SCENE.fen} orientation="w" lastMove={SCENE.move} label={tab === 'board' ? null : label} arrows={[{ ...SCENE.answer, color: s.arrow }]} movable="none" />
        </div>
        <div className="mt-3 hidden side:block">{undoOrReset}</div>
      </div>
      <div>
        <div className="sticky z-10 bg-panel pb-3 tabs:top-[calc(var(--sample)+0.5rem)] side:top-[calc(var(--lift)*-1)] side:mt-[calc(var(--lift)*-1)] side:pt-[var(--lift)]">
          <div role="tablist" aria-label="Look" className="flex overflow-hidden rounded-lg bg-head">
            {TABS.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className="tab min-h-10! text-[clamp(0.76rem,4vw,0.9rem)]! aria-selected:bg-raised!" onClick={() => setTab(id)}>{name}</button>)}
          </div>
        </div>
        <div role="tabpanel" aria-label={TABS.find(([id]) => id === tab)![1]} className="grid gap-5 [&>fieldset]:p-0">
          {tab === 'themes' ? <Themes /> : tab === 'board' ? <BoardTab /> : tab === 'pieces' ? <Pieces /> : tab === 'labels' ? <Labels show={label} onShow={setLabel} /> : <Page />}
        </div>
        <div className="mt-3 side:hidden">{undoOrReset}</div>
      </div>
    </div>
  );
}
