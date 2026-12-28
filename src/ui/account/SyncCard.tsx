/** How an online account is doing: whether everything has been sent and fetched, and what to do when that doesn't work. */
import { useEffect, useState } from 'react';
import { plural } from '@/core/plural';
import { toNewest } from '@/offline/register';
import { keepHere, typeAgain } from '@/online/accounts';
import { fileSize } from '@/share/deliver';
import { deleteAccount, mine } from '@/store/accounts';
import { theDriver, unsent, useOnline } from '@/store/online';
import { Progress } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { PasswordForm } from './SignIn';
import { FULL, SAYS, useStanding } from './states';

const CLOCK = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' });

export function SyncCard() {
  const standing = useStanding();
  const { progress, at, bytes, most, full } = useOnline();
  const [left, setLeft] = useState(0);
  useEffect(() => {
    let live = true;
    void unsent().then((n) => live && setLeft(n));
    return () => { live = false; };
  }, [standing]);
  const says = SAYS[standing] ?? SAYS.busy!;
  const busy = standing === 'busy';
  const facts = [at > 0 && `Last synced at ${CLOCK.format(at)}`, left > 0 && `${plural(left, 'change')} not sent yet`, most > 0 && `${fileSize(bytes)} of ${fileSize(most)} used`].filter(Boolean);
  const title = busy && progress ? (progress.way === 'in' ? 'Fetching what you have' : 'Sending what you have') : busy && !at ? 'Opening your account' : says.title;
  return (
    <section className="panel p-5" aria-label="On your devices">
      <div className="flex flex-wrap items-start gap-4">
        <span className={`grid size-12 shrink-0 place-items-center rounded-lg bg-raised ${says.stuck ? 'text-danger' : 'text-muted'}`}><Icon name={says.stuck ? 'lock' : 'cloud'} size={28} /></span>
        <div className="min-w-48 flex-1" role="status">
          <h2 className="text-xl">{title}</h2>
          <p className="mt-0.5 text-muted">{says.text}</p>
        </div>
        {!says.stuck && <button type="button" className="btn" disabled={busy} onClick={() => void theDriver()?.then((d) => d.now())}><Icon name="refresh" size={18} />Sync now</button>}
      </div>
      {progress && <div className="mt-4"><Progress value={progress.done / progress.of} label={title} /></div>}
      {full && <p role="alert" className="mt-4 font-semibold text-danger">{FULL[full]}</p>}
      {(standing === 'ended' || standing === 'password') && <div className="mt-4 max-w-sm"><PasswordForm id="again" name={mine().name} action="Go on" onSubmit={typeAgain} /></div>}
      {standing === 'gone' && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={() => void keepHere()}>Keep it in this browser</button>
          <button type="button" className="btn text-danger" onClick={() => void deleteAccount(mine().id)}><Icon name="trash" size={18} />Delete it here, too</button>
        </div>
      )}
      {standing === 'newer' && <button type="button" className="btn btn-solid mt-4" onClick={() => void toNewest()}>Get the new version</button>}
      {!says.stuck && !busy && facts.length > 0 && <p className="num mt-3 border-t border-line pt-3 text-sm text-muted">{facts.join(', ')}</p>}
    </section>
  );
}
