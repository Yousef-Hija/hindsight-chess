/** The board's rules for a problem: its size, its pieces and its moves. */
import type { TypedMove } from '@/core/chess/words';
import type { Problem } from '@/core/problems/catalog';
import { LETTERS, pieceName } from '@/core/problems/pieces';
import { allowed, fromOf, promoOf, toOf } from '@/core/problems/play';
import { Arena } from '@/core/problems/rules';
import { addTarget, USUAL, type BoardRules, type Targets } from '@/ui/board/rules';
import { piecesOf, sizeOf } from '@/ui/board/track';

const SIDE = { w: 'White', b: 'Black' } as const;
const list = (items: string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** The king, the queen, fairy pieces, and the smaller ones. */
const ORDER = [...'kqmcahglzrbnp'];

/** "White has king a1, grasshopper g1. Black has king a7." */
function words(fen: string): string {
  const pieces = [...piecesOf(fen)];
  return (['w', 'b'] as const).map((c) => {
    const kinds = ORDER.flatMap((t) => {
      const at = pieces.filter(([, code]) => code === c + t).map(([sq]) => sq).sort();
      return at.length ? [`${pieceName(t)}${at.length > 1 ? 's' : ''} ${list(at)}`] : [];
    });
    return `${SIDE[c]} has ${kinds.length ? kinds.join(', ') : 'no pieces'}.`;
  }).join(' ');
}

const bare = (san: string): string => san.replace(/\s*\(.*\)/, '').replace(/[x=+#!?.\s-]/g, '');

/** `played` counts the moves since the diagram: in a series the last one may do more than the others. */
export function problemRules(p: Problem, played: number): BoardRules {
  if (p.kind === 'proof') return USUAL;
  const arena = (fen: string) => new Arena(fen, p.twist);
  return {
    size: sizeOf(p.fen),
    grid: p.twist.grid,
    joined: p.twist.cylinder,
    moves(fen) {
      const a = arena(fen);
      const all: Targets = new Map();
      for (const m of allowed(p, a, played)) addTarget(all, a.name(fromOf(m)), a.name(toOf(m)), a.board[toOf(m)] !== 0, promoOf(m) ? LETTERS[promoOf(m)] : undefined);
      return all;
    },
    checked(fen) {
      const a = arena(fen);
      return a.inCheck() ? a.name(a.king[a.turn]) : null;
    },
    words,
    moveWords(fen, { from, to }) {
      const code = piecesOf(fen).get(to);
      if (!code) return '';
      const a = arena(fen);
      return `${SIDE[code[0] as 'w' | 'b']} ${pieceName(code[1])} ${from} to ${to}${a.isMate() ? ', checkmate' : a.inCheck() ? ', check' : ''}`;
    },
    read(fen, text): TypedMove {
      const a = arena(fen);
      const typed = bare(text.trim());
      const legal = allowed(p, a, played).map((m) => ({ from: a.name(fromOf(m)), to: a.name(toOf(m)), promotion: promoOf(m) ? LETTERS[promoOf(m)] : undefined, uci: a.uci(m), san: bare(a.san(m)) }));
      for (const same of [(x: string) => x === typed, (x: string) => x.toLowerCase() === typed.toLowerCase()]) {
        const [exact] = legal.filter((m) => same(m.san) || same(m.uci));
        if (exact) return { ok: true, from: exact.from, to: exact.to, promotion: exact.promotion };
        // A promotion without a piece: the board asks for it.
        const [open] = legal.filter((m) => m.promotion && (same(m.san.slice(0, -1)) || same(m.uci.slice(0, -1))));
        if (open) return { ok: true, from: open.from, to: open.to };
      }
      return { ok: false, problem: `${text.trim() || 'That'} is not a legal move here` };
    },
  };
}
