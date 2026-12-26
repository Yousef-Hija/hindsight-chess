/** A Db that keeps evaluations in an append-only file, so tuning runs reuse every search. */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { MemoryBackend, type StoreName } from '@/db/db';

export class DiskDb extends MemoryBackend {
  private readonly known = new Set<string>();
  constructor(private readonly file: URL) {
    super();
    if (!existsSync(file)) return;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line) continue;
      const [key, value] = JSON.parse(line) as [string, unknown];
      this.known.add(key);
      void super.put('evals', key, value);
    }
  }
  override async put<T>(store: StoreName, key: string, value: T): Promise<void> {
    await super.put(store, key, value);
    if (store === 'evals') appendFileSync(this.file, `${JSON.stringify([key, value])}\n`);
  }
}
