/** Makes an account: where it is kept, a name, a picture, a password, and a file from another device. */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { plural } from '@/core/plural';
import { createOnline, MIN_PASSWORD as MIN_ONLINE } from '@/online/accounts';
import { canLock, createAccount, MAX_NAME, MIN_PASSWORD, useAccounts } from '@/store/accounts';
import type { Backup } from '@/store/backup';
import { useLibrary } from '@/store/library';
import { isOffered } from '@/store/online';
import { usePractice } from '@/store/practice';
import { Icon } from '@/ui/common/Icon';
import { Toggle } from '@/ui/common/bits';
import { SecretField } from '@/ui/common/SecretField';
import { showCode, useFresh } from './Code';
import { anyFace } from './Face';
import { FacePicker } from './FacePicker';
import { Kept } from './Kept';
import { useAttempt } from './useAttempt';

const STAY = 'Otherwise the password is asked for each time you open the browser.';

export function AccountForm({ onDone }: { onDone: () => void }) {
  const guest = useAccounts((s) => !s.me);
  const offered = isOffered();
  const [online, setOnline] = useState(offered);
  const [name, setName] = useState('');
  const [face, setFace] = useState(anyFace);
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState('');
  const [stay, setStay] = useState(true);
  const [brought, setBrought] = useState<{ file: File; backup: Backup } | null>(null);
  const { busy, problem, attempt } = useAttempt();
  const file = useRef<HTMLInputElement>(null);
  const games = useLibrary((s) => s.games.length);
  const solves = usePractice((s) => s.log.length);
  useEffect(() => void usePractice.getState().load(), []);
  const here = [games && plural(games, 'game'), solves && plural(solves, 'puzzle result')].filter(Boolean).join(' and ');

  const makeOnline = async () => {
    useFresh.setState({ making: true });
    try {
      const { code, open } = await createOnline({ name, password, face, stay, file: brought?.file });
      showCode(code, name.trim(), () => { open(); onDone(); });
    } finally {
      useFresh.setState({ making: false });
    }
  };
  const makeHere = async () => {
    if (locked && password.length < MIN_PASSWORD) throw new Error(`A password needs at least ${MIN_PASSWORD} characters`);
    if (await createAccount({ name, face, password: locked ? password : undefined, stay, file: brought?.file })) onDone();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void attempt(online ? makeOnline : makeHere);
  };
  const open = (chosen: File) => attempt(async () => {
    const { readBackup } = await import('@/store/backup');
    const backup = await readBackup(chosen);
    setBrought({ file: chosen, backup });
    if (backup.owner) {
      if (!name.trim()) setName(backup.owner.name);
      setFace(backup.owner.face);
    }
  });

  return (
    <>
      <form className="panel grid gap-5 p-5" onSubmit={submit}>
        {offered && (
          <fieldset>
            <legend className="label">Where to use it</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Place chosen={online} name="On all your devices" text="Sign in anywhere and go on where you were" onClick={() => setOnline(true)} />
              <Place chosen={!online} name="Only in this browser" text="Nothing leaves this device" onClick={() => setOnline(false)} />
            </div>
          </fieldset>
        )}
        <div>
          <label className="label" htmlFor="account-name">Name</label>
          <input id="account-name" className="field" value={name} maxLength={MAX_NAME} autoComplete={online ? 'username' : 'nickname'} spellCheck={false} required onChange={(e) => setName(e.target.value)} />
        </div>
        <fieldset>
          <legend className="label">Picture</legend>
          <FacePicker face={face} onChange={setFace} />
        </fieldset>
        {online ? (
          <div className="grid gap-1.5 border-t border-line pt-4">
            <SecretField id="account-password" label="Password" value={password} onChange={setPassword} autoComplete="new-password" required hint={`At least ${MIN_ONLINE} characters. You sign in with your name and this password.`} />
            <Toggle id="account-stay" label="Stay signed in" hint={STAY} checked={stay} onChange={setStay} />
          </div>
        ) : canLock() && (
          <div className="border-t border-line pt-1.5">
            <Toggle id="with-password" label="Password" hint="Keeps others who use this browser out. It doesn't encrypt what is stored." checked={locked} onChange={setLocked} />
            {locked && (
              <div className="grid gap-1.5 pb-1">
                <SecretField id="account-password" label="Your password" value={password} onChange={setPassword} autoComplete="new-password" minLength={MIN_PASSWORD} required hint="Nobody can look it up for you, so choose one that you won't forget." />
                <Toggle id="account-stay" label="Stay signed in" hint={STAY} checked={stay} onChange={setStay} />
              </div>
            )}
          </div>
        )}
        <div className="border-t border-line pt-4">
          {brought ? (
            <p className="flex items-center gap-3"><Icon name="check" className="text-[var(--win)]" /><span className="flex-1">{brought.backup.owner ? `${brought.backup.owner.name}'s file` : 'The file'} brings {plural(brought.backup.games.length, 'game')} and {plural(brought.backup.solves.length, 'puzzle result')}.</span><button type="button" className="btn btn-quiet min-h-9!" onClick={() => setBrought(null)}>Leave it out</button></p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="min-w-52 flex-1 text-muted">{online ? 'Did you save an account or a backup as a file? What is in it can go into the new account.' : 'Do you have an account on another device? Save it as a file there, and open the file here.'}</p>
              <button type="button" className="btn" disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={18} />Open the file</button>
            </div>
          )}
          <input ref={file} type="file" accept=".json,.gz,application/json,application/gzip" aria-label="Account file" tabIndex={-1} className="hidden"
            onChange={(e) => {
              const [chosen] = e.target.files ?? [];
              e.target.value = '';
              if (chosen) void open(chosen);
            }} />
        </div>
        {guest && here && <p className="text-muted">What you have done here so far goes into the account: {here}.</p>}
        {problem && <p role="alert" className="font-semibold text-danger">{problem}</p>}
        <button type="submit" className="btn btn-solid btn-lg" disabled={busy || !name.trim() || (online && !password)}>{busy ? 'One moment' : 'Create account'}</button>
      </form>
      <Kept online={online} />
    </>
  );
}

const Place = ({ chosen, name, text, onClick }: { chosen: boolean; name: string; text: string; onClick: () => void }) => (
  <button type="button" className="choice px-3.5 py-2.5 text-left" aria-pressed={chosen} onClick={onClick}><span className="block font-semibold">{name}</span><span className="block text-sm text-muted">{text}</span></button>
);
