/** The accounts of this browser, and the password for the ones that have one. */
import { useRef, useState, type FormEvent } from 'react';
import type { Account } from '@/db/space';
import { signIn, signOut, useAccounts } from '@/store/accounts';
import { ago } from '@/ui/common/dates';
import { Icon } from '@/ui/common/Icon';
import { later } from '@/ui/common/later';
import { SecretField, Whose } from '@/ui/common/SecretField';
import { Face } from './Face';
import { useAttempt } from './useAttempt';

const ForgotForm = later(() => import('./ForgotForm'));

/** Asks for a password and does something with it. The something says what is wrong by throwing. */
export function PasswordForm({ id, name, label = 'Password', action, busyText = 'Checking', danger, onSubmit, onCancel }: { id: string; name: string; label?: string; action: string; busyText?: string; danger?: boolean; onSubmit: (password: string) => Promise<void>; onCancel?: () => void }) {
  const [password, setPassword] = useState('');
  const { busy, problem, attempt } = useAttempt();
  const input = useRef<HTMLInputElement>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await attempt(() => onSubmit(password))) return;
    setPassword('');
    input.current?.focus();
  };
  return (
    <form className="grid gap-2.5" onSubmit={(e) => void submit(e)}>
      <Whose name={name} />
      <SecretField ref={input} id={id} label={label} value={password} onChange={setPassword} autoComplete="current-password" autoFocus required aria-invalid={problem !== null} aria-describedby={problem ? `${id}-problem` : undefined} />
      {problem && <p id={`${id}-problem`} role="alert" className="text-sm font-semibold text-danger">{problem}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={`btn flex-1 ${danger ? 'text-danger' : 'btn-solid'}`} disabled={busy || !password}>{busy ? busyText : action}</button>
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

/** One account per row. A click signs in, or asks for the password first. */
export function AccountList({ accounts, onIn }: { accounts: readonly Account[]; onIn?: () => void }) {
  const [asking, setAsking] = useState<string | null>(null);
  const enter = async (id: string, password?: string) => {
    await signIn(id, password);
    onIn?.();
  };
  return (
    <ul className="grid gap-2">
      {accounts.map((a) => (
        <li key={a.id} className="panel overflow-hidden">
          <button type="button" className="flex w-full items-center gap-3.5 p-3 text-left hover:bg-raised" aria-expanded={a.lock ? asking === a.id : undefined} onClick={() => (a.lock ? setAsking(asking === a.id ? null : a.id) : void enter(a.id))}>
            <Face face={a.face} size={48} />
            <span className="flex-1"><span className="block text-[1.1rem] font-bold">{a.name}</span><span className="block text-sm text-muted">{a.online ? 'Online, last' : 'Last'} here {ago(a.seen)}</span></span>
            <Icon name={a.lock ? 'lock' : 'next'} size={a.lock ? 20 : 16} className="mr-1 text-muted" />
          </button>
          {a.lock && asking === a.id && <div className="border-t border-line p-3"><PasswordForm id={`password-${a.id}`} name={a.name} action="Sign in" onSubmit={(p) => enter(a.id, p)} onCancel={() => setAsking(null)} /></div>}
        </li>
      ))}
    </ul>
  );
}

/** Shown in place of everything else while the password of the open account is missing. */
export function LockScreen() {
  const { me, accounts } = useAccounts();
  const [forgot, setForgot] = useState(false);
  if (!me) return null;
  const others = accounts.filter((a) => a.id !== me.id);
  return (
    <main className="backdrop thin-scroll grid flex-1 content-start overflow-y-auto px-4 py-10 sm:content-center">
      <div className="mx-auto grid w-full max-w-sm gap-6">
        <div className="grid justify-items-center gap-3 text-center">
          <Face face={me.face} size={96} />
          <h1 className="text-3xl">Hello, {me.name}</h1>
          {me.online?.ended === 'there' && !forgot && <p className="text-muted">Your password is needed again. It may have been changed on another device.</p>}
        </div>
        {forgot ? <ForgotForm name={me.name} stay={me.stay} onIn={() => setForgot(false)} /> : <div className="panel p-5"><PasswordForm id="unlock" name={me.name} action="Sign in" onSubmit={(p) => signIn(me.id, p)} /></div>}
        {me.online && <button type="button" className="btn btn-quiet justify-self-center" onClick={() => setForgot(!forgot)}>{forgot ? 'Back' : 'Forgot your password?'}</button>}
        {others.length > 0 && <section aria-label="Other accounts"><h2 className="mb-2 text-lg">Someone else?</h2><AccountList accounts={others} /></section>}
        <button type="button" className="btn btn-quiet justify-self-center" onClick={signOut}>Use Hindsight without an account</button>
      </div>
    </main>
  );
}
