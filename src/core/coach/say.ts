/** Turns ideas into English. Moves are marked as [[Nf3]] so the app can draw them and the voice can read them out. */
import type { Idea, Merit } from './ideas';
import { joinList, numberWord } from './ideas';
import type { Motif, PieceAt, QuietNote } from './motifs';

export const mark = (san: string): string => `[[${san}]]`;
export const the = (p: PieceAt): string => (p.piece === 'king' ? 'the king' : `the ${p.piece} on ${p.square}`);
export const sentence = (text: string): string => {
  const t = text.trim();
  return `${t[0].toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? '' : '.'}`;
};

/** "forks the king and the rook on a8" */
export function motifWords(m: Motif): string {
  const [front, back] = m.targets;
  switch (m.kind) {
    case 'hanging': return m.loose ? `takes ${the(front)} for free` : `wins ${the(front)}`;
    case 'fork': return `forks ${joinList(m.targets.map(the))}`;
    case 'pin': return `pins ${the(front)} to ${back.piece === 'king' ? 'the king' : the(back)}`;
    case 'skewer': return `skewers ${the(front)} and ${the(back)} behind it`;
    case 'discovered': return m.check ? `uncovers a check from ${the(m.by)}` : `opens the line from ${the(m.by)} to ${the(front)}`;
    case 'backRank': return 'is mate on the back rank';
    case 'trapped': return `leaves ${the(front)} with nowhere to go`;
    case 'overloaded': return `overloads ${the(m.by)}, which guards both ${m.targets.map((t) => t.square).join(' and ')}`;
    case 'removedGuard': return `takes ${the(m.by)}, which was guarding ${the(front)}`;
  }
}

/** What a line does, as a verb phrase for its first move. Null when nothing concrete happens. */
export function act(idea: Idea | null): string | null {
  if (!idea) return null;
  if (idea.mate === 1) return idea.backRank ? 'is mate on the back rank' : 'is checkmate';
  if (idea.mate) return `forces mate in ${numberWord(idea.mate)}${idea.backRank ? ' on the back rank' : ''}`;
  const m = idea.motif;
  if (m) {
    if (m.kind === 'hanging' && !m.loose && idea.wins?.includes(' for ')) return `wins ${idea.wins}`;
    // "forks the king and the queen and wins the queen" says it twice.
    const obvious = m.kind === 'hanging' || !idea.wins || (m.kind === 'trapped' && !idea.wins.includes(' for '));
    return `${motifWords(m)}${obvious ? '' : `${m.kind === 'overloaded' || m.kind === 'removedGuard' ? ',' : ''} and wins ${idea.wins}`}`;
  }
  if (idea.next) return `sets up ${mark(idea.next.san)}: after ${mark(idea.next.reply)} it ${motifWords(idea.next.motif)}`;
  return idea.wins ? `wins ${idea.wins}` : null;
}

export function quietWords(q: QuietNote): string {
  switch (q.kind) {
    case 'castles': return 'brings the king to safety and lets the rook join in';
    case 'develops': return `develops the ${q.piece}`;
    case 'centre': return 'takes space in the centre';
    case 'openFile': return `puts the rook on the ${q.half ? 'half-open' : 'open'} ${q.file}-file`;
    case 'kingActive': return 'brings the king into play';
    case 'outpost': return `settles the knight on ${q.square}, where no pawn can chase it`;
    case 'seventh': return 'brings the rook in behind the enemy pawns';
  }
}

/** Everything worth saying about what a good move does, most important first, as verb phrases. */
export function deeds(m: Merit): string[] {
  const out: string[] = [];
  const idea = m.idea;
  const doing = act(idea);
  const wins = idea !== null && (idea.gain >= 1 || idea.mate !== null);
  const pattern = idea?.motif?.kind;
  // Taking back wins nothing, unless something else comes with it.
  const back = m.recapture && !idea?.mate && (!pattern || pattern === 'hanging' || pattern === 'pin');
  if (doing && !back && (pattern === 'pin' || wins)) out.push(doing);
  if (back) out.push('takes back');
  if (m.trade && !m.recapture) out.push(`trades ${m.trade}`);
  if (m.saves) out.push(m.saves.how === 'moves' ? `takes the ${m.saves.piece} out of danger` : `protects the ${m.saves.piece} on ${m.saves.square}`);
  else if (m.meets && !wins && !back) out.push(`takes care of the threat of ${mark(m.meets.san)}`);
  if (m.quiet) out.push(quietWords(m.quiet));
  if (m.structure?.kind === 'passed') out.push(`creates a passed pawn on ${m.structure.square}`);
  if (m.structure?.kind === 'isolated' && m.structure.whose === 'theirs') out.push(`leaves the other side with an isolated pawn on the ${m.structure.file}-file`);
  if (m.attackers && !m.mates) out.push(m.attackers >= 3 ? `brings a ${['', '', '', 'third', 'fourth', 'fifth', 'sixth'][m.attackers] ?? 'further'} piece to the attack on the king` : 'points a second piece at the king');
  if (m.check && !out.length) out.push('gives check');
  if (m.active && !m.quiet && !m.check) out.push(`gives the ${m.active} more room`);
  if (m.makes) out.push(`threatens ${mark(m.makes.san)}`);
  return out;
}

const BANDS: readonly (readonly [number, string])[] = [[0.92, 'completely winning'], [0.75, 'winning'], [0.58, 'better'], [0.42, 'level'], [0.25, 'worse'], [0.08, 'losing'], [0, 'lost']];
/** A word for a share of the point, seen from the side it belongs to. */
export const standing = (e: number): string => BANDS.find(([from]) => e >= from)![1];
/** The same for what a side is left with after losing ground, where "better" alone would sound like progress. */
export const leftWith = (e: number): string => (standing(e) === 'better' ? 'merely better' : standing(e));
export const bandIndex = (e: number): number => BANDS.findIndex(([from]) => e >= from);

const PIECES: Record<string, string> = { N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };
/** "Nbxd7+" as words, for text-to-speech. In the middle of a sentence the check is left out: "bishop takes h7, check was the move" trips the voice. */
export function spokenMove(san: string, inside = false): string {
  const end = inside ? '' : san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : '';
  const bare = san.replace(/^\d+\.+\s*/, '').replace(/[+#]$/, '');
  if (/^O-O-O/.test(bare)) return `castling queenside${end}`;
  if (/^O-O/.test(bare)) return `castling kingside${end}`;
  const m = /^([NBRQK])?([a-h]?[1-8]?)(x)?([a-h][1-8])(?:=([NBRQ]))?$/.exec(bare);
  if (!m) return bare;
  const [, piece, from, takes, to, promo] = m;
  const name = piece ? PIECES[piece] : takes ? `${from}-pawn` : '';
  const origin = piece && from ? ` ${from}` : '';
  return `${name}${origin}${takes ? ' takes ' : name ? ' to ' : ''}${to}${promo ? `, promoting to a ${PIECES[promo]}` : ''}${end}`.trim();
}

export type TextPart = { san: string } | { text: string };
/** Splits marked text into plain text and moves. */
export const splitMoves = (text: string): TextPart[] =>
  text.split(/(\[\[[^\]]+\]\])/).filter(Boolean).map((p) => (p.startsWith('[[') ? { san: p.slice(2, -2) } : { text: p }));
/** Marked text sentence by sentence. The point in [[14. Nf3]] ends nothing. */
export const sentences = (text: string): string[] => (text.match(/(?:\[\[[^\]]+\]\]|[^.!?[]|\[(?!\[)|[.!?](?!\s|$))+[.!?]*/g) ?? []).map((s) => s.trim()).filter(Boolean);
export const plainText = (text: string): string => text.replace(/\[\[([^\]]+)\]\]/g, '$1');
export const spokenText = (text: string): string => text.replace(/\[\[([^\]]+)\]\](?=(\s*[.,;:!?]|\s*$)?)/g, (_, san: string, stop: string | undefined) => spokenMove(san, stop === undefined));
