import { useEffect, useRef, type ComponentProps, type CSSProperties, type ReactNode } from 'react';
import { LABELS, type LabelId } from '@/config/labels';
import type { ColorChar, PieceChar } from '@/core/chess/position';
import { useSettings } from '@/store/settings';
import { Icon } from './Icon';
import { labelBadge } from './labelArt';
import { logo, LOGO_AT } from './logoArt';
import { SILHOUETTES } from '@/ui/board/pieces/silhouettes';

export function LabelIcon({ id, size = 20, className = '' }: { id: LabelId; size?: number; className?: string }) {
  const style = useSettings((s) => s.labelStyle);
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={`shrink-0 overflow-visible ${className}`} role="img" aria-label={LABELS[id].name}
      dangerouslySetInnerHTML={{ __html: labelBadge(id, `var(--label-${id})`, style) }} />
  );
}

/** Words in the colour of a label, in a shade that can be read on the panels. */
export const labelInk = (id: LabelId): { color: string } => ({ color: `var(--label-${id}-text)` });

/** One of the coloured pictures of the menu. */
export const NavArt = ({ svg, size = 26, className = '' }: { svg: string; size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
);

/** A flat piece in one ink. Inherits the text colour unless a side is given. `turn` in degrees makes a fairy piece of it. */
export function Glyph({ type, side, size = 17, turn, className = '' }: { type: PieceChar; side?: ColorChar; size?: number; turn?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="10 4 80 88" className={`inline-block shrink-0 ${className}`} aria-hidden="true">
      <path d={SILHOUETTES[type]} transform={turn ? `rotate(${turn} 50 48)` : undefined} fill={side ? `var(--glyph-${side})` : 'currentColor'} stroke={side ? `var(--glyph-${side}-line)` : 'none'} strokeWidth="5" strokeLinejoin="round" />
    </svg>
  );
}

export const Logo = ({ size = 34, className = '' }: { size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox={`${LOGO_AT.join(' ')} 100 100`} className={`shrink-0 ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: logo('light-dark(#312e2b, #fff)', 'var(--accent)') }} />
);

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Always the same height, whatever is inside. */
  steady?: boolean;
  /** Text only: the body takes the focus so the arrow keys can scroll it. */
  reading?: boolean;
}

/** A modal built on <dialog>, so focus trapping and Escape come from the browser. */
export function Dialog({ title, onClose, children, wide, steady, reading }: DialogProps) {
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
      className={`panel shadow-panel m-auto w-[calc(100%-2rem)] ${wide ? 'max-w-4xl' : 'max-w-lg'} overflow-hidden p-0 text-ink backdrop:bg-[var(--scrim)]`}
    >
      <div className={`flex flex-col ${steady ? 'h-[min(46rem,88dvh)]' : 'max-h-[85dvh]'}`}>
        <header className="flex shrink-0 items-center justify-between gap-4 bg-head py-2 pr-2.5 pl-5">
          <h2 className="text-lg">{title}</h2>
          <button type="button" className="btn btn-quiet btn-icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>
        <div className="thin-scroll flex-1 overflow-y-auto p-5" tabIndex={reading ? 0 : undefined}>{children}</div>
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
        className="relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-[var(--switch-off)] transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform checked:bg-accent checked:after:translate-x-5" />
    </label>
  );
}

/** A slider that looks alike in every browser. */
export const Slider = ({ value, min, max, className = '', ...rest }: Omit<ComponentProps<'input'>, 'type' | 'value' | 'min' | 'max'> & { value: number; min: number; max: number }) => (
  <input type="range" value={value} min={min} max={max} className={`slider ${className}`} style={{ '--at': (value - min) / (max - min) } as CSSProperties} {...rest} />
);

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

/** Stands where a page will be. It says so only once the wait is long enough to be noticed. */
export function Loading({ what }: { what?: string }) {
  return <p className="late p-8 text-muted">Loading{what && ` ${what}`}</p>;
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
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="h-2.5 overflow-hidden rounded-full bg-[var(--button)]">
      <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${Math.min(100, value * 100)}%` }} />
    </div>
  );
}
