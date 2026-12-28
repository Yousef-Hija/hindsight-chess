/** The search of the puzzle page. It finds things by the words people use for them, not only by the names they have here. */
import { ENDING_GROUPS, ENDINGS, QUIZ } from '../endgames/catalog';
import { FAIRY_PIECES, PROBLEM_TYPES, TWISTS, type ProblemType } from '../problems/catalog';
import { GROUPS, THEMES, type ThemeInfo } from './themes';

export type DrillId = 'rated' | 'daily' | 'sprint' | 'survival' | 'battle' | 'mixes' | 'mistakes' | 'traps' | 'missed' | 'history';

export interface Entry<T> {
  item: T;
  /** The name it has on the page. */
  name: string;
  /** Other names. */
  also: string;
  /** What it says about itself. Counts least. */
  text: string;
}

/** Without accents, apostrophes and capitals, and with one spelling for British and American English. */
const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/defence/g, 'defense');
const single = (w: string): string => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1') : w);
/** Words that tell nothing apart. */
const IDLE = new Set(['a', 'an', 'and', 'chess', 'for', 'in', 'of', 'on', 'or', 'puzzle', 'puzzles', 'the', 'to', 'with']);
const wordsOf = (s: string): string[] => plain(s).split(/[^a-z0-9]+/).filter(Boolean);
/** The words that count, one after the other. */
const gist = (s: string): string[] => {
  const all = wordsOf(s);
  const told = all.filter((w) => !IDLE.has(w));
  return told.length ? told : all;
};

interface Cut { name: string[]; also: string[]; text: string[] }
const read = new WeakMap<object, Cut>();
const cut = <T>(e: Entry<T>): Cut => {
  let words = read.get(e);
  if (!words) read.set(e, (words = { name: gist(e.name), also: gist(e.also), text: gist(e.text) }));
  return words;
};

/** The last word may be cut short, because somebody is still typing it. */
const begins = (w: string, wanted: string): boolean => w.startsWith(wanted) || w.startsWith(single(wanted));
const inOrder = (words: readonly string[], wanted: readonly string[]): boolean =>
  words.some((_, i) => wanted.every((w, k) => words[i + k] !== undefined && (k < wanted.length - 1 ? single(words[i + k]) === single(w) : begins(words[i + k], w))));

/** How far an entry is from what was typed. Infinity when a word is nowhere in it. */
function distance(wanted: readonly string[], { name, also, text }: Cut): number {
  const all = (...lists: (readonly string[])[]): boolean => wanted.every((w) => lists.some((l) => l.some((x) => begins(x, w))));
  if (inOrder(name, wanted)) return 0;
  if (all(name)) return 1;
  if (inOrder(also, wanted)) return 2;
  if (all(name, also)) return 3;
  return all(name, also, text) ? 4 : Infinity;
}

/** Everything that has all the words, whole or begun, in any order. The closest come first. */
export function find<T>(entries: readonly Entry<T>[], query: string): T[] {
  const wanted = gist(query);
  if (!wanted.length) return [];
  return entries
    .map((e, i) => ({ e, i, far: distance(wanted, cut(e)) }))
    .filter((x) => x.far < Infinity)
    .sort((a, b) => a.far - b.far || a.i - b.i)
    .map((x) => x.e.item);
}

/** Other names of the themes. */
const ALSO: Record<string, string> = {
  mateIn1: 'checkmate one move', mateIn2: 'checkmate two moves', mateIn3: 'checkmate three moves', mateIn4: 'checkmate four moves', mateIn5: 'checkmate five six seven long mate 6 7 8',
  crushing: 'winning decisive advantage attack', advantage: 'better edge', material: 'gain piece pawn winning tactics', equality: 'draw hold equal equality defend defense survive escape rescue swindle',
  defensiveMove: 'defend defensive survive resource only move stop threat',
  fork: 'royal fork', pin: 'pinned absolute relative', discoveredAttack: 'discovery', discoveredCheck: 'discovery', deflection: 'deflect distraction', attraction: 'attraction lure magnet',
  capturingDefender: 'removal removing guard undermining', intermezzo: 'zwischenzug intermezzo intermediate', sacrifice: 'sac combination', queenSacrifice: 'sac', exchangeSacrifice: 'sac rook',
  greekGift: 'bishop sacrifice h7 h2', clearance: 'clear square line sacrifice', overloading: 'overloading overworked', interference: 'interfere block obstruction', xRayAttack: 'xray',
  trappedPiece: 'trap', hangingPiece: 'undefended unprotected loose free en prise', quietMove: 'calm silent', collinearMove: 'collinear', windmill: 'seesaw',
  backRankMate: 'backrank first rank', corridorMate: 'lane', smotheredMate: 'philidors legacy', anastasiaMate: 'classic named', arabianMate: 'classic named', bodenMate: 'classic named',
  epauletteMate: 'classic named epaulet shoulder', hookMate: 'classic named', operaMate: 'classic named', triangleMate: 'classic named', dovetailMate: 'dovetail', doubleBishopMate: 'bishop pair basic mate',
  twoRooksMate: 'ladder staircase lawnmower basic mate', queenRookMate: 'basic mate', queenBishopMate: 'basic mate', queenKnightMate: 'basic mate',
  openingTrap: 'early', attackingF2F7: 'f pawn early attack', middlegame: 'middle game', kingsideAttack: 'castled king short', queensideAttack: 'castled king long', exposedKing: 'castled king open unsafe',
  kingHunt: 'castled king chase',
  endgame: 'endings', pawnEndgame: 'ending king', pawnRace: 'ending', opposition: 'ending', zugzwang: 'ending', advancedPawn: 'ending passer advanced', rookEndgame: 'ending', bishopEndgame: 'ending', knightEndgame: 'ending',
  queenEndgame: 'ending', queenRookEndgame: 'ending heavy pieces',
  promotion: 'promote queening', underPromotion: 'promote knight rook bishop', castling: 'castle castled', stalemate: 'draw trick trap', perpetual: 'draw repetition threefold',
  master: 'titled masters', superGM: 'grandmaster champion elite',
};

export const THEME_ENTRIES: readonly Entry<ThemeInfo>[] = THEMES.map((t) => ({ item: t, name: t.name, also: ALSO[t.id] ?? '', text: `${t.what} ${GROUPS[t.group].name}` }));

const drill = (item: DrillId, name: string, also: string): Entry<DrillId> => ({ item, name, also, text: 'drill mode training' });
export const DRILL_ENTRIES: readonly Entry<DrillId>[] = [
  drill('rated', 'Rated puzzles', 'random mixed all level elo'),
  drill('daily', 'Puzzle of the day', 'daily today calendar'),
  drill('sprint', 'Sprint', 'rush storm timed timer clock minutes speed fast blitz'),
  drill('survival', 'Survival', 'rush streak endless lives strikes'),
  drill('battle', 'Battle', 'duel race versus friend bot opponent timed'),
  drill('mixes', 'My mixes', 'custom own set filter combine'),
  drill('mistakes', 'My mistakes', 'own games blunders spaced repetition'),
  drill('traps', 'Spot the trap', 'tricky own games'),
  drill('missed', 'Second try', 'again retry wrong failed missed'),
  drill('history', 'My results', 'statistics history rating progress'),
];

/** The ids of the endings, and that of the quiz. */
export const ENDING_ENTRIES: readonly Entry<string>[] = [
  ...ENDINGS.map((e) => ({
    item: e.id, name: e.name, also: `endgame ending ${ENDING_GROUPS[e.group].name} ${e.group === 'studies' ? 'study composed' : e.group === 'mates' ? 'basic technical checkmate' : 'theory'} ${e.by ?? ''}`, text: e.short,
  })),
  { item: QUIZ.id, name: QUIZ.name, also: 'endgame ending king and pawn opposition quiz', text: QUIZ.short },
];

const PROBLEM_ALSO: Record<ProblemType, string> = {
  mate2: 'directmate orthodox two moves', mate3: 'directmate orthodox three moves', mate4: 'directmate orthodox four five moves', help: 'cooperate', self: 'self mate', reflex: 'reflex mate semi',
  series: 'seriesmover mover serieshelpmate seriesselfmate', proof: 'retro reconstruct history shortest',
  pieces: `fairies ${FAIRY_PIECES.map((p) => p.name).join(' ')}`, boards: 'fairy small mini cylinder 5x5 6x6', rules: `fairy ${Object.values(TWISTS).map((t) => t.name).join(' ')}`,
};
export const PROBLEM_ENTRIES: readonly Entry<ProblemType>[] = PROBLEM_TYPES.map((t) => ({ item: t.id, name: t.name, also: `${PROBLEM_ALSO[t.id]} composed composition problem`, text: `${t.short} ${t.text}` }));

export const openingEntries = (names: readonly string[]): Entry<string>[] => names.map((n) => ({ item: n, name: n, also: 'opening', text: '' }));
