import type { ReactNode } from 'react';

/**
 * More about the coach who was chosen: the picture, the name and the role, and whatever else there is. On a phone the rest
 * runs below the picture, so that long buttons have the room they need.
 */
export function CoachCard({ face, name, role, heading: Heading, live, children }: { face: ReactNode; name: string; role: string; heading: 'h3' | 'h4'; live?: boolean; children: ReactNode }) {
  return (
    <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] grid-rows-[auto_1fr] gap-x-4 rounded-lg bg-raised p-3.5 sm:p-4" aria-live={live ? 'polite' : undefined}>
      <div className="sm:row-span-2">{face}</div>
      <div className="max-sm:self-center">
        <Heading className="font-display text-xl leading-tight font-bold">{name}</Heading>
        <p className="text-muted">{role}</p>
      </div>
      <div className="max-sm:col-span-2 max-sm:mt-2">{children}</div>
    </div>
  );
}
