/** What can be done with the own account, each in a dialog. */
import { useEffect, useState, type FormEvent } from 'react';
import { plural } from '@/core/plural';
import type { Account } from '@/db/space';
import { changePassword, codeIsSafe, deleteEverywhere, leave, MIN_PASSWORD as MIN_ONLINE, putOnline, removeHere, renameOnline, renewCode, sendLast } from '@/online/accounts';
import { deleteAccount, MAX_NAME, MIN_PASSWORD, rename, setFace, setPassword } from '@/store/accounts';
import { useLibrary } from '@/store/library';
import { Dialog } from '@/ui/common/bits';
import { SecretField, Whose } from '@/ui/common/SecretField';
import { Code, showCode } from './Code';
import { FacePicker } from './FacePicker';
import { PasswordForm } from './SignIn';
import { useAttempt } from './useAttempt';

interface Props {
  me: Account;
  onClose: () => void;
}

const Problem = ({ text }: { text: string | null }) => text && <p role="alert" className="font-semibold text-danger">{text}</p>;

export function ProfileDialog({ me, onClose }: Props) {
  const [name, setName] = useState(me.name);
  const [face, choose] = useState(me.face);
  const { busy, problem, attempt } = useAttempt();
  const save = async () => {
    if (me.online) await renameOnline(name);
    else rename(name);
    setFace(face);
    onClose();
  };
  return (
    <Dialog title="Name and picture" onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void attempt(save); }}>
        <div>
          <label className="label" htmlFor="edit-name">Name</label>
          <input id="edit-name" className="field" value={name} maxLength={MAX_NAME} required aria-describedby={me.online ? 'edit-name-hint' : undefined} onChange={(e) => setName(e.target.value)} />
          {me.online && <p id="edit-name-hint" className="mt-1.5 text-sm text-muted">You sign in with it, so remember the new one.</p>}
        </div>
        <FacePicker face={face} onChange={choose} />
        <Problem text={problem} />
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-solid" disabled={busy}>{busy ? 'Saving' : 'Save'}</button></div>
      </form>
    </Dialog>
  );
}

/** Two steps for a locked account: the old password, then the new one. */
export function PasswordDialog({ me, onClose }: Props) {
  const [old, setOld] = useState(me.lock ? null : '');
  const [next, setNext] = useState('');
  const { busy, problem, attempt } = useAttempt();
  const least = me.online ? MIN_ONLINE : MIN_PASSWORD;
  const store = async (password: string) => {
    const ok = await attempt(() => (me.online ? changePassword(old!, password) : setPassword(old ?? '', password)));
    if (ok) onClose();
    else if (me.lock) setOld(null);
  };
  return (
    <Dialog title={me.lock ? 'Change the password' : 'Set a password'} onClose={onClose}>
      {problem && <p role="alert" className="mb-3 font-semibold text-danger">{problem}</p>}
      {old === null ? <PasswordForm id="old-password" name={me.name} label="Your password now" action="Next" onSubmit={async (p) => setOld(p)} onCancel={onClose} /> : (
        <form className="grid gap-3.5" onSubmit={(e) => { e.preventDefault(); void store(next); }}>
          <Whose name={me.name} />
          <SecretField id="new-password" label="New password" value={next} onChange={setNext} minLength={least} autoComplete="new-password" autoFocus
            hint={me.online ? `At least ${least} characters. Your other devices will ask for the new one.` : `At least ${least} characters. Nobody can look it up for you, so choose one that you won't forget.`} />
          <div className="flex flex-wrap justify-end gap-2">
            {me.lock && !me.online && <button type="button" className="btn mr-auto" disabled={busy} onClick={() => void store('')}>Remove the password</button>}
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-solid" disabled={busy || next.length < least}>{busy ? 'Saving' : 'Save'}</button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

/** A new recovery code in the place of the one before. */
export function CodeDialog({ me, onClose }: Props) {
  const [code, setCode] = useState<string | null>(null);
  return (
    <Dialog title={code ? 'Your recovery code' : 'Get a new recovery code'} onClose={onClose}>
      {code ? <Code code={code} name={me.name} onDone={() => { codeIsSafe(); onClose(); }} /> : (
        <div className="grid gap-3">
          <p className="text-muted">The code that you have now stops working.</p>
          <PasswordForm id="code-password" name={me.name} label="Your password" action="Show the new code" onSubmit={async (p) => setCode(await renewCode(p))} onCancel={onClose} />
        </div>
      )}
    </Dialog>
  );
}

/** Makes an account online that has been in this browser only. */
export function PutOnlineDialog({ me, onClose }: Props) {
  const [name, setName] = useState(me.name);
  const [old, setOld] = useState('');
  const [password, setPassword] = useState('');
  const { busy, problem, attempt } = useAttempt();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      const code = await putOnline(name, old, password);
      showCode(code, name.trim(), codeIsSafe);
      onClose();
    });
  };
  return (
    <Dialog title="Use it on all your devices" onClose={onClose}>
      <form className="grid gap-4" onSubmit={submit}>
        <p>Your games, reviews and results are copied to a server. On another device you sign in with this name and password, and everything is there.</p>
        <div><label className="label" htmlFor="online-name">Name</label><input id="online-name" className="field" value={name} maxLength={MAX_NAME} autoComplete="username" required onChange={(e) => setName(e.target.value)} /></div>
        {me.lock && <SecretField id="online-old" label="Your password now" value={old} onChange={setOld} autoComplete="current-password" required />}
        <SecretField id="online-password" label={me.lock ? 'Password from now on' : 'Password'} value={password} onChange={setPassword} autoComplete="new-password" required hint={`At least ${MIN_ONLINE} characters.${me.lock ? ' If yours is that long, you can keep it.' : ''}`} />
        <Problem text={problem} />
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-solid" disabled={busy || !name.trim() || !password || (!!me.lock && !old)}>{busy ? 'One moment' : 'Put it online'}</button></div>
      </form>
    </Dialog>
  );
}

/** An online account can leave a copy behind, or nothing at all. */
export function SignOutDialog({ me, onClose }: Props) {
  /** What the server hasn't got. Null while it is being sent. */
  const [left, setLeft] = useState<number | null>(null);
  const { busy, problem, attempt } = useAttempt();
  useEffect(() => {
    let live = true;
    void sendLast().then((n) => live && setLeft(n), () => live && setLeft(0));
    return () => { live = false; };
  }, []);
  const waiting = busy || left === null;
  return (
    <Dialog title="Sign out" onClose={onClose}>
      <div className="grid gap-3">
        <p>The account of {me.name} stays online. What about the copy on this device?</p>
        <button type="button" className="choice px-4 py-3 text-left disabled:opacity-50" disabled={waiting} onClick={() => void attempt(leave)}>
          <span className="block font-semibold">Keep it here</span><span className="block text-sm text-muted">It waits behind your password, and opens without a connection, too.</span>
        </button>
        <button type="button" className="choice px-4 py-3 text-left disabled:opacity-50" disabled={waiting} onClick={() => void attempt(removeHere)}>
          <span className="block font-semibold">Remove it from this device</span><span className="block text-sm text-muted">For a device that isn't yours. Nothing of you is left here.</span>
        </button>
        <p role="status" className="text-sm text-muted">{left === null ? 'Sending the last changes' : ''}</p>
        {!!left && <p role="alert" className="font-semibold text-danger">{plural(left, 'change')} could not be sent. If you remove the copy, {left === 1 ? 'it is' : 'they are'} lost.</p>}
        <Problem text={problem} />
      </div>
    </Dialog>
  );
}

export function DeleteDialog({ me, onClose }: Props) {
  const games = useLibrary((s) => s.games.length);
  return (
    <Dialog title={`Delete ${me.name}?`} onClose={onClose}>
      {me.online ? (
        <>
          <p>This deletes the account on the server and on this device, with {plural(games, 'game')} and all results. Your other devices can't go on with it either. It can't be undone.</p>
          <p className="mt-2 mb-4 text-muted">If you may want it back, save it as a file first.</p>
          <PasswordForm id="delete-password" name={me.name} label="Your password" action="Delete the account" busyText="Deleting" danger onSubmit={deleteEverywhere} onCancel={onClose} />
        </>
      ) : (
        <>
          <p>This removes the account from this browser, with {plural(games, 'game')} and all results. It can't be undone.</p>
          <p className="mt-2 text-muted">If you may want it back, save it as a file first.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn" onClick={onClose}>Keep it</button>
            <button type="button" className="btn text-danger" onClick={() => void deleteAccount(me.id)}>Delete the account</button>
          </div>
        </>
      )}
    </Dialog>
  );
}
