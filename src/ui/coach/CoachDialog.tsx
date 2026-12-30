import { useEffect, useState } from 'react';
import { hush } from '@/audio/speech';
import { useSettings } from '@/store/settings';
import { Dialog } from '@/ui/common/bits';
import { VoicedCoaches } from '@/ui/voiced/VoicedCoaches';
import { CoachPicker } from './CoachPicker';
import { VoiceOptions } from './VoiceOptions';

/** Choosing a coach on top of any screen. What the screen would read aloud waits until the choice is made. */
export default function CoachDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => hush(), []);
  // Whoever has a voiced coach most likely came to change that one.
  const [voiced] = useState(() => useSettings.getState().reviewCoach !== '');
  const usual = <CoachPicker onLeave={onClose} />;
  return (
    <Dialog title="Your coach" onClose={onClose} wide>
      {voiced ? <><VoicedCoaches /><section className="mt-5 border-t border-line pt-4 first:mt-0 first:border-t-0 first:pt-0"><h3 className="mb-3 text-lg">Your usual coach, everywhere else</h3>{usual}</section></> : <>{usual}<VoicedCoaches /></>}
      <VoiceOptions />
    </Dialog>
  );
}
