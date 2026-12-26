/** Packs RGBA pictures into an animated GIF. Each frame stores only the pixels that changed. */
import { applyPalette, GIFEncoder, quantize, type Palette } from 'gifenc';

/** Colours per frame. One of the 256 entries is kept for "unchanged". */
const COLORS = 255;

export class GifFilm {
  private readonly gif = GIFEncoder();
  private last: Uint32Array | null = null;

  constructor(private readonly width: number, private readonly height: number) {}

  /** Takes ownership of `rgba`. */
  add(rgba: ArrayBuffer, ms: number): void {
    const px = new Uint32Array(rgba);
    const { last } = this;
    const where = new Uint32Array(px.length);
    let n = 0;
    for (let i = 0; i < px.length; i++) if (!last || px[i] !== last[i]) where[n++] = i;
    const index = new Uint8Array(px.length);
    let palette: Palette = [[0, 0, 0]];
    if (n) {
      const changed = new Uint32Array(n);
      for (let j = 0; j < n; j++) changed[j] = px[where[j]];
      const bytes = new Uint8Array(changed.buffer);
      palette = quantize(bytes, COLORS);
      const mapped = applyPalette(bytes, palette);
      index.fill(palette.length);
      for (let j = 0; j < n; j++) index[where[j]] = mapped[j];
      palette.push([0, 0, 0]);
    }
    // The first palette also serves as the global one.
    this.gif.writeFrame(index, this.width, this.height, { palette, delay: ms, transparent: last !== null, transparentIndex: palette.length - 1, dispose: 1 });
    this.last = px;
  }

  finish(): Uint8Array<ArrayBuffer> {
    this.gif.finish();
    return this.gif.bytes();
  }
}
