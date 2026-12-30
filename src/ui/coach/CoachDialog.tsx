import { useEffect } from 'react';
import { hush } from '@/audio/speech';
import { Dialog } from '@/ui/common/bits';
import { VoicedCoaches } from '@/ui/voiced/VoicedCoaches';
import { CoachPicker } from './CoachPicker';
import { VoiceOptions } from './VoiceOptions';

/** Choosing a coach on top of any screen. What the screen would read aloud waits until the choice is made. */
export default function CoachDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => hush(), []);
  return <Dialog title="Your coach" onClose={onClose} wide><CoachPicker onLeave={onClose} /><VoicedCoaches /><VoiceOptions /></Dialog>;
}
