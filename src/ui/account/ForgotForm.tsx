/** A new password in exchange for the recovery code. */
import { useState, type FormEvent } from 'react';
import { MAX_NAME, MIN_PASSWORD, recover, type Entrance } from '@/online/accounts';
import { SecretField } from '@/ui/common/SecretField';
import { Along } from './Along';
import { Code } from './Code';
import { useAttempt } from './useAttempt';

export default function ForgotForm({ name: known = '', stay = true, onIn }: { name?: string; stay?: boolean; onIn: () => void }) {
  const [name, setName] = useState(known);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [made, setMade] = useState<{ code: string; entrance: Entrance } | null>(null);
  const [kept, setKept] = useState(false);
  const { busy, problem, attempt } = useAttempt();
  if (made && !kept) {
    const go = () => {
      setKept(true);
      if (!made.entrance.question) void attempt(() => made.entrance.enter(true)).then((ok) => ok && onIn());
    };
    return (
      <div className="panel grid gap-3 p-5">
        <h2 className="text-xl">Your new recovery code</h2>
        <p>The new password is set. The code that you have just used works only once, so here is the next one.</p>
        <Code code={made.code} name={made.entrance.name} onDone={go} />
      </div>
    );
  }
  if (made?.entrance.question) return <Along entrance={made.entrance} onIn={onIn} />;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => setMade(await recover(name, code, password, stay)));
  };
  return (
    <form className="panel grid gap-4 p-5" onSubmit={submit}>
      <div><label className="label" htmlFor="forgot-name">Name</label><input id="forgot-name" className="field" value={name} maxLength={MAX_NAME} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required onChange={(e) => setName(e.target.value)} /></div>
      <div>
        <label className="label" htmlFor="forgot-code">Recovery code</label>
        <input id="forgot-code" className="field font-mono" value={code} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" required onChange={(e) => setCode(e.target.value)} />
      </div>
      <SecretField id="forgot-password" label="New password" value={password} onChange={setPassword} autoComplete="new-password" required hint={`At least ${MIN_PASSWORD} characters.`} />
      {problem && <p role="alert" className="font-semibold text-danger">{problem}</p>}
      <button type="submit" className="btn btn-solid btn-lg" disabled={busy || !name.trim() || !code.trim() || !password}>{busy ? 'One moment' : 'Set the new password'}</button>
    </form>
  );
}
