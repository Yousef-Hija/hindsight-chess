/**
 * What an opponent says during a game. After every move it looks at what happened with its own quick evaluation, and
 * picks a remark that fits, or keeps quiet. Nothing it says gives a move away.
 */
import { parseFen, parseSquare, typeOf, VALUE } from '../chess/position';
import { gameFens } from '../chess/replay';
import { Phrases } from '../coach/phrases';
import type { TableMoment, Voice } from '../coach/voices';
import { expectedPoints } from '../review/expected';
import type { PositionEval } from '../review/types';
import type { ColorChar, GameMove } from '../types';

/** What happened with one move, seen by the opponent. Shares of the point belong to whoever moved. */
export interface TableEvent {
  /** Moves played so far, this one included. */
  ply: number;
  /** The move was the opponent's own. */
  mine: boolean;
  check: boolean;
  /** Points of the piece that was taken, 0 for none. */
  taken: number;
  /** It took back on the square where something had just been taken. */
  recapture: boolean;
  /** Expected points of the mover with the best move, and after the one played. Null while there is no evaluation. */
  before: number | null;
  after: number | null;
  /** How far the second best move was behind the best, when the best was played. Null otherwise. */
  alone: number | null;
}

/** Sums up the last of these moves. `before` and `after` are quick looks at the positions around it. */
export function tableEvent(game: { initialFen: string; moves: readonly GameMove[] }, me: ColorChar, before: PositionEval | null, after: PositionEval | null): TableEvent {
  const { moves } = game;
  const { uci, san } = moves[moves.length - 1];
  const fen = gameFens({ initialFen: game.initialFen, moves: moves.slice(0, -1) }).at(-1)!;
  const mover = fen.split(' ')[1] as ColorChar;
  const target = uci.slice(2, 4);
  const points = (e: PositionEval | null, line = 0) => (e?.lines[line] ? expectedPoints(e.lines[line].score, mover) : null);
  const [best, second] = [points(before), points(before, 1)];
  return {
    ply: moves.length, mine: mover === me, check: /[+#]$/.test(san),
    taken: san.includes('x') ? VALUE[typeOf(parseFen(fen).board[parseSquare(target)])] || 1 : 0,
    recapture: san.includes('x') && moves.length > 1 && moves[moves.length - 2].san.includes('x') && moves[moves.length - 2].uci.slice(2, 4) === target,
    before: best, after: points(after),
    alone: before?.lines[0]?.pv[0] === uci && best !== null && second !== null ? best - second : null,
  };
}

/** Shares of the point a move has to lose to be remarked on, and to be worth a point ahead or behind. */
const BLUNDER = 0.2;
const ALONE = 0.2;
const AHEAD = 0.82;
const BEHIND = 0.2;
/** Moves between two remarks that could as well be left out. */
const REST = 4;
/** Moves without a word after which the opponent feels like saying something. */
const SILENCE = 9;
/** Moves between two remarks on how long the other side thinks. */
const PATIENCE = 12;

export class TableTalk {
  private readonly deal: Phrases;
  /** How likely a remark is that could as well be left out. */
  private readonly chatty: number;
  private last = 0;
  private standing: 'ahead' | 'behind' | null = null;
  private hurried = 0;

  constructor(private readonly voice: Voice, seed: string) {
    this.deal = new Phrases(seed);
    this.chatty = voice.terse ? 0.45 : 0.4 + voice.openRate.plain;
  }

  say(moment: TableMoment): string {
    return this.deal.pick(moment, this.voice.table[moment]);
  }

  /** Remarks that may well come next, so the voice can have them ready. */
  likely(): string[] {
    return (['theyBlunder', 'iTake', 'quiet'] as const).map((m) => this.deal.peek(m, this.voice.table[m]));
  }

  /** The remark on a move, or null. */
  on(e: TableEvent): string | null {
    const moment = this.moment(e);
    if (!moment) return null;
    this.last = e.ply;
    return this.say(moment);
  }

  /** The other side has been thinking for a long time. */
  idle(ply: number): string | null {
    if (ply < 4 || ply - this.hurried < PATIENCE) return null;
    this.hurried = this.last = ply;
    return this.say('slow');
  }

  /** Moves were taken back. */
  rewind(ply: number): string {
    this.last = ply;
    this.hurried = Math.min(this.hurried, ply);
    return this.say('takeback');
  }

  private moment(e: TableEvent): TableMoment | null {
    const lost = e.before !== null && e.after !== null ? e.before - e.after : 0;
    if (!e.mine) {
      if (lost >= BLUNDER) return 'theyBlunder';
      if (e.alone !== null && e.alone >= ALONE && !e.recapture && lost < 0.03) return 'theyShine';
    }
    // How the opponent stands is worth a remark once, until it changes.
    if (e.mine && e.after !== null) {
      const now = e.after >= AHEAD ? 'ahead' : e.after <= BEHIND ? 'behind' : null;
      if (now && now !== this.standing && this.rested(e, 2)) {
        this.standing = now;
        return now;
      }
      if (!now) this.standing = null;
    }
    if (!this.rested(e, REST)) return null;
    if (e.taken >= 3 && !e.recapture && this.deal.chance(this.chatty)) return e.mine ? 'iTake' : 'theyTake';
    if (e.check && this.deal.chance(this.chatty)) return e.mine ? 'iCheck' : 'theyCheck';
    return e.mine && this.rested(e, SILENCE) && this.deal.chance(this.chatty) ? 'quiet' : null;
  }

  private rested(e: TableEvent, moves: number): boolean {
    return e.ply - this.last >= moves;
  }
}
