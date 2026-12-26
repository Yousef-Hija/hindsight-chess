/** Positions and moves in words, and words typed by a person back into moves. */
import { Chess, type Move, type Square } from 'chess.js';

const NAMES: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const SIDE = { w: 'White', b: 'Black' } as const;

const list = (items: string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** "White has king g1, queen d1, rooks a1 and f1. Black has king g8." */
export function positionWords(fen: string): string {
  const board = new Chess(fen, { skipValidation: true }).board().flat();
  return (['w', 'b'] as const).map((c) => {
    const kinds = Object.keys(NAMES).flatMap((t) => {
      const at = board.filter((p) => p?.color === c && p.type === t).map((p) => p!.square).sort();
      return at.length ? [`${NAMES[t]}${at.length > 1 ? 's' : ''} ${list(at)}`] : [];
    });
    return `${SIDE[c]} has ${kinds.length ? kinds.join(', ') : 'no pieces'}.`;
  }).join(' ');
}

/** The move that led to `fen`, such as "White knight g1 to f3, check". */
export function moveWords(fen: string, move: { from: string; to: string }): string {
  const chess = new Chess(fen, { skipValidation: true });
  const piece = chess.get(move.to as Square);
  if (!piece) return '';
  const end = chess.isCheckmate() ? ', checkmate' : chess.inCheck() ? ', check' : '';
  const files = move.to.charCodeAt(0) - move.from.charCodeAt(0);
  if (piece.type === 'k' && Math.abs(files) === 2) return `${SIDE[piece.color]} castles ${files > 0 ? 'kingside' : 'queenside'}${end}`;
  return `${SIDE[piece.color]} ${NAMES[piece.type]} ${move.from} to ${move.to}${end}`;
}

export type TypedMove = { ok: true; from: string; to: string; promotion?: string } | { ok: false; problem: string };

const bare = (san: string): string => san.replace(/[x=+#!?.\s-]/g, '');

/** Reads "Nf3", "nf3", "exd5", "ed5", "0-0", "e2e4" and "e8=Q". Leaves `promotion` out when it was not said. */
export function readMove(fen: string, text: string): TypedMove {
  const legal: Move[] = new Chess(fen).moves({ verbose: true });
  const typed = text.trim().replace(/^\d+\.+\s*/, '');
  const answer = (found: Move[], said: boolean): TypedMove => {
    const [m] = found;
    return { ok: true, from: m.from, to: m.to, ...(m.promotion && said ? { promotion: m.promotion } : {}) };
  };
  const uci = /^([a-h][1-8])[-x\s]?([a-h][1-8])=?([qrbn])?$/i.exec(typed)?.slice(1).map((s) => s?.toLowerCase());
  if (uci) {
    const found = legal.filter((m) => m.from === uci[0] && m.to === uci[1] && (!uci[2] || m.promotion === uci[2]));
    if (found.length) return answer(found, Boolean(uci[2]));
  }
  if (/^[0o]-?[0o](-?[0o])?$/i.test(typed)) {
    const found = legal.filter((m) => bare(m.san) === 'O'.repeat(typed.replace(/-/g, '').length));
    return found.length ? answer(found, false) : { ok: false, problem: 'Castling is not possible here' };
  }
  const want = bare(typed);
  if (want) {
    // Capitals decide first: "bc4" is the pawn before it is the bishop.
    for (const same of [(a: string) => a === want, (a: string) => a.toLowerCase() === want.toLowerCase()]) {
      const exact = legal.filter((m) => same(bare(m.san)));
      if (exact.length) return answer(exact, true);
      // "e8" without a piece: the picker asks for it.
      const promoting = legal.filter((m) => m.promotion && same(bare(m.san).slice(0, -1)));
      if (promoting.length) return answer(promoting, false);
    }
    const loose = legal.filter((m) => m.san[0].toLowerCase() === want[0].toLowerCase() && m.piece !== 'p' && m.to === want.slice(-2).toLowerCase());
    if (loose.length > 1) return { ok: false, problem: `More than one ${NAMES[loose[0].piece]} can go there. Try ${list(loose.map((m) => m.san)).replace(' and ', ' or ')}` };
  }
  return { ok: false, problem: `${typed || 'That'} is not a legal move here` };
}
