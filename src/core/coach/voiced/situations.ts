/**
 * Every situation a voiced coach can have lines for. "You" is the player the coach talks to, "they" are the opponent.
 * facts.ts decides which of these are true at a position. A line belongs to one of them and may say no more than its `when`.
 */
export interface SituationInfo {
  /** When these lines may be said. */
  when: string;
  /** How much it is preferred to a general remark, which has 1. */
  weight: number;
  /** Something that stays true for a while: after a remark about it, this many half-moves go by before the next. */
  rest?: number;
}

const s = (weight: number, when: string, rest?: number): SituationInfo => (rest ? { when, weight, rest } : { when, weight });

/** What a remark weighs, against a general one. */
const PLAIN = 1;
const APT = 3;
const BIG = 6;
/** Nothing else is said at the end of a game: how it ended, or else that it was won, lost or drawn. */
const [END, OVER] = [100, 90];
const LASTING = 12;
/** One personality of a coach takes over from the other. Hardly anything is worth more words in that moment. */
const TURN = 8;

export const SITUATIONS = {
  // ---- your move, by its label: these fit every move with that label ----
  brilliant: s(BIG, 'You played a brilliant move'),
  great: s(APT, 'You played a great move'),
  best: s(PLAIN, 'You played the best move'),
  excellent: s(PLAIN, 'You played an excellent move'),
  good: s(PLAIN, 'You played a good move, a touch below the best'),
  tricky: s(APT, 'You set a trap that is easy to fall into'),
  book: s(PLAIN, 'You played a known opening move'),
  forced: s(PLAIN, 'You had only one legal move'),
  inaccuracy: s(PLAIN, 'You played an inaccuracy'),
  mistake: s(PLAIN, 'You made a mistake'),
  blunder: s(PLAIN, 'You blundered'),

  // ---- your good moves ----
  'great.only': s(BIG, 'You found the only good move'),
  'best.engine': s(PLAIN, "You played the engine's first choice"),
  'best.after': s(APT, 'You played a good move right after a serious mistake'),
  streak: s(APT, 'You have played at least five good moves in a row', 6),
  'fork.found': s(BIG, 'You forked two pieces'),
  'pin.found': s(APT, 'You pinned a piece'),
  'pin.found.king': s(APT, 'You pinned a piece to the king'),
  'skewer.found': s(BIG, 'You skewered two pieces'),
  'discovered.found': s(BIG, 'You uncovered an attack'),
  'trapped.found': s(BIG, 'You trapped a piece'),
  'overloaded.found': s(BIG, 'You took advantage of a defender with two jobs'),
  'backrank.found': s(BIG, 'You are forcing mate on the back rank'),
  sacrifice: s(BIG, 'You gave up a piece, and it works'),
  'sacrifice.queen': s(BIG, 'You gave up your queen, and it works'),
  'sacrifice.rook': s(BIG, 'You gave up a rook, and it works'),
  'took.free': s(BIG, 'You took a piece that nothing protected'),
  capture: s(APT, 'You took something, and it was right'),
  recapture: s(APT, 'You took back'),
  'trade.even': s(APT, 'You traded pieces of equal value'),
  'queens.off': s(APT, 'Both queens have just left the board'),
  'check.good': s(APT, 'You gave a good check'),
  checks: s(APT, 'You gave check, for at least the third move in a row', 6),
  castle: s(BIG, 'You castled'),
  promotion: s(BIG, 'You got a new queen'),
  underpromotion: s(BIG, 'You promoted to a knight, a bishop or a rook'),
  'meets.threat': s(APT, 'You stopped a threat'),
  'makes.threat': s(APT, 'You threaten something'),
  'saves.piece': s(APT, 'You brought a piece out of danger, or protected it'),
  'passed.pawn': s(APT, 'You moved a passed pawn that has a clear road ahead', 6),
  attackers: s(APT, 'At least three of your pieces are aimed at their king', LASTING),
  'opening.good': s(APT, 'You played a good opening move that is not in the book'),
  develops: s(APT, 'You developed a piece'),
  centre: s(APT, 'You put a pawn in the centre'),
  'left.book': s(APT, 'You left the known opening moves'),
  'middle.good': s(PLAIN, 'You played a good quiet move with a piece in the middlegame'),
  'endgame.good': s(APT, 'You played a good quiet endgame move', 4),
  'king.active': s(APT, 'You brought your king into play in the endgame', 6),
  crushing: s(APT, 'You are completely winning', LASTING),
  comeback: s(BIG, 'You were as good as lost, and now you are not'),
  'clock.good': s(APT, 'You found a good move with hardly any time left', LASTING),

  // ---- moves that everybody knows ----
  enpassant: s(BIG, 'You took en passant'),
  'enpassant.forced': s(BIG, 'You took en passant, and it was the only legal move'),
  'enpassant.declined': s(BIG, 'You could have taken en passant, and played something else'),
  'their.enpassant': s(BIG, 'They took en passant'),
  'their.enpassant.declined': s(BIG, 'They could have taken en passant, and played something else'),
  'king.early': s(BIG, 'You moved your king within the first six moves, without being in check'),
  'their.king.early': s(BIG, 'They moved their king within the first six moves, without being in check'),
  takes: s(APT, 'The last four moves, yours and theirs, were all captures', 6),

  // ---- the opening gets a name: said once, whoever chose it ----
  'opening.sicilian': s(BIG, 'The opening is now a Sicilian Defence'),
  'opening.french': s(BIG, 'The opening is now a French Defence'),
  'opening.caro': s(BIG, 'The opening is now a Caro-Kann'),
  'opening.london': s(BIG, 'The opening is now a London System'),
  'opening.italian': s(BIG, 'The opening is now an Italian Game'),
  'opening.friedliver': s(BIG, 'The opening is now a Fried Liver Attack'),
  'opening.spanish': s(BIG, 'The opening is now a Ruy Lopez, the Spanish'),
  'opening.scandinavian': s(BIG, 'The opening is now a Scandinavian'),
  'opening.queensgambit': s(BIG, "The opening is now a Queen's Gambit"),
  'opening.kingsgambit': s(BIG, "The opening is now a King's Gambit"),
  'opening.vienna': s(BIG, 'The opening is now a Vienna Game'),
  'opening.english': s(BIG, 'The opening is now an English Opening'),
  'opening.englund': s(BIG, 'The opening is now an Englund Gambit'),
  'opening.stafford': s(BIG, 'The opening is now a Stafford Gambit'),
  'opening.pirc': s(BIG, 'The opening is now a Pirc or a Modern Defence'),
  'opening.kingsindian': s(BIG, "The opening is now a King's Indian Defence"),
  'opening.dutch': s(BIG, 'The opening is now a Dutch Defence'),
  'opening.grob': s(BIG, 'The opening is now a Grob'),
  'opening.wayward': s(BIG, 'White has brought the queen out on the second move, after both king pawns moved two squares'),
  'opening.bongcloud': s(BIG, 'The opening is now the Bongcloud: the king came out on the second move'),

  // ---- your mistakes: material ----
  'hung.queen': s(BIG, 'Your queen can be taken now'),
  'hung.rook': s(BIG, 'Your rook can be taken now'),
  'hung.rook.loose': s(BIG, 'Your rook can be taken now, and nothing protects it'),
  'hung.bishop': s(BIG, 'Your bishop can be taken now'),
  'hung.bishop.loose': s(BIG, 'Your bishop can be taken now, and nothing protects it'),
  'hung.knight': s(BIG, 'Your knight can be taken now'),
  'hung.piece': s(APT, 'A piece of yours can be won now'),
  'hung.piece.loose': s(APT, 'A piece of yours can be taken now, and nothing protects it'),
  'left.piece': s(APT, 'Your piece was attacked, and you left it there'),
  unguarded: s(APT, 'The piece you moved was guarding another one, and now that one can be taken'),
  'lost.queen': s(BIG, 'They have just taken your queen, for next to nothing'),
  'lost.rook': s(APT, 'They have just taken your rook, for next to nothing'),
  'lost.bishop': s(APT, 'They have just taken your bishop, for next to nothing'),
  'lost.knight': s(APT, 'They have just taken your knight, for next to nothing'),
  'lost.piece': s(APT, 'They have just taken a piece of yours, for next to nothing'),

  // ---- your mistakes: patterns ----
  'fork.allowed': s(BIG, 'They can fork two of your pieces now'),
  'fork.missed': s(BIG, 'You could have forked two pieces'),
  'pin.allowed': s(BIG, 'They can pin a piece of yours now, and win something'),
  'pin.missed': s(BIG, 'You could have pinned a piece, and won something'),
  'skewer.allowed': s(BIG, 'They can skewer two of your pieces now'),
  'skewer.missed': s(BIG, 'You could have skewered two pieces'),
  'discovered.allowed': s(BIG, 'They can uncover an attack on you now'),
  'discovered.missed': s(BIG, 'You could have uncovered an attack'),
  'trapped.allowed': s(BIG, 'They can trap a piece of yours now'),
  'trapped.missed': s(BIG, 'You could have trapped a piece'),
  'overloaded.allowed': s(BIG, 'Your defender has two jobs, and they can use that now'),
  'overloaded.missed': s(BIG, 'Their defender had two jobs, and you could have used that'),
  'backrank.allowed': s(BIG, 'They can mate you on the back rank now'),
  'backrank.missed': s(BIG, 'You could have mated them on the back rank'),
  'mate.allowed': s(BIG, 'They have a forced mate now'),
  'mate.allowed.check': s(BIG, 'They have a forced mate now, and it starts with a check'),
  'mate.missed': s(BIG, 'You had a forced mate, and missed it'),
  'mate.missed.check': s(BIG, 'You had a forced mate with checks only, and missed it'),
  'mate1.missed': s(BIG, 'You had mate in one, and missed it'),
  'threat.ignored': s(APT, 'They threatened something, and you did nothing about it'),

  // ---- your mistakes: chances ----
  'gift.missed': s(BIG, "They had just made a mistake, and you didn't use it"),
  'win.missed': s(BIG, 'You had a winning move, and played another one'),
  'free.missed': s(BIG, "A piece of theirs had no protection, and you didn't take it"),
  'pushpasser.missed': s(APT, 'You had a passed pawn with a clear road, and should have pushed it'),
  'better.same': s(PLAIN, 'The right piece moved, but to the wrong square'),
  'better.other': s(PLAIN, 'Another piece should have moved'),
  'lead.lost': s(BIG, 'You were winning, and this move threw it away'),
  'lead.level': s(BIG, 'You were winning, and now the game is level or a little worse for you'),
  'blunder.again': s(APT, 'You blundered, and not for the first time in this game'),
  'mistake.again': s(APT, 'You made another serious mistake, at least the third in this game'),
  'both.bad': s(APT, 'You and they made a serious mistake one after the other'),
  'both.bad.yours': s(APT, 'You made a serious mistake right after one of theirs'),
  'both.bad.theirs': s(APT, 'They made a serious mistake right after one of yours'),
  hopeless: s(APT, 'You are as good as lost', LASTING),

  // ---- your mistakes: opening ----
  opening: s(APT, 'You made a mistake in the opening'),
  'queen.early': s(APT, 'You brought your queen out while most of your knights and bishops were still at home', LASTING),
  'queen.first': s(APT, 'You brought your queen out before any knight or bishop', LASTING),
  'same.piece': s(APT, 'You moved the same knight or bishop again while others were still at home', 6),
  undeveloped: s(APT, 'You should have developed a piece', 6),
  'castle.late': s(APT, 'You should have castled, and still can', LASTING),
  'castling.lost': s(BIG, 'You moved your king and can no longer castle, and it was a mistake'),

  // ---- your mistakes: plans, king and pawns ----
  'king.front': s(APT, 'You moved a pawn in front of your castled king, and it was a mistake'),
  'king.walk': s(APT, 'You walked your king into the open, with no pawn in front of him, and it was a mistake'),
  'king.passive': s(APT, 'It is an endgame, and your king should have come out', 6),
  'check.bad': s(APT, 'You gave a check, and it was a mistake'),
  'trade.behind': s(APT, 'You are behind, and traded pieces when something else was better'),
  aimless: s(APT, 'You made a mistake with a quiet move that had no purpose'),
  passive: s(APT, 'You put a piece where it can hardly move'),
  retreat: s(APT, 'You took a piece back although it was in no danger, and there was something more active'),
  rim: s(APT, 'You put a knight on the edge of the board, and something else was better'),
  doubled: s(APT, 'Your pawns are doubled now'),
  isolated: s(APT, 'One of your pawns has no neighbours any more'),
  'middle.bad': s(PLAIN, 'You made a mistake in the middlegame'),
  endgame: s(APT, 'You made a mistake in the endgame, with few pieces left'),
  'endgame.bare': s(APT, 'You made a mistake in the endgame, with next to nothing left on the board'),

  // ---- your mistakes: clock ----
  slow: s(APT, 'You thought for a long time, and it was a mistake'),
  rushed: s(BIG, 'You moved within seconds although you had plenty of time, and it was a mistake'),
  'clock.low': s(APT, 'You had hardly any time left, and made a mistake', 4),

  // ---- traps ----
  'fell.trap': s(BIG, 'They set a trap, and you fell into it'),
  'trap.worked': s(BIG, 'You set a trap, and they fell into it'),
  'trap.seen': s(BIG, 'You set a trap, and they saw through it'),

  // ---- their move, by its label ----
  'their.brilliant': s(BIG, 'They played a brilliant move'),
  'their.great': s(APT, 'They played a great move'),
  'their.best': s(PLAIN, 'They played the best move'),
  'their.excellent': s(PLAIN, 'They played an excellent move'),
  'their.good': s(PLAIN, 'They played a good move, a touch below the best'),
  'their.tricky': s(APT, 'They set a trap for you'),
  'their.book': s(PLAIN, 'They played a known opening move'),
  'their.forced': s(PLAIN, 'They had only one legal move'),
  'their.inaccuracy': s(PLAIN, 'They played an inaccuracy'),
  'their.mistake': s(PLAIN, 'They made a mistake, and you are not worse now'),
  'their.miss': s(APT, 'They had a chance, and missed it'),
  'their.blunder': s(APT, 'They blundered, and you are not worse now'),
  'their.slip': s(APT, 'They made a serious mistake, but you are still behind'),

  // ---- their move, more exactly ----
  'their.great.only': s(BIG, 'They found the only good move'),
  'their.sacrifice': s(BIG, 'They gave up a piece, and it works'),
  'their.miss.mate': s(BIG, 'They had a forced mate, and missed it'),
  'their.blunder.winning': s(APT, 'They blundered, and you are winning now'),
  'their.blunder.after': s(APT, 'They blundered, after you had made a serious mistake earlier'),
  'their.fork': s(BIG, 'They forked two of your pieces'),
  'their.pin': s(APT, 'They pinned a piece of yours'),
  'their.skewer': s(BIG, 'They skewered two of your pieces'),
  'their.discovered': s(BIG, 'They uncovered an attack on you'),
  'their.trapped': s(BIG, 'They trapped a piece of yours'),
  'their.check': s(APT, 'They gave check'),
  'their.checks': s(APT, 'They gave check, for at least the third move in a row', 6),
  'their.castle': s(APT, 'They castled'),
  'their.promotion': s(BIG, 'They got a new queen'),
  'their.underpromotion': s(BIG, 'They promoted to a knight, a bishop or a rook'),
  'their.threat': s(APT, 'They threaten something'),
  'their.capture': s(APT, 'They took something of yours'),
  'their.capture.piece': s(APT, 'They took a piece of yours, not a pawn'),
  'their.trade': s(APT, 'They took a piece, and you can take back one of equal value'),
  'their.recapture': s(APT, 'They took back, and it is even'),
  'their.ahead': s(APT, 'They play well, and they are ahead', LASTING),
  'their.rushed': s(APT, 'They moved within seconds although they had plenty of time, and it was a mistake'),
  'their.clock.low': s(APT, 'They had hardly any time left, and made a mistake'),

  // ---- the end of the game ----
  mated: s(END, 'They checkmated you'),
  'mated.early': s(END, 'They checkmated you within the first twelve moves'),
  'you.mated': s(END, 'You checkmated them'),
  'you.mated.early': s(END, 'You checkmated them within the first twelve moves'),
  resigned: s(END, 'You resigned in a lost position'),
  'resigned.early': s(END, 'You resigned, and the position was not lost'),
  flagged: s(END, 'You lost on time'),
  lost: s(OVER, 'You lost'),
  'lost.thrown': s(END, 'You lost, and had been winning'),
  won: s(OVER, 'You won'),
  'won.resigned': s(END, 'They resigned, and you were winning'),
  'won.time': s(END, 'You won on time'),
  'won.time.lucky': s(END, 'You won on time, and were not better'),
  'won.left': s(END, 'They left the game'),
  'won.lucky': s(END, 'You won, and had been losing'),
  'won.comeback': s(END, 'You won, and had been as good as lost'),
  draw: s(OVER, 'The game was drawn'),
  'draw.saved': s(END, 'The game was drawn, and you had been losing'),
  'draw.thrown': s(END, 'The game was drawn, and you had been winning'),
  'draw.repeat': s(END, 'The game was drawn after the same position had come up three times'),
  stalemate: s(END, 'The game was drawn by stalemate'),
  'stalemate.thrown': s(END, 'You were winning, and gave stalemate'),

  // ---- a coach with two personalities ----
  enter: s(TURN, 'This personality has just taken over from the other one'),
  'enter.mistake': s(TURN, 'This personality has just taken over from the other one, after a serious mistake of yours'),

  // ---- before the first move, above the report ----
  intro: s(PLAIN, 'Before the review of any game'),
  'intro.won': s(APT, 'Before the review of a game you won'),
  'intro.lost': s(APT, 'Before the review of a game you lost'),
  'intro.draw': s(APT, 'Before the review of a draw'),
  'intro.messy': s(APT, 'Before the review of a game with at least three serious mistakes of yours'),
  'intro.clean': s(APT, 'Before the review of a game without a serious mistake of yours'),
  'intro.brilliant': s(APT, 'Before the review of a game with a brilliant move of yours'),
  'intro.comeback': s(APT, 'Before the review of a game that you nearly lost, but did not'),
  'intro.thrown': s(APT, 'Before the review of a game that you were winning, but did not win'),
  'intro.short': s(APT, 'Before the review of a short game'),
  'intro.long': s(APT, 'Before the review of a long game'),
  'intro.fast': s(APT, 'Before the review of a fast game'),
  'intro.bot': s(APT, 'Before the review of a game against the computer'),
  low: s(APT, 'Above the report: your accuracy was low'),
  'low.lost': s(APT, 'Above the report: your accuracy was low, and you lost'),
  'low.won': s(APT, 'Above the report: your accuracy was low, and you won'),
  high: s(APT, 'Above the report: your accuracy was high'),
  'high.lost': s(APT, 'Above the report: your accuracy was high, and you lost'),
  'no.endgame': s(APT, 'Above the report: you lost, and there was no endgame'),

  // ---- the summary ----
  'sum.done': s(PLAIN, 'Opens the summary of any game'),
  'sum.won': s(APT, 'Opens the summary of a game you won'),
  'sum.lost': s(APT, 'Opens the summary of a game you lost'),
  'sum.drew': s(APT, 'Opens the summary of a draw'),
  'sum.comeback': s(BIG, 'Opens the summary of a game that you nearly lost, but did not'),
  'sum.thrown': s(BIG, 'Opens the summary of a game that you were winning, but did not win'),
  'sum.high': s(PLAIN, 'About your accuracy when it was high'),
  'sum.mid': s(PLAIN, 'About your accuracy when it was middling'),
  'sum.low': s(PLAIN, 'About your accuracy when it was low'),
  'sum.best': s(PLAIN, 'Your best move, which is on the board'),
  'sum.turn': s(PLAIN, 'The move that changed the game most, which is on the board'),
  'sum.strong.opening': s(PLAIN, 'The opening was your best part of the game'),
  'sum.strong.middlegame': s(PLAIN, 'The middlegame was your best part of the game'),
  'sum.strong.endgame': s(PLAIN, 'The endgame was your best part of the game'),
  'sum.weak.opening': s(PLAIN, 'The opening was your weakest part of the game'),
  'sum.weak.middlegame': s(PLAIN, 'The middlegame was your weakest part of the game'),
  'sum.weak.endgame': s(PLAIN, 'The endgame was your weakest part of the game'),
  'sum.end': s(PLAIN, 'Ends the summary'),

  // ---- three things to work on ----
  'tip.loose': s(PLAIN, 'Advice: keep your pieces guarded'),
  'tip.double': s(PLAIN, 'Advice: see forks coming'),
  'tip.lines': s(PLAIN, 'Advice: watch open lines, for pins, skewers and uncovered attacks'),
  'tip.mate': s(PLAIN, 'Advice: look for mate first'),
  'tip.punish': s(PLAIN, 'Advice: use their mistakes'),
  'tip.threats': s(PLAIN, 'Advice: ask what they want'),
  'tip.replies': s(PLAIN, 'Advice: check their best reply'),
  'tip.king': s(PLAIN, 'Advice: keep your king covered'),
  'tip.pawns': s(PLAIN, 'Advice: mind your pawns'),
  'tip.development': s(PLAIN, 'Advice: finish your development first'),
  'tip.clock': s(PLAIN, 'Advice: keep some time for the end'),
  'tip.rush': s(PLAIN, 'Advice: slow down when it matters'),
  'tip.convert': s(PLAIN, 'Advice: win won games'),
  'tip.defend': s(PLAIN, 'Advice: defend stubbornly'),
  'tip.endgame': s(PLAIN, 'Advice: practise endgames'),
  'tip.opening': s(PLAIN, 'Advice: know your opening'),
  'tip.choices': s(PLAIN, 'Advice: compare two moves'),
} as const satisfies Record<string, SituationInfo>;

export type Situation = keyof typeof SITUATIONS;

export const isSituation = (name: string): name is Situation => Object.hasOwn(SITUATIONS, name);
export const situationInfo = (name: Situation): SituationInfo => SITUATIONS[name];

/** A coach needs plain lines for these: without them there would be moments with nothing to say. */
export const NEEDED: readonly Situation[] = [
  'intro', 'brilliant', 'great', 'best', 'excellent', 'good', 'tricky', 'book', 'forced', 'inaccuracy', 'mistake', 'blunder',
  'gift.missed', 'win.missed', 'mate.missed', 'mate1.missed',
  'their.brilliant', 'their.great', 'their.best', 'their.excellent', 'their.good', 'their.tricky', 'their.book', 'their.forced', 'their.inaccuracy', 'their.mistake', 'their.miss', 'their.blunder', 'their.slip',
  'won', 'lost', 'draw', 'sum.done', 'sum.end',
];
