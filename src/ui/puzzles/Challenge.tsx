import { useState } from 'react';
import { tally, writeChallenge, type Beat } from '@/core/puzzles/drill';
import { Dialog } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';

const pageAddress = (): string => location.href.split('#')[0];

/** Turns a finished run into a link. A friend gets the same puzzles and races against it. */
export function ChallengeButton({ seed, seconds, beats }: { seed: number; seconds: number; beats: readonly Beat[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-lg" onClick={() => setOpen(true)}><Icon name="share" size={18} />Challenge a friend</button>
      {open && <ChallengeDialog seed={seed} seconds={seconds} beats={beats} onClose={() => setOpen(false)} />}
    </>
  );
}

function ChallengeDialog({ seed, seconds, beats, onClose }: { seed: number; seconds: number; beats: readonly Beat[]; onClose: () => void }) {
  const [name, setName] = useState('');
  const [copied, setCopied] = useState(false);
  const link = `${pageAddress()}#puzzles-battle-${writeChallenge({ seed, seconds, name, beats: [...beats] })}`;
  const { score } = tally(beats, Infinity);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Not allowed here: the link is in the field, ready to be copied by hand.
      document.querySelector<HTMLInputElement>('#challenge-link')?.select();
    }
  };
  const share = () => void navigator.share?.({ title: 'Hindsight battle', text: `I solved ${score}. Can you beat that?`, url: link }).catch(() => {});
  return (
    <Dialog title="Challenge a friend" onClose={onClose}>
      <p>Whoever opens this link gets the same puzzles and races against your run of {score}.</p>
      <label className="label mt-4" htmlFor="challenge-name">Your name, as they will see it</label>
      <input id="challenge-name" className="field" value={name} maxLength={24} placeholder="A friend" autoComplete="off" onChange={(e) => { setName(e.target.value); setCopied(false); }} />
      <label className="label mt-4" htmlFor="challenge-link">Link</label>
      <input id="challenge-link" className="field" value={link} readOnly onFocus={(e) => e.target.select()} />
      <p className="mt-2 text-sm text-muted">The link holds the name above, your times and your score. Nothing else, and nothing is stored on a server.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn btn-solid flex-1" onClick={() => void copy()}><Icon name={copied ? 'check' : 'copy'} size={18} />{copied ? 'Copied' : 'Copy link'}</button>
        {'share' in navigator && <button type="button" className="btn flex-1" onClick={share}><Icon name="share" size={18} />Send</button>}
      </div>
    </Dialog>
  );
}
