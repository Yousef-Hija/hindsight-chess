/** Asks what to do with games that nobody's account has, when someone signs in to one that is online. */
import { useEffect } from 'react';
import { plural } from '@/core/plural';
import type { Entrance } from '@/online/accounts';
import { useLibrary } from '@/store/library';
import { usePractice } from '@/store/practice';
import { useFocused } from '@/ui/common/useFocused';
import { useAttempt } from './useAttempt';

export function Along({ entrance, onIn }: { entrance: Entrance; onIn: () => void }) {
  const games = useLibrary((s) => s.games.length);
  const solves = usePractice((s) => s.log.length);
  useEffect(() => void usePractice.getState().load(), []);
  const { busy, problem, attempt } = useAttempt();
  const title = useFocused<HTMLHeadingElement>();
  const enter = (along: boolean) => void attempt(() => entrance.enter(along)).then((ok) => ok && onIn());
  const here = [games && plural(games, 'game'), solves && plural(solves, 'puzzle result')].filter(Boolean).join(' and ') || 'something';
  return (
    <div className="panel grid gap-4 p-5">
      <h2 ref={title} tabIndex={-1} className="text-xl outline-none">Take along what is here?</h2>
      <p>This browser already has {here} from before you signed in. Should that go into the account of {entrance.name}?</p>
      {problem && <p role="alert" className="font-semibold text-danger">{problem}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" className="btn btn-solid" disabled={busy} onClick={() => enter(true)}>Yes, add it</button>
        <button type="button" className="btn min-h-11!" disabled={busy} onClick={() => enter(false)}>No, leave it here</button>
      </div>
      <p className="text-sm text-muted">What you leave here comes back when you sign out.</p>
    </div>
  );
}
