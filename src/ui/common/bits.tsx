import { useEffect, useRef, type ReactNode } from 'react';
import { LABELS, type LabelId } from '@/config/labels';
import type { ColorChar, PieceChar } from '@/core/chess/position';
import { useSettings } from '@/store/settings';
import { Icon } from './Icon';
import { labelBadge } from './labelArt';
import { LOGO_EYE, LOGO_PAWN } from './logoArt';
import { SILHOUETTES } from '@/ui/board/pieceArt';

export function LabelIcon({ id, size = 20, className = '' }: { id: LabelId; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={`shrink-0 ${className}`} role="img" aria-label={LABELS[id].name}
      dangerouslySetInnerHTML={{ __html: labelBadge(id) }} />
  );
}

export function Figure({ type, color, size = 18, className = '' }: { type: PieceChar; color: ColorChar; size?: number; className?: string }) {
  const set = useSettings((s) => s.pieces);
  return (
    <svg width={size} height={size} viewBox="8 2 84 92" className={`inline-block shrink-0 ${className}`} aria-hidden="true">
      <use href={`#${set}-${color}${type}`} width="100" height="100" />
    </svg>
  );
}

/** A flat piece in one ink. Inherits the text colour unless a side is given. */
export function Glyph({ type, side, size = 17, className = '' }: { type: PieceChar; side?: ColorChar; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="10 4 80 88" className={`inline-block shrink-0 ${className}`} aria-hidden="true">
      <path d={SILHOUETTES[type]} fill={side ? `var(--glyph-${side})` : 'currentColor'} stroke={side ? 'var(--glyph-line)' : 'none'} strokeWidth="5" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path d={LOGO_EYE} fill="currentColor" />
      <path d={LOGO_PAWN} fill="var(--logo-ground, var(--panel))" />
    </svg>
  );
}

/** A modal built on <dialog>, so focus trapping and Escape come from the browser. */
export function Dialog({ title, onClose, children, wide, reading }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; /** Text only: the body takes the focus so the arrow keys can scroll it. */ reading?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className={`panel shadow-panel m-auto w-[calc(100%-2rem)] ${wide ? 'max-w-3xl' : 'max-w-lg'} p-0 text-ink backdrop:bg-[var(--scrim)]`}
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
          <h2 className="text-lg">{title}</h2>
          <button type="button" className="btn btn-quiet btn-icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>
        <div className="thin-scroll overflow-y-auto p-5" tabIndex={reading ? 0 : undefined}>{children}</div>
      </div>
    </dialog>
  );
}

export function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label htmlFor={id} className="flex items-center justify-between gap-4 py-2.5">
      <span>
        <span className="font-semibold">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)}
        className="relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border border-faint bg-raised transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-4.5 after:rounded-full after:bg-muted after:transition-transform checked:border-ink checked:bg-ink checked:after:translate-x-5 checked:after:bg-panel" />
    </label>
  );
}

/** A row of choices where one is always on. */
export function Pick<T extends string>({ legend, value, options, onChange }: { legend: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset className="py-2">
      <legend className="label">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, label]) => <button key={v} type="button" className="chip" aria-pressed={v === value} onClick={() => onChange(v)}>{label}</button>)}
      </div>
    </fieldset>
  );
}

/** `main` when nothing else on the page is a heading. */
export function Empty({ title, children, action, main }: { title: string; children: ReactNode; action?: ReactNode; main?: boolean }) {
  const Heading = main ? 'h1' : 'h2';
  return (
    <div className="mx-auto max-w-md px-6 py-14 text-center">
      <Heading className="text-xl">{title}</Heading>
      <p className="mt-2 text-muted">{children}</p>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="h-2 overflow-hidden rounded-full bg-raised">
      <div className="h-full rounded-full bg-ink transition-[width] duration-200" style={{ width: `${Math.min(100, value * 100)}%` }} />
    </div>
  );
}
