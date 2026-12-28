/** A game against one of the coaches or the plain computer: moves, clocks, remarks, results and saving it for review. */
import { Chess } from 'chess.js';
import { create } from 'zustand';
import { playMove, soundForSan } from '@/audio/sound';
import { START_FEN } from '@/core/chess/position';
import { VOICES, type CoachId } from '@/core/coach/voices';
import { pgnDate } from '@/core/pgn/write';
import { gameId, toRecord, type ParsedGame } from '@/core/pgn/parse';
import { FULL_STRENGTH, rivalName, thinkTime } from '@/core/play/opponent';
import { tableEvent, TableTalk } from '@/core/play/table';
import type { PositionEval } from '@/core/review/types';
import type { ColorChar, GameMove, GameRecord, GameResult } from '@/core/types';
import { spaced } from '@/db/space';
import { Opponent } from '@/workers/opponent';
import { useLibrary } from './library';
import { useSettings } from './settings';

export interface PlayConfig {
  /** Who sits at the other side. Null is the computer without a character. */
  rival: CoachId | null;
  strength: number;
  color: ColorChar;
  /** Seconds, or null for no clock. */
  base: number | null;
  increment: number;
  initialFen: string;
}

export interface Finish {
  result: GameResult;
  /** "You won by checkmate" */
  reason: string;
  /** PGN Termination text. */
  termination: string;
}

interface PlayState {
  status: 'setup' | 'playing' | 'over';
  config: PlayConfig;
  fen: string;
  moves: GameMove[];
  /** Milliseconds left for each side at the start of the current turn. */
  clocks: Record<ColorChar, number> | null;
  /** performance.now() when the running clock started, or null while no clock runs. */
  turnAt: number | null;
  thinking: boolean;
  finish: Finish | null;
  savedId: string | null;
  notice: string | null;
  /** What the opponent said last. The number tells two remarks with the same words apart. */
  remark: { text: string; n: number } | null;
  /** Remarks that may well follow. */
  upcoming: string[];
  orientation: ColorChar;
  startedAt: number;
  setup: (patch: Partial<PlayConfig>) => void;
  /** Gets ready for a game against a coach. One that is still going comes first. */
  challenge: (rival: CoachId) => void;
  start: (config: PlayConfig) => void;
  move: (uci: string) => void;
  takeback: () => void;
  resign: () => void;
  offerDraw: () => Promise<void>;
  newGame: () => void;
  flip: () => void;
  /** Picks up a game that was in progress when the page closed. */
  resume: () => void;
}

const SNAPSHOT = spaced('hindsight-play');
const other = (c: ColorChar): ColorChar => (c === 'w' ? 'b' : 'w');
const nameOf = (c: ColorChar) => (c === 'w' ? 'White' : 'Black');

let opponent: Opponent | null = null;
let talk: TableTalk | null = null;
/** The opponent's own quick evaluations, by the number of moves played. */
let looks = new Map<number, PositionEval>();
let patience: ReturnType<typeof setTimeout> | undefined;
/** Thinking for this long makes the opponent say something. */
const LONG_THOUGHT_MS = 45_000;
/** Remarks since the page was opened. */
let remarks = 0;
let flagTimer: ReturnType<typeof setTimeout> | undefined;
/** Goes up whenever the position changes, so late computer replies to an old position are dropped. */
let turnToken = 0;

const against = (rival: CoachId): Pick<PlayConfig, 'rival' | 'strength'> => ({ rival, strength: VOICES[rival].rating });
const firstConfig = (): PlayConfig => ({ ...against(useSettings.getState().coach), color: 'w', base: 600, increment: 0, initialFen: START_FEN });

function replay(config: PlayConfig, moves: readonly GameMove[]): Chess {
  const chess = new Chess(config.initialFen);
  for (const m of moves) chess.move(m.san);
  return chess;
}

/** Milliseconds left right now for a side. */
export function timeLeft(s: Pick<PlayState, 'clocks' | 'turnAt' | 'fen' | 'status'>, color: ColorChar, now = performance.now()): number | null {
  if (!s.clocks) return null;
  const running = s.turnAt !== null && s.status === 'playing' && s.fen.split(' ')[1] === color;
  return Math.max(0, s.clocks[color] - (running ? now - s.turnAt! : 0));
}

/** Both clocks as they stood after these moves. */
function clocksAfter(config: PlayConfig, moves: readonly GameMove[]): Record<ColorChar, number> | null {
  if (config.base === null) return null;
  const clocks = { w: config.base * 1000, b: config.base * 1000 };
  let color = config.initialFen.split(' ')[1] as ColorChar;
  for (const m of moves) {
    if (m.clock !== undefined) clocks[color] = m.clock * 1000;
    color = other(color);
  }
  return clocks;
}

function outcome(chess: Chess, me: ColorChar): Finish | null {
  if (chess.isCheckmate()) {
    const winner = other(chess.turn());
    return { result: winner === 'w' ? '1-0' : '0-1', reason: winner === me ? 'You won by checkmate' : 'You were checkmated', termination: `${nameOf(winner)} won by checkmate` };
  }
  const draw = (why: string): Finish => ({ result: '1/2-1/2', reason: `Draw by ${why}`, termination: `Game drawn by ${why}` });
  if (chess.isStalemate()) return draw('stalemate');
  if (chess.isInsufficientMaterial()) return draw('insufficient material');
  if (chess.isThreefoldRepetition()) return draw('repetition');
  if (chess.isDrawByFiftyMoves()) return draw('the 50-move rule');
  return null;
}

/** A lone king can't win, so running out of time against one is a draw. */
const canWin = (chess: Chess, color: ColorChar): boolean =>
  chess.board().flat().some((p) => p && p.color === color && p.type !== 'k');

export const usePlay = create<PlayState>((set, get) => {
  const persist = () => {
    const { status, config, moves, clocks, startedAt } = get();
    try {
      if (status === 'playing') localStorage.setItem(SNAPSHOT, JSON.stringify({ config, moves, clocks, startedAt }));
      else localStorage.removeItem(SNAPSHOT);
    } catch {
      /* storage is blocked: the game still works, it just can't be resumed after a reload */
    }
  };

  const remark = (text: string | null | undefined) => {
    if (text) set({ remark: { text, n: ++remarks }, upcoming: talk?.likely() ?? [] });
  };

  /** Lets the opponent have a look at the last move, and say something about it. */
  const consider = async () => {
    const { config, moves } = get();
    if (!talk || !opponent) return;
    const [mine, me] = [talk, opponent];
    const ply = moves.length;
    const e = await me.look({ initialFen: config.initialFen, moves }).catch(() => null);
    // The game went on without waiting, but it may also be another one by now, or this move was taken back.
    const now = get();
    if (mine !== talk || now.status !== 'playing' || now.moves[ply - 1] !== moves[ply - 1]) return;
    if (e) looks.set(ply, e);
    remark(talk.on(tableEvent({ initialFen: config.initialFen, moves }, other(config.color), looks.get(ply - 1) ?? null, e)));
  };

  const waitPatiently = () => {
    clearTimeout(patience);
    const { moves } = get();
    patience = setTimeout(() => {
      const s = get();
      if (s.status === 'playing' && s.moves === moves && s.fen.split(' ')[1] === s.config.color) remark(talk?.idle(moves.length));
    }, LONG_THOUGHT_MS);
  };

  const end = async (finish: Finish) => {
    turnToken++;
    clearTimeout(flagTimer);
    clearTimeout(patience);
    const s = get();
    const color = s.fen.split(' ')[1] as ColorChar;
    // The clock that was running stops where it is.
    set({ status: 'over', finish, thinking: false, turnAt: null, notice: null, clocks: s.clocks && { ...s.clocks, [color]: timeLeft(s, color)! } });
    const winner = finish.result === '1-0' ? 'w' : finish.result === '0-1' ? 'b' : null;
    remark(talk?.say(winner === null ? 'drew' : winner === s.config.color ? 'lost' : 'won'));
    playMove('end');
    persist();
    if (s.moves.length < 2) return;
    const record = toGame({ ...s, finish });
    const [saved] = await useLibrary.getState().add([record]);
    set({ savedId: saved.id });
  };

  const armFlag = () => {
    clearTimeout(flagTimer);
    const s = get();
    if (s.turnAt === null || !s.clocks) return;
    const color = s.fen.split(' ')[1] as ColorChar;
    flagTimer = setTimeout(() => {
      const now = get();
      if (now.status !== 'playing' || (timeLeft(now, color) ?? 1) > 0) return armFlag();
      set({ clocks: { ...now.clocks!, [color]: 0 } });
      const chess = replay(now.config, now.moves);
      const winner = other(color);
      if (!canWin(chess, winner)) return void end({ result: '1/2-1/2', reason: 'Draw: time ran out against a lone king', termination: 'Game drawn by timeout vs insufficient material' });
      void end({ result: winner === 'w' ? '1-0' : '0-1', reason: winner === now.config.color ? 'You won on time' : 'You lost on time', termination: `${nameOf(winner)} won on time` });
    }, Math.max(0, timeLeft(s, color)!) + 5);
  };

  /** Applies a legal move for the side to move, updates the clocks and checks for the end. */
  const apply = (uci: string): boolean => {
    const s = get();
    const chess = replay(s.config, s.moves);
    const color = chess.turn();
    let san: string;
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      san = m.san;
      uci = m.from + m.to + (m.promotion ?? '');
    } catch {
      return false;
    }
    const move: GameMove = { san, uci };
    let clocks = s.clocks;
    if (clocks) {
      const left = timeLeft(s, color)! + (s.turnAt === null ? 0 : s.config.increment * 1000);
      move.spent = s.turnAt === null ? 0 : Math.round((performance.now() - s.turnAt) / 100) / 10;
      move.clock = Math.round(left / 100) / 10;
      clocks = { ...clocks, [color]: left };
    }
    turnToken++;
    set({ moves: [...s.moves, move], fen: chess.fen(), clocks, turnAt: clocks ? performance.now() : null, thinking: false, notice: null });
    playMove(soundForSan(san));
    const finish = outcome(chess, s.config.color);
    if (finish) void end(finish);
    else {
      armFlag();
      persist();
      void consider();
      waitPatiently();
    }
    return true;
  };

  const reply = async () => {
    const s = get();
    if (s.status !== 'playing' || s.fen.split(' ')[1] === s.config.color) return;
    const token = turnToken;
    set({ thinking: true });
    const wait = thinkTime({ remainingMs: timeLeft(s, other(s.config.color)), incrementMs: s.config.increment * 1000, ply: s.moves.length, random: Math.random });
    const started = performance.now();
    try {
      const uci = await opponent!.move({ initialFen: s.config.initialFen, moves: s.moves }, wait);
      await new Promise((r) => setTimeout(r, Math.max(0, wait - (performance.now() - started))));
      if (token === turnToken) apply(uci);
    } catch (e) {
      if (token === turnToken) set({ thinking: false, notice: `The computer could not move: ${e instanceof Error ? e.message : 'engine error'}` });
    }
  };

  const begin = (config: PlayConfig) => {
    opponent?.dispose();
    const rival = config.rival && VOICES[config.rival];
    opponent = new Opponent(config.strength, rival && config.strength < FULL_STRENGTH ? rival.taste : null);
    talk = rival ? new TableTalk(rival, `${rival.id} ${Date.now()}`) : null;
    looks = new Map();
    turnToken++;
    clearTimeout(flagTimer);
    clearTimeout(patience);
  };

  return {
    status: 'setup',
    config: firstConfig(),
    fen: START_FEN,
    moves: [],
    clocks: null,
    turnAt: null,
    thinking: false,
    finish: null,
    savedId: null,
    notice: null,
    remark: null,
    upcoming: [],
    orientation: 'w',
    startedAt: 0,
    setup: (patch) => set((s) => ({ status: 'setup', config: { ...s.config, ...patch }, finish: null, savedId: null })),
    challenge: (rival) => {
      get().resume();
      if (get().status === 'playing') set({ notice: `This game is still going. ${VOICES[rival].name} is next.` });
      else get().setup(against(rival));
    },
    start: (config) => {
      begin(config);
      set({
        status: 'playing', config, fen: config.initialFen, moves: [], turnAt: null, thinking: false, finish: null, savedId: null, notice: null,
        clocks: config.base === null ? null : { w: config.base * 1000, b: config.base * 1000 }, orientation: config.color, startedAt: Date.now(), remark: null,
      });
      remark(talk?.say('start'));
      playMove('start');
      persist();
      void reply();
    },
    move: (uci) => {
      const s = get();
      if (s.status !== 'playing' || s.fen.split(' ')[1] !== s.config.color) return;
      if (apply(uci)) void reply();
    },
    takeback: () => {
      const s = get();
      if (s.status !== 'playing') return;
      // Back to the user's own turn: one move while the computer thinks, otherwise two.
      const drop = s.fen.split(' ')[1] === s.config.color ? 2 : 1;
      if (s.moves.length < drop) return;
      turnToken++;
      const moves = s.moves.slice(0, -drop);
      for (const ply of looks.keys()) if (ply > moves.length) looks.delete(ply);
      remark(talk?.rewind(moves.length));
      const chess = replay(s.config, moves);
      set({ moves, fen: chess.fen(), clocks: clocksAfter(s.config, moves), thinking: false, turnAt: s.clocks && moves.length ? performance.now() : null, notice: null });
      armFlag();
      persist();
      waitPatiently();
      if (chess.turn() !== s.config.color) void reply();
    },
    resign: () => {
      const s = get();
      if (s.status !== 'playing') return;
      const winner = other(s.config.color);
      void end({ result: winner === 'w' ? '1-0' : '0-1', reason: 'You resigned', termination: `${nameOf(winner)} won by resignation` });
    },
    offerDraw: async () => {
      const s = get();
      if (s.status !== 'playing' || !opponent) return;
      const token = turnToken;
      const early = s.moves.length < 30;
      const agrees = !early && (await opponent.considersDraw({ initialFen: s.config.initialFen, moves: s.moves }, other(s.config.color)));
      if (token !== turnToken) return;
      if (agrees) {
        void end({ result: '1/2-1/2', reason: 'Draw agreed', termination: 'Game drawn by agreement' });
        return remark(talk?.say('drawYes'));
      }
      set({ notice: early ? 'Too early for a draw. Ask again after move 15.' : `${s.config.rival ? VOICES[s.config.rival].name : 'The computer'} declines and plays on.` });
      remark(talk?.say('drawNo'));
    },
    newGame: () => {
      turnToken++;
      clearTimeout(flagTimer);
      clearTimeout(patience);
      set((s) => ({ status: 'setup', finish: null, savedId: null, moves: [], clocks: null, turnAt: null, thinking: false, notice: null, remark: null, config: { ...s.config, initialFen: START_FEN }, fen: START_FEN }));
      persist();
    },
    flip: () => set((s) => ({ orientation: other(s.orientation) })),
    resume: () => {
      if (get().status !== 'setup') return;
      try {
        const text = localStorage.getItem(SNAPSHOT);
        if (!text) return;
        const saved = JSON.parse(text) as Pick<PlayState, 'config' | 'moves' | 'clocks' | 'startedAt'>;
        const chess = replay(saved.config, saved.moves);
        // Games begun with an older version had no character to play against.
        saved.config.rival = saved.config.rival && saved.config.rival in VOICES ? saved.config.rival : null;
        begin(saved.config);
        remark(talk?.say('quiet'));
        // The clock did not run while the page was closed.
        set({ ...saved, status: 'playing', fen: chess.fen(), orientation: saved.config.color, turnAt: saved.clocks && saved.moves.length ? performance.now() : null, thinking: false, finish: null, savedId: null, notice: null });
        armFlag();
        void reply();
      } catch {
        localStorage.removeItem(SNAPSHOT);
      }
    },
  };
});

export function toGame(s: Pick<PlayState, 'config' | 'moves' | 'finish' | 'startedAt'>): GameRecord {
  const { config } = s;
  const me = useSettings.getState().usernames[0] ?? 'You';
  const bot = rivalName(config);
  const when = new Date(s.startedAt);
  const headers: Record<string, string> = {
    Event: `Game against ${config.rival ? bot : 'the computer'}`, Site: 'Hindsight', ...pgnDate(when),
    White: config.color === 'w' ? me : bot, Black: config.color === 'b' ? me : bot, Result: s.finish?.result ?? '*',
    TimeControl: config.base === null ? '-' : `${config.base}+${config.increment}`,
    ...(s.finish ? { Termination: s.finish.termination } : {}),
    [config.color === 'w' ? 'BlackElo' : 'WhiteElo']: String(config.strength),
  };
  if (config.initialFen !== START_FEN) Object.assign(headers, { SetUp: '1', FEN: config.initialFen });
  const parsed: ParsedGame = { headers, initialFen: config.initialFen, moves: s.moves, result: s.finish?.result ?? '*' };
  const record = toRecord(parsed, 'played', { userColor: config.color });
  record.id = gameId(parsed);
  if (config.base === null) record.timeControl = { raw: '', base: null, increment: 0, speed: 'unknown' };
  return record;
}

// Whoever is chosen as the coach is also the first one offered as an opponent.
useSettings.subscribe((s, was) => {
  if (s.coach !== was.coach && usePlay.getState().status === 'setup') usePlay.getState().setup(against(s.coach));
});
