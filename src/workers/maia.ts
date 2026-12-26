import { positionKey } from '@/core/chess/position';
import type { MoveProbability } from '@/core/maia/encode';
import { nearestLevel, type MaiaPredictor } from '@/core/maia/predictor';

/** Browser Maia: one worker, answers matched by id and remembered for the session. */
class WorkerMaia implements MaiaPredictor {
  private worker: Worker | null = null;
  private next = 1;
  private readonly waiting = new Map<number, { resolve: (m: MoveProbability[]) => void; reject: (e: Error) => void }>();
  private readonly memo = new Map<string, Promise<MoveProbability[]>>();

  predict(fens: readonly string[], rating: number): Promise<MoveProbability[]> {
    const level = nearestLevel(rating);
    const recent = fens.slice(-8);
    const key = `${level}|${recent.map(positionKey).join('|')}`;
    let answer = this.memo.get(key);
    if (!answer) {
      answer = this.ask(level, fens.length > 8 ? recent : [...fens]);
      this.memo.set(key, answer);
      answer.catch(() => this.memo.delete(key));
    }
    return answer;
  }

  private ask(level: number, fens: string[]): Promise<MoveProbability[]> {
    if (!this.worker) {
      this.worker = new Worker(new URL('./maia.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; moves?: MoveProbability[]; error?: string }>) => {
        const w = this.waiting.get(e.data.id);
        this.waiting.delete(e.data.id);
        if (e.data.moves) w?.resolve(e.data.moves);
        else w?.reject(new Error(e.data.error));
      };
      this.worker.onerror = (e) => {
        e.preventDefault();
        for (const w of this.waiting.values()) w.reject(new Error('Maia worker failed'));
        this.waiting.clear();
        this.worker = null;
      };
    }
    return new Promise((resolve, reject) => {
      const id = this.next++;
      this.waiting.set(id, { resolve, reject });
      this.worker!.postMessage({ id, base: new URL('maia/', document.baseURI).href, level, fens });
    });
  }
}

export const maia: MaiaPredictor = new WorkerMaia();
