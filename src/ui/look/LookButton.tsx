import { lazy, Suspense, useState } from 'react';
import { Icon } from '@/ui/common/Icon';

const LookDialog = lazy(() => import('./LookDialog'));

/** The gear beside every board. */
export function LookButton({ className = '', size = 22 }: { className?: string; size?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`btn btn-quiet btn-icon ${className}`} aria-label="Change the look" title="Board, pieces and labels" aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon name="gear" size={size} /></button>
      {open && <Suspense fallback={null}><LookDialog onClose={() => setOpen(false)} /></Suspense>}
    </>
  );
}
