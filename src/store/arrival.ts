/** Unpacks the file that came along when an account was made, once the page has opened there. */
import { plural } from '@/core/plural';
import { getDb } from '@/db/db';
import { ARRIVAL_KEY } from './accounts';
import { useUi } from './ui';

export async function unpack(): Promise<void> {
  const db = await getDb();
  if (!(await db.get('meta', ARRIVAL_KEY))) return;
  useUi.setState({ arrival: { text: 'Unpacking your file', busy: true } });
  try {
    const { unpackArrival } = await import('./backup');
    const r = await unpackArrival();
    const parts = r ? [r.games && plural(r.games, 'game'), r.reviews && plural(r.reviews, 'review'), r.puzzles && plural(r.puzzles, 'puzzle result')].filter(Boolean) : [];
    useUi.setState({ arrival: r && { text: parts.length ? `Your file is unpacked: ${parts.join(', ')}.` : 'Your file is unpacked. It held no games.' } });
  } catch {
    useUi.setState({ arrival: { text: 'Your file could not be unpacked. You can open it again under Options.' } });
  }
}
