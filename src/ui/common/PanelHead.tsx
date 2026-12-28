import type { ReactNode } from 'react';
import { LookButton } from '@/ui/look/LookButton';
import { NavArt } from './bits';

/** The dark bar on top of the panel beside a board. Without room for it beside the board, it also holds the gear. */
export const PanelHead = ({ art, title, left, right }: { art?: string; title: string; left?: ReactNode; right?: ReactNode }) => (
  <header className="grid min-h-12 shrink-0 grid-cols-[minmax(2.5rem,auto)_1fr_auto] items-center bg-head px-1.5 sm:grid-cols-[minmax(min-content,1fr)_minmax(0,auto)_minmax(min-content,1fr)]">
    <div className="flex">{left}</div>
    <h1 className="flex items-center justify-center gap-2 text-[1.1rem]">{art && <NavArt svg={art} size={23} className="short:max-md:hidden" />}<span className="truncate">{title}</span></h1>
    <div className="flex justify-end">{right}<LookButton className="roomy:hidden" /></div>
  </header>
);
