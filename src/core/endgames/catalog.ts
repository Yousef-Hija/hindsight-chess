/** Endings to play out: basic mates, theory that every player needs, and famous studies. */
import type { ColorChar } from '@/core/types';
import type { Material } from './tables';

export type EndingGroup = 'mates' | 'pawns' | 'rooks' | 'queens' | 'studies';

/** Where a random start comes from. The numbers are moves to mate with best play. */
export interface Stage {
  name: string;
  from: number;
  to: number;
  rating: number;
}

export interface Ending {
  id: string;
  name: string;
  group: EndingGroup;
  /** The reader's side. */
  side: ColorChar;
  /** `mate`: nothing less. `queen`: get a new piece safely. `alone`: win everything the enemy king has left. `draw`: hold on. */
  goal: 'mate' | 'queen' | 'alone' | 'draw';
  /** The start, or a typical position of an ending that starts anew every time. */
  fen: string;
  rating: number;
  /** One line for the list. */
  short: string;
  /** How it is done, step by step. */
  steps: readonly string[];
  /** The steps give the solution away, so they come afterwards. */
  secret?: boolean;
  /** Random starts, with these men. */
  random?: { material: Material; stages: readonly Stage[]; /** Only one move keeps the result. */ single?: boolean };
  /** Tables that know what may come up. */
  tables?: readonly Material[];
  /** For a draw: own moves until it counts as held. */
  hold?: number;
  /** The main line. The opponent follows it as long as the reader does. */
  line?: readonly string[];
  by?: string;
}

export const ENDING_GROUPS: Record<EndingGroup, { name: string; text: string }> = {
  mates: { name: 'Mate a lone king', text: 'A new position every time. The king holds out as long as it can.' },
  pawns: { name: 'King and pawn', text: 'One step decides between a win and a draw.' },
  rooks: { name: 'Rook endings', text: 'The positions that most endings come down to.' },
  queens: { name: 'Queen, bishop and knight', text: 'Wins with a method, and draws that look lost.' },
  studies: { name: 'Studies', text: 'One way only, and seldom the one you see first.' },
};

const mates = (id: string, name: string, material: Material, fen: string, short: string, stages: Stage[], steps: string[]): Ending =>
  ({ id, name, group: 'mates', side: 'w', goal: 'mate', fen, rating: stages.at(-1)!.rating, short, steps, random: { material, stages }, tables: [material] });

export const ENDINGS: readonly Ending[] = [
  mates('queen-rook', 'Queen and rook', 'QR', '8/8/8/4k3/8/8/8/R2QK3 w - - 0 1', 'Line by line to the edge',
    [{ name: 'Last moves', from: 2, to: 3, rating: 450 }, { name: 'Anywhere', from: 4, to: 6, rating: 550 }],
    ['Queen and rook take turns. One holds a line, the other gives check on the next one.', 'The king has to step back every time, until it stands at the edge.', 'Your own king isn\'t needed.']),
  mates('two-rooks', 'Two rooks', 'RR', '8/8/8/4k3/8/8/8/R3K2R w - - 0 1', 'The ladder',
    [{ name: 'Last moves', from: 2, to: 3, rating: 500 }, { name: 'Anywhere', from: 5, to: 7, rating: 650 }],
    ['One rook shuts the king off along a rank or a file.', 'The other rook gives check on the next line, and the king has to go back.', 'If the king comes close to a rook, slide that rook to the far end of its line and go on.']),
  mates('queen', 'Queen', 'Q', '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', 'Build a box, then bring the king',
    [{ name: 'Last moves', from: 2, to: 4, rating: 600 }, { name: 'Anywhere', from: 7, to: 10, rating: 800 }],
    ['Put the queen a knight\'s jump away from the king. Follow each of its steps, and its box gets smaller.', 'Once the king stands at the edge, leave the queen where she is and bring your own king.', 'The lone king needs a free square until it is mate. Without one it is stalemate.', 'With your king close by, the queen gives mate right in front of the other king.']),
  mates('rook', 'Rook', 'R', '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', 'Rook and king work together',
    [{ name: 'Last moves', from: 2, to: 6, rating: 850 }, { name: 'Anywhere', from: 11, to: 16, rating: 1100 }],
    ['The rook shuts the king in a box. Make the box smaller whenever the rook is safe.', 'Your king has to help. Bring it opposite the other king, with one line in between.', 'When the kings face each other, a check from the side drives the king back one line.', 'If the other king isn\'t opposite yours, make a waiting move with the rook along its line.']),
  mates('two-bishops', 'Two bishops', 'BB', '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', 'A wall of two diagonals',
    [{ name: 'Last moves', from: 2, to: 6, rating: 1300 }, { name: 'Anywhere', from: 13, to: 19, rating: 1700 }],
    ['Two bishops side by side cover two neighbouring diagonals. The king can\'t cross that wall.', 'Bring your king up and move the wall forward, one diagonal at a time.', 'The mate happens in a corner, so drive the king along the edge into one.', 'Before the last moves, look out for stalemate. A waiting move with a bishop often helps.']),
  mates('bishop-knight', 'Bishop and knight', 'BN', '8/8/8/4k3/8/8/8/1N2KB2 w - - 0 1', 'Mate in the right corner',
    [{ name: 'Last moves', from: 2, to: 9, rating: 1650 }, { name: 'At the edge', from: 12, to: 20, rating: 2050 }, { name: 'Anywhere', from: 26, to: 33, rating: 2300 }],
    ['The mate works only in a corner that your bishop can reach. The king will run to one of the other two.', 'First drive the king to the edge. King, bishop and knight all have to help.', 'Then push it along the edge to the right corner. The knight\'s way looks like the letter W: f7, e5, d7, c5, b7.', 'You have 50 moves, and with best play it never takes more than 33.']),
  {
    id: 'queen-v-rook', name: 'Queen against rook', group: 'queens', side: 'w', goal: 'alone', fen: '8/8/8/3kr3/8/8/8/Q3K3 w - - 0 1', rating: 2400, short: 'Drive them apart and win the rook',
    random: { material: 'Q r', stages: [{ name: 'Short', from: 9, to: 15, rating: 1750 }, { name: 'Long', from: 22, to: 35, rating: 2400 }] }, tables: ['Q r', 'Q'],
    steps: ['Rook and king defend best side by side. Queen and king together push them to the edge.', 'There you want the position with your opponent to move. The rook then has to leave its king.', 'As soon as they are apart, a check forks them. Look two checks ahead.', 'Don\'t take the rook\'s last checks lightly: sometimes taking it is stalemate.'],
  },

  {
    id: 'square', name: 'The square', group: 'pawns', side: 'w', goal: 'queen', fen: '8/8/8/8/P4k2/8/8/K7 w - - 0 1', rating: 650, short: 'Does the king catch the pawn?', tables: ['P', 'Q', 'R'],
    steps: ['Draw a line from the pawn to the last rank, and make it one side of a square.', 'If the king can step into that square, it catches the pawn. If not, the pawn just runs.', 'From a4 the square reaches to e8. The king on f4 is about to step in, so the pawn has to go at once. Then the square is a5 to d8.'],
  },
  {
    id: 'pawn-win', name: 'Bring the pawn home', group: 'pawns', side: 'w', goal: 'queen', fen: '4k3/8/3K4/4P3/8/8/8/8 w - - 0 1', rating: 1150, short: 'Only one move wins',
    random: { material: 'P', stages: [{ name: 'One move wins', from: 8, to: 28, rating: 1150 }], single: true }, tables: ['P', 'Q', 'R'],
    steps: ['The king leads, the pawn follows.', 'Two ranks in front of the pawn lie its key squares: one straight ahead, one on each side. If your king gets to one of them, the pawn queens. From the fifth rank on, the squares one rank ahead count as well.', 'Kings face to face with one square in between: that is the opposition. Whoever has to move gives way.', 'With a pawn at the edge, the other king only has to reach the corner.'],
  },
  {
    id: 'pawn-hold', name: 'Stop the pawn', group: 'pawns', side: 'b', goal: 'draw', fen: '4k3/8/8/4K3/4P3/8/8/8 b - - 0 1', rating: 1250, short: 'Only one move draws', hold: 14,
    random: { material: 'P', stages: [{ name: 'One move draws', from: 0, to: 0, rating: 1250 }], single: true }, tables: ['P', 'Q', 'R'],
    steps: ['Stand in front of the pawn as long as you can.', 'When you have to go back, go straight back, never to the side.', 'Then you can answer the next step of the white king by standing right opposite it.', 'If the pawn reaches the seventh rank without check, you are lost. If it does so with check, it ends in stalemate.'],
  },
  {
    id: 'breakthrough', name: 'The breakthrough', group: 'pawns', side: 'w', goal: 'queen', fen: '8/ppp5/8/PPP5/8/6k1/8/6K1 w - - 0 1', rating: 1250, short: 'Three pawns against three', secret: true,
    steps: ['The white pawns are further ahead, so White can give two of them away.', 'The middle pawn goes first: b6. If the a-pawn takes, the c-pawn follows with c6. If the c-pawn takes, the a-pawn does with a6.', 'Either way one pawn gets through.'],
  },
  {
    id: 'two-against-one', name: 'Two against one', group: 'pawns', side: 'w', goal: 'queen', fen: '8/5p2/8/4K1P1/7P/6k1/8/8 w - - 0 1', rating: 1450, short: 'The black king attacks the pawns', secret: true,
    steps: ['The king can\'t guard both pawns, and it needn\'t.', 'After h5 the pawns look after each other: if the king takes one, the other one runs.'],
  },
  {
    id: 'zugzwang', name: 'Who has to move?', group: 'pawns', side: 'w', goal: 'queen', fen: '8/8/8/K7/2p5/2P1k3/8/8 w - - 0 1', rating: 1400, short: 'Come one step later', secret: true,
    steps: ['Both kings want to attack the other pawn while guarding their own. Whoever stands there and has to move loses the pawn.', 'So don\'t be first. Go to b5, wait for the king on d3, and only then step to b4.', 'If you go to b4 at once, the king comes to d3 and it is your turn.'],
  },
  {
    id: 'triangle', name: 'The triangle', group: 'pawns', side: 'w', goal: 'queen', fen: '2k5/8/p1P5/P2K4/8/8/8/8 w - - 0 1', rating: 1750, short: 'Lose a move on purpose', secret: true,
    steps: ['With Black to move, this position is won. So White has to come back to it one move later.', 'The white king goes round a triangle: d5, c4, d4 and back to d5. The black king has only two squares to answer, c8 and d8.', 'Back on d5 it is Black\'s turn. Kc7 is met by Kc5, and Kd8 by Kd6.'],
  },
  {
    id: 'outside', name: 'The outside passed pawn', group: 'pawns', side: 'w', goal: 'queen', fen: '8/5p1p/3k2p1/8/P2K4/6P1/5P1P/8 w - - 0 1', rating: 1150, short: 'Lure the king away',
    steps: ['The a-pawn is far from everything else. The black king has to go after it.', 'While it is away, your king walks to the other side and takes the pawns there.', 'Then you queen one of yours.'],
  },

  {
    id: 'lucena', name: 'Build a bridge', group: 'rooks', side: 'w', goal: 'queen', fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1', rating: 1650, short: 'Lucena\'s position: the king is in front of its pawn', tables: ['Q r'],
    steps: ['Your king has to come out, and then the checks begin. The rook will build the shelter.', 'First Rd1+ drives the king one file further away.', 'Then Rd4. That is the bridge.', 'Now the king steps out and walks towards the rook, from check to check. At the end the rook steps in between, and the pawn queens.'],
  },
  {
    id: 'philidor', name: 'Wait on the sixth rank', group: 'rooks', side: 'b', goal: 'draw', fen: '3k4/7R/8/3PK3/8/8/r7/8 b - - 0 1', rating: 1500, short: 'Philidor\'s position: a pawn down, and a draw', hold: 14, tables: ['Q r'],
    steps: ['Put the rook on the sixth rank. The white king can\'t get past it.', 'Stay on that rank, moving to and fro, until the pawn steps onto it.', 'Then go down to the first rank at once and give checks from behind. The king has no shelter any more, because its pawn has moved up.'],
  },
  {
    id: 'short-side', name: 'Checks from the side', group: 'rooks', side: 'b', goal: 'draw', fen: '6k1/4R3/4KP2/8/8/8/8/3r4 b - - 0 1', rating: 2000, short: 'Three moves hold, the others lose', hold: 12, tables: ['Q r'],
    steps: ['The pawn divides the board into a short side and a long side. Your king belongs on the short one, so that the long one stays free for the rook.', 'Give checks from far away. If the king comes too close to the rook, go to the other end of the line.', 'As long as the king has to run from checks, the pawn doesn\'t move.'],
  },
  {
    id: 'vancura', name: 'Attack from the side', group: 'rooks', side: 'b', goal: 'draw', fen: 'R7/6k1/P4r2/8/3K4/8/8/8 b - - 0 1', rating: 1900, short: 'Vančura\'s position: a pawn at the edge', hold: 14, tables: ['Q r'],
    steps: ['The rook attacks the pawn from the side, so the white rook is tied to a8.', 'When the white king comes to guard the pawn, give checks from the side. Then attack the pawn again.', 'Your king stays on g7 or h7. Anywhere else the white rook leaves with check, and the pawn goes on.', 'If the pawn steps to a7, bring your rook behind it with Ra6.'],
  },
  {
    id: 'cut-off', name: 'Cut the king off', group: 'rooks', side: 'w', goal: 'alone', fen: '5K2/1R6/3k4/8/2p5/8/8/8 w - - 0 1', rating: 1500, short: 'Rook against pawn', secret: true, tables: ['R'],
    steps: ['The pawn is only dangerous together with its king. So the rook draws a line between them: Rb5, along the fifth rank.', 'If the pawn goes on alone, the rook gets behind it and picks it up.', 'If it waits, your king walks over. Time is on your side.'],
  },
  {
    id: 'knight-promotion', name: 'Queen or knight?', group: 'rooks', side: 'b', goal: 'draw', fen: '8/8/8/8/8/5K2/4p2R/5k2 b - - 0 1', rating: 1450, short: 'The pawn is one step from queening', secret: true, hold: 10, tables: ['R n'],
    steps: ['A new queen would lose at once: Rh1 is mate.', 'A knight gives check and wins the time to get away. e1=N+ is the only move.', 'After that, keep the knight close to its king. A knight on its own gets caught.'],
  },
  {
    id: 'rook-v-bishop', name: 'Rook against bishop', group: 'rooks', side: 'b', goal: 'draw', fen: '7k/8/6K1/8/3b4/8/8/R7 b - - 0 1', rating: 1700, short: 'One move holds', hold: 14,
    random: { material: 'R b', stages: [{ name: 'One move draws', from: 0, to: 0, rating: 1700 }], single: true }, tables: ['R b', 'R'],
    steps: ['The king is safe in a corner that the bishop doesn\'t reach. There the bishop can step in front of checks, and taking it is stalemate or nothing.', 'The corner of the bishop\'s own colour is the wrong one.', 'Keep the bishop out of forks: king and bishop shouldn\'t stand on one line when the rook arrives.'],
  },
  {
    id: 'rook-v-knight', name: 'Rook against knight', group: 'rooks', side: 'b', goal: 'draw', fen: '4kn2/8/5K2/8/8/8/7R/8 b - - 0 1', rating: 1750, short: 'One move holds', hold: 14,
    random: { material: 'R n', stages: [{ name: 'One move draws', from: 0, to: 0, rating: 1750 }], single: true }, tables: ['R n', 'R'],
    steps: ['King and knight stay together. A knight that is cut off from its king is lost.', 'Keep away from the corners. The knight has no room there.', 'At the edge, answer threats of mate with a check from the knight, or put it right next to the king.'],
  },
  {
    id: 'philidor-bishop', name: 'Rook and bishop against rook', group: 'rooks', side: 'w', goal: 'alone', fen: '3k4/4r3/3K4/3B4/8/8/8/5R2 w - - 0 1', rating: 2500, short: 'The hardest of the basic wins', tables: ['R'], by: 'François-André Philidor, 1749',
    steps: ['The kings face each other, and the bishop shields yours. Now every threat of mate counts.', 'Start with Rf8+ and Rf7. The black rook has to leave the last rank.', 'Make threats that force the rook to a worse line. In the end the bishop takes its last good square away.', 'Look for a quiet bishop move that stops the checks and brings back the threat of mate.'],
  },

  {
    id: 'queen-v-pawn', name: 'Queen against a pawn on the seventh', group: 'queens', side: 'w', goal: 'alone', fen: '6K1/8/8/8/Q7/8/3pk3/8 w - - 0 1', rating: 1450, short: 'Steps down to the pawn', tables: ['Q', 'Q r'],
    steps: ['Bring the queen closer with checks and with pins, step by step.', 'Aim for a check that makes the king stand in front of its own pawn.', 'For one move the pawn can\'t queen. Use it to bring your king one square nearer.', 'Repeat until your king arrives. This works against a pawn on the b-, d-, e- and g-file.'],
  },
  {
    id: 'queen-near', name: 'The king is near enough', group: 'queens', side: 'w', goal: 'alone', fen: '8/8/8/3K4/8/8/pk6/4Q3 w - - 0 1', rating: 1500, short: 'A pawn at the edge, and a win all the same', tables: ['Q', 'Q r'], secret: true,
    steps: ['Against a pawn on the a-file, a far king only gets a draw. Here it is close enough.', 'So White may even let the pawn queen: with the black king in the corner, queen and king mate together.', 'Kc4 is the quickest way.'],
  },
  {
    id: 'corner', name: 'Hide in the corner', group: 'queens', side: 'b', goal: 'draw', fen: '6K1/8/8/8/3Q4/8/pk6/8 b - - 0 1', rating: 1300, short: 'A pawn at the edge holds against the queen', hold: 10, tables: ['Q', 'Q r'],
    steps: ['Stay next to your pawn, and go in front of it into the corner when a check asks for it.', 'With the king on a1 and the pawn on a2, you have no moves left. If the white king uses that moment to come closer, it is stalemate.', 'So the queen has to keep checking, and nothing changes.'],
  },
  {
    id: 'bishop-pawn', name: 'Give the pawn away', group: 'queens', side: 'b', goal: 'draw', fen: '6K1/8/8/8/1Q6/8/1kp5/8 b - - 0 1', rating: 1450, short: 'A pawn on the c-file holds as well', hold: 10, tables: ['Q', 'Q r'],
    steps: ['Don\'t step in front of the pawn. That gives White the time to come closer.', 'Go to the corner instead: Ka1. If the queen takes the pawn, it is stalemate.', 'This works with a pawn on the c- or f-file. On the others the queen wins.'],
  },
  {
    id: 'wrong-bishop', name: 'The wrong bishop', group: 'queens', side: 'b', goal: 'draw', fen: '6k1/8/6K1/7P/8/3B4/8/8 b - - 0 1', rating: 950, short: 'A bishop and a pawn behind, and safe', hold: 10, tables: ['P'],
    steps: ['The pawn wants to queen on h8, a dark square. The bishop only covers light ones.', 'So go into the corner, and stay there. Nothing can drive you out.', 'In the end it is stalemate, or the pawn is lost.'],
  },
  {
    id: 'opposite-bishops', name: 'Bishops of opposite colours', group: 'queens', side: 'b', goal: 'draw', fen: '8/2b1k3/8/3PP3/2B1K3/8/8/8 b - - 0 1', rating: 1900, short: 'Two pawns behind, and a draw', hold: 14,
    steps: ['Your bishop covers the dark squares, and the white one can never fight for them.', 'Keep the bishop on the diagonal from b8 to h2. There it attacks the pawn on e5 and guards d6.', 'The king waits on e7 and d7. If the pawns go on, blockade them.'],
  },
  {
    id: 'bishop-line', name: 'Two diagonals', group: 'queens', side: 'w', goal: 'queen', fen: '8/8/2KP4/8/8/5k2/8/2b1B3 w - - 0 1', rating: 1750, short: 'The black bishop has to give itself up', secret: true,
    steps: ['The black bishop has to cover d8 or d7 in time. Two diagonals lead to d8: one from h4, one from a5.', 'Bh4 takes the first one away for good.', 'The king takes care of the second. On b6 it covers a5 and c7, and the pawn walks through.'],
  },

  {
    id: 'reti', name: 'Two goals at once', group: 'studies', side: 'w', goal: 'draw', fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1', rating: 1750, short: 'White is two steps too late', secret: true, hold: 7, by: 'Richard Réti, 1921',
    steps: ['The king can\'t catch the black pawn, and it is too far away to help its own.', 'But on the diagonal it comes closer to both: g7, f6, e5. A diagonal step is no longer than a straight one.', 'If Black spends a move on the white pawn, the king catches the black one. If Black runs, the white pawn queens as well.'],
  },
  {
    id: 'saavedra', name: 'The Saavedra position', group: 'studies', side: 'w', goal: 'alone', fen: '8/8/1KP5/3r4/8/8/8/k7 w - - 0 1', rating: 1950, short: 'White wins, and it takes six precise moves', secret: true, tables: ['Q r', 'R'], by: 'Georges Barbier and Fernando Saavedra, 1895',
    line: ['c6c7', 'd5d6', 'b6b5', 'd6d5', 'b5b4', 'd5d4', 'b4b3', 'd4d3', 'b3c2', 'd3d4', 'c7c8r', 'd4a4', 'c2b3'],
    steps: ['After c7 the rook checks along the d-file. The king comes down next to it, square by square, and must not go to the c-file too early.', 'On c2 it is safe from checks. Black\'s last trick is Rd4: after a queen comes Rc4+, and taking the rook is stalemate.', 'So the pawn becomes a rook. That threatens mate on a8, and Black has only Ra4.', 'Kb3 attacks the rook and threatens mate on c1. Black can\'t stop both.'],
  },
  {
    id: 'lasker', name: 'One square is right', group: 'studies', side: 'w', goal: 'queen', fen: '8/k7/3p4/p2P1p2/P2P1P2/8/8/K7 w - - 0 1', rating: 2600, short: 'Every step of one king answers a step of the other', secret: true, by: 'Emanuel Lasker and Gustavus Reichhelm, 1901',
    steps: ['White can break in on two sides, at b5 and at h4. The black king has to watch both.', 'So every square of the white king has a partner square for the black one. Whoever reaches such a pair without having to move gets what it wants.', 'Kb1 is the only start. The king goes over c1 and d1, always so that Black stands on the wrong square.', 'Once the king is through, it takes a pawn, and one of the others queens.'],
  },
  {
    id: 'rook-promotion', name: 'Not so fast', group: 'studies', side: 'w', goal: 'mate', fen: '8/5P1k/5K2/8/8/8/8/8 w - - 0 1', rating: 750, short: 'Mate in two', secret: true, tables: ['P', 'Q', 'R'],
    steps: ['A queen on f8 covers one square too many: Black has no move left, and it is stalemate.', 'A rook leaves h6 free. The king has to go there, and Rh8 is mate.'],
  },
];

const BY_ID = new Map(ENDINGS.map((e) => [e.id, e]));
export const endingOf = (id: string): Ending | undefined => BY_ID.get(id);
export const endingsIn = (group: EndingGroup): Ending[] => ENDINGS.filter((e) => e.group === group);
/** The quiz has no moves, so it stands beside the list. */
export const QUIZ = { id: 'win-or-draw', name: 'Win or draw?', rating: 1200, short: 'King and pawn against king: decide at a glance', fen: '8/8/8/4k3/8/3KP3/8/8 w - - 0 1' } as const;

/** How results are filed. Earlier stages of an ending have their own. */
export const endingFeat = (id: string, stage?: number): string => {
  const stages = BY_ID.get(id)?.random?.stages.length ?? 1;
  return stage === undefined || stage >= stages - 1 ? `endgame-${id}` : `endgame-${id}~${stage + 1}`;
};
export const isEndingFeat = (feat: string): boolean => feat.startsWith('endgame-');

const PIECE: Record<string, string> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

/** Who the reader is, and what there is to do. A study doesn't say what will be won. */
export function taskOf(e: Ending): string {
  const side = e.side === 'w' ? 'White' : 'Black';
  const enemy = e.side === 'w' ? 'black' : 'white';
  if (e.goal === 'mate') return `You are ${side}. Mate the ${enemy} king.`;
  if (e.goal === 'queen') return `You are ${side}. Queen a pawn and keep the new piece.`;
  if (e.goal === 'alone') {
    const men = [...e.fen.split(' ')[0]].filter((c) => /[a-z]/i.test(c) && (c === c.toLowerCase()) === (e.side === 'w') && !/k/i.test(c));
    return e.secret || men.length !== 1 ? `You are ${side}. Win the game.` : `You are ${side}. Win the ${enemy} ${PIECE[men[0].toLowerCase()]}.`;
  }
  return `You are ${side}. Hold the draw.`;
}
