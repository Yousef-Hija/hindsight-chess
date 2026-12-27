/**
 * The catalogue of puzzle themes: what each one is called, what it means and how to spot it.
 * Files name themes by their place in THEMES, so new ones go at the end of THEME_IDS.
 */

export type GroupId = 'goal' | 'motif' | 'mate' | 'phase' | 'endgame' | 'special' | 'source';

export interface ThemeInfo {
  id: string;
  name: string;
  group: GroupId;
  /** One sentence on what it is. */
  what: string;
  /** How to find it. Also the first hint of a themed set. */
  tip: string;
}

export const GROUPS: Record<GroupId, { name: string; text: string }> = {
  goal: { name: 'By goal', text: 'Mate, win, or hold on: practise one kind of ending to a combination.' },
  motif: { name: 'Tactical motifs', text: 'The building blocks of every combination, one at a time.' },
  mate: { name: 'Checkmate patterns', text: 'Learn the pictures, and you will see them coming in your own games.' },
  phase: { name: 'Opening and middlegame', text: 'Early traps, weak squares and attacks on the king.' },
  endgame: { name: 'Endgames', text: 'Few pieces, exact play: races, opposition and every kind of ending.' },
  special: { name: 'Special moves', text: 'Promotion, castling, en passant and draws by the rules.' },
  source: { name: 'From strong games', text: 'Positions that titled players had on their boards.' },
};

const goal = (id: string, name: string, what: string, tip: string): ThemeInfo => ({ id, name, group: 'goal', what, tip });
const motif = (id: string, name: string, what: string, tip: string): ThemeInfo => ({ id, name, group: 'motif', what, tip });
const mate = (id: string, name: string, what: string, tip: string): ThemeInfo => ({ id, name, group: 'mate', what, tip });
const phase = (id: string, name: string, what: string, tip: string): ThemeInfo => ({ id, name, group: 'phase', what, tip });
const endgame = (id: string, name: string, what: string, tip: string): ThemeInfo => ({ id, name, group: 'endgame', what, tip });
const special = (id: string, name: string, what: string, tip: string): ThemeInfo => ({ id, name, group: 'special', what, tip });
const source = (id: string, name: string, what: string, tip: string): ThemeInfo => ({ id, name, group: 'source', what, tip });

/** In the order in which they are shown. */
export const THEMES: readonly ThemeInfo[] = [
  goal('mateIn1', 'Mate in 1', 'One move ends the game.', 'Go through every check. One of them leaves the king no square, no block and no capture.'),
  goal('mateIn2', 'Mate in 2', 'Mate in two moves, whatever the answer.', 'Start with the checks and count the king\'s squares after each. The fewer replies, the better.'),
  goal('mateIn3', 'Mate in 3', 'Mate in three moves, whatever the answer.', 'Look for a sacrifice that drags the king out or shuts it in. Then it is a mate in two.'),
  goal('mateIn4', 'Mate in 4', 'Mate in four moves, whatever the answer.', 'Follow the forcing line to its end before you move: check, capture, threat.'),
  goal('mateIn5', 'Mate in 5 or more', 'A long mate, forced from the first move to the last.', 'Drive the king step by step. Every move has to leave it only one way to go.'),
  goal('crushing', 'Play and win', 'There is no mate yet, but the right moves decide the game.', 'Compare all forcing moves and count what each one wins at the end of the line.'),
  goal('advantage', 'Gain the upper hand', 'Come out of the skirmish clearly better.', 'A small, safe gain is enough. Check what your opponent can take back.'),
  goal('material', 'Win material', 'Win a pawn, a piece or more by force.', 'List the pieces that are loose or badly guarded. Two of them at once are a target.'),
  goal('equality', 'Save the game', 'You are in trouble. Find the way back to a draw or an even game.', 'Look for checks and counter-threats first. A passive move loses.'),
  goal('defensiveMove', 'Only defence', 'One precise move holds the position, and the others lose something.', 'Ask what your opponent threatens, then find the move that stops all of it.'),

  motif('fork', 'Fork and double attack', 'One piece attacks two or more targets at once.', 'Look for a square from which a knight, a queen or a pawn hits two loose pieces, or a king and a piece.'),
  motif('pin', 'Pin', 'A piece can\'t move, or shouldn\'t, because something more valuable stands behind it.', 'Look along open lines for a piece in front of its king or queen. A pinned piece guards nothing.'),
  motif('skewer', 'Skewer', 'A valuable piece has to step aside, and the one behind it falls.', 'Find two pieces on one line with the more valuable one in front.'),
  motif('discoveredAttack', 'Discovered attack', 'A piece moves away and opens the line of the piece behind it.', 'Look for your own pieces that stand in each other\'s way. The one that moves can do harm for free.'),
  motif('discoveredCheck', 'Discovered check', 'The piece that moves away uncovers a check, so it may go anywhere.', 'With the king in check, the piece that moved can take whatever it likes. Find the greediest square.'),
  motif('doubleCheck', 'Double check', 'Two pieces give check at once, and only a king move helps.', 'Blocks and captures don\'t work against two checks. Count only the king\'s own squares.'),
  motif('deflection', 'Deflection', 'A defender is pulled away from its job.', 'Ask which piece holds the position together. Then find a move it can\'t ignore.'),
  motif('attraction', 'Decoy', 'A piece, often the king, is lured to a square where it can be hit.', 'Picture the winning blow first. Then find the sacrifice that brings the target to the right square.'),
  motif('capturingDefender', 'Remove the defender', 'Take the piece that guards another one.', 'Find the target, count its guards and take the guard first.'),
  motif('intermezzo', 'In-between move', 'Before the expected recapture comes a stronger threat, the Zwischenzug.', 'When a recapture looks automatic, check whether a check or a bigger threat comes first.'),
  motif('sacrifice', 'Sacrifice', 'Give material for something worth more.', 'Look at the captures and checks that seem to lose a piece. Follow each one two moves further.'),
  motif('queenSacrifice', 'Queen sacrifice', 'Give up the queen, because something bigger follows.', 'The queen can take or check anywhere near the king. Ask what happens after she is taken.'),
  motif('exchangeSacrifice', 'Exchange sacrifice', 'Give a rook for a knight or a bishop that matters more.', 'Find the knight or bishop that holds the defence together. A rook may be a fair price.'),
  motif('greekGift', 'Greek gift', 'The bishop gives itself up on h7 or h2 and the castled king is pulled out.', 'After the king takes, the knight and the queen need to join with check.'),
  motif('clearance', 'Clearance', 'Your own piece leaves a square or a line so that another can use it.', 'If a perfect square is taken by your own piece, move that piece away with a threat.'),
  motif('overloading', 'Overloaded defender', 'One piece has two jobs and can only do one.', 'Find a piece that guards two things. Attack one, and collect the other.'),
  motif('interference', 'Interference', 'A piece lands between two enemy pieces and cuts them off from each other.', 'Look for a square where the lines of two defenders cross.'),
  motif('xRayAttack', 'X-ray', 'A piece works through another one that stands in between.', 'Look past the first piece on a line. What stands behind it, and who guards that?'),
  motif('desperado', 'Desperado', 'A piece that is lost anyway takes what it can first.', 'If your piece is doomed, sell it dearly: look for its most expensive capture.'),
  motif('trappedPiece', 'Trapped piece', 'An enemy piece has no safe square left.', 'Find a piece with few moves. Take its last squares away before you attack it.'),
  motif('hangingPiece', 'Hanging piece', 'Something stands unguarded, or with too few guards.', 'Before every move, look for enemy pieces that nobody protects.'),
  motif('quietMove', 'Quiet move', 'The strongest move neither checks nor captures.', 'If every check runs out, look for a calm move that leaves no answer to the next threat.'),
  motif('collinearMove', 'Slide along the line', 'Two pieces face each other, and yours moves along the line instead of taking.', 'You need not capture. Ask which square on the same line leaves your opponent worse off.'),
  motif('windmill', 'Windmill', 'A rook and a bishop take turns with checks, and the rook eats its way through.', 'After a discovered check, the rook can come back with check and start again.'),

  mate('backRankMate', 'Back-rank mate', 'The king is shut in on its first rank by its own pawns.', 'If the king has no air hole, count the guards of the back rank and overload them.'),
  mate('corridorMate', 'Corridor mate', 'The king is stuck in a lane between its own pieces or the edge, and a rook or queen fires along it.', 'Look for a king that can only move along one file or rank. Open that line.'),
  mate('smotheredMate', 'Smothered mate', 'A knight gives mate, and the king\'s own pieces take its squares.', 'A cornered king with no room is the sign. Often the queen gives herself up to close the last square.'),
  mate('anastasiaMate', 'Anastasia\'s mate', 'A knight and a rook or queen catch the king at the side of the board.', 'With the knight on e7 or e2, open the h-file by a sacrifice and bring the rook.'),
  mate('arabianMate', 'Arabian mate', 'A knight and a rook mate a king in the corner.', 'The knight guards the rook next to the king and takes the last free square.'),
  mate('bodenMate', 'Boden\'s mate', 'Two bishops on crossing diagonals mate a king hemmed in by its own pieces.', 'A king castled long, with open diagonals towards it, is the sign.'),
  mate('epauletteMate', 'Epaulette mate', 'The king\'s own pieces stand on both sides of it like shoulder pads.', 'If rooks or other pieces flank the king, a queen in front of it may be enough.'),
  mate('hookMate', 'Hook mate', 'Rook, knight and pawn mate together: each guards the next.', 'The pawn guards the knight, the knight guards the rook, and the rook gives check.'),
  mate('operaMate', 'Opera mate', 'A rook mates on the back rank, guarded by a bishop from afar.', 'An uncastled king and a bishop that looks at d8 or d1 are the sign.'),
  mate('triangleMate', 'Triangle mate', 'Queen and rook form a triangle with the king and leave it no way out.', 'Bring the queen to the same line as the rook, one square apart, next to the king.'),
  mate('balestraMate', 'Balestra mate', 'A bishop gives mate while the queen covers the squares around.', 'Let the queen build the cage first. The bishop only gives the last check.'),
  mate('blindSwineMate', 'Blind swine mate', 'Two rooks on the seventh rank mate a castled king.', 'With both rooks on the seventh, look for checks on g7 and h7 in turn.'),
  mate('cornerMate', 'Corner mate', 'A knight mates a king in the corner, with a rook or queen on the next line.', 'Keep the king from leaving the corner. Then the knight needs one square.'),
  mate('dovetailMate', 'Cozio\'s mate', 'The queen stands diagonally next to the king, whose own pieces block the two squares left.', 'Find a guarded square diagonal to the king, and count which squares its own pieces take.'),
  mate('killBoxMate', 'Kill box mate', 'A rook next to the king, guarded by the queen, shuts it in a box of three by three.', 'Bring the queen to a square two steps away from the king. The rook closes the box.'),
  mate('morphysMate', 'Morphy\'s mate', 'A bishop gives mate, and a rook on the open file cuts the king off.', 'With the g-file open for your rook, look for a bishop check on the long diagonal.'),
  mate('pillsburysMate', 'Pillsbury\'s mate', 'A rook gives mate on the open file, and a bishop covers the corner.', 'When the g-file opens towards the king, check whether a bishop already guards h8 or h1.'),
  mate('swallowstailMate', 'Swallow\'s tail mate', 'The queen stands straight next to the king, whose own pieces block both squares behind.', 'Look for a king with pieces on its two far corners. A guarded queen in front of it mates.'),
  mate('vukovicMate', 'Vuković mate', 'A guarded rook gives mate at the edge while the knight covers the rest.', 'Rook and knight need a third piece that protects the rook. Often it is the king or a pawn.'),
  mate('doubleBishopMate', 'Two bishops', 'Two bishops on neighbouring diagonals leave the king no square.', 'Two bishops side by side cover a wide strip. Push the king to the edge of it.'),
  mate('twoRooksMate', 'Two rooks', 'Two rooks mate together, one line after the other.', 'One rook cuts the king off, the other gives check on the next line.'),
  mate('queenRookMate', 'Queen and rook', 'Queen and rook mate together with no help.', 'One of them guards the square, the other lands on it.'),
  mate('queenBishopMate', 'Queen and bishop', 'The bishop guards the square where the queen lands.', 'Line up queen and bishop on one diagonal, or let the bishop support the queen next to the king.'),
  mate('queenKnightMate', 'Queen and knight', 'The knight guards the square where the queen lands, or takes the last flights.', 'A knight on f5 or g5 near a castled king is the sign. Look at g7, h7 and f7.'),
  mate('matingNet', 'Mating net', 'A quiet move in the middle of the attack leaves no defence to mate.', 'Not every move has to be a check. Take the last square away and mate comes by itself.'),

  phase('opening', 'Opening tactics', 'A blow in the first moves of the game.', 'Look for a king still in the middle, loose pieces and an unguarded f-pawn.'),
  phase('openingTrap', 'Opening traps', 'Someone went wrong within the first ten moves.', 'A natural move was a mistake. Look for checks and double attacks with the queen.'),
  phase('attackingF2F7', 'Attack on f2 or f7', 'The weakest pawn of the opening, guarded only by the king.', 'Count attackers and defenders of f7 and f2. Knight, bishop and queen can all aim there.'),
  phase('middlegame', 'Middlegame', 'Most pieces are still on the board.', 'Checks, captures, threats: go through them in this order.'),
  phase('kingsideAttack', 'Kingside attack', 'An attack on a king that castled short.', 'Bring more pieces to the king than it has defenders. Then look for a sacrifice on g7 or h7.'),
  phase('queensideAttack', 'Queenside attack', 'An attack on a king that castled long.', 'The a-pawn and the diagonals are weaker there. Open a file next to the king.'),
  phase('exposedKing', 'Exposed king', 'A king with few defenders around it.', 'With an open king, every check counts double. Look for one that wins something on the way.'),
  phase('kingHunt', 'King hunt', 'Check by check, the king is chased across the board.', 'Don\'t stop checking too early. Drive the king towards your pieces, not away from them.'),

  endgame('endgame', 'Any endgame', 'Few pieces are left, and the kings join in.', 'Count passed pawns and tempi. Then bring the king.'),
  endgame('pawnEndgame', 'Pawn endgame', 'Kings and pawns only.', 'Count the moves of a race exactly. Who queens first, and with check?'),
  endgame('opposition', 'Opposition', 'The kings face each other, and the one that has to move gives way.', 'Step opposite the other king with one square in between, so that it is not your turn.'),
  endgame('pawnRace', 'Pawn race', 'Both sides run for a new queen.', 'Count to the end: a queen that comes one move later but takes a check first may still win.'),
  endgame('advancedPawn', 'Passed pawn', 'A pawn deep in enemy ground is about to queen.', 'Clear its path or drive the blocker away. The threat to queen ties the enemy pieces down.'),
  endgame('zugzwang', 'Zugzwang', 'Your opponent has to move, and every move makes things worse.', 'If nothing is threatened, look for a waiting move that keeps everything in place.'),
  endgame('rookEndgame', 'Rook endgame', 'Rooks and pawns: the ending you will meet most.', 'Keep the rook active, behind passed pawns, and cut the king off.'),
  endgame('bishopEndgame', 'Bishop endgame', 'Bishops and pawns.', 'Look at the colour of the squares. A bishop can\'t guard what stands on the other one.'),
  endgame('knightEndgame', 'Knight endgame', 'Knights and pawns.', 'Knights are slow against pawns on the edge. Forks and distant passed pawns decide.'),
  endgame('queenEndgame', 'Queen endgame', 'Queens and pawns.', 'Look for checks that trade queens or win a pawn. A far passed pawn is worth more than two others.'),
  endgame('queenRookEndgame', 'Queen and rook endgame', 'Queens, rooks and pawns: heavy pieces only.', 'King safety comes first. The side that attacks usually wins.'),

  special('promotion', 'Promotion', 'A pawn reaches the last rank.', 'Look for the move that clears the way for the pawn, or guards the square where it queens.'),
  special('underPromotion', 'Underpromotion', 'The pawn becomes a knight, a rook or a bishop, because a queen would be wrong.', 'A knight gives checks that a queen can\'t. A rook or a bishop avoids stalemate.'),
  special('castling', 'Castling', 'Castling itself is the winning move.', 'Castling moves two pieces at once. Look for a rook that arrives with check or with a double attack.'),
  special('enPassant', 'En passant', 'The special capture right after a pawn has moved two squares.', 'If a pawn has just passed yours by, taking it may open the decisive line.'),
  special('stalemate', 'Stalemate', 'With no legal move left and no check, the game is a draw.', 'If you are lost, get rid of your last moves, or offer a piece that must not be taken.'),
  special('perpetual', 'Perpetual check', 'Far behind, but the checks never end: a draw.', 'If you can\'t win, look for two checks that repeat. The king must have no way out of them.'),

  source('master', 'Master games', 'From games of titled players.', 'Strong players missed these too. Take your time.'),
  source('superGM', 'Games of the best', 'From games of the strongest players in the world.', 'Calculate to the end. The first idea is rarely the whole story.'),
];

/** How files number the themes. Never reorder, only add at the end. */
export const THEME_IDS: readonly string[] = [
  'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5', 'crushing', 'advantage', 'material', 'equality', 'defensiveMove',
  'fork', 'pin', 'skewer', 'discoveredAttack', 'discoveredCheck', 'doubleCheck', 'deflection', 'attraction', 'capturingDefender', 'intermezzo',
  'sacrifice', 'queenSacrifice', 'exchangeSacrifice', 'greekGift', 'clearance', 'overloading', 'interference', 'xRayAttack', 'desperado', 'trappedPiece',
  'hangingPiece', 'quietMove', 'collinearMove', 'windmill',
  'backRankMate', 'corridorMate', 'smotheredMate', 'anastasiaMate', 'arabianMate', 'bodenMate', 'epauletteMate', 'hookMate', 'operaMate', 'triangleMate',
  'balestraMate', 'blindSwineMate', 'cornerMate', 'dovetailMate', 'killBoxMate', 'morphysMate', 'pillsburysMate', 'swallowstailMate', 'vukovicMate',
  'doubleBishopMate', 'twoRooksMate', 'queenRookMate', 'queenBishopMate', 'queenKnightMate', 'matingNet',
  'opening', 'openingTrap', 'attackingF2F7', 'middlegame', 'kingsideAttack', 'queensideAttack', 'exposedKing', 'kingHunt',
  'endgame', 'pawnEndgame', 'opposition', 'pawnRace', 'advancedPawn', 'zugzwang', 'rookEndgame', 'bishopEndgame', 'knightEndgame', 'queenEndgame', 'queenRookEndgame',
  'promotion', 'underPromotion', 'castling', 'enPassant', 'perpetual', 'master', 'superGM', 'stalemate',
];

const BY_ID = new Map(THEMES.map((t) => [t.id, t]));

export const isTheme = (id: string): boolean => BY_ID.has(id);
export const themeInfo = (id: string): ThemeInfo => {
  const t = BY_ID.get(id);
  if (!t) throw new Error(`No theme "${id}"`);
  return t;
};
export const themesIn = (group: GroupId): ThemeInfo[] => THEMES.filter((t) => t.group === group);

/** Themes that say what a puzzle is about. The others tell where it comes from or how it ends. */
export const isMotif = (id: string): boolean => {
  const group = BY_ID.get(id)?.group;
  return group === 'motif' || group === 'mate' || group === 'special' || ['opposition', 'pawnRace', 'zugzwang', 'advancedPawn', 'kingHunt', 'attackingF2F7', 'exposedKing', 'defensiveMove'].includes(id);
};
