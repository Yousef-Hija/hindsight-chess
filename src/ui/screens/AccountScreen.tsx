import { useEffect, useState, type ReactNode } from 'react';
import { plural } from '@/core/plural';
import { download, fileSize } from '@/share/deliver';
import { canLock, deleteAccount, MAX_NAME, MIN_PASSWORD, rename, setFace, setPassword, setStay, signOut, useAccounts } from '@/store/accounts';
import { useFeats } from '@/store/feats';
import { useLibrary } from '@/store/library';
import { usePractice } from '@/store/practice';
import { navigate, useRoute } from '@/store/route';
import type { Account } from '@/db/space';
import { AccountForm } from '@/ui/account/AccountForm';
import { Face } from '@/ui/account/Face';
import { FacePicker } from '@/ui/account/FacePicker';
import { AccountList, PasswordForm } from '@/ui/account/SignIn';
import { LinkCard } from '@/ui/profile/LinkCard';
import { Dialog, Toggle } from '@/ui/common/bits';
import { fullDay } from '@/ui/common/dates';
import { Icon } from '@/ui/common/Icon';

/** The own account, or the way into one. */
export default function AccountScreen() {
  const page = useRoute((r) => r.id);
  const { me, accounts } = useAccounts();
  if (page === 'new' || (!me && !accounts.length)) return <Create />;
  return me ? <Mine me={me} /> : <Welcome />;
}

const Narrow = ({ children }: { children: ReactNode }) => <div className="mx-auto grid max-w-xl gap-4 px-4 py-6 md:py-10">{children}</div>;
const home = () => navigate({ screen: 'account' });

function Create() {
  const { me, accounts } = useAccounts();
  return (
    <Narrow>
      <div>
        <h1 className="text-3xl md:text-4xl">Create an account</h1>
        <p className="mt-1.5 text-muted">It keeps your games, puzzle results and options together, apart from others who use this browser.</p>
      </div>
      <AccountForm onDone={home} />
      <p className="text-sm text-muted">Accounts are kept in this browser, not on a server. To use yours on another device as well, you take it along as a file.</p>
      {accounts.length > 0 && <button type="button" className="btn btn-quiet justify-self-center" onClick={home}>{me ? 'Back to your account' : 'Sign in to an account that is here already'}</button>}
      {!me && !accounts.length && <LinkCard />}
    </Narrow>
  );
}

function Welcome() {
  const accounts = useAccounts((s) => s.accounts);
  return (
    <Narrow>
      <h1 className="text-3xl md:text-4xl">Sign in</h1>
      <AccountList accounts={[...accounts].sort((a, b) => b.seen - a.seen)} />
      <button type="button" className="btn btn-lg" onClick={() => navigate({ screen: 'account', id: 'new' })}><Icon name="plus" size={18} />New account</button>
    </Narrow>
  );
}

const Row = ({ title, text, children }: { title: string; text?: ReactNode; children: ReactNode }) => (
  <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
    <span className="min-w-48 flex-1">{title}{text && <span className="block text-sm text-muted">{text}</span>}</span>
    {children}
  </li>
);

function Mine({ me }: { me: Account }) {
  const accounts = useAccounts((s) => s.accounts);
  const games = useLibrary((s) => s.games.length);
  const solves = usePractice((s) => s.log.length);
  const feats = useFeats((s) => s.feats);
  const [open, setOpen] = useState<'profile' | 'password' | 'delete' | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    void usePractice.getState().load();
    void useFeats.getState().load();
  }, []);
  const others = accounts.filter((a) => a.id !== me.id);
  const played = [...feats.values()].filter((f) => f.best !== 'bad').length;
  const save = async () => {
    setNote({ text: 'Putting the file together' });
    try {
      const { makeBackup } = await import('@/store/backup');
      const { blob, name } = await makeBackup();
      download(blob, name);
      setNote({ text: `Saved ${name} (${fileSize(blob.size)}).` });
    } catch {
      setNote({ text: 'The file could not be saved.', bad: true });
    }
  };
  return (
    <div className="mx-auto grid max-w-3xl gap-4 px-4 py-6 md:py-10">
      <section className="panel flex flex-wrap items-center gap-5 p-5">
        <Face face={me.face} size={96} />
        <div className="flex-1">
          <h1 className="text-3xl md:text-4xl">{me.name}</h1>
          <p className="text-muted">Since {fullDay(me.made)}</p>
          <p className="num mt-1.5 text-muted"><strong className="text-ink">{games.toLocaleString('en')}</strong> {games === 1 ? 'game' : 'games'}, <strong className="text-ink">{(solves + played).toLocaleString('en')}</strong> puzzles and exercises</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={() => setOpen('profile')}><Icon name="pencil" size={18} />Edit</button>
          <button type="button" className="btn" onClick={signOut}><Icon name="leave" size={18} />Sign out</button>
        </div>
      </section>

      <LinkCard />

      <section className="panel p-5">
        <h2 className="mb-3 text-xl">Safety</h2>
        <ul className="divide-y divide-line">
          {canLock() && (
            <Row title={me.lock ? 'Password is set' : 'No password'} text={me.lock ? 'It keeps others who use this browser out. It doesn\'t encrypt what is stored.' : 'Anyone who uses this browser can open your account.'}>
              <button type="button" className="btn" onClick={() => setOpen('password')}>{me.lock ? 'Change' : 'Set a password'}</button>
            </Row>
          )}
          {me.lock && <li className="py-0.5"><Toggle id="stay" label="Stay signed in" hint="Otherwise the password is asked for each time you open the browser." checked={me.stay} onChange={setStay} /></li>}
          <Row title="Take it to another device" text="Save the account as a file. There, choose Create account and open the file. Do it again later, and only what is missing is added.">
            <button type="button" className="btn" onClick={() => void save()}><Icon name="download" size={18} />Save as a file</button>
          </Row>
        </ul>
        <p role="status" className={`mt-2 text-sm ${note?.bad ? 'text-danger' : 'text-muted'}`}>{note?.text}</p>
      </section>

      <section className="panel p-5">
        <h2 className="mb-3 text-xl">Accounts in this browser</h2>
        {others.length > 0 ? <AccountList accounts={others} onIn={home} /> : <p className="text-muted">Yours is the only one.</p>}
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <button type="button" className="btn" onClick={() => navigate({ screen: 'account', id: 'new' })}><Icon name="plus" size={18} />Add an account</button>
          <button type="button" className="btn text-danger" onClick={() => setOpen('delete')}><Icon name="trash" size={18} />Delete this account</button>
        </div>
      </section>

      {open === 'profile' && <ProfileDialog me={me} onClose={() => setOpen(null)} />}
      {open === 'password' && <PasswordDialog me={me} onClose={() => setOpen(null)} />}
      {open === 'delete' && (
        <Dialog title={`Delete ${me.name}?`} onClose={() => setOpen(null)}>
          <p>This removes the account from this browser, with {plural(games, 'game')} and all results. It can't be undone.</p>
          <p className="mt-2 text-muted">If you may want it back, save it as a file first.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setOpen(null)}>Keep it</button>
            <button type="button" className="btn text-danger" onClick={() => void deleteAccount(me.id)}>Delete the account</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function ProfileDialog({ me, onClose }: { me: Account; onClose: () => void }) {
  const [name, setName] = useState(me.name);
  const [face, choose] = useState(me.face);
  const [problem, setProblem] = useState<string | null>(null);
  const save = () => {
    try {
      rename(name);
      setFace(face);
      onClose();
    } catch (e) {
      setProblem(`${e instanceof Error ? e.message : 'That did not work'}.`);
    }
  };
  return (
    <Dialog title="Name and picture" onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div><label className="label" htmlFor="edit-name">Name</label><input id="edit-name" className="field" value={name} maxLength={MAX_NAME} required onChange={(e) => setName(e.target.value)} /></div>
        <FacePicker face={face} onChange={choose} />
        {problem && <p role="alert" className="font-semibold text-danger">{problem}</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-solid">Save</button></div>
      </form>
    </Dialog>
  );
}

/** Two steps for a locked account: the old password, then the new one. */
function PasswordDialog({ me, onClose }: { me: Account; onClose: () => void }) {
  const [old, setOld] = useState(me.lock ? null : '');
  const [next, setNext] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const store = async (password: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await setPassword(old ?? '', password);
      onClose();
    } catch (e) {
      setProblem(`${e instanceof Error ? e.message : 'That did not work'}.`);
      if (me.lock) setOld(null);
    }
    setBusy(false);
  };
  return (
    <Dialog title={me.lock ? 'Change the password' : 'Set a password'} onClose={onClose}>
      {problem && <p role="alert" className="mb-3 font-semibold text-danger">{problem}</p>}
      {old === null ? <PasswordForm id="old-password" label="Your password now" action="Next" onSubmit={async (p) => setOld(p)} onCancel={onClose} /> : (
        <form className="grid gap-2.5" onSubmit={(e) => { e.preventDefault(); void store(next); }}>
          <label className="label mb-0!" htmlFor="new-password">New password</label>
          <input id="new-password" type="password" className="field" value={next} minLength={MIN_PASSWORD} autoComplete="new-password" autoFocus onChange={(e) => setNext(e.target.value)} />
          <p className="text-sm text-muted">At least {MIN_PASSWORD} characters. Nobody can look it up for you, so choose one that you won't forget.</p>
          <div className="flex flex-wrap justify-end gap-2">
            {me.lock && <button type="button" className="btn mr-auto" disabled={busy} onClick={() => void store('')}>Remove the password</button>}
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-solid" disabled={busy || next.length < MIN_PASSWORD}>{busy ? 'Saving' : 'Save'}</button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
