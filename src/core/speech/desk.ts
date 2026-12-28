/** The order in which sentences are turned into sound: one at a time, the most urgent first, and none twice. */
import type { Line } from './pack';

interface Job extends Line {
  key: string;
  /** Lower comes first. */
  urgency: number;
  resolve: (samples: Float32Array<ArrayBuffer>) => void;
  reject: (e: Error) => void;
}

/** Somebody else's words are wanted now. */
export class Dropped extends Error {}

const keyOf = (l: Line): string => `${l.voice}|${l.speed.toFixed(3)}|${l.text}`;

export class VoiceDesk {
  private readonly queue: Job[] = [];
  /** Sound that was made or is being made, the most recently used last. */
  private readonly made = new Map<string, Promise<Float32Array<ArrayBuffer>>>();
  private busy = false;
  private closed = false;

  /** `onWork` hears when there is something to do, and when all is done. */
  constructor(private readonly make: (line: Line) => Promise<Float32Array<ArrayBuffer>>, private readonly onWork: (busy: boolean) => void = () => {}, private readonly keep = 48) {}

  want(line: Line, urgency: number): Promise<Float32Array<ArrayBuffer>> {
    if (this.closed) return Promise.reject(new Dropped());
    const key = keyOf(line);
    const known = this.made.get(key);
    if (known) {
      this.made.delete(key);
      this.made.set(key, known);
      const waiting = this.queue.find((j) => j.key === key);
      if (waiting) waiting.urgency = Math.min(waiting.urgency, urgency);
      return known;
    }
    const sound = new Promise<Float32Array<ArrayBuffer>>((resolve, reject) => this.queue.push({ ...line, key, urgency, resolve, reject }));
    this.made.set(key, sound);
    // Nobody may be listening any more when it fails.
    sound.catch(() => this.made.delete(key));
    for (const old of this.made.keys()) {
      if (this.made.size <= this.keep) break;
      if (!this.queue.some((j) => j.key === old)) this.made.delete(old);
    }
    void this.pump();
    return sound;
  }

  /** Forgets what is waiting. The sentence being made is finished, because the model can't be stopped in the middle. */
  drop(): void {
    for (const job of this.queue.splice(0)) {
      this.made.delete(job.key);
      job.reject(new Dropped());
    }
  }

  close(): void {
    this.closed = true;
    this.drop();
    this.made.clear();
  }

  private async pump(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.onWork(true);
    // Everything asked for in the same breath is sorted together.
    await Promise.resolve();
    while (this.queue.length) {
      const next = this.queue.reduce((best, j, i) => (j.urgency < this.queue[best].urgency ? i : best), 0);
      const [job] = this.queue.splice(next, 1);
      try {
        job.resolve(await this.make({ text: job.text, voice: job.voice, speed: job.speed }));
      } catch (e) {
        job.reject(e instanceof Error ? e : new Error('The voice failed'));
      }
    }
    this.busy = false;
    this.onWork(false);
  }
}
