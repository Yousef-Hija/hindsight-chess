import { useMemo } from 'react';
import { usually } from '@/config/usual';
import { levelOfPlayer } from '@/core/plan/findings';
import { percent } from '@/core/plural';
import type { Brief } from '@/core/stats/brief';
import { castleOf, CASTLES, endgameRows, leadRows, queensOf, QUEENS, rowsBy, wingOf, WINGS } from '@/core/stats/career';
import { CASTLE_NAMES, castleFinding, ENDGAME_NAMES, extremes, leadFinding, QUEEN_NAMES, WING_NAMES } from '@/core/stats/say';
import { ScoreCard, scoreRows } from '@/ui/charts/ScoreRows';
import { visit } from '@/store/route';
import { Cards, Tile, Tiles } from './parts';

/** How the reader's games go: leads, castling, queens, endgames. */
export function StylePage({ list }: { list: readonly Brief[] }) {
  const level = useMemo(() => levelOfPlayer(list), [list]);
  const usual = level === null ? null : { ahead: usually('ahead', level), behind: usually('behind', level), soon: usually('castledSoon', level), endgame: usually('endgame', level), mated: usually('mated', level) };
  const { ahead, behind } = useMemo(() => leadRows(list), [list]);
  const castles = useMemo(() => rowsBy(list, castleOf, CASTLES), [list]);
  const wings = useMemo(() => rowsBy(list, wingOf, WINGS), [list]);
  const queens = useMemo(() => rowsBy(list, queensOf, QUEENS), [list]);
  const endings = useMemo(() => endgameRows(list), [list]);
  const losses = list.filter((b) => b.outcome === 'loss');
  const reached = endings.reduce((n, r) => n + r.games, 0);
  const average = Math.round(list.reduce((n, b) => n + b.moves, 0) / Math.max(1, list.length));
  const mated = losses.filter((b) => b.end === 'mate').length;
  return (
    <>
      <Tiles>
        <Tile label="Moves in a game" value={average}>on average</Tile>
        <Tile label="Games with an endgame" value={percent(reached / Math.max(1, list.length))}>{usual ? `${percent(usual.endgame)} is usual` : 'of your games'}</Tile>
        <Tile label="A clear lead" value={percent(ahead.games / Math.max(1, list.length))}>of your games at some point</Tile>
        <Tile label="Lost by checkmate" value={losses.length ? percent(mated / losses.length) : 'None'}>{losses.length ? (usual ? `of your losses, ${percent(usual.mated)} is usual` : 'of your losses') : 'no losses'}</Tile>
      </Tiles>
      <Cards>
        <ScoreCard title="Leads and deficits" finding={leadFinding(ahead, behind, usual)} first="Material" than={usual ? 'Usual at your level' : undefined} note="Three pawns or more, for at least two moves."
          rows={[{ key: 'ahead', label: 'Far ahead', score: ahead, usual: usual?.ahead ?? null }, { key: 'behind', label: 'Far behind', score: behind, usual: usual?.behind ?? null }]} />
        <ScoreCard title="Endgames" finding={extremes(endings, ENDGAME_NAMES, 'You do about equally well in all of them.')} rows={scoreRows(endings, ENDGAME_NAMES)} first="What is left" labelWidth="11.5rem">
          <button type="button" className="btn mt-3" onClick={() => visit({ screen: 'puzzles', id: 'endgames' })}>Practise endgames</button>
        </ScoreCard>
        <ScoreCard title="Castling" finding={castleFinding(castles, usual?.soon ?? null)} rows={scoreRows(castles, CASTLE_NAMES)} first="You castled" />
        <ScoreCard title="Which side you castle on" finding={extremes(wings, WING_NAMES, 'You do about equally well on both sides.')} rows={scoreRows(wings, WING_NAMES)} first="Side" labelWidth="11.5rem" />
        <ScoreCard title="Queens" finding={extremes(queens, QUEEN_NAMES, 'You do about equally well with and without queens.')} rows={scoreRows(queens, QUEEN_NAMES)} first="The queens were" labelWidth="11.5rem" />
      </Cards>
    </>
  );
}
