/** The coach's words on every move of a game. Same game and same coach, same words. */
import { ERROR_LABELS, SERIOUS_ERRORS } from '@/config/labels';
import { applyMove, materialBalance, parseFen, PIECE_NAMES, toFen, toSide, typeOf, uciToMove } from '../chess/position';
import { mateFor } from '../engine/uci';
import { formatClock } from '../pgn/time';
import type { GameReview, MoveReview } from '../review/types';
import type { ColorChar, GameRecord } from '../types';
import { bestMerit, diagnose, ideaOf, meritOf, numberWord, threatIdea, type Diagnosis } from './ideas';
import { act, bandIndex, deeds, leftWith, mark, sentence, standing, the } from './say';
import { VOICES, type CoachId, type Mood, type Voice } from './voices';

const SIDE: Record<ColorChar, string> = { w: 'White', b: 'Black' };

/** Deals out phrases in a shuffled order and only repeats one when all have been used. */
class Phrases {
  private state: number;
  private readonly decks = new Map<string, string[]>();

  constructor(seed: string) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
    this.state = h >>> 0 || 1;
  }

  next(): number {
    // mulberry32
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  pick(key: string, options: readonly string[]): string {
    let deck = this.decks.get(key);
    if (!deck?.length) {
      deck = [...options];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(this.next() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      this.decks.set(key, deck);
    }
    return deck.pop()!;
  }

  chance(p: number): boolean {
    return this.next() < p;
  }
}

/** Seconds that count as rushing a move, when plenty of time was left. */
const RUSHED = { seconds: 3, share: 0.3, base: 180 } as const;
/** The move took next to no time although there was plenty left. */
export const wasRushed = (game: GameRecord, i: number): boolean => {
  const { spent, clock } = game.moves[i];
  const { base } = game.timeControl;
  return spent !== undefined && clock !== undefined && base !== null && base >= RUSHED.base && spent <= RUSHED.seconds && clock >= base * RUSHED.share;
};

class Script {
  private readonly say: Phrases;
  private readonly voice: Voice;
  private readonly terse: boolean;
  /** Who has a forced mate that was already announced. */
  private mating: ColorChar | null = null;

  constructor(private readonly game: GameRecord, private readonly review: GameReview, coach: CoachId) {
    this.voice = VOICES[coach];
    this.say = new Phrases(`${game.id}/${coach}`);
    this.terse = coach === 'ledger';
  }

  lines(): string[] {
    return [this.hello(), ...this.review.moves.map((m) => this.line(m))];
  }

  /** Why a move was wrong, in one sentence and without the coach's asides. */
  reason(index: number): string {
    const m = this.review.moves[index];
    const d = diagnose(this.review, index);
    if (d.about === 'missed') return this.error(m, d)[0];
    const named = this.problem(m, d, true);
    if (named) return named;
    if (!m.bestSan) return '';
    const why = deeds(bestMerit(this.review, index)!)[0];
    return sentence(why ? `${mark(m.bestSan)} was better, because it ${why}` : `${mark(m.bestSan)} was better`);
  }

  private hello(): string {
    const n = this.review.moments.length;
    const moments = n === 1 ? 'one key moment' : `${numberWord(n)} key moments`;
    const hello = this.say.pick('hello', this.voice.hello);
    return sentence((this.terse ? hello.replace('{moments}', moments[0].toUpperCase() + moments.slice(1)) : hello.replace('{moments}', moments)));
  }

  private line(m: MoveReview): string {
    const theirs = this.game.userColor !== null && m.color !== this.game.userColor;
    const error = ERROR_LABELS.has(m.label);
    const special = error || m.label === 'brilliant' || m.label === 'great' || m.label === 'tricky';
    const parts: string[] = [];
    const mood: Mood | null = !theirs ? m.label : error ? 'theirError' : special ? 'theirBest' : null;
    const openers = mood ? this.voice.open[mood] : undefined;
    if (openers && this.say.chance(special ? this.voice.openRate.special : this.voice.openRate.plain)) parts.push(this.say.pick(`open ${mood}`, openers));

    const d = error ? diagnose(this.review, m.index) : null;
    parts.push(...(d ? this.error(m, d) : m.label === 'brilliant' ? this.brilliant(m) : m.label === 'great' ? this.great(m) : m.label === 'tricky' ? this.tricky(m) : this.plain(m)));
    if (d && !theirs) parts.push(...this.lesson(m, d));
    else if (!error && !theirs && special && this.voice.close.good && this.say.chance(0.4)) parts.push(this.say.pick('good', this.voice.close.good));
    const end = this.ending(m);
    if (end) parts.push(end);
    return parts.filter(Boolean).map((p) => this.tone(p)).join(' ');
  }

  /** The rook drops the subject. */
  private tone(text: string): string {
    if (!this.terse) return text;
    const cut = text.replace(/^(It|This) (is|was) /, '').replace(/^It /, '').replace(/^And /, '');
    return cut[0].toUpperCase() + cut.slice(1);
  }

  /** "Nf3 was better: it develops the knight." A reason that was just given is not repeated. */
  private better(m: MoveReview, lead = this.say.pick('better', this.voice.better), said: string | null = null): string {
    const text = lead.replace('{move}', mark(m.bestSan!));
    const why = deeds(bestMerit(this.review, m.index)!).find((d) => !said || !d.includes(said));
    if (!why) return sentence(text);
    return this.terse ? `${sentence(text)} ${sentence(why)}` : sentence(`${text}: it ${why}`);
  }

  // ---- errors ----

  private error(m: MoveReview, d: Diagnosis): string[] {
    const out: string[] = [];
    const missed = act(d.missed);
    const last = this.review.moves[m.index - 1];
    if (d.about === 'missed' && m.bestSan) {
      const best = mark(m.bestSan);
      const mate = d.missed?.mate;
      if (m.label === 'miss' && last && SERIOUS_ERRORS.has(last.label)) out.push(missed ? sentence(`${mark(last.san)} was an error, and ${best} punishes it: it ${missed}`) : sentence(`${best} was the way to punish ${mark(last.san)}`));
      else if (mate) out.push(mate === 1 ? sentence(`${best} was checkmate`) : sentence(`There was a mate in ${numberWord(mate)}, starting with ${best}`));
      else if (d.missed?.motif?.kind === 'hanging' && d.missed.motif.loose) out.push(sentence(`${the(d.missed.motif.targets[0])} was free to take with ${best}`));
      else out.push(missed ? sentence(`It misses ${best}, which ${missed}`) : sentence(`${best} was stronger`));
      const reply = act(d.allowed);
      if (reply && d.allowed!.gain >= 2 && d.allowed!.gain > (d.missed?.gain ?? 0)) out.push(sentence(`Now ${mark(d.allowed!.san)} ${reply}`));
    } else {
      const problem = this.problem(m, d);
      if (problem) out.push(problem);
      if (m.bestSan && m.bestUci !== m.uci) out.push(this.better(m, undefined, d.ignored && mark(d.ignored.san)));
    }
    out.push(...this.swing(m));
    return out;
  }

  /** Names what is wrong. With `plain` it returns null rather than fill in with a general remark. */
  private problem(m: MoveReview, d: Diagnosis, plain = false): string | null {
    const a = d.allowed;
    const reply = a && mark(a.san);
    const doing = act(a);
    if (d.theme === 'allowedMate' || (d.theme === 'backRank' && a?.mate)) {
      const cover = d.theme === 'backRank' ? 'The king has no way off the back rank, and ' : 'It allows ';
      return a!.mate === 1 ? sentence(`${cover}${reply}${d.theme === 'backRank' ? ' ends the game' : ''}`) : sentence(`${cover}${d.theme === 'backRank' ? `it is mate in ${numberWord(a!.mate!)} after ${reply}` : `mate in ${numberWord(a!.mate!)}, starting with ${reply}`}`);
    }
    const h = d.hanging;
    if (h) {
      const spot = `${h.piece} on ${h.square}`;
      if (h.how === 'moved') return sentence(h.loose ? `The ${h.piece} has no protection on ${h.square}, and ${reply} takes it` : `The ${h.piece} can be won on ${h.square} with ${reply}`);
      if (h.how === 'left') return sentence(`The ${spot} was already under attack and stays there, so ${reply} ${h.loose ? 'takes it for free' : 'wins it'}`);
      if (h.how === 'unguarded') return sentence(`The ${this.mover(m)} was guarding the ${spot}, and now ${reply} ${h.loose ? 'takes it' : 'wins it'}`);
      return sentence(`It leaves the ${spot} open to ${reply}`);
    }
    if (d.about === 'allowed' && a) {
      if (d.ignored) return sentence(`It does nothing about the threat of ${reply}${doing ? `, which ${doing}` : ''}`);
      return doing ? sentence(a.next ? `It allows ${reply}, which ${doing}` : `It runs into ${reply}, which ${doing}`) : sentence(`After ${reply} material is lost`);
    }
    if (d.ignored) {
      const threat = act(threatIdea(this.review.positions[m.index].fen, d.ignored));
      return sentence(`It does nothing about the threat of ${mark(d.ignored.san)}${threat ? `, which ${threat}` : ''}`);
    }
    if (d.king === 'shield') return 'It loosens the pawns in front of the king.';
    if (d.king === 'castling') return 'It gives up the right to castle while the board is still full of attackers.';
    if (d.king === 'walk') return 'It walks the king out into the open.';
    if (d.theme === 'kingSafety') return sentence(`${numberWord(d.attackers)} enemy pieces now point at the king`);
    if (d.theme === 'pawnStructure' && d.structure && d.structure.kind !== 'passed') return `It leaves ${d.structure.kind === 'doubled' ? 'doubled pawns' : 'an isolated pawn'} on the ${d.structure.file}-file.`;
    const p = d.principle;
    switch (p?.kind) {
      case 'develop': return 'There are still pieces waiting to come out.';
      case 'castle': return 'The king is still in the middle, and it was time to castle.';
      case 'sameTwice': return `It moves the same ${this.mover(m)} again while other pieces wait at home.`;
      case 'queenEarly': return 'The queen comes out before the other pieces, where she is easy to chase.';
      case 'rim': return `On the edge of the board the knight reaches only ${numberWord(p.reach)} ${p.reach === 1 ? 'square' : 'squares'}.`;
      case 'passive': return `The ${p.piece} sees very little from ${p.square}.`;
      case 'pushPasser': return 'The passed pawn is the trump card here, and it wants to run.';
      case 'kingActive': return 'In the endgame the king is a fighting piece, and it is needed here.';
      case 'tradeBehind': return 'Trades help the side with more material, and that is the other side.';
      case 'tradeAhead': return 'With extra material, trades make the win simpler.';
    }
    if (reply && (plain || this.say.chance(0.5))) {
      const answer = this.replyWords(m);
      if (answer) return sentence(`${reply} is a good answer: it ${answer}`);
    }
    if (plain) return null;
    return m.label === 'inaccuracy' ? (this.say.chance(0.5) ? this.say.pick('filler error', this.voice.filler.error) : null) : this.say.pick('filler error', this.voice.filler.error);
  }

  /** What the strongest reply does, when it was not played and so has no review of its own. */
  private replyWords(m: MoveReview): string | null {
    const next = this.review.moves[m.index + 1];
    if (!next) return null;
    const merit = next.uci === m.reply[0] ? meritOf(this.review, next.index) : bestMerit(this.review, next.index);
    // Taking back or trading says nothing about why the move before was wrong.
    return merit && !merit.recapture && !merit.trade ? (deeds(merit)[0] ?? null) : null;
  }

  private mover(m: MoveReview): string {
    return PIECE_NAMES[typeOf(parseFen(this.review.positions[m.index].fen).board[uciToMove(m.uci).from])];
  }

  private swing(m: MoveReview): string[] {
    if (this.terse) return [`Expected points ${m.before.toFixed(2)} to ${m.after.toFixed(2)}.`];
    if (!SERIOUS_ERRORS.has(m.label) || bandIndex(m.before) === bandIndex(m.after)) return [];
    if (m.label !== 'blunder' && !this.say.chance(0.6)) return [];
    const [was, is] = [standing(m.before), leftWith(m.after)];
    return [this.say.pick('swing', [`That turns a ${was} position into a ${is} one.`, `The position goes from ${was} to ${is}.`])];
  }

  private lesson(m: MoveReview, d: Diagnosis): string[] {
    const { close, closeRate } = this.voice;
    const i = m.index;
    const serious = SERIOUS_ERRORS.has(m.label);
    if (this.terse) {
      const { spent, clock } = this.game.moves[i];
      return m.timePressure && clock !== undefined ? [`Clock ${formatClock(clock)}.`] : wasRushed(this.game, i) ? [`Time spent: ${Math.round(spent!)} s.`] : [];
    }
    if (!this.say.chance(serious ? closeRate : closeRate / 2)) return [];
    const key = serious && m.timePressure ? 'pressure' : serious && wasRushed(this.game, i) ? 'rushed'
      : d.principle?.kind === 'castle' ? 'castle' : d.principle?.kind === 'develop' || d.principle?.kind === 'sameTwice' ? 'develop' : d.theme;
    const specific = key === 'quiet' ? undefined : close[key];
    if (specific && (!close.error || this.say.chance(0.7))) return [this.say.pick(`close ${key}`, specific)];
    return close.error ? [this.say.pick('close error', close.error)] : [];
  }

  // ---- special moves ----

  private brilliant(m: MoveReview): string[] {
    const s = m.sacrifice;
    if (!s) return this.plain(m);
    const mover = m.uci.slice(2, 4) === s.square;
    const out = [sentence(`It ${mover ? 'offers' : 'leaves'} the ${s.piece} ${mover ? 'on' : 'to be taken on'} ${s.square}, and the offer is sound`)];
    const line = s.line ?? [];
    let taken: number | null = null;
    if (line.length > 1) {
      const fen = this.review.positions[m.index + 1].fen;
      const pos = applyMove(parseFen(fen), uciToMove(line[0]));
      const idea = ideaOf(toFen(pos), line.slice(1), null);
      const accept = ideaOf(fen, line, null)?.san;
      const then = act(idea);
      // Not every offer is won back in full: "wins a pawn" for a rook would sound like a bad deal.
      const given = this.balance(m.index, m.color) - materialBalance(pos.board, toSide(m.color));
      const short = !idea?.mate && (idea?.gain ?? 0) <= given - 1;
      const does = !then ? 'keeps the attack going' : !short ? then : then.includes('wins ') ? `${then.replace('wins ', 'wins back ')}, and the position makes up for the rest` : `${then}, and the position makes up for the material`;
      if (idea && accept) out.push(sentence(`If ${mark(accept)}, then ${mark(idea.san)} ${does}`));
      taken = idea?.mate ?? null;
    }
    const mate = mateFor(m.score, m.color);
    if (mate !== null && mate > (taken ?? 1)) out.push(taken ? 'Turning it down only delays the mate.' : `There is a forced mate in ${numberWord(mate)}.`);
    return out;
  }

  private balance(ply: number, color: ColorChar): number {
    return materialBalance(parseFen(this.review.positions[ply].fen).board, toSide(color));
  }

  private great(m: MoveReview): string[] {
    const out: string[] = [];
    const second = m.second ?? 1;
    if (m.after >= 0.72 && second <= 0.6) out.push(this.say.pick('great win', ['It is the only move that wins.', 'Only this move keeps the win.']));
    else if (m.after >= 0.43 && second <= 0.35) out.push(this.say.pick('great hold', ['It is the only move that holds.', 'Anything else loses.']));
    else out.push(this.say.pick('great gap', ['Every other move is clearly worse.', 'It is the only good move here.']));
    const doing = deeds(meritOf(this.review, m.index))[0];
    if (doing) out.push(sentence(`It ${doing}`));
    else {
      const other = this.review.positions[m.index].lines.find((l) => l.pv[0] !== m.uci);
      const next = other && ideaOf(this.review.positions[m.index].fen, other.pv, other.score);
      if (next) out.push(sentence(`After ${mark(next.san)}, the next best, the position would be ${leftWith(second)}`));
    }
    return out;
  }

  private tricky(m: MoveReview): string[] {
    const t = m.trap;
    const reply = t?.replies[0];
    if (!t || !reply) return this.plain(m);
    const out: string[] = [];
    if (m.bestSan && m.bestUci !== m.uci) out.push(sentence(`${mark(m.bestSan)} was a little stronger, but this sets a trap`));
    out.push(trapReason(this.review, m.index));
    const next = this.review.moves[m.index + 1];
    if (next) {
      if (t.sprung) out.push(next.uci === reply.uci ? 'It worked.' : sentence(`It worked in another way: ${mark(next.san)} goes wrong too`));
      else if (t.holds.includes(next.san)) out.push(sentence(`The trap was seen, and ${mark(next.san)} avoids it`));
    }
    return out;
  }

  // ---- everything else ----

  private plain(m: MoveReview): string[] {
    if (m.label === 'book') {
      const before = this.review.moves.slice(0, m.index).findLast((x) => x.opening)?.opening;
      const name = m.opening?.replace(': ', ', ');
      if (name && m.opening !== before) return [sentence(before && m.opening!.startsWith(before) ? `Now it is the ${name}` : `This is the ${name}`)];
      return [this.say.pick('book', ['Still known theory.', 'A well-trodden path.', 'Still in the books.'])];
    }
    if (m.label === 'forced') return ['The only legal move.'];
    const merit = meritOf(this.review, m.index);
    const [first, ...rest] = deeds(merit);
    const out: string[] = [];
    const last = this.review.moves[m.index - 1];
    const mate = merit.idea?.mate ?? null;
    if (mate && !merit.mates) {
      if (this.mating === m.color) return [this.say.pick('mating', this.terse ? [`Mate in ${mate}.`] : [`Still on course: mate in ${numberWord(mate)}.`, 'The net is closing.', 'The king is running out of squares.', `Mate in ${numberWord(mate)} now.`])];
      this.mating = m.color;
    } else if (this.mating === m.color) this.mating = null;
    if (last?.label === 'book' && m.index > 1) out.push(this.say.pick('leaves book', ['The books end here.', 'From here on it is a new game.']));
    if (merit.mates) out.push(sentence(first?.startsWith('is ') ? `It ${first}` : 'Checkmate'));
    else if (first) {
      const threat = rest.find((r) => r.startsWith('threatens'));
      out.push(sentence(`It ${first}${threat && !first.startsWith('threatens') ? ` and ${threat}` : ''}`));
    } else {
      const kind = m.label === 'excellent' || m.label === 'good' ? m.label : 'best';
      out.push(this.say.pick(`filler ${kind}`, this.voice.filler[kind]));
    }
    // A better idea is worth a word when it was a real one.
    if ((m.label === 'good' || m.label === 'excellent') && m.bestSan && m.bestUci !== m.uci) {
      const b = bestMerit(this.review, m.index);
      const strong = b?.idea && (b.idea.gain >= 1 || (b.idea.motif && b.idea.motif.kind !== 'pin')) && !b.recapture;
      if (m.label === 'good' && (strong || this.say.chance(0.4))) out.push(this.better(m, this.terse ? 'Better: {move}' : '{move} was a touch better'));
    }
    return out;
  }

  /** How the game ended, after the last move. */
  private ending(m: MoveReview): string | null {
    if (m.index !== this.review.moves.length - 1 || meritOf(this.review, m.index).mates) return null;
    const { result, termination } = this.game;
    if (result === '*') return null;
    if (result === '1/2-1/2') return 'The game ended in a draw here.';
    const winner = result === '1-0' ? 'w' : 'b';
    const t = (termination ?? '').toLowerCase();
    const loser = SIDE[winner === 'w' ? 'b' : 'w'];
    if (t.includes('resign')) return `${loser} resigned here.`;
    if (t.includes('time')) return `${loser} ran out of time here.`;
    if (t.includes('abandon')) return `${loser} left the game here.`;
    return `${SIDE[winner]} won from here.`;
  }
}

/** Why the most tempting reply to a trap fails. */
export function trapReason(review: GameReview, index: number): string {
  const reply = review.moves[index].trap?.replies[0];
  if (!reply) return '';
  const after = toFen(applyMove(parseFen(review.positions[index + 1].fen), uciToMove(reply.uci)));
  const idea = ideaOf(after, reply.line.slice(1), null);
  const then = act(idea);
  const tempting = reply.why === 'looks natural' ? 'looks natural' : `${reply.why} and looks natural`;
  return sentence(`${mark(reply.san)} ${tempting}, but ${idea ? (then ? `then ${mark(idea.san)} ${then}` : `${mark(idea.san)} is a strong answer`) : 'it goes wrong'}`);
}

/** What went wrong with one move, told plainly. */
export const reasonFor = (game: GameRecord, review: GameReview, index: number): string => new Script(game, review, 'marlow').reason(index);

/** One text per position: index 0 before the first move, then one per move. */
export const coachScript = (game: GameRecord, review: GameReview, coach: CoachId): string[] => new Script(game, review, coach).lines();
