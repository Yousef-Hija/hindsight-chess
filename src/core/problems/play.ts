/** Solving a problem on the board: judging a move, choosing a defence, and going through all variations afterwards. */
import { isForced, isSeries, type Problem } from './catalog';
import { Arena, fromOf, promoOf, toOf } from './rules';
import { Force, goalMove } from './solve';

export interface Named {
  uci: string;
  san: string;
}

export interface Judgement {
  /** The move keeps the goal in reach, or has reached it. */
  right: boolean;
  /** Nothing is left to do for the reader once the reply is on the board. */
  over: boolean;
  /** What the other side plays: the best defence, or the move that refutes a wrong one. Null if there is none. */
  reply: Named | null;
}

export interface Reply extends Named {
  /** This reply ends the problem: Black mates, as White wanted. */
  over: boolean;
  /** Moves that go on from here, the shortest way first. */
  answers: Named[];
}

export interface Expansion {
  /** The attacker's moves that lead to the goal, if it is the attacker's turn. */
  answers: Named[];
  /** What the attacker would play next if the defender could pass. */
  threat: Named | null;
  replies: Reply[];
}

/** The position after some moves. In a series the same side moves on. */
export function arenaAt(p: Problem, moves: readonly string[]): Arena {
  const a = new Arena(p.fen, p.twist);
  moves.forEach((uci, i) => {
    const m = a.read(uci);
    if (m === null) throw new Error(`${uci} is not possible in ${a.fen()}`);
    a.play(m);
    if (isSeries(p.kind) && i < p.n - 1) a.pass();
  });
  return a;
}

const named = (a: Arena, m: number): Named => ({ uci: a.uci(m), san: a.san(m) });
const forceOf = (p: Problem, a: Arena): Force => new Force(a, isForced(p.kind) ? p.kind : 'self', p.goal);

/** Moves of the attacker still to come after `moves`, in a problem where one side forces the goal. */
const leftAfter = (p: Problem, moves: number): number => p.n - Math.ceil(moves / 2);

/** What the attacker threatens: a move that would lead to the goal if the defender did nothing. */
function threatOf(a: Arena, force: Force, left: number): number | null {
  if (left < 1 || a.inCheck()) return null;
  const { ep } = a;
  a.pass();
  const [m] = force.winning(left, 1);
  a.pass();
  a.ep = ep;
  return m ?? null;
}

/** Judges the attacker's latest move. `turn` picks another defence when the same position comes up again. */
export function judge(p: Problem, moves: readonly string[], turn = 0): Judgement {
  const a = arenaAt(p, moves);
  const force = forceOf(p, a);
  const left = leftAfter(p, moves.length);
  const refutation = force.refute(left);
  if (refutation !== undefined) return { right: false, over: false, reply: refutation === null ? null : named(a, refutation) };
  if (p.kind === 'direct' && (p.goal === 'mate' ? a.isMate() : a.isStalemate())) return { right: true, over: true, reply: null };
  // In a reflexmate Black has to mate if it can.
  const must = p.kind === 'reflex' ? goalMove(a, 'mate') : null;
  if (must !== null) return { right: true, over: true, reply: named(a, must) };
  const threat = p.kind === 'direct' ? threatOf(a, force, left) : null;
  const options = a.legal().map((m) => {
    const u = a.play(m);
    const over = p.kind !== 'direct' && a.isMate();
    const far = over ? 0 : force.distance(left);
    const answers = over ? [] : force.winning(far, 3);
    a.undo(u);
    return { m, over, far, answers };
  });
  // The longest way, then one with a single answer that is not the threat, then an answer that few other replies share.
  const far = Math.max(...options.map((o) => o.far));
  const shared = (o: (typeof options)[number]): number => options.filter((x) => x.answers.length === 1 && x.answers[0] === o.answers[0]).length;
  const score = (o: (typeof options)[number]): number => (o.answers.length === 1 ? 100 : 0) + (threat !== null && o.answers.includes(threat) ? -200 : 0) - shared(o);
  const long = options.filter((o) => o.far === far).sort((x, y) => score(y) - score(x));
  const best = long.filter((o) => score(o) >= score(long[0]) - 1);
  const pick = best[turn % best.length];
  return { right: true, over: pick.over, reply: named(a, pick.m) };
}

/** Everything that can happen from here on when the attacker plays right. */
export function expand(p: Problem, moves: readonly string[]): Expansion {
  const a = arenaAt(p, moves);
  const force = forceOf(p, a);
  const left = leftAfter(p, moves.length);
  const shortest = (): Named[] => {
    const far = force.distance(left);
    return far === Infinity ? [] : force.winning(far, 4).map((m) => named(a, m));
  };
  if (moves.length % 2 === 0) return { answers: shortest(), threat: null, replies: [] };
  const threat = p.kind === 'direct' ? threatOf(a, force, left) : null;
  let first: Named | null = null;
  if (threat !== null) {
    a.pass();
    first = named(a, threat);
    a.pass();
  }
  const must = p.kind === 'reflex' ? goalMove(a, 'mate') : null;
  const replies = a.legal().map((m): Reply => {
    const move = named(a, m);
    const u = a.play(m);
    const over = p.kind !== 'direct' && a.isMate();
    const answers = over ? [] : shortest();
    a.undo(u);
    return { ...move, over, answers };
  });
  return { answers: [], threat: first, replies: must === null ? replies : replies.filter((r) => r.over) };
}

/** First moves that fail to exactly one reply, and that reply. */
export function nearMisses(p: Problem, most = 4): { move: Named; reply: Named }[] {
  const a = new Arena(p.fen, p.twist);
  const force = forceOf(p, a);
  const out: { move: Named; reply: Named }[] = [];
  for (const m of a.legal()) {
    if (a.uci(m) === p.line[0]) continue;
    const move = named(a, m);
    const u = a.play(m);
    const against = a.inCheck() ? [] : force.refutations(p.n - 1);
    if (against.length === 1) out.push({ move, reply: named(a, against[0]) });
    a.undo(u);
    if (out.length >= most) break;
  }
  return out;
}

/** Moves that the rules of the problem allow here. `played` counts the moves since the diagram. */
export function allowed(p: Problem, a: Arena, played: number): number[] {
  const all = a.legal();
  if (p.kind === 'reflex') {
    // Whoever can mate has to.
    const mates = all.filter((m) => {
      const u = a.play(m);
      const mate = a.isMate();
      a.undo(u);
      return mate;
    });
    return mates.length ? mates : all;
  }
  if (!isSeries(p.kind) || played >= p.n - 1) return all;
  // Within a series nobody gives check.
  return all.filter((m) => {
    const u = a.play(m);
    const check = a.inCheck();
    a.undo(u);
    return !check;
  });
}

/** Whether the last move of a problem without a defence has reached the goal. `a` is the position after it. */
export function reached(p: Problem, a: Arena): boolean {
  if (p.kind !== 'seriesself') return p.goal === 'mate' ? a.isMate() : a.isStalemate();
  const replies = a.legal();
  return replies.length > 0 && replies.every((r) => {
    const u = a.play(r);
    const mate = a.isMate();
    a.undo(u);
    return mate;
  });
}

export { fromOf, promoOf, toOf };
