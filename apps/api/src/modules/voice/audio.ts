/** 24 kHz, 16-bit mono PCM: what both Exotel (with ?sample-rate=24000) and the Realtime API use. */
export const SAMPLE_RATE = 24_000;
export const BYTES_PER_MS = (SAMPLE_RATE * 2) / 1000; // 48
/** Exotel plays audio in 20 ms frames; every chunk sent must be a whole number of them. */
export const FRAME_BYTES = 20 * BYTES_PER_MS; // 960
/** About 100 ms per media event, as Exotel recommends. */
export const CHUNK_BYTES = 5 * FRAME_BYTES; // 4800

/**
 * Collects audio of any size and hands out whole 100 ms chunks; `flush` pads the tail with silence to a
 * whole frame, so the caller never hears a clipped frame.
 */
export class FrameChunker {
  private buf: Buffer = Buffer.alloc(0);

  push(data: Buffer): Buffer[] {
    this.buf = this.buf.length ? Buffer.concat([this.buf, data]) : data;
    const out: Buffer[] = [];
    while (this.buf.length >= CHUNK_BYTES) {
      out.push(this.buf.subarray(0, CHUNK_BYTES));
      this.buf = this.buf.subarray(CHUNK_BYTES);
    }
    return out;
  }

  flush(): Buffer | null {
    if (!this.buf.length) return null;
    const padded = Buffer.alloc(Math.ceil(this.buf.length / FRAME_BYTES) * FRAME_BYTES);
    this.buf.copy(padded);
    this.buf = Buffer.alloc(0);
    return padded;
  }

  clear() {
    this.buf = Buffer.alloc(0);
  }
}

export const msOf = (bytes: number) => Math.round(bytes / BYTES_PER_MS);
