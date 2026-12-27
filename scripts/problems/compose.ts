/**
 * Composes chess problems: starts from a position by chance, changes one man at a time, and keeps what makes the problem better.
 * Only positions with exactly one solution count. A call works on one recipe for some seconds and writes one problem per line:
 *
 *   npx tsx scripts/problems/compose.ts direct2 120 1 > direct2-1.jsonl
 */
import { Arena, BLACK, colorOf, fromOf, KING, kindOf, LETTERS, PAWN, promoOf, QUEEN, toOf, type Twist, type Undo } from '../../src/core/problems/rules';
import { Force, helpLines, seriesLines, type ForcedKind, type Goal } from '../../src/core/problems/solve';
import { RECIPES } from './recipes';

const [name, seconds, seed] = process.argv.slice(2);
const recipe = RECIPES[name];
if (!recipe) throw new Error(`Unknown recipe "${name}"`);

let state = (Number(seed) * 7_368_787 + 12_345) % 2_147_483_647;
const rnd = (): number => (state = (state * 48_271) % 2_147_483_647) / 2_147_483_647;
const int = (n: number): number => Math.floor(rnd() * n);
const pick = (letters: string): number => { const c = letters[int(letters.length)]; return LETTERS.indexOf(c.toLowerCase()) + (c === c.toLowerCase() ? BLACK : 0); };

const FILES = recipe.files ?? 8;
const RANKS = recipe.ranks ?? 8;
const SIZE = FILES * RANKS;
const twist: Twist = recipe.twist ?? {};
const goal: Goal = recipe.goal ?? 'mate';
/** Who begins: Black in a helpmate of full moves and in a series for help. */
const blackBegins = recipe.kind === 'serieshelp' || (recipe.kind === 'help' && Number.isInteger(recipe.n));

type Board = Uint8Array;

/** One side forces the goal against the other. */
const forced = recipe.kind === 'direct' || recipe.kind === 'self' || recipe.kind === 'reflex';

function fenOf(board: Board, turn = blackBegins ? 'b' : 'w'): string {
  const rows: string[] = [];
  for (let r = RANKS - 1; r >= 0; r--) {
    let row = '';
    let gap = 0;
    for (let f = 0; f < FILES; f++) {
      const code = board[r * FILES + f];
      if (!code) { gap++; continue; }
      if (gap) row += gap;
      gap = 0;
      const c = LETTERS[kindOf(code)];
      row += code & BLACK ? c : c.toUpperCase();
    }
    rows.push(gap ? row + gap : row);
  }
  return `${rows.join('/')} ${turn} - - 0 1`;
}

// ---- could this position come from a game? -------------------------------------------------------------------

/** Fewest captures that bring pawns from their home squares to where they stand, or Infinity. Columns keep their order. */
function captures(pawns: { file: number; steps: number }[]): number {
  const sorted = [...pawns].sort((a, b) => a.file - b.file);
  let best = new Array<number>(FILES + 1).fill(0);
  for (const p of sorted) {
    const next = new Array<number>(FILES + 1).fill(Infinity);
    for (let origin = 0; origin < FILES; origin++) {
      const away = Math.abs(origin - p.file);
      if (away <= p.steps) next[origin + 1] = Math.min(next[origin + 1], best[origin] + away);
    }
    for (let i = 1; i <= FILES; i++) next[i] = Math.min(next[i], next[i - 1]);
    next[0] = Infinity;
    best = next;
  }
  return best[FILES];
}

const LIMIT: Record<string, number> = { q: 1, r: 2, b: 2, n: 2, p: 8 };

function possible(board: Board): boolean {
  for (const side of [0, BLACK]) {
    const counts = new Map<number, number>();
    const bishops = new Set<number>();
    const pawns: { file: number; steps: number }[] = [];
    let own = 0;
    let theirs = 0;
    for (let sq = 0; sq < SIZE; sq++) {
      const code = board[sq];
      if (!code) continue;
      if ((code & BLACK) !== side) { theirs++; continue; }
      own++;
      const kind = kindOf(code);
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
      const rank = Math.floor(sq / FILES);
      const file = sq % FILES;
      if (LETTERS[kind] === 'b') {
        if (bishops.has((rank + file) % 2)) return false;
        bishops.add((rank + file) % 2);
      }
      if (kind === PAWN) {
        const steps = side ? RANKS - 2 - rank : rank - 1;
        if (steps < 0 || steps > RANKS - 3) return false;
        pawns.push({ file, steps });
      }
    }
    for (const [kind, n] of counts) if (n > (LIMIT[LETTERS[kind]] ?? 2)) return false;
    if (own > 16 || pawns.length > FILES || captures(pawns) > 16 - theirs) return false;
  }
  return true;
}

// ---- making and changing positions ------------------------------------------------------------------------------

const fits = (code: number, sq: number): boolean => kindOf(code) !== PAWN || (sq >= FILES && sq < SIZE - FILES);

function put(board: Board, code: number): void {
  for (let i = 0; i < 200; i++) {
    const sq = int(SIZE);
    if (!board[sq] && fits(code, sq)) {
      board[sq] = code;
      return;
    }
  }
}

function fresh(): Board {
  const board = new Uint8Array(SIZE);
  put(board, KING);
  put(board, KING + BLACK);
  const [a, b, c, d] = recipe.men;
  for (let i = a + int(b - a + 1); i > 0; i--) put(board, pick(recipe.white));
  for (let i = c + int(d - c + 1); i > 0; i--) put(board, pick(recipe.black));
  return board;
}

const men = (board: Board, side: number): number[] => { const out: number[] = []; for (let sq = 0; sq < SIZE; sq++) if (board[sq] && (board[sq] & BLACK) === side) out.push(sq); return out; };

function change(board: Board): Board {
  const next = board.slice();
  const side = rnd() < 0.5 ? 0 : BLACK;
  const own = men(next, side);
  const others = own.filter((sq) => kindOf(next[sq]) !== KING);
  const [least, most] = side ? recipe.men.slice(2) : recipe.men;
  const pool = side ? recipe.black : recipe.white;
  const dice = rnd();
  if (dice < 0.55 || !others.length) {
    // One man goes elsewhere, often close by.
    const from = own[int(own.length)];
    const code = next[from];
    next[from] = 0;
    if (rnd() < 0.5) {
      const near = [-1, 1, -FILES, FILES, -FILES - 1, -FILES + 1, FILES - 1, FILES + 1].map((d) => from + d).filter((sq) => sq >= 0 && sq < SIZE && !next[sq] && Math.abs((sq % FILES) - (from % FILES)) <= 1 && fits(code, sq));
      if (near.length) {
        next[near[int(near.length)]] = code;
        return next;
      }
    }
    put(next, code);
  } else if (dice < 0.7) {
    const sq = others[int(others.length)];
    const code = pick(pool);
    if (fits(code, sq)) next[sq] = code;
  } else if (dice < 0.85) {
    if (others.length < most) put(next, pick(pool));
  } else if (others.length > least) next[others[int(others.length)]] = 0;
  return next;
}

// ---- judging ------------------------------------------------------------------------------------------------------

/** How many men this problem may have before each one more counts against it. A new taste for every start, so that not all look alike. */
let roomy = 6;

interface Verdict {
  score: number;
  /** There is at least one solution, perhaps too many. */
  solved?: boolean;
  /** Only sound problems have a solution: the key, or the whole line when both sides help. */
  line?: string[];
  /** Points of difficulty on top of what the kind and the length say. */
  extra?: number;
  /** What is nice about it. */
  notes?: string[];
}
const BAD: Verdict = { score: -Infinity };

const flights = (a: Arena): number => {
  // Squares the black king can step to, with Black to move.
  const turn = a.turn;
  a.turn = 1;
  const n = a.legal().filter((m) => fromOf(m) === a.king[1]).length;
  a.turn = turn;
  return n;
};

/** For kinds where Black has to mate: how close the best first move comes to leaving nothing but mates. */
function nearly(a: Arena): number {
  let best = -1;
  for (const m of a.legal()) {
    const u = a.play(m);
    const replies = a.legal();
    let [mates, checks] = [0, 0];
    for (const r of replies) {
      const v = a.play(r);
      if (a.inCheck()) {
        checks++;
        if (!a.hasMove()) mates++;
      }
      a.undo(v);
    }
    if (replies.length) best = Math.max(best, (mates + checks * 0.2) / replies.length - 0.03 * replies.length);
    a.undo(u);
  }
  return best;
}

/** How many moves Black would have, if it were Black's turn. */
function mobility(a: Arena): number {
  const turn = a.turn;
  a.turn = 1;
  const n = a.legal().length;
  a.turn = turn;
  return n;
}

function judgeForced(a: Arena, units: number, n: number): Verdict {
  // One move before the end a series that forces mate is a selfmate.
  const kind = recipe.kind === 'seriesself' ? 'self' : (recipe.kind as ForcedKind);
  const force = new Force(a, kind, goal);
  if (n > 1 && force.wins(n - 1)) return { score: -8 };
  const keys = force.winning(n, 3);
  // Problems grow best from positions in which Black can do little.
  const seed = n < recipe.n ? mobility(a) * 0.3 : 0;
  if (!keys.length) return { score: -9 + (kind === 'self' && n === 1 ? 3 * nearly(a) : 0) - seed };
  if (keys.length > 1) return { score: -1 - keys.length - seed, solved: true };
  const [key] = keys;
  const legal = a.legal();
  const from = fromOf(key);
  const to = toOf(key);
  const piece = kindOf(a.board[from]);
  const capture = a.board[to] !== 0;
  const notes: string[] = [];
  let score = 6;
  let extra = 0;
  const before = flights(a);
  // First moves that fail to a single reply.
  let tries = 0;
  for (const m of legal) {
    if (m === key) continue;
    const u = a.play(m);
    if (!a.inCheck() && force.refutations(n - 1).length === 1) tries++;
    a.undo(u);
  }
  const u = a.play(key);
  const check = a.inCheck();
  const after = flights(a);
  const attacked = a.attacked(to, 1);
  const replies = a.legal();
  const answers = new Map<number, number>();
  let duals = 0;
  let threat: number | null = null;
  if (kind === 'direct') {
    if (!check) {
      a.turn = 0;
      const { ep } = a;
      a.ep = -1;
      const again = new Force(a, 'direct', goal).winning(n - 1, 1);
      threat = again[0] ?? null;
      a.ep = ep;
      a.turn = 1;
    }
    for (const r of replies) {
      const v = a.play(r);
      const wins = force.winning(n - 1, 3);
      a.undo(v);
      if (threat !== null && wins.includes(threat)) continue;
      if (wins.length > 1) duals++;
      else answers.set(wins[0], (answers.get(wins[0]) ?? 0) + 1);
    }
  } else {
    // How many different ways Black has to give the mate he doesn't want to give.
    for (const r of replies) answers.set(r, 1);
  }
  a.undo(u);
  const lines = answers.size + (threat === null ? 0 : 1);
  score += Math.min(lines, kind === 'direct' ? 7 : 3) * 1.1 - duals * 0.7;
  // Loud first moves are ugly in a directmate, and part of the game when Black has to be forced to mate.
  const loud = kind === 'direct' ? 1 : 0.3;
  if (check) { score -= 5 * loud; extra -= 150 * loud; }
  if (capture) { score -= 3 * loud; extra -= 80 * loud; }
  if (after > before) { score += 1.4 * (after - before); extra += 70; notes.push('flight'); }
  if (after < before) { score -= 1.1 * (before - after); extra -= 30; }
  if (attacked && !capture && kind === 'direct') { score += 1.3; extra += 60; notes.push('sacrifice'); }
  if (threat === null && !check && kind === 'direct') { score += 1; extra += 80; notes.push('zugzwang'); }
  const promo = promoOf(key);
  if (promo && promo !== QUEEN) { score += 2.5; extra += 120; notes.push('underpromotion'); }
  if (piece === KING) { score += 0.8; extra += 40; }
  if (piece === QUEEN) extra -= 40;
  score += Math.min(tries, 6) * 0.35;
  extra += Math.min(tries, 8) * 28 + (legal.length - 25) * 5 + (units - 7) * 12 + Math.min(lines, 8) * 10;
  if (lines < 2 && kind === 'direct') score -= 4;
  score -= Math.max(0, units - roomy) * 0.45 + seed;
  return { score, solved: true, line: [a.uci(key)], extra, notes };
}

/** How the mated king's squares are covered: 0 for a pure mate, one more for every square that is covered twice. */
function waste(a: Arena): number {
  const king = a.king[1];
  let extra = 0;
  const black = a.board[king];
  a.board[king] = 0;
  for (const sq of a.shape.leaps[KING][king]) {
    const own = a.board[sq] !== 0 && colorOf(a.board[sq]) === 1;
    const covered = a.attacked(sq, 0);
    if (own && covered) extra++;
  }
  a.board[king] = black;
  return extra;
}

function judgeShared(a: Arena, units: number, n: number): Verdict {
  const { kind } = recipe;
  const plies = kind === 'help' ? Math.round(n * 2) : n;
  const find = (length: number, limit: number): number[][] => (kind === 'help' ? helpLines(a, length, goal, limit)
    : seriesLines(a, length, kind === 'series' ? 'direct' : kind === 'serieshelp' ? 'help' : 'self', goal, limit));
  // Every shorter length counts, not only the next one: a king that steps back and forth fills up two moves.
  const step = kind === 'help' ? 2 : 1;
  for (let shorter = plies - step; shorter > 0; shorter -= step) if (find(shorter, 1).length) return { score: -8 };
  const found = find(plies, 3);
  if (found.length !== 1) return { score: found.length ? -2 - found.length : -9, solved: found.length > 0 };
  const [line] = found;
  const notes: string[] = [];
  let score = 6;
  let extra = 0;
  const undo: Undo[] = [];
  const text: string[] = [];
  const movers = new Set<number>();
  const at = new Map<number, number>();
  let taken = 0;
  let branches = 0;
  line.forEach((m, i) => {
    const from = fromOf(m);
    const to = toOf(m);
    const id = at.get(from) ?? from;
    if (at.has(from) && at.get(from) === to) notes.push('switchback');
    at.delete(from);
    at.set(to, id);
    movers.add(id);
    if (a.board[to]) taken++;
    branches += a.pseudo().length;
    const promo = promoOf(m);
    if (promo && promo !== QUEEN) { score += 1.6; extra += 90; notes.push('underpromotion'); } else if (promo) score += 0.4;
    text.push(a.uci(m));
    undo.push(a.play(m));
    if (kind.startsWith('series') && i < n - 1) a.pass();
    if (kind === 'help' && i < line.length - 1 && a.inCheck()) { score -= 0.8; extra -= 40; }
  });
  if (goal === 'mate' && kind !== 'seriesself') {
    const w = waste(a);
    if (!w) { score += 1.5; notes.push('pure'); } else score -= w * 0.4;
    // Every white officer should take part in the mate. One that can go without harm is idle.
    let idle = 0;
    for (let sq = 0; sq < SIZE; sq++) {
      const code = a.board[sq];
      if (!code || colorOf(code) === 1 || kindOf(code) === KING) continue;
      a.board[sq] = 0;
      if (a.isMate()) idle++;
      a.board[sq] = code;
    }
    score -= idle * 0.9;
  }
  // Taken back in the opposite order, with the turns that were passed.
  for (let i = line.length - 1; i >= 0; i--) {
    if (kind.startsWith('series') && i < n - 1) a.pass();
    a.undo(undo[i]);
  }
  score += (movers.size - 1) * 0.6 - taken * 0.9 - Math.max(0, units - roomy + 1) * 0.5;
  extra += (movers.size - 2) * 25 + (branches / line.length - 12) * 9 + (units - 5) * 15 - taken * 15;
  return { score, solved: true, line: text, extra, notes: [...new Set(notes)] };
}

const seen = new Map<string, Verdict>();

function judge(board: Board, n = recipe.n): Verdict {
  if (!possible(board)) return BAD;
  if (recipe.must && ![...board].some((c) => c && recipe.must!.includes(LETTERS[kindOf(c)]))) return BAD;
  const fen = fenOf(board);
  const id = `${n} ${fen}`;
  const known = seen.get(id);
  if (known) return known;
  const a = new Arena(fen, twist);
  if (a.king[0] < 0 || a.king[1] < 0 || a.inCheck(0) || a.inCheck(1)) return BAD;
  const units = board.reduce((k, c) => k + (c ? 1 : 0), 0);
  const v = forced || (recipe.kind === 'seriesself' && n === 1) ? judgeForced(a, units, n) : judgeShared(a, units, n);
  if (seen.size > 50_000) seen.clear();
  seen.set(id, v);
  return v;
}

/** Takes away every man that the problem does as well without. */
function trim(board: Board, v: Verdict): [Board, Verdict] {
  for (let again = true; again;) {
    again = false;
    for (let sq = 0; sq < SIZE; sq++) {
      if (!board[sq] || kindOf(board[sq]) === KING) continue;
      const less = board.slice();
      less[sq] = 0;
      const w = judge(less);
      if (w.line && w.score >= v.score - 0.3) {
        [board, v] = [less, w];
        again = true;
      }
    }
  }
  return [board, v];
}

/** The boards from which one man of a side could have come to this one with a quiet move. */
function before(board: Board, side: 0 | 1): Board[] {
  const out: Board[] = [];
  for (const to of men(board, side ? BLACK : 0)) {
    const code = board[to];
    for (let from = 0; from < SIZE; from++) {
      if (board[from] || !fits(code, from)) continue;
      const b = board.slice();
      b[to] = 0;
      b[from] = code;
      const a = new Arena(fenOf(b, side ? 'b' : 'w'), twist);
      if (a.inCheck((side ^ 1) as 0 | 1)) continue;
      if (a.legal().some((m) => fromOf(m) === from && toOf(m) === to && !promoOf(m))) out.push(b);
    }
  }
  return out;
}

const shuffled = <T>(list: T[]): T[] => { for (let i = list.length - 1; i > 0; i--) { const j = int(i + 1); [list[i], list[j]] = [list[j], list[i]]; } return list; };

/** A problem one move longer: takes back a move of each side, or one of the only side that moves in a series. */
function longer(board: Board, n: number): [Board, Verdict] | null {
  let best: [Board, Verdict] | null = null;
  let tests = 0;
  const until = Math.min(deadline, performance.now() + 6000);
  const consider = (b: Board): boolean => {
    const v = judge(b, n);
    if (v.solved && v.score > (best?.[1].score ?? -Infinity)) best = [b, v];
    // A sound one is hard to beat when both sides help, and each test takes long.
    return ++tests > 160 || performance.now() > until || (!forced && best !== null && best[1].line !== undefined && tests > 12);
  };
  if (recipe.kind.startsWith('series')) {
    for (const b of shuffled(before(board, blackBegins ? 1 : 0))) if (consider(b)) return best;
    return best;
  }
  // The second side moved last.
  const [second, begins]: (0 | 1)[] = blackBegins ? [0, 1] : [1, 0];
  for (const b of shuffled(before(board, second))) {
    // Whatever Black does here has to lead to the shorter problem.
    if (forced && !new Force(new Arena(fenOf(b, 'b'), twist), recipe.kind as ForcedKind, goal).holds(n - 1)) continue;
    for (const w of shuffled(before(b, begins)).slice(0, forced ? 40 : 6)) if (consider(w)) return best;
  }
  return best;
}

/** Changes the board while that makes the problem better, and now and then when it doesn't. */
function improve(board: Board, v: Verdict, n: number, patience: number): [Board, Verdict] {
  let still = 0;
  let heat = 0.8;
  while (still < patience && performance.now() < deadline) {
    const next = change(board);
    const w = judge(next, n);
    heat *= 0.992;
    if (w.score > v.score || (w.score > -Infinity && rnd() < Math.exp((w.score - v.score) / heat))) {
      if (w.score > v.score) still = 0;
      [board, v] = [next, w];
    } else still++;
    // Nothing in sight: better to begin again.
    if (still > patience / 3 && !v.solved) break;
  }
  return [board, v];
}

const deadline = performance.now() + Number(seconds) * 1000;
const written = new Set<string>();
/** Problems of this length can be found by chance. Longer ones grow from them. */
const seedling = Math.min(recipe.n, { direct: 2, self: 1, reflex: 1, help: 1 + (recipe.n % 1), series: 3, serieshelp: 2, seriesself: 1 }[recipe.kind]);
/** A good seed is rare, so more than one problem grows from it. */
const PATIENCE = recipe.n > 2 ? 50 : 100;
const ROUNDS = seedling === recipe.n ? 1 : 6;
let made = 0;
while (performance.now() < deadline) {
  roomy = 5 + int(7);
  let board = fresh();
  let v = judge(board, seedling);
  // Where both sides help, most positions have no solution at all, and one that has is worth waiting for.
  for (let i = 0; i < 150 && (forced || recipe.kind === 'seriesself' ? v.score === -Infinity : !v.solved) && performance.now() < deadline; i++) v = judge((board = fresh()), seedling);
  [board, v] = improve(board, v, seedling, recipe.kind === 'self' || recipe.kind === 'seriesself' ? 900 : recipe.kind === 'reflex' ? 400 : !forced ? PATIENCE : seedling === recipe.n ? 260 : 120);
  for (let round = 0; round < ROUNDS && v.solved && performance.now() < deadline; round++) {
    let grown: [Board, Verdict] | null = [board, v];
    for (let n = seedling + 1; n <= recipe.n && grown; n++) {
      grown = longer(grown[0], n);
      if (grown && n === recipe.n) grown = improve(...grown, n, 60);
    }
    if (round < ROUNDS - 1) {
      // Something else around the same idea for the next round.
      const near = improve(change(board), v, seedling, 25);
      if (judge(near[0], seedling).solved) [board, v] = [near[0], judge(near[0], seedling)];
    }
    if (!grown?.[1].line) continue;
    const [done, w] = trim(...grown);
    const fen = fenOf(done);
    if (w.score < 6 || written.has(fen)) continue;
    written.add(fen);
    made++;
    process.stdout.write(`${JSON.stringify({ recipe: name, fen, line: w.line, score: Math.round(w.score * 10) / 10, extra: Math.round(w.extra ?? 0), notes: w.notes })}\n`);
  }
}
process.stderr.write(`${name} ${seed}: ${made}\n`);
