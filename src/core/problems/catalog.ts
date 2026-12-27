/** Kinds of composed problems: what they are called, what they ask for, and how a problem is written down in the data files. */
import { LETTERS, PIECE_NAMES } from './pieces';
import type { Twist } from './rules';
import type { ForcedKind, Goal, SharedKind } from './solve';

export type ProblemKind = ForcedKind | SharedKind | 'proof';
export type ProblemType = 'mate2' | 'mate3' | 'mate4' | 'help' | 'self' | 'reflex' | 'series' | 'proof' | 'pieces' | 'boards' | 'rules';

export interface Problem {
  /** Its type and a short name of its own, such as "mate2-k3x9q". */
  id: string;
  type: ProblemType;
  kind: ProblemKind;
  /** Moves as printed: 2.5 for a helpmate or a proof game that has one half-move more. */
  n: number;
  goal: Goal;
  twist: Twist;
  /** The diagram, with the side that moves first. For a proof game this is where the game has to end. */
  fen: string;
  /** The first move, or the whole line when there is only one. */
  line: string[];
  /** Estimated difficulty. */
  rating: number;
  /** Who made it, for famous ones. */
  source?: string;
}

export interface ProblemTypeInfo {
  id: ProblemType;
  name: string;
  /** What it asks for, in a line. */
  short: string;
  text: string;
  /** Something that helps with solving. */
  tip: string;
}

export const PROBLEM_TYPES: readonly ProblemTypeInfo[] = [
  { id: 'mate2', name: 'Mate in 2', short: 'White mates on move 2', text: 'White moves first and mates on the second move, whatever Black does. Only one first move works.', tip: 'It is rarely a check. Look at what Black can play now, and which of those moves have no mate yet.' },
  { id: 'mate3', name: 'Mate in 3', short: 'White mates on move 3', text: 'White moves first and mates on the third move at the latest, whatever Black does.', tip: 'Find the squares the king can flee to, and a quiet move that takes one away.' },
  { id: 'mate4', name: 'Mate in 4 and more', short: 'Long mates with few pieces', text: 'White moves first and mates in the number of moves given, whatever Black does.', tip: 'Think of the final picture first, then of the way there.' },
  { id: 'help', name: 'Helpmates', short: 'Both sides mate the black king', text: 'White and Black work together to mate the black king. Black moves first, unless the number of moves ends in a half. You play both sides.', tip: 'Picture a mate that the white pieces can reach in time. Black uses its moves to block squares or to get out of the way.' },
  { id: 'self', name: 'Selfmates', short: 'White makes Black give mate', text: 'White moves first and forces Black to mate the white king. Black would rather not.', tip: 'Take every move away from Black except the one that mates.' },
  { id: 'reflex', name: 'Reflexmates', short: 'Whoever can mate, must', text: 'A selfmate with one more rule: whoever can give mate in one has to do it, White too.', tip: 'Set up a position where Black has a mate. Black has to play it.' },
  { id: 'series', name: 'Series', short: 'One side moves again and again', text: 'One side makes all its moves in a row while the other side waits. Only the last of them may give check.', tip: 'Start with the end: which square does the piece have to reach, and which way there gives no check?' },
  { id: 'proof', name: 'Proof games', short: 'How did the game get here?', text: 'Exactly one game from the starting position reaches this diagram in the number of moves given. Play it, for both sides.', tip: 'Count the moves that you can see in the diagram. The ones left over belong to pieces that were captured or went home again.' },
  { id: 'pieces', name: 'Fairy pieces', short: 'Grasshoppers, nightriders and more', text: 'Problems with pieces that ordinary chess doesn’t have.', tip: 'Look at what each piece attacks before you look for the mate.' },
  { id: 'boards', name: 'Other boards', short: 'Smaller, or rolled up', text: 'Mates on boards of five or six squares each way, and on a cylinder whose left and right edges touch.', tip: 'On a small board every edge is close. On a cylinder there are only two of them.' },
  { id: 'rules', name: 'Other rules', short: 'Circe, Madrasi and others', text: 'The same pieces, with one rule changed.', tip: 'Go through the new rule for both sides. It gives defences as well as mates.' },
];

export const isProblemType = (id: string): id is ProblemType => PROBLEM_TYPES.some((t) => t.id === id);
export const problemType = (id: ProblemType): ProblemTypeInfo => PROBLEM_TYPES.find((t) => t.id === id)!;

// ---- rules in words -------------------------------------------------------------------------------------------

export const TWISTS: Record<keyof Twist, { name: string; text: string }> = {
  circe: { name: 'Circe', text: 'A captured piece comes back on its home square if that is empty. Rooks, bishops and knights come back on the home square that has the colour of the square they were captured on, pawns at the start of their file.' },
  andernach: { name: 'Andernach', text: 'A piece that captures changes sides. Kings don’t.' },
  madrasi: { name: 'Madrasi', text: 'Pieces of the same kind that attack each other can’t move, capture or give check. Kings are not affected.' },
  grid: { name: 'Grid chess', text: 'Every move has to cross a red line. A piece attacks nothing within its own field.' },
  cylinder: { name: 'Cylinder', text: 'The left and the right edge of the board touch. Pieces move straight on from one to the other.' },
};

export interface FairyPiece {
  letter: string;
  name: string;
  text: string;
}
const fairy = (letter: string, text: string): FairyPiece => ({ letter, name: PIECE_NAMES[LETTERS.indexOf(letter)], text });
export const FAIRY_PIECES: readonly FairyPiece[] = [
  fairy('g', 'Moves on the lines of a queen, but has to hop over one piece. It lands on the square right behind that piece.'),
  fairy('h', 'Makes knight moves, as many as it likes in one straight direction, until something is in the way.'),
  fairy('l', 'Leaps like a long knight: three squares one way and one to the side.'),
  fairy('z', 'Leaps like a wide knight: three squares one way and two to the side.'),
  fairy('m', 'Moves like a queen or a knight.'),
  fairy('c', 'Moves like a rook or a knight.'),
  fairy('a', 'Moves like a bishop or a knight.'),
];

/** Fairy pieces that stand in a diagram. */
export function fairyIn(fen: string): FairyPiece[] {
  const letters = fen.split(' ', 1)[0].toLowerCase();
  return FAIRY_PIECES.filter((p) => letters.includes(p.letter));
}
/** Changed rules of a problem. */
export const twistsOf = (t: Twist): { name: string; text: string }[] => (Object.keys(TWISTS) as (keyof Twist)[]).filter((k) => t[k]).map((k) => TWISTS[k]);

// ---- what a problem asks for --------------------------------------------------------------------------------

/** Half-moves from the diagram to the end. A selfmate ends with a move of Black. */
export const pliesOf = (p: Pick<Problem, 'kind' | 'n'>): number =>
  p.kind === 'direct' ? 2 * p.n - 1 : p.kind === 'series' ? p.n : p.kind === 'serieshelp' || p.kind === 'seriesself' ? p.n + 1 : Math.round(2 * p.n);

/** One side forces the goal, and the other one defends. */
export const isForced = (kind: ProblemKind): kind is ForcedKind => kind === 'direct' || kind === 'self' || kind === 'reflex';
export const isSeries = (kind: ProblemKind): boolean => kind.startsWith('series');

const moves = (n: number): string => `${n} move${n === 1 ? '' : 's'}`;
const half = (n: number): string => (Number.isInteger(n) ? String(n) : `${Math.floor(n)}½`);
const nth = (n: number): string => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

/** The task in short, such as "Helpmate in 2½". */
export function taskName(p: Pick<Problem, 'kind' | 'n' | 'goal'>): string {
  if (p.kind === 'direct') return `Mate in ${p.n}`;
  if (p.kind === 'self') return `Selfmate in ${p.n}`;
  if (p.kind === 'reflex') return `Reflexmate in ${p.n}`;
  if (p.kind === 'help') return `Helpmate in ${half(p.n)}`;
  if (p.kind === 'proof') return `Proof game in ${half(p.n)}`;
  if (p.kind === 'serieshelp') return `Series helpmate in ${p.n}`;
  if (p.kind === 'seriesself') return `Series selfmate in ${p.n}`;
  return `Series ${p.goal} in ${p.n}`;
}

/** The task in a sentence or two. */
export function taskText(p: Pick<Problem, 'kind' | 'n' | 'goal'>): string {
  const { n } = p;
  switch (p.kind) {
    case 'direct': return n === 1 ? 'White mates in one move.' : `White moves and mates in ${moves(n)}, whatever Black does.`;
    case 'self': return n === 1 ? 'White makes a move after which Black has to give mate.' : `White forces Black to give mate on move ${n}.`;
    case 'reflex': return `White forces Black to give mate${n === 1 ? ' at once' : ` on move ${n}`}. Whoever can mate has to do it.`;
    case 'help': return Number.isInteger(n) ? (n === 1 ? 'Black moves, then White mates. Both work together.' : `Black moves first and helps White to mate on move ${n}.`) : `White moves first, and Black helps White to mate with the ${nth(Math.ceil(n))} white move.`;
    case 'series': return `White makes ${moves(n)} in a row and ${p.goal === 'mate' ? 'mates' : 'stalemates Black'} with the last one.`;
    case 'serieshelp': return `Black makes ${moves(n)} in a row. Then White mates in one.`;
    case 'seriesself': return `White makes ${moves(n)} in a row. Then Black has to give mate.`;
    case 'proof': return Number.isInteger(n) ? `Find the game that ends here after ${moves(n)} of each side.` : `Find the game that ends here with the ${nth(Math.ceil(n))} move of White.`;
  }
}

/** How problem lovers write it: "#2", "h#2.5", "ser-=4". */
export function taskSymbol(p: Pick<Problem, 'kind' | 'n' | 'goal'>): string {
  const end = p.goal === 'mate' ? '#' : '=';
  const lead = { direct: '', self: 's', reflex: 'r', help: 'h', series: 'ser-', serieshelp: 'ser-h', seriesself: 'ser-s', proof: 'PG ' }[p.kind];
  return p.kind === 'proof' ? `${lead}${p.n.toFixed(1)}` : `${lead}${end}${p.n}`;
}

/** The number before a move, or nothing where the number before still counts. `i` counts from 0. */
export function numberAt(p: Pick<Problem, 'kind' | 'n'>, i: number): string {
  if (isSeries(p.kind)) return i < p.n ? `${i + 1}.` : '';
  // A helpmate begins with Black, so White's move at the start of one is the second half of move 1.
  const shift = p.kind === 'help' && !Number.isInteger(p.n) ? 1 : 0;
  if (i === 0) return shift ? '1...' : '1.';
  return (i + shift) % 2 ? '' : `${(i + shift) / 2 + 1}.`;
}

/** What tells the problems of one type apart: their length, their pieces, their rule. */
export function formOf(p: Problem): string {
  if (p.type === 'pieces') return fairyIn(p.fen).map((x) => x.name[0].toUpperCase() + x.name.slice(1)).slice(0, 1).join('');
  if (p.type === 'rules') return twistsOf(p.twist)[0]?.name ?? '';
  if (p.type === 'boards') return p.twist.cylinder ? TWISTS.cylinder.name : `${p.fen.split(' ', 1)[0].split('/').length} × ${p.fen.split(' ', 1)[0].split('/').length}`;
  if (p.type === 'series') return { series: p.goal === 'mate' ? 'Mate' : 'Stalemate', serieshelp: 'Helpmate', seriesself: 'Selfmate' }[p.kind as 'series'];
  return `In ${half(p.n)}`;
}

// ---- the data files --------------------------------------------------------------------------------------------

export interface ProblemIndex {
  version: number;
  total: number;
  types: Record<ProblemType, { n: number; picture: string }>;
}

const SPEC = /^(pg|ser-h|ser-s|ser-|[hsr]?)([#=]?)([\d.]+)$/;
const KIND: Record<string, ProblemKind> = { '': 'direct', s: 'self', r: 'reflex', h: 'help', 'ser-': 'series', 'ser-h': 'serieshelp', 'ser-s': 'seriesself', pg: 'proof' };

/** A problem as one line: name, pieces, side to move, task, rule, moves, rating, source. */
export function writeProblem(p: Problem): string {
  const [rows, turn] = p.fen.split(' ');
  const lead = Object.keys(KIND).find((k) => KIND[k] === p.kind)!;
  const spec = `${lead}${p.kind === 'proof' ? '' : p.goal === 'mate' ? '#' : '='}${p.n}`;
  return [p.id.slice(p.type.length + 1), rows, turn, spec, Object.keys(p.twist).join(' '), p.line.join(' '), p.rating, ...(p.source ? [p.source] : [])].join('|');
}

export function readProblem(type: ProblemType, text: string): Problem {
  const [name, rows, turn, spec, twist, line, rating, source] = text.split('|');
  const [, lead, end, n] = SPEC.exec(spec) ?? [];
  if (!(lead in KIND) || !rating) throw new Error(`Bad problem "${text}"`);
  return {
    id: `${type}-${name}`, type, kind: KIND[lead], n: Number(n), goal: end === '=' ? 'stalemate' : 'mate', twist: Object.fromEntries(twist.split(' ').filter(Boolean).map((k) => [k, true])),
    fen: `${rows} ${turn} - - 0 1`, line: line.split(' '), rating: Number(rating), ...(source ? { source } : {}),
  };
}

/** The type in the id of a problem, or null for something else. */
export function typeOfId(id: string): ProblemType | null {
  const type = id.slice(0, id.lastIndexOf('-'));
  return isProblemType(type) ? type : null;
}
