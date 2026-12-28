/** Pieces that the pages of the statistics share. */
import { useState, type ReactNode } from 'react';
import { ImportError } from '@/core/import/online';
import type { Brief } from '@/core/stats/brief';
import { useLibrary } from '@/store/library';
import { useProfile } from '@/store/profile';
import { visit } from '@/store/route';
import { shortDay } from '@/ui/common/dates';

export function Tile({ label, value, children, className = '' }: { label: string; value: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={`panel px-4 py-3 ${className}`}>
      <dt className="text-sm font-semibold text-muted">{label}</dt>
      <dd className="num mt-0.5 text-[1.9rem] leading-tight font-bold">{value}</dd>
      {children && <dd className="num text-sm text-muted">{children}</dd>}
    </div>
  );
}

export const Tiles = ({ children }: { children: ReactNode }) => <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</dl>;
export const Cards = ({ children }: { children: ReactNode }) => <div className="mt-3 grid gap-3 lg:grid-cols-2">{children}</div>;

/** A card without a chart in it. */
export const Plain = ({ title, className = '', children }: { title: string; className?: string; children: ReactNode }) => (
  <section className={`panel p-4 sm:p-5 ${className}`} aria-label={title}><h2 className="text-lg">{title}</h2>{children}</section>
);

/** Opens a game in the review. One that is only known from the statistics is fetched first. */
export function useOpenGame(): { open: (b: Brief) => void; busy: string | null; problem: string | null } {
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const open = async (b: Brief) => {
    setProblem(null);
    if (!useLibrary.getState().get(b.id)) {
      setBusy(b.id);
      try {
        await useProfile.getState().fetchGame(b.id);
      } catch (e) {
        setProblem(e instanceof ImportError ? e.message : 'The game could not be opened.');
        return setBusy(null);
      }
    }
    visit({ screen: 'review', id: b.id });
  };
  return { open: (b) => void open(b), busy, problem };
}

const SIGN: Record<Brief['outcome'], string> = { win: 'Won', draw: 'Drew', loss: 'Lost' };

/** Games to look at, each with a short note. */
export function GameList({ games, note }: { games: readonly Brief[]; note: (b: Brief) => ReactNode }) {
  const { open, busy, problem } = useOpenGame();
  return (
    <>
      <ul className="mt-2">
        {games.map((b) => (
          <li key={b.id} className="border-t border-line first:border-0">
            <button type="button" disabled={busy !== null} onClick={() => open(b)} className="flex w-full items-center gap-3 rounded-md px-1.5 py-2 text-left hover:bg-raised">
              <i className="size-3 shrink-0 rounded-[2px] ring-1 ring-[var(--input-edge)]" style={{ background: b.side === 'w' ? '#fff' : '#45423e' }} />
              <span className="flex-1 truncate"><span className="font-semibold">{b.opponent}</span> <span className="num text-muted">{b.theirs}</span><span className="num block truncate text-sm text-muted">{busy === b.id ? 'Fetching the game' : [SIGN[b.outcome], shortDay(b.at), b.opening.split(':')[0]].filter(Boolean).join(', ')}</span></span>
              <span className="num shrink-0 text-right font-semibold">{note(b)}</span>
            </button>
          </li>
        ))}
      </ul>
      {problem && <p role="alert" className="mt-1 text-sm text-danger">{problem}</p>}
    </>
  );
}
