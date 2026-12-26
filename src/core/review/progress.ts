export type ReviewStage = 'evaluate' | 'recheck' | 'replies' | 'finish';

export interface ReviewProgress {
  stage: ReviewStage;
  /** Positions finished and wanted in this batch. */
  done: number;
  total: number;
  /** 0..1 over the whole review. Never goes down, and reaches 1 only at the very end. */
  fraction: number;
  etaMs: number | null;
  /** Positions answered from the cache so far. */
  cached: number;
}

/**
 * Relative time a search takes, where 1 is a first look at depth 14. Fitted to real games with
 * scripts/dev/pace.ts. Searches for a single line are much cheaper, and grow faster with depth.
 */
export const searchCost = (depth: number, multipv = 3): number => (multipv > 1 ? 1.5 ** (depth - 14) : 0.135 * 1.72 ** (depth - 13));

const sum = (list: Iterable<number>): number => {
  let s = 0;
  for (const x of list) s += x;
  return s;
};

/** Work that workers can't do because too little is left: the last searches of a batch leave some of them waiting. */
export function idleCost(costs: readonly number[], lanes: number): number {
  if (!costs.length) return 0;
  const running = Math.min(costs.length, lanes);
  return Math.max(...costs) * (lanes - running + (running - 1) / 2);
}

/** Turns finished searches into one steady progress bar with a time estimate. */
export class ProgressTracker {
  private readonly planned: Record<ReviewStage, number>;
  private readonly spent: Record<ReviewStage, number> = { evaluate: 0, recheck: 0, replies: 0, finish: 0 };
  private stage: ReviewStage = 'evaluate';
  private done = 0;
  private total = 0;
  private cached = 0;
  private searched = 0;
  private fraction = 0;
  /** Spreads the idle time of a batch over its searches. */
  private scale = 1;
  private startedAt: number | null = null;

  constructor(
    planned: Partial<Record<ReviewStage, number>>,
    private readonly emit: (p: ReviewProgress) => void,
    /** How many searches run at the same time. */
    private readonly lanes = 1,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.planned = { evaluate: 0, recheck: 0, replies: 0, finish: 0, ...planned };
  }

  /** Starts a batch of searches. Its real size replaces the guess for its stage, plus what may follow in the same stage. */
  begin(stage: ReviewStage, costs: readonly number[], later = 0): void {
    const work = sum(costs);
    this.stage = stage;
    this.done = 0;
    this.total = costs.length;
    this.scale = work ? (work + idleCost(costs, this.lanes)) / work : 1;
    this.planned[stage] = this.spent[stage] + work * this.scale + later;
    this.startedAt ??= this.now();
    this.report();
  }

  /** Changes the guess for a stage that is still to come. */
  expect(stage: ReviewStage, cost: number): void {
    this.planned[stage] = this.spent[stage] + cost;
  }

  tick(cost: number, cached: boolean): void {
    const work = cost * this.scale;
    this.done++;
    this.spent[this.stage] += work;
    if (cached) this.cached++;
    else this.searched += work;
    this.report();
  }

  /** Milliseconds per unit of work on this device, once enough has been searched to tell. */
  get pace(): number | null {
    return this.startedAt !== null && this.searched >= 3 ? (this.now() - this.startedAt) / this.searched : null;
  }

  private report(): void {
    const planned = sum(Object.values(this.planned));
    const spent = sum(Object.values(this.spent));
    const share = this.stage === 'finish' ? 1 : planned ? Math.min(0.99, spent / planned) : 0;
    this.fraction = Math.max(this.fraction, share);
    const pace = this.pace;
    this.emit({
      stage: this.stage, done: this.done, total: this.total, fraction: this.fraction, cached: this.cached,
      etaMs: pace === null ? null : Math.max(0, (planned - spent) * pace),
    });
  }
}

/** Time left in words. One stubborn position can change it by half, so it is rounded to match. */
export function timeLeft(ms: number): string {
  const s = ms / 1000;
  if (s <= 5) return 'a few seconds left';
  if (s < 55) return `about ${Math.ceil(s / 10) * 10} s left`;
  return s < 90 ? 'about a minute left' : `about ${Math.round(s / 60)} min left`;
}
