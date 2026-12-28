import { useEffect, useState, type ReactNode } from 'react';
import { setStayOnline, type Entrance } from '@/online/accounts';
import { download, fileSize } from '@/share/deliver';
import { canLock, setStay, signOut, useAccounts } from '@/store/accounts';
import { useFeats } from '@/store/feats';
import { useLibrary } from '@/store/library';
import { isOffered } from '@/store/online';
import { usePractice } from '@/store/practice';
import { navigate, useRoute } from '@/store/route';
import type { Account } from '@/db/space';
import { AccountForm } from '@/ui/account/AccountForm';
import { Along } from '@/ui/account/Along';
import { Code, useFresh } from '@/ui/account/Code';
import { CodeDialog, DeleteDialog, PasswordDialog, ProfileDialog, PutOnlineDialog, SignOutDialog } from '@/ui/account/dialogs';
import { Face } from '@/ui/account/Face';
import ForgotForm from '@/ui/account/ForgotForm';
import { Kept } from '@/ui/account/Kept';
import { AccountList } from '@/ui/account/SignIn';
import { SignInForm } from '@/ui/account/SignInForm';
import { useStanding } from '@/ui/account/states';
import { SyncCard } from '@/ui/account/SyncCard';
import { LinkCard } from '@/ui/profile/LinkCard';
import { Toggle } from '@/ui/common/bits';
import { fullDay } from '@/ui/common/dates';
import { Icon } from '@/ui/common/Icon';

/** The own account, or the way into one. */
export default function AccountScreen() {
  const page = useRoute((r) => r.id);
  const { me, accounts } = useAccounts();
  const fresh = useFresh();
  if (fresh.code) {
    const done = () => {
      useFresh.setState({ code: null });
      fresh.done();
    };
    return <Narrow><Head title="Your recovery code" /><div className="panel p-5"><Code code={fresh.code} name={fresh.name} onDone={done} /></div></Narrow>;
  }
  if (page === 'new' || fresh.making) return <Create />;
  if (page === 'signin') return <SignIn />;
  if (page === 'forgot' && isOffered()) return <Forgot />;
  if (me) return <Mine me={me} />;
  return accounts.length ? <SignIn /> : <Create />;
}

const Narrow = ({ children }: { children: ReactNode }) => <div className="mx-auto grid max-w-xl gap-4 px-4 py-6 md:py-10">{children}</div>;
const Head = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div><h1 className="text-3xl md:text-4xl">{title}</h1>{children && <div className="mt-1.5 text-muted">{children}</div>}</div>
);
const go = (id?: string) => () => navigate({ screen: 'account', id });
const home = go();
const Way = ({ to, children }: { to: string; children: ReactNode }) => <button type="button" className="font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink" onClick={go(to)}>{children}</button>;

function Create() {
  const { me, accounts } = useAccounts();
  return (
    <Narrow>
      <Head title="Create an account">
        <p>It keeps your games, puzzle results and options together, {isOffered() ? 'on all your devices or only here' : 'apart from others who use this browser'}.</p>
        {isOffered() && !me && <p className="mt-1">Do you have one already? <Way to="signin">Sign in</Way></p>}
      </Head>
      <AccountForm onDone={home} />
      {(me || (accounts.length > 0 && !isOffered())) && <button type="button" className="btn btn-quiet justify-self-center" onClick={home}>{me ? 'Back to your account' : 'Sign in to an account that is here already'}</button>}
      {!me && !accounts.length && <LinkCard />}
    </Narrow>
  );
}

function SignIn() {
  const { me, accounts } = useAccounts();
  const here = accounts.filter((a) => a.id !== me?.id).sort((a, b) => b.seen - a.seen);
  const offered = isOffered();
  const [entrance, setEntrance] = useState<Entrance | null>(null);
  if (entrance) return <Narrow><Head title="Sign in" /><Along entrance={entrance} onIn={home} /></Narrow>;
  return (
    <Narrow>
      <Head title="Sign in">{offered && !here.length && 'With the name and the password of your account. Your games and results come to this device.'}</Head>
      {here.length > 0 && <AccountList accounts={here} onIn={home} />}
      {offered && here.length > 0 && <h2 className="mt-3 text-lg">With another account</h2>}
      {offered && <SignInForm onIn={home} onQuestion={setEntrance} />}
      <button type="button" className="btn btn-lg" onClick={go('new')}><Icon name="plus" size={18} />New account</button>
      {me && <button type="button" className="btn btn-quiet justify-self-center" onClick={home}>Back to your account</button>}
    </Narrow>
  );
}

function Forgot() {
  return (
    <Narrow>
      <Head title="Forgot your password?"><p>When you made the account you got a recovery code. With it you can choose a new password.</p></Head>
      <ForgotForm onIn={home} />
      <p className="text-sm text-muted">Is the code gone as well? If you are still signed in on another device, save the account there as a file. A new account can take everything over from it.</p>
      <button type="button" className="btn btn-quiet justify-self-center" onClick={go('signin')}>Back to sign in</button>
    </Narrow>
  );
}

const Row = ({ title, text, children }: { title: string; text?: ReactNode; children: ReactNode }) => (
  <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
    <span className="min-w-48 flex-1">{title}{text && <span className="block text-sm text-muted">{text}</span>}</span>
    {children}
  </li>
);

type Open = 'profile' | 'password' | 'code' | 'online' | 'out' | 'delete';

function Mine({ me }: { me: Account }) {
  const accounts = useAccounts((s) => s.accounts);
  const games = useLibrary((s) => s.games.length);
  const solves = usePractice((s) => s.log.length);
  const feats = useFeats((s) => s.feats);
  const standing = useStanding();
  const [open, setOpen] = useState<Open | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    void usePractice.getState().load();
    void useFeats.getState().load();
  }, []);
  const others = accounts.filter((a) => a.id !== me.id);
  const played = [...feats.values()].filter((f) => f.best !== 'bad').length;
  const online = !!me.online;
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
  const close = () => setOpen(null);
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
          <button type="button" className="btn" onClick={() => (online && standing !== 'gone' ? setOpen('out') : signOut())}><Icon name="leave" size={18} />Sign out</button>
        </div>
      </section>

      {online ? <SyncCard /> : isOffered() && (
        <section className="panel flex flex-wrap items-center gap-4 p-5" aria-label="On your devices">
          <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-raised text-muted"><Icon name="cloud" size={28} /></span>
          <div className="min-w-48 flex-1"><h2 className="text-xl">Use it on all your devices</h2><p className="mt-0.5 text-muted">So far, this account is only in this browser. Put it online, and you can sign in anywhere.</p></div>
          <button type="button" className="btn btn-solid" onClick={() => setOpen('online')}>Put it online</button>
        </section>
      )}

      {me.online?.codeOpen && (
        <section className="panel flex flex-wrap items-center gap-4 p-5" aria-label="Recovery code">
          <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-raised text-danger"><Icon name="key" size={28} /></span>
          <div className="min-w-48 flex-1"><h2 className="text-xl">You have no recovery code yet</h2><p className="mt-0.5 text-muted">The page was closed before you kept it. Without one, a forgotten password means that the account is lost.</p></div>
          <button type="button" className="btn btn-solid" onClick={() => setOpen('code')}>Get a code</button>
        </section>
      )}

      <LinkCard />

      <section className="panel p-5">
        <h2 className="mb-3 text-xl">Safety</h2>
        <ul className="divide-y divide-line">
          {canLock() && (
            <Row title={me.lock ? 'Password is set' : 'No password'} text={online ? 'You need it on every new device. After a change, your other devices ask for the new one.' : me.lock ? 'It keeps others who use this browser out. It doesn\'t encrypt what is stored.' : 'Anyone who uses this browser can open your account.'}>
              <button type="button" className="btn" onClick={() => setOpen('password')}>{me.lock ? 'Change' : 'Set a password'}</button>
            </Row>
          )}
          {online && (
            <Row title="Recovery code" text="It lets you choose a new password if you forget yours. Get a new one if you can't find it any more.">
              <button type="button" className="btn" onClick={() => setOpen('code')}>Get a new code</button>
            </Row>
          )}
          {me.lock && <li className="py-0.5"><Toggle id="stay" label="Stay signed in" hint="Otherwise the password is asked for each time you open the browser." checked={me.stay} onChange={online ? setStayOnline : setStay} /></li>}
          <Row title={online ? 'A copy for yourself' : 'Take it to another device'} text={online ? 'Everything in the account as a file. A new account can take it over.' : 'Save the account as a file. There, choose Create account and open the file. Do it again later, and only what is missing is added.'}>
            <button type="button" className="btn" onClick={() => void save()}><Icon name="download" size={18} />Save as a file</button>
          </Row>
        </ul>
        <p role="status" className={`mt-2 text-sm ${note?.bad ? 'text-danger' : 'text-muted'}`}>{note?.text}</p>
        {online && <div className="mt-2 border-t border-line pt-3"><Kept online /></div>}
      </section>

      <section className="panel p-5">
        <h2 className="mb-3 text-xl">Accounts in this browser</h2>
        {others.length > 0 ? <AccountList accounts={others} onIn={home} /> : <p className="text-muted">Yours is the only one.</p>}
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <button type="button" className="btn" onClick={go(isOffered() ? 'signin' : 'new')}><Icon name="plus" size={18} />Add an account</button>
          <button type="button" className="btn text-danger" onClick={() => setOpen('delete')}><Icon name="trash" size={18} />Delete this account</button>
        </div>
      </section>

      {open === 'profile' && <ProfileDialog me={me} onClose={close} />}
      {open === 'password' && <PasswordDialog me={me} onClose={close} />}
      {open === 'code' && <CodeDialog me={me} onClose={close} />}
      {open === 'online' && <PutOnlineDialog me={me} onClose={close} />}
      {open === 'out' && <SignOutDialog me={me} onClose={close} />}
      {open === 'delete' && <DeleteDialog me={me} onClose={close} />}
    </div>
  );
}
