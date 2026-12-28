/** Where the link to Chess.com stands, for pages that live on its games. Shows nothing once everything is there. */
import { useEffect } from 'react';
import { useProfile } from '@/store/profile';
import { NavArt, Progress } from '@/ui/common/bits';
import { ART } from '@/ui/puzzles/art';
import { LinkForm } from './LinkForm';

export function LinkStrip({ className = '', invite = true, title = 'Link your Chess.com account', text = 'Hindsight then knows all your games and ratings, sees what costs you points, and makes a plan from it.' }: { className?: string; invite?: boolean; title?: string; text?: string }) {
  const { loaded, link, busy, error } = useProfile();
  useEffect(() => void useProfile.getState().load(), []);
  if (!loaded) return null;
  if (busy && !busy.quiet)
    return (
      <div className={`panel flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 ${className}`} role="status">
        <span className="font-semibold">{busy.note}</span>
        <span className="min-w-28 flex-1"><Progress value={busy.done} label="Reading your games" /></span>
        <button type="button" className="btn min-h-9!" onClick={() => useProfile.getState().stop()}>Stop here</button>
      </div>
    );
  if (error)
    return (
      <div className={`panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 ${className}`}>
        <p role="alert">{error}</p>
        <button type="button" className="btn min-h-9!" onClick={() => void useProfile.getState().refresh(true)}>Try again</button>
      </div>
    );
  if (link)
    return link.at || busy ? null : (
      <div className={`panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 ${className}`}>
        <p>The games of {link.name} are not all here yet.</p>
        <button type="button" className="btn min-h-9!" onClick={() => void useProfile.getState().refresh(true)}>Go on reading</button>
      </div>
    );
  if (!invite) return null;
  return (
    <section className={`panel grid gap-x-8 gap-y-4 p-4 sm:p-5 lg:grid-cols-2 ${className}`} aria-label={title}>
      <div className="flex items-start gap-4">
        <NavArt svg={ART.link} size={50} />
        <div><h2 className="text-xl">{title}</h2><p className="mt-1 text-muted">{text}</p></div>
      </div>
      <LinkForm />
    </section>
  );
}
