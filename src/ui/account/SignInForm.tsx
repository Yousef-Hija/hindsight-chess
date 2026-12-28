/** Name and password of an account that is online. */
import { useState, type FormEvent } from 'react';
import { MAX_NAME, signInOnline, type Entrance } from '@/online/accounts';
import { navigate } from '@/store/route';
import { Toggle } from '@/ui/common/bits';
import { SecretField } from '@/ui/common/SecretField';
import { Along } from './Along';
import { useAttempt } from './useAttempt';

const home = () => navigate({ screen: 'account' });

export function SignInForm() {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [stay, setStay] = useState(true);
  const [entrance, setEntrance] = useState<Entrance | null>(null);
  const { busy, problem, attempt } = useAttempt();
  if (entrance) return <Along entrance={entrance} onIn={home} />;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      const found = await signInOnline(name, password, stay);
      if (found.question) return setEntrance(found);
      await found.enter(true);
      home();
    });
  };
  return (
    <form className="panel grid gap-4 p-5" onSubmit={submit}>
      <div><label className="label" htmlFor="signin-name">Name</label><input id="signin-name" className="field" value={name} maxLength={MAX_NAME} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required onChange={(e) => setName(e.target.value)} /></div>
      <SecretField id="signin-password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" required />
      <Toggle id="signin-stay" label="Stay signed in" hint="Turn this off on a device that isn't yours." checked={stay} onChange={setStay} />
      {problem && <p role="alert" className="font-semibold text-danger">{problem}</p>}
      <button type="submit" className="btn btn-solid btn-lg" disabled={busy || !name.trim() || !password}>{busy ? 'One moment' : 'Sign in'}</button>
      <button type="button" className="btn btn-quiet justify-self-center" onClick={() => navigate({ screen: 'account', id: 'forgot' })}>Forgot your password?</button>
    </form>
  );
}
