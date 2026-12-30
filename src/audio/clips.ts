/** The recordings of a voiced coach, fetched and decoded before they are needed. */
import { audioContext } from './sound';

/** Where the clips come from. */
export interface ClipFiles {
  get: (file: string) => Promise<Uint8Array<ArrayBuffer>>;
  /** It is on this device already. */
  has: (file: string) => boolean;
  /** Puts it there. */
  store: (file: string) => Promise<void>;
}

/** Decoded sound takes memory: a few moves in each direction are enough. */
const DECODED = 16;
/** Fetched at the same time for later, so that whatever is needed now isn't held up. */
const AT_ONCE = 2;

export class Clips {
  private readonly sounds = new Map<string, Promise<AudioBuffer>>();
  private waiting: string[] = [];
  private busy = 0;

  constructor(private readonly files: ClipFiles) {}

  /** A clip ready to be played. */
  sound(file: string): Promise<AudioBuffer> {
    const had = this.sounds.get(file);
    this.sounds.delete(file);
    const sound = had ?? this.decode(file);
    this.sounds.set(file, sound);
    if (!had) {
      // One that didn't arrive is asked for again next time.
      sound.catch(() => this.sounds.get(file) === sound && this.sounds.delete(file));
      for (const old of this.sounds.keys()) if (this.sounds.size > DECODED) this.sounds.delete(old);
    }
    return sound;
  }

  private async decode(file: string): Promise<AudioBuffer> {
    const ac = audioContext();
    if (!ac) throw new Error('No sound here');
    // Decoding takes the bytes away, so it gets some of its own.
    return ac.decodeAudioData((await this.files.get(file)).slice().buffer);
  }

  /** Decodes what may be said in a moment. The most likely one comes first, and is forgotten last. */
  ready(files: readonly string[]): void {
    const some = files.slice(0, DECODED);
    for (const f of [...some, ...some.toReversed()]) void this.sound(f).catch(() => {});
  }

  /** Fetches what may be said later, in this order. A new list takes the place of the old one. */
  keep(files: readonly string[]): void {
    this.waiting = files.filter((f) => !this.files.has(f));
    while (this.busy < AT_ONCE && this.waiting.length) void this.fetchNext();
  }

  private async fetchNext(): Promise<void> {
    this.busy++;
    try {
      for (let f = this.waiting.shift(); f !== undefined; f = this.waiting.shift()) if (!this.files.has(f)) await this.files.store(f);
    } catch {
      // No network: what is needed is fetched when it is needed.
      this.waiting = [];
    }
    this.busy--;
  }

  close(): void {
    this.waiting = [];
    this.sounds.clear();
  }
}
