/** Finds real sacrifices: material left where the opponent can take it for good. */
import {
  applyMove, capturedBy, legalMoves, moveToUci, PIECE_NAMES, squareName, typeOf, VALUE, winnablePieces, winningCaptures, type EnPrise, type Move, type Position,
} from '../chess/position';
import type { SacrificeInfo } from './types';

/** One way for the opponent to take something the move left behind. */
interface Offer extends EnPrise {
  /** Pawns given up on that square, after what the move took and with a promoted piece counted as the pawn it was. */
  offered: number;
  /**
   * How much of it the player takes straight back elsewhere. A piece that can only be taken by a pinned one, or by one that
   * lets something as big go, is not on offer. Neither is one left hanging while a bigger one hangs on the other side.
   */
  regained: number;
}

function offers(before: Position, m: Move): Offer[] {
  const after = applyMove(before, m);
  const captured = capturedBy(before, m);
  const taken = captured ? VALUE[typeOf(captured)] : 0;
  return winningCaptures(after).map((c) => {
    const promoted = m.promo && c.square === m.to ? VALUE[m.promo] - 1 : 0;
    const elsewhere = winnablePieces(applyMove(after, c.capture)).find((p) => p.square !== c.square)?.gain ?? 0;
    // The player has one move: either takes back on the square, which the gain already counts, or takes elsewhere.
    const takenBack = VALUE[c.type] + (c.capture.promo ? VALUE[c.capture.promo] - 1 : 0) - c.gain;
    return { ...c, offered: c.gain - promoted - taken, regained: Math.max(0, elsewhere - takenBack) };
  });
}

const net = (o: Offer): number => o.offered - o.regained;

/**
 * @param before position the move is played from
 * @param earlier position after the player's previous move, where the opponent could already have taken
 */
export function findSacrifice(before: Position, m: Move, earlier: Position | null, minNet: number): SacrificeInfo | null {
  // The opponent takes the way that is best for them.
  const offer = offers(before, m).filter((o) => o.offered >= minNet).sort((a, b) => net(b) - net(a) || b.offered - a.offered)[0];
  if (!offer) return null;

  let unavoidable = offer.offered;
  for (const alt of legalMoves(before)) {
    if (unavoidable <= 0) break;
    if (alt.from === m.from && alt.to === m.to) continue;
    unavoidable = Math.min(unavoidable, Math.max(0, ...offers(before, alt).map(net)));
  }

  const fresh = !earlier || m.to === offer.square || !winnablePieces(earlier).some((p) => p.square === offer.square && p.gain >= offer.gain);
  return {
    offered: offer.offered,
    unavoidable,
    square: squareName(offer.square),
    piece: PIECE_NAMES[offer.type],
    accept: moveToUci(offer.capture),
    regained: offer.regained,
    fresh,
  };
}
