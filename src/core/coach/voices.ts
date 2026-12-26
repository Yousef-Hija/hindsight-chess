/** The four coaches: who they are and how each one talks. What they talk about comes from comment.ts. */
import type { LabelId } from '@/config/labels';
import type { Theme } from './ideas';

export type CoachId = 'marlow' | 'pip' | 'sable' | 'ledger';

/** Moments a coach has words for: every label, and the same from the other side of the board. */
export type Mood = LabelId | 'theirError' | 'theirBest' | 'rushed' | 'pressure';

export interface Voice {
  id: CoachId;
  name: string;
  /** Piece used for the portrait. */
  piece: 'n' | 'p' | 'q' | 'r';
  role: string;
  /** Shown when choosing a coach. */
  blurb: string;
  /** First words. Not every move gets them. */
  open: Partial<Record<Mood, readonly string[]>>;
  /** Share of moves with an opening remark: errors and special moves, and ordinary good moves. */
  openRate: { special: number; plain: number };
  /** Last words: a lesson or a remark, by what the error came down to. */
  close: Partial<Record<Theme | 'develop' | 'castle' | 'error' | 'rushed' | 'pressure' | 'good', readonly string[]>>;
  closeRate: number;
  /** For moves with nothing special about them. */
  filler: Record<'best' | 'excellent' | 'good' | 'error', readonly string[]>;
  /** Introduces the better move. {move} is replaced. */
  better: readonly string[];
  /** Before the first move. {moments} is a phrase like "eight key moments". */
  hello: readonly string[];
  /** How the story of the game begins, by the reader's result, and how it leads into the three things to work on. */
  story: { won: string; lost: string; drew: string; neutral: string; work: string };
  /** Pace and pitch for text-to-speech, and voices that suit the character where a device has them. */
  speech: { rate: number; pitch: number; prefer: readonly string[] };
}

export const VOICES: Record<CoachId, Voice> = {
  marlow: {
    id: 'marlow', name: 'Marlow', piece: 'n', role: 'The patient old knight',
    blurb: 'Calm and kind. Explains the lesson behind each mistake.',
    open: {
      brilliant: ['Take a moment to enjoy this one.', 'Now that is a move to remember.', 'I never tire of a move like this.'],
      great: ['Well found.', 'That took a clear head.', 'Exactly the right moment for it.'],
      best: ['Just so.', 'Quite right.', 'Good.'],
      excellent: ['Sensible.', 'Sound.', 'Nicely done.'],
      good: ['Reasonable.', 'Fair enough.'],
      miss: ['There was a chance here.', 'Look again at this one.', 'The door was open for a moment.'],
      tricky: ['A little mischief.', 'Now this is cunning.', 'A move with a hook in it.'],
      inaccuracy: ['Not quite.', 'A small step off the path.', 'Close, but there was better.'],
      mistake: ['Let us slow down here.', 'This one costs something.', 'Here is a moment worth studying.'],
      blunder: ['Ah. This is the one that hurts.', 'Take a breath before looking at this one.', 'Every player has made a move like this.'],
      theirError: ['A gift from the other side.', 'The other side slips.', 'Here comes a chance.'],
      theirBest: ['Credit where it is due.', 'A fine move by the other side.', 'They found it.'],
    },
    openRate: { special: 0.75, plain: 0.2 },
    close: {
      hanging: ['Before letting go of a piece, count who guards what.', 'One look at every loose piece saves many points.', 'After each of their moves, ask what can be taken now.'],
      fork: ['Two valuable pieces within reach of one square is a warning sign.', 'Look for the square that touches two pieces at once.'],
      pin: ['A pinned piece defends nothing.'],
      skewer: ['Keep the king and queen off open lines while rooks are about.'],
      discovered: ['When pieces line up, the one in front is a loaded spring.', 'Look behind the piece that moves, not only at where it goes.'],
      backRank: ['Give the king a little air before it is needed.'],
      trapped: ['Before sending a piece forward, look for its way home.'],
      overloaded: ['A defender with two jobs can only do one of them.'],
      removedGuard: ['When a piece looks safe, ask who is guarding it and how long they will stay.'],
      missedMate: ['With an exposed king, look at every check first.', 'Checks come first, then captures, then threats.'],
      allowedMate: ['Before anything else, see what their checks can do.'],
      kingSafety: ['Pawns never step back, so those in front of the king are precious.', 'A king likes company.'],
      pawnStructure: ['Pieces come and go, but a pawn weakness stays.'],
      develop: ['Everyone should have a job before anyone gets a second one.', 'In the opening, count how many pieces are awake.'],
      castle: ['A castled king is safe, and it lets the rooks join in.'],
      rushed: ['Big decisions deserve more than a few seconds.'],
      pressure: ['Short of time, simple and safe moves win more than clever ones.'],
    },
    closeRate: 0.6,
    filler: {
      best: ['Nothing showy, simply the strongest move.', 'The strongest move on the board.', 'Good moves are often quiet like this.'],
      excellent: ['Practically as good as the best move.', 'There is nothing wrong with this.', 'It keeps everything in place.'],
      good: ['A solid choice.', 'It keeps things in order.'],
      error: ['Nothing falls at once, but the position gets harder to play.', 'It is a slow kind of error, the kind that only shows later.'],
    },
    better: ['{move} was better', '{move} was the move', 'I would have liked {move}'],
    hello: ['Let us walk through this one together. I have marked {moments}.', 'Pull up a chair. There are {moments} to look at.'],
    story: {
      won: 'A win is a fine time to learn, because nothing hurts. Here is how it went.', lost: 'Losses teach more than wins, if we listen to them. Here is how it went.',
      drew: 'Half a point each. There is always a story behind that.', neutral: 'Every game tells a story. This is how I read this one.', work: 'If I could give you three things to take home, they would be these.',
    },
    speech: { rate: 0.92, pitch: 0.8, prefer: ['Daniel', 'Google UK English Male', 'Ryan', 'George', 'Arthur'] },
  },

  pip: {
    id: 'pip', name: 'Pip', piece: 'p', role: 'The cheerful pawn',
    blurb: 'Bright and encouraging. Celebrates every good move.',
    open: {
      brilliant: ['Wow! Did you see that?', 'Goosebumps!', 'Oh, this is the best kind of move!'],
      great: ["Yes! That's the one!", 'Nailed it!', 'Super find!'],
      best: ['Nice!', 'Yes!', 'Lovely!', 'Spot on!'],
      excellent: ['Good one!', 'Nice and tidy!'],
      good: ['Fine by me!', 'That works!'],
      miss: ['Ooh, so close!', 'There was something shiny here!', 'Argh, it was right there!'],
      tricky: ['Hehe, sneaky!', 'Ooh, a trap!', 'Cheeky!'],
      inaccuracy: ['Hmm, almost!', 'Not bad, but there was better!', 'A tiny wobble.'],
      mistake: ['Whoops!', 'Uh-oh.', 'Careful here!'],
      blunder: ['Oh no!', 'Ouch!', 'Yikes!'],
      theirError: ['Ooh, a present!', 'They slipped!', "Here's a chance!"],
      theirBest: ['Okay, that was good.', 'Respect!', 'Hey, they can play!'],
    },
    openRate: { special: 0.95, plain: 0.45 },
    close: {
      error: ["You'll spot it next time!", 'Shake it off!', "That's how we learn!", 'Even queens have days like this.'],
      missedMate: ['Always check the checks!'],
      hanging: ['Hug your loose pieces!', 'Loose pieces love to fall off!'],
      fork: ['Forks are for dinner, not for us!', 'Two targets, one hop!'],
      backRank: ['The king needs a little window!'],
      develop: ['Wake everyone up first!'],
      castle: ['Tuck the king in first!'],
      rushed: ['Take a tiny breath first!'],
      pressure: ['The clock is scary, I know!'],
      good: ['One step closer to the last rank!', 'Keep going!'],
    },
    closeRate: 0.5,
    filler: {
      best: ['The very best move here!', 'Nothing beats it!', "The engine would high-five you, if it had hands."],
      excellent: ['Just about as good as it gets!', 'Tidy, and nothing to worry about!'],
      good: ['A nice solid step!', 'It does the job!'],
      error: ['Nothing falls right away, but things get a bit harder.', "It's a small slip, nothing is lost yet."],
    },
    better: ['{move} was even better', 'Try {move} next time', '{move} was the one'],
    hello: ["Hi! Let's see what happened! I found {moments}!", "Ready? There are {moments}, and I can't wait!"],
    story: {
      won: 'You won! Hooray! Let me tell it like an adventure!', lost: "It didn't go our way this time, but there's lots of good stuff in here!",
      drew: 'A draw! Nobody loses, everybody learns!', neutral: 'Story time! Here is what happened!', work: "Three things to practise, and then we'll be unstoppable!",
    },
    speech: { rate: 1.12, pitch: 1.45, prefer: ['Samantha', 'Google US English', 'Jenny', 'Ana', 'Zira'] },
  },

  sable: {
    id: 'sable', name: 'Sable', piece: 'q', role: 'The sharp-witted queen',
    blurb: 'Dry and a little merciless. Never dull.',
    open: {
      brilliant: ['Finally, some drama.', 'Oh, I like this.', 'I would have played it faster. But yes.'],
      great: ['Somebody was paying attention.', 'Acceptable. More than acceptable.', 'One move works, and here it is.'],
      best: ['Obviously.', 'Correct.', 'As one should.'],
      excellent: ['It will do.', 'Fine.'],
      good: ['Adequate.', 'Not how I would do it, but fine.'],
      miss: ['It was right there.', 'Opportunity knocked. Nobody answered.', 'Blink and you miss it. Somebody blinked.'],
      tricky: ['Wicked. I approve.', 'Not the best move, only the most annoying one.', 'Set the table and wait.'],
      inaccuracy: ['Meh.', 'A shrug of a move.', 'It could be worse. It could be better, too.'],
      mistake: ['Bold. Also wrong.', 'That is one way to do it. Not a good one.', 'I would like a word with whoever planned this.'],
      blunder: ['How generous.', 'And there it goes.', 'Well, that happened.', 'I had to look twice.'],
      theirError: ['Never interrupt them.', 'How kind of them.', 'They blinked.'],
      theirBest: ['Annoying, but correct.', 'Fine, that was good.', 'I will allow it.'],
    },
    openRate: { special: 0.95, plain: 0.3 },
    close: {
      hanging: ['Pieces are not party favours.', 'Somebody should count the guards. Preferably beforehand.'],
      fork: ['One piece, two targets, no mercy.'],
      pin: ['Pinned pieces make lovely furniture.'],
      skewer: ['Standing in line is for lesser pieces.'],
      discovered: ['The danger is always behind the one everybody watches.'],
      backRank: ['A king who builds his own cell should not be surprised by the door.'],
      trapped: ['It went in. It did not come out.'],
      overloaded: ['Nobody can guard two doors at once.'],
      missedMate: ['The king was ready to go. Nobody told him.'],
      allowedMate: ['Checkmate is a poor outcome. Avoid it.'],
      kingSafety: ['A draughty castle is just an expensive tent.'],
      develop: ['Half the army is still in bed.'],
      castle: ['The king is not a tourist. Put him indoors.'],
      rushed: ['That was quick. It shows.'],
      pressure: ['The clock was not the only thing running out.'],
      error: ['Moving on, quickly.', 'We shall not speak of it again.'],
    },
    closeRate: 0.55,
    filler: {
      best: ['The best move. Do continue.', 'Nothing to complain about, sadly.', 'Precise and joyless. Perfect.'],
      excellent: ['Close enough to perfect.', 'I have no notes.'],
      good: ['It holds together.', 'Serviceable.'],
      error: ['Nothing falls yet. Give it time.', 'It is not losing, only pointless.'],
    },
    better: ['{move} was right there', '{move} was the point', 'One plays {move}'],
    hello: ['Let us see the damage. I count {moments}.', 'I have seen it already. There are {moments}. Try to keep up.'],
    story: {
      won: 'You won. Let us not pretend it was all your doing.', lost: 'You lost. Let us find out how, so it happens less often.',
      drew: 'A draw. How diplomatic.', neutral: 'Two players sat down, and mistakes were made. In order:', work: 'Three things. Write them down.',
    },
    speech: { rate: 1, pitch: 1.1, prefer: ['Moira', 'Kate', 'Google UK English Female', 'Sonia', 'Hazel', 'Serena'] },
  },

  ledger: {
    id: 'ledger', name: 'Ledger', piece: 'r', role: 'The terse rook',
    blurb: 'Facts and numbers, no small talk.',
    open: {},
    openRate: { special: 0, plain: 0 },
    close: {},
    closeRate: 0,
    filler: {
      best: ['Best move.', 'No better move.'],
      excellent: ['Within 2 points of best.', 'No real loss.'],
      good: ['Small loss.', 'Acceptable loss.'],
      error: ['No material lost yet.', 'Positional loss.'],
    },
    better: ['Better: {move}'],
    hello: ['Review complete. {moments}.'],
    story: { won: 'Result: win.', lost: 'Result: loss.', drew: 'Result: draw.', neutral: 'Summary.', work: 'Three items to work on.' },
    speech: { rate: 1.05, pitch: 0.6, prefer: ['Alex', 'Fred', 'Guy', 'David', 'Mark'] },
  },
};

export const COACH_ORDER: readonly CoachId[] = ['marlow', 'pip', 'sable', 'ledger'];
