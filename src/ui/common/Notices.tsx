import { useState, type ReactNode } from 'react';
import { download } from '@/share/deliver';
import { useAccounts } from '@/store/accounts';
import { useOnline } from '@/store/online';
import { navigate, useRoute } from '@/store/route';
import { useUi } from '@/store/ui';
import { FULL, SAYS, useStanding } from '@/ui/account/states';
import { Icon } from './Icon';

function Notice({ urgent, text, onClose, children }: { urgent?: boolean; text: string; onClose?: () => void; children?: ReactNode }) {
  return (
    <div role={urgent ? 'alert' : 'status'} className={`panel flex items-center justify-end gap-2 py-2 pr-2 pl-4 shadow-panel ${urgent ? 'max-sm:flex-wrap' : ''}`}>
      <span className={`flex-1 ${urgent ? 'max-sm:basis-full max-sm:pt-1 max-sm:pr-2' : ''}`}>{text}</span>
      {children}
      {onClose && <button type="button" className="btn btn-quiet btn-icon min-h-9!" aria-label="Close this message" onClick={onClose}><Icon name="close" size={18} /></button>}
    </div>
  );
}

const saveBackup = async (): Promise<void> => {
  const { makeBackup } = await import('@/store/backup');
  const { blob, name } = await makeBackup();
  download(blob, name);
};

/** What an online account needs from the reader. Its own page says so anyway, and once is enough. */
function useAccountTrouble(): { text: string; close: () => void } | null {
  const standing = useStanding();
  const full = useOnline((s) => s.full);
  const there = useRoute((r) => r.screen === 'account');
  const [closed, close] = useState<string | null>(null);
  const says = SAYS[standing];
  const text = says?.stuck ? `${says.title}. ${says.text}` : full ? FULL[full] : null;
  return text && !there && text !== closed ? { text, close: () => close(text) } : null;
}

/** Messages that matter on every screen. */
export function Notices() {
  const { update, unsaved, storage, arrival } = useUi();
  const moved = useAccounts((s) => s.moved);
  const gone = storage === 'gone';
  const account = useAccountTrouble();
  if (!update && !unsaved && !moved && !arrival && !account && storage === 'open') return null;
  return (
    <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-30 grid w-max max-w-[min(34rem,calc(100vw-1.5rem))] -translate-x-1/2 gap-2 side:bottom-5">
      {storage === 'waiting' && <Notice urgent text="Hindsight is still open in another tab, in an older version. Close that tab, and this one goes on." />}
      {storage === 'outdated' && (
        <Notice urgent text="A newer version is running in another tab. Reload to use it here too.">
          <button type="button" className="btn btn-solid min-h-9!" onClick={() => location.reload()}>Reload</button>
        </Notice>
      )}
      {gone && (
        <Notice urgent text="This account was deleted in another tab.">
          <button type="button" className="btn btn-solid min-h-9!" onClick={() => location.reload()}>Reload</button>
        </Notice>
      )}
      {moved && !gone && (
        <Notice text="Another tab has switched to a different account." onClose={() => useAccounts.setState({ moved: false })}>
          <button type="button" className="btn btn-solid min-h-9!" onClick={() => location.reload()}>Switch here too</button>
        </Notice>
      )}
      {account && !gone && !moved && (
        <Notice urgent text={account.text} onClose={account.close}>
          <button type="button" className="btn btn-solid min-h-9!" onClick={() => navigate({ screen: 'account' })}>Your account</button>
        </Notice>
      )}
      {arrival && <Notice text={arrival.text} onClose={arrival.busy ? undefined : () => useUi.setState({ arrival: null })} />}
      {unsaved && !gone && (
        <Notice urgent text="This browser has no space left. New games and reviews last only until you close the page." onClose={() => useUi.setState({ unsaved: false })}>
          <button type="button" className="btn btn-solid min-h-9!" onClick={() => void saveBackup()}>Save a backup</button>
        </Notice>
      )}
      {update && (
        <Notice text="A new version is ready." onClose={() => useUi.setState({ update: null })}>
          <button type="button" className="btn btn-solid min-h-9!" onClick={update}>Reload</button>
        </Notice>
      )}
    </div>
  );
}
