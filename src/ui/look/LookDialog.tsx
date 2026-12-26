import { Dialog } from '@/ui/common/bits';
import { LookOptions } from './LookOptions';

export default function LookDialog({ onClose }: { onClose: () => void }) {
  return <Dialog title="Board, pieces and labels" onClose={onClose} wide steady><LookOptions lift="1.25rem" /></Dialog>;
}
