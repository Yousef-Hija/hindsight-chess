import { useMemo, useState } from 'react';
import { likelyNames } from '@/core/stats/insights';
import { claimName, sideUnknown } from '@/store/derived';
import { useLibrary } from '@/store/library';
import { useSettings } from '@/store/settings';

/** Asks which player the reader is when games don't say. Training and insights are about their side only. */
export function WhoAreYou({ className = '' }: { className?: string }) {
  const games = useLibrary((s) => s.games);
  const { strangersUntil, set } = useSettings();
  const unknown = useMemo(() => games.filter((g) => sideUnknown(g, strangersUntil)), [games, strangersUntil]);
  const names = useMemo(() => likelyNames(unknown), [unknown]);
  const [busy, setBusy] = useState(false);
  if (!names.length) return null;
  const pick = async (name: string) => {
    setBusy(true);
    await claimName(name);
    setBusy(false);
  };
  const one = unknown.length === 1;
  return (
    <div className={`panel p-4 ${className}`}>
      <h2 className="text-lg">Which player are you?</h2>
      <p className="mt-1 text-muted">{one ? 'One game does' : `${unknown.length} games do`} not say which side was yours, so {one ? 'it is' : 'they are'} left out here.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {names.map((n) => <button key={n.name} type="button" className="chip text-ink!" disabled={busy} onClick={() => void pick(n.name)}>{n.name} <span className="num text-muted">{n.games}</span></button>)}
        <button type="button" className="chip" disabled={busy} onClick={() => set({ strangersUntil: Date.now() })}>None of these</button>
      </div>
    </div>
  );
}
