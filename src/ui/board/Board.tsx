import { Chess, type Square } from 'chess.js';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LabelId } from '@/config/labels';
import type { ColorChar, PieceChar } from '@/core/chess/position';
import { moveWords, positionWords, readMove } from '@/core/chess/words';
import { contrast } from '@/core/color';
import { ANIMATION_MS, useSettings } from '@/store/settings';
import { labelBadge } from '@/ui/common/labelArt';
import { useKeys } from '@/ui/common/useKeys';
import { Arrows, squareXY, type Arrow, type Orientation } from './Arrows';
import { BADGE, badgeEdge, pieceView, showsBadge } from './metrics';
import { boardBackground, LAST_MOVE_ALPHA, type BoardTheme } from './themes';
import { trackPieces, type TrackedPiece } from './track';
import { useBoardTheme } from './useLook';

export interface SquareMark {
  square: string;
  color: string;
  /** "fill" tints the square, "ring" outlines it. */
  kind?: 'fill' | 'ring';
}

export interface BoardProps {
  fen: string;
  orientation?: Orientation;
  lastMove?: { from: string; to: string } | null;
  /** Label of the last move: tints its squares and pins a badge to the target. */
  label?: LabelId | null;
  marks?: SquareMark[];
  arrows?: Arrow[];
  /** Which side the user can move here. */
  movable?: ColorChar | 'both' | 'none';
  onMove?: (uci: string) => void;
  /** Called when a legal-looking drop was not legal. */
  onIllegal?: () => void;
  className?: string;
  /** Text for assistive technology. */
  description?: string;
  /** Skip the user's drawing layer (for thumbnails). */
  still?: boolean;
}

const FILES = 'abcdefgh';

/** Colours for drawing with the right button. The bare button takes the colour from Options for arrows and red for squares. */
const DRAWN = { shift: '#8fbf4d', ctrl: '#eb6150', alt: '#52b0dc' };
const drawnColor = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): string | null =>
  e.shiftKey ? DRAWN.shift : e.ctrlKey || e.metaKey ? DRAWN.ctrl : e.altKey ? DRAWN.alt : null;

interface Drag {
  square: string;
  x: number;
  y: number;
  moved: boolean;
  startX: number;
  startY: number;
  wasSelected: boolean;
}

export function Board(props: BoardProps) {
  const { fen, orientation = 'w', lastMove, label, marks = [], arrows = [], movable = 'none', onMove, onIllegal, still } = props;
  const theme = useBoardTheme();
  const setId = useSettings((s) => s.pieces);
  const view = pieceView(useSettings((s) => s.pieceSize));
  const coordinates = useSettings((s) => s.coordinates);
  const legalHints = useSettings((s) => s.legalHints);
  const labelStyle = useSettings((s) => s.labelStyle);
  const badges = useSettings((s) => s.badges);
  const labelSquares = useSettings((s) => s.labelSquares);
  const speed = ANIMATION_MS[useSettings((s) => s.animation)];
  const background = useMemo(() => boardBackground(theme), [theme]);
  const root = useRef<HTMLDivElement>(null);
  const wordsId = useId();

  // ---- pieces with stable ids ----
  const [tracked, setTracked] = useState<{ fen: string; pieces: TrackedPiece[]; gone: TrackedPiece[] }>(() => ({
    fen, pieces: trackPieces([], fen).next, gone: [],
  }));
  if (tracked.fen !== fen) {
    const { next, gone } = trackPieces(tracked.pieces, fen);
    setTracked({ fen, pieces: next, gone });
  }
  useEffect(() => {
    if (!tracked.gone.length) return;
    const t = setTimeout(() => setTracked((s) => (s.gone.length ? { ...s, gone: [] } : s)), speed);
    return () => clearTimeout(t);
  }, [tracked, speed]);

  // ---- legal moves ----
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const dropped = useRef<string | null>(null);
  const legal = useMemo(() => {
    const map = new Map<string, Map<string, { capture: boolean; promo: boolean }>>();
    if (movable === 'none') return map;
    const chess = new Chess(fen);
    if (movable !== 'both' && chess.turn() !== movable) return map;
    for (const m of chess.moves({ verbose: true })) {
      if (!map.has(m.from)) map.set(m.from, new Map());
      map.get(m.from)!.set(m.to, { capture: Boolean(m.captured), promo: Boolean(m.promotion) });
    }
    return map;
  }, [fen, movable]);
  const turn = fen.split(' ')[1] as ColorChar;
  const canPick = useCallback(
    (square: string) => {
      const code = tracked.pieces.find((p) => p.square === square)?.code;
      return movable !== 'none' && code?.[0] === turn && (movable === 'both' || movable === turn);
    },
    [tracked.pieces, movable, turn],
  );
  const checked = useMemo(() => {
    const chess = new Chess(fen, { skipValidation: true });
    return chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null;
  }, [fen]);

  // ---- drawing with the right button ----
  const [drawn, setDrawn] = useState<{ arrows: Arrow[]; squares: SquareMark[] }>({ arrows: [], squares: [] });
  const drawFrom = useRef<string | null>(null);

  const [shownFen, setShownFen] = useState(fen);
  if (shownFen !== fen) {
    setShownFen(fen);
    setSelected(null);
    setPromotion(null);
    setDrawn({ arrows: [], squares: [] });
  }

  const squareAt = (e: { clientX: number; clientY: number }): string | null => {
    const box = root.current!.getBoundingClientRect();
    const x = Math.floor(((e.clientX - box.left) / box.width) * 8);
    const y = Math.floor(((e.clientY - box.top) / box.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return orientation === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
  };

  const attempt = (from: string, to: string, viaDrag: boolean): boolean => {
    const target = legal.get(from)?.get(to);
    if (!target) return false;
    setSelected(null);
    if (target.promo) {
      setPromotion({ from, to });
      return true;
    }
    dropped.current = viaDrag ? to : null;
    onMove?.(from + to);
    return true;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (still) return;
    const sq = squareAt(e);
    if (!sq) return;
    if (e.button === 2) {
      drawFrom.current = sq;
      return;
    }
    if (e.button !== 0 || promotion) return;
    if (drawn.arrows.length || drawn.squares.length) setDrawn({ arrows: [], squares: [] });
    if (selected && selected !== sq && attempt(selected, sq, false)) return;
    if (canPick(sq)) {
      root.current!.setPointerCapture(e.pointerId);
      setDrag({ square: sq, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false, wasSelected: selected === sq });
      setSelected(sq);
    } else setSelected(null);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const moved = drag.moved || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 5;
    setDrag({ ...drag, x: e.clientX, y: e.clientY, moved });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (e.button === 2 && drawFrom.current) {
      const from = drawFrom.current;
      drawFrom.current = null;
      const to = squareAt(e);
      if (!to) return;
      // Drawing the same thing again takes it away, in another colour repaints it.
      if (from === to) {
        const color = drawnColor(e) ?? DRAWN.ctrl;
        setDrawn((d) => {
          const there = d.squares.find((m) => m.square === to);
          const rest = d.squares.filter((m) => m !== there);
          return { ...d, squares: there?.color === color ? rest : [...rest, { square: to, color }] };
        });
      } else {
        const color = drawnColor(e) ?? useSettings.getState().arrow;
        setDrawn((d) => {
          const there = d.arrows.find((a) => a.from === from && a.to === to);
          const rest = d.arrows.filter((a) => a !== there);
          return { ...d, arrows: there?.color === color ? rest : [...rest, { from, to, color }] };
        });
      }
      return;
    }
    if (!drag) return;
    const to = squareAt(e);
    setDrag(null);
    if (drag.moved) {
      if (to && to !== drag.square) {
        if (!attempt(drag.square, to, true)) onIllegal?.();
        setSelected(null);
      }
    } else if (drag.wasSelected) setSelected(null);
  };

  // A dropped piece is already where it belongs, so it must not slide in from its old square.
  useLayoutEffect(() => {
    dropped.current = null;
  });

  const place = (sq: string): React.CSSProperties => {
    const [x, y] = squareXY(sq, orientation);
    return { transform: `translate(${x * 100}%, ${y * 100}%)` };
  };
  const box = drag?.moved ? root.current?.getBoundingClientRect() : undefined;
  const targets = selected && legalHints ? legal.get(selected) : undefined;
  const hover = drag?.moved ? squareAt({ clientX: drag.x, clientY: drag.y }) : null;
  const tint = label && labelSquares ? `var(--label-${label})` : theme.last;
  const badgeXY = label && lastMove && showsBadge(badges, label) ? squareXY(lastMove.to, orientation) : null;

  // Everything drawn on the board is one picture to a screen reader. Controls and texts sit beside it.
  return (
    <div className={`relative ${coordinates === 'outside' ? 'pb-5 pl-5' : ''}`}>
    <div className="relative">
    <div
      ref={root}
      className={`board ${props.className ?? ''}`}
      style={{ ...background, '--anim': `${speed}ms`, '--dot': contrast(theme.dark, '#000000') < 3 ? 'rgb(255 255 255 / .32)' : 'rgb(0 0 0 / .22)' } as React.CSSProperties}
      role="img"
      aria-label={props.description ?? `Chess board, ${turn === 'w' ? 'White' : 'Black'} to move`}
      aria-describedby={still ? undefined : wordsId}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
      onContextMenu={(e) => !still && e.preventDefault()}
    >
      {lastMove &&
        [lastMove.from, lastMove.to].map((sq, i) => (
          <div key={`last${i}`} className="square" style={{ ...place(sq), background: tint, opacity: LAST_MOVE_ALPHA }} />
        ))}
      {marks.map((m, i) => (
        <div key={`mark${i}`} className="square" style={{ ...place(m.square), ...(m.kind === 'ring' ? { boxShadow: `inset 0 0 0 .32cqw ${m.color}` } : { background: m.color, opacity: 0.5 }) }} />
      ))}
      {drawn.squares.map((m) => <div key={`drawn${m.square}`} className="square" style={{ ...place(m.square), background: m.color, opacity: 0.8 }} />)}
      {selected && <div className="square" style={{ ...place(selected), background: theme.last, opacity: LAST_MOVE_ALPHA }} />}
      {checked && <div className="square board-check" style={place(checked)} />}
      {hover && targets?.has(hover) && <div className="square" style={{ ...place(hover), boxShadow: 'inset 0 0 0 .5cqw rgba(255,255,255,.75)' }} />}
      {coordinates !== 'off' && <Coordinates orientation={orientation} theme={theme} outside={coordinates === 'outside'} />}
      {targets &&
        [...targets].map(([sq, t]) => <div key={`t${sq}`} className={`square board-target ${t.capture ? 'is-capture' : ''}`} style={place(sq)} />)}
      {tracked.gone.map((p) => (
        <Piece key={`gone${p.id}`} piece={p} setId={setId} view={view} style={{ ...place(p.square), zIndex: 1 }} className="is-gone" />
      ))}
      {tracked.pieces.map((p) => {
        const dragging = drag?.moved && drag.square === p.square && box;
        const style: React.CSSProperties = dragging
          ? { transform: `translate(${((drag.x - box.left) / box.width) * 800 - 50}%, ${((drag.y - box.top) / box.height) * 800 - 50}%) scale(1.12)`, transition: 'none', zIndex: 6 }
          : { ...place(p.square), ...(dropped.current === p.square ? { transition: 'none' } : {}) };
        return <Piece key={p.id} piece={p} setId={setId} view={view} style={style} className={canPick(p.square) ? 'is-movable' : ''} />;
      })}
      <Arrows arrows={[...arrows, ...drawn.arrows]} orientation={orientation} />
      {badgeXY && label && (
        <svg
          key={`${fen}${label}`}
          className="board-badge"
          data-label={props.label}
          viewBox="0 0 100 100"
          aria-hidden="true"
          style={{ width: `${BADGE.size * 100}%`, left: `${badgeEdge(badgeXY[0], BADGE.x, BADGE.size) * 100}%`, top: `${badgeEdge(badgeXY[1], BADGE.y, BADGE.size) * 100}%` }}
          dangerouslySetInnerHTML={{ __html: labelBadge(label, `var(--label-${label})`, labelStyle) }}
        />
      )}
    </div>
    {promotion && (
      <PromotionPicker
        to={promotion.to}
        color={turn}
        setId={setId}
        view={view}
        orientation={orientation}
        onPick={(p) => {
          const { from, to } = promotion;
          setPromotion(null);
          if (p) onMove?.(from + to + p);
        }}
      />
    )}
    </div>
    {!still && (
      <>
        <p id={wordsId} className="sr-only">{positionWords(fen)}</p>
        <p aria-live="polite" className="sr-only">{lastMove ? moveWords(fen, lastMove) : ''}</p>
        {movable !== 'none' && (
          <MoveField
            fen={fen}
            play={(from, to, piece) => {
              if (!legal.get(from)?.has(to)) return false;
              if (piece) onMove?.(from + to + piece);
              else attempt(from, to, false);
              return true;
            }}
            onIllegal={onIllegal}
          />
        )}
      </>
    )}
    </div>
  );
}

/** Moves by keyboard. Out of sight until it has the focus, by Tab or with M. */
function MoveField({ fen, play, onIllegal }: { fen: string; play: (from: string, to: string, promotion?: string) => boolean; onIllegal?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  useKeys({ m: () => input.current?.focus() });
  const submit = () => {
    if (!text.trim()) return;
    const m = readMove(fen, text);
    const wrong = !m.ok ? m.problem : play(m.from, m.to, m.promotion) ? null : 'It is not your turn';
    setProblem(wrong);
    if (wrong) onIllegal?.();
    else setText('');
  };
  return (
    <form className="move-field" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <input ref={input} className="field" value={text} placeholder="Type a move, such as Nf3" aria-label="Type a move, such as Nf3" aria-invalid={problem !== null} aria-describedby={problem ? id : undefined}
        autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="go" onChange={(e) => { setText(e.target.value); setProblem(null); }}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }} onBlur={() => { setText(''); setProblem(null); }} />
      {problem && <p id={id} role="alert" className="mt-1.5 text-sm">{problem}</p>}
    </form>
  );
}

function Piece({ piece, setId, view, style, className }: { piece: TrackedPiece; setId: string; view: string; style: React.CSSProperties; className: string }) {
  return (
    <svg className={`piece ${className}`} viewBox={view} style={style} aria-hidden="true">
      <use href={`#${setId}-${piece.code}`} width="100" height="100" />
    </svg>
  );
}

/** Letters and numbers, in the corners of the squares or beside the board. */
function Coordinates({ orientation, theme, outside }: { orientation: Orientation; theme: BoardTheme; outside: boolean }) {
  const files = orientation === 'w' ? FILES : [...FILES].reverse().join('');
  const ink = (onDark: boolean) => (outside ? undefined : theme.hatch ? '#4b4740' : onDark ? theme.light : theme.dark);
  return (
    <div className={`board-coords ${outside ? 'is-outside' : ''}`} aria-hidden="true">
      {[...files].map((f, i) => (
        <span key={f} data-axis="file" style={{ left: `${(i + (outside ? 0.5 : 1)) * 12.5}%`, color: ink(i % 2 === 0) }}>{f}</span>
      ))}
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <span key={i} data-axis="rank" style={{ top: `${(i + (outside ? 0.5 : 0)) * 12.5}%`, color: ink(i % 2 === 1) }}>{orientation === 'w' ? 8 - i : i + 1}</span>
      ))}
    </div>
  );
}

function PromotionPicker(props: { to: string; color: ColorChar; setId: string; view: string; orientation: Orientation; onPick: (p: PieceChar | null) => void }) {
  const [x, y] = squareXY(props.to as Square, props.orientation);
  const down = y === 0;
  const names: Record<string, string> = { q: 'Queen', n: 'Knight', r: 'Rook', b: 'Bishop' };
  return (
    <div className="board-promo" onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) props.onPick(null); }}>
      {(['q', 'n', 'r', 'b'] as const).map((p, i) => (
        <button key={p} type="button" aria-label={`Promote to ${names[p]}`} autoFocus={i === 0} style={{ left: `${x * 12.5}%`, top: `${(down ? y + i : y - i) * 12.5}%` }}
          onClick={() => props.onPick(p)}>
          <svg viewBox={props.view}><use href={`#${props.setId}-${props.color}${p}`} width="100" height="100" /></svg>
        </button>
      ))}
    </div>
  );
}
