import type { ReactNode } from 'react';
import { NavArt } from './bits';

/** A button with a picture, a name and a line of text. */
export const ArtTile = ({ art, name, text, onClick, disabled }: { art: string; name: string; text: ReactNode; onClick: () => void; disabled?: boolean }) => (
  <button type="button" className="panel flex items-center gap-3 p-3 text-left hover:bg-raised disabled:opacity-55 sm:p-3.5" disabled={disabled} onClick={onClick}>
    <NavArt svg={art} size={42} /><span><span className="block text-[1.08rem] leading-tight font-bold">{name}</span><span className="num mt-0.5 block text-sm leading-snug text-muted">{text}</span></span>
  </button>
);
