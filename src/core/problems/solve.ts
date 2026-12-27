/**
 * Solves chess problems. Two families: in the first, one side forces the goal against any defence (directmate, selfmate, reflexmate).
 * In the second, there is no defence and every way to the goal is listed (helpmate and series).
 */
import type { Arena, Color } from './rules';

export type Goal = 'mate' | 'stalemate';
export type ForcedKind = 'direct' | 'self' | 'reflex';
export type SharedKind = 'help' | 'series' | 'serieshelp' | 'seriesself';

/** The side to move has reached its end: mated or stalemated. */
const atGoal = (a: Arena, goal: Goal): boolean => (goal === 'mate' ? a.isMate() : a.isStalemate());

/** A move that reaches the goal at once, or null. */
export function goalMove(a: Arena, goal: Goal): number | null {
  const side = a.turn;
  for (const m of a.pseudo()) {
    if (goal === 'mate' && !a.mightCheck(m)) continue;
    const u = a.play(m);
    // The cheap questions first: most moves give no check.
    const hit = (goal === 'mate') === a.inCheck() && !a.inCheck(side) && !a.hasMove();
    a.undo(u);
    if (hit) return m;
  }
  return null;
}

const REMEMBER = 400_000;

/** One side tries to force the goal in a number of moves, whatever the other side plays. */
export class Force {
  private readonly seen = new Map<number, boolean>();
  /** Replies that refuted something before, tried first. */
  private readonly strong = new Map<number, number>();

  constructor(readonly a: Arena, readonly kind: ForcedKind, readonly goal: Goal = 'mate') {}

  /** The attacker is to move and has `left` moves, this one included. */
  wins(left: number): boolean {
    const { a } = this;
    if (left < 1) return false;
    if (this.kind === 'direct' && left === 1) return goalMove(a, this.goal) !== null;
    const key = a.key() * 8 + left;
    const known = this.seen.get(key);
    if (known !== undefined) return known;
    const found = !this.mustMate() && this.winning(left, 1).length > 0;
    if (this.seen.size > REMEMBER) this.seen.clear();
    this.seen.set(key, found);
    return found;
  }

  /** In a reflexmate the attacker must mate if it can, and that spoils everything. */
  private mustMate(): boolean {
    return this.kind === 'reflex' && goalMove(this.a, 'mate') !== null;
  }

  /** The moves that force the goal within `left` moves, no more than `limit`. */
  winning(left: number, limit = Infinity): number[] {
    const { a } = this;
    const side = a.turn;
    const out: number[] = [];
    if (this.mustMate()) return out;
    for (const m of a.pseudo()) {
      const u = a.play(m);
      const ok = !a.inCheck(side) && this.holds(left - 1);
      a.undo(u);
      if (ok) {
        out.push(m);
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  /** The attacker has just moved and has `left` moves after this one: does every reply lead to the goal? */
  holds(left: number): boolean {
    return this.refute(left) === undefined;
  }

  /** A reply that spoils the attacker's plan, null if there is no reply at all where one is needed, or undefined if the plan works. */
  refute(left: number): number | null | undefined {
    const { a } = this;
    const side = a.turn;
    if (this.kind === 'direct') {
      if (left === 0) return atGoal(a, this.goal) ? undefined : (a.legal()[0] ?? null);
    } else if (this.kind === 'reflex' && goalMove(a, 'mate') !== null) return undefined;
    const replies = a.pseudo();
    const last = this.strong.get(left);
    if (last !== undefined) {
      const i = replies.indexOf(last);
      if (i > 0) [replies[0], replies[i]] = [replies[i], replies[0]];
    }
    let any = false;
    for (const r of replies) {
      const u = a.play(r);
      if (a.inCheck(side)) {
        a.undo(u);
        continue;
      }
      any = true;
      const ok = this.answered(left);
      a.undo(u);
      if (!ok) {
        this.strong.set(left, r);
        return r;
      }
    }
    // Without a reply the game is over: right for a directmate if this is the goal, wrong for the others.
    if (!any) return this.kind === 'direct' && atGoal(a, this.goal) ? undefined : null;
    return undefined;
  }

  /** The defender has replied: is the goal reached, or can the attacker still force it? */
  answered(left: number): boolean {
    if (this.kind !== 'direct' && this.a.isMate()) return true;
    return left > 0 && this.wins(left);
  }

  /** Every reply that spoils the plan. */
  refutations(left: number): number[] {
    const { a } = this;
    if (this.kind === 'reflex' && goalMove(a, 'mate') !== null) return [];
    if (this.kind === 'direct' && left === 0) return atGoal(a, this.goal) ? [] : a.legal();
    return a.legal().filter((r) => {
      const u = a.play(r);
      const ok = this.answered(left);
      a.undo(u);
      return !ok;
    });
  }

  /** How many moves the attacker needs from here, up to `most`. Infinity if that is not enough. */
  distance(most: number): number {
    for (let n = 1; n <= most; n++) if (this.wins(n)) return n;
    return Infinity;
  }
}

// ---- both sides together, and series ------------------------------------------------------------------------

/** Every way to the goal in exactly `plies` moves by turns, no more than `limit`. */
export function helpLines(a: Arena, plies: number, goal: Goal, limit = Infinity): number[][] {
  const out: number[][] = [];
  const line: number[] = [];
  const dead = new Set<number>();
  const walk = (left: number): boolean => {
    const key = a.key() * 16 + left;
    if (dead.has(key)) return false;
    const side = a.turn;
    let found = false;
    for (const m of a.pseudo()) {
      if (left === 1 && goal === 'mate' && !a.mightCheck(m)) continue;
      const u = a.play(m);
      line.push(m);
      if (left === 1) {
        if ((goal === 'mate') === a.inCheck() && !a.inCheck(side) && !a.hasMove()) {
          out.push([...line]);
          found = true;
        }
      } else if (!a.inCheck(side) && walk(left - 1)) found = true;
      line.pop();
      a.undo(u);
      if (out.length >= limit) return true;
    }
    if (!found && left > 1) dead.add(key);
    return found;
  };
  walk(plies);
  return out;
}

/**
 * Every way for the side to move to reach the goal with `n` moves in a row. Only the last one may give check.
 * `end` says what comes after them: nothing, one helping move of the other side that reaches the goal, or a reply that is forced to mate.
 */
export function seriesLines(a: Arena, n: number, end: 'direct' | 'help' | 'self', goal: Goal, limit = Infinity): number[][] {
  const out: number[][] = [];
  const line: number[] = [];
  const dead = new Set<number>();
  const side: Color = a.turn;
  const finish = (): boolean => {
    // The other side is to move.
    if (end === 'direct') {
      if (!atGoal(a, goal)) return false;
      out.push([...line]);
      return true;
    }
    if (end === 'help') {
      const before = out.length;
      const other = a.turn;
      for (const m of a.pseudo()) {
        if (goal === 'mate' && !a.mightCheck(m)) continue;
        const u = a.play(m);
        if ((goal === 'mate') === a.inCheck() && !a.inCheck(other) && !a.hasMove()) out.push([...line, m]);
        a.undo(u);
      }
      return out.length > before;
    }
    const replies = a.legal();
    const forced = replies.length > 0 && replies.every((r) => {
      const u = a.play(r);
      const mate = a.isMate();
      a.undo(u);
      return mate;
    });
    if (forced) out.push([...line, replies[0]]);
    return forced;
  };
  const walk = (left: number): boolean => {
    const key = a.key() * 16 + left;
    if (dead.has(key)) return false;
    let found = false;
    for (const m of a.pseudo()) {
      const u = a.play(m);
      line.push(m);
      if (!a.inCheck(side)) {
        if (left === 1) {
          if (finish()) found = true;
        } else if (!a.inCheck()) {
          const { ep } = a;
          a.pass();
          if (walk(left - 1)) found = true;
          a.pass();
          a.ep = ep;
        }
      }
      line.pop();
      a.undo(u);
      if (out.length >= limit) return true;
    }
    if (!found) dead.add(key);
    return found;
  };
  walk(n);
  return out;
}
