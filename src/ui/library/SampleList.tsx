import { gameFens } from '@/core/chess/replay';
import { parsePgn, type ParsedGame } from '@/core/pgn/parse';
import { SAMPLES, type Sample } from '@/core/samples';
import { addAndOpen, toRecords } from '@/store/addGames';
import { MiniBoard } from '@/ui/board/MiniBoard';

let read: (Sample & { game: ParsedGame; fens: string[] })[] | null = null;

/** The sample games with every position, read once. */
export const samples = () =>
  (read ??= SAMPLES.map((s) => {
    const [game] = parsePgn(s.pgn);
    return { ...s, game, fens: gameFens(game) };
  }));

/** Famous games to try the review on, each shown by how it ended. */
export function SampleList({ title }: { title: string }) {
  return (
    <section className="mt-12">
      <h2 className="text-xl">{title}</h2>
      <ul className="mt-3 grid gap-2 sm:grid-cols-3">
        {samples().map((s) => (
          <li key={s.title}>
            <button type="button" className="panel flex h-full w-full items-start gap-3 p-3 text-left hover:border-faint" onClick={() => void addAndOpen(toRecords([s.game], 'sample'))}>
              <MiniBoard fen={s.fens.at(-1)!} size={72} />
              <span>
                <span className="block font-display leading-tight font-semibold">{s.title}</span>
                <span className="mt-1 block text-sm text-muted">{s.blurb}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
