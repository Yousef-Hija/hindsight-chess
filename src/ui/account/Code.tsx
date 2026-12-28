/** The recovery code of an online account. It is shown once: to write down, to copy, or to keep as a file. */
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { download } from '@/share/deliver';
import { Icon } from '@/ui/common/Icon';
import { useFocused } from '@/ui/common/useFocused';

interface Fresh {
  /** An account is being made, so its form has to stay on the page. */
  making: boolean;
  code: string | null;
  name: string;
  done: () => void;
}
/** A code that was just made. The account page shows it before anything else. */
export const useFresh = create<Fresh>(() => ({ making: false, code: null, name: '', done: () => {} }));
export const showCode = (code: string, name: string, done: () => void): void => useFresh.setState({ making: false, code, name, done });

export function Code({ code, name, onDone }: { code: string; name: string; onDone: () => void }) {
  const [kept, setKept] = useState(false);
  const [copied, setCopied] = useState(false);
  const start = useFocused<HTMLParagraphElement>();
  // A page that is closed too early takes the code with it.
  useEffect(() => {
    if (kept) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [kept]);
  const copy = () => navigator.clipboard.writeText(code).then(() => setCopied(true), () => setCopied(false));
  const save = () => {
    const text = `Recovery code for ${name} on Hindsight\n\n${code}\n\nIf you forget your password, open ${location.href.split('#')[0]}#account-forgot\nand type your name and this code. Then you can choose a new password.\n`;
    download(new Blob([text], { type: 'text/plain' }), 'hindsight-recovery-code.txt');
  };
  return (
    <div className="grid gap-4">
      <p ref={start} tabIndex={-1} className="outline-none">If you ever forget your password, this code lets you choose a new one. The account has no email address, so without the code nobody can help you.</p>
      <p className="choice flex flex-wrap justify-center gap-x-3 gap-y-1 px-3 py-4 font-mono text-xl font-bold tracking-wider select-all sm:text-2xl" aria-label="Recovery code">
        {code.split('-').map((part, i) => <span key={i}>{part}</span>)}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn flex-1" onClick={() => void copy()}><Icon name={copied ? 'check' : 'copy'} size={18} />{copied ? 'Copied' : 'Copy'}</button>
        <button type="button" className="btn flex-1" onClick={save}><Icon name="download" size={18} />Save as a file</button>
      </div>
      <label className="flex items-start gap-3 py-1">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" checked={kept} onChange={(e) => setKept(e.target.checked)} />
        <span>I have written it down or saved it where I will find it again.</span>
      </label>
      <button type="button" className="btn btn-solid btn-lg" disabled={!kept} onClick={onDone}>Continue</button>
    </div>
  );
}
