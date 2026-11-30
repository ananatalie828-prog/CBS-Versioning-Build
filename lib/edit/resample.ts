/**
 * Turns decoded sound into what Whisper and the loudness trace read: one
 * channel at 16 kHz. Plain code, no Web Audio, so a file can be fed in piece by
 * piece as it is decoded (never whole, never at full rate) and so it can be
 * tested outside the browser.
 *
 * The arithmetic is the browser's own from before: an OfflineAudioContext
 * playing the decoded sound at 16 kHz, which in Chrome is straight-line
 * interpolation between neighboring samples, with no filter (at 48 kHz, every
 * third sample: the same track to the bit). A 44.1 kHz file used to go to the
 * sound card's rate first (usually 48 kHz); here it goes straight to 16 kHz,
 * close but not identical. Letting the decoder resample instead (a filtered
 * resampler) made Whisper write a 17-word sentence nobody said into a pause of
 * a test package; this arithmetic didn't. Whisper is sensitive to small
 * changes in its input either way, so transcripts are also checked for words
 * it may have invented (suspectWords in segments.ts).
 */
export class MonoResampler {
  private out: Float32Array;
  private written = 0; // output samples done
  private tail = new Float32Array(0); // source samples still needed, mono
  private tailStart = 0; // source index of tail[0]
  private srcEnd = 0; // source index just past the last sample received
  private readonly srcStop: number; // source index where the sound ends

  /**
   * @param end where the sound ends, in seconds. The decoder hands over whole
   * frames, so the last one runs on into encoder padding; the file says where
   * the sound really stops. Also sizes the output up front.
   */
  constructor(
    readonly srcRate: number,
    readonly outRate: number,
    end = Infinity,
  ) {
    if (!(Number.isInteger(srcRate) && srcRate > 0 && Number.isInteger(outRate) && outRate > 0)) throw new RangeError(`bad sample rates ${srcRate} -> ${outRate}`);
    this.srcStop = end > 0 && Number.isFinite(end) ? Math.round(end * srcRate) : Infinity;
    this.out = new Float32Array(Number.isFinite(this.srcStop) ? Math.ceil((this.srcStop * outRate) / srcRate) : 0);
  }

  /**
   * Adds one decoded piece. `timestamp` is where it starts in the file, in
   * seconds, so the sound lines up with the picture: a piece that starts
   * before 0 (encoder priming) loses its early samples, a gap is filled with
   * silence, an overlap is dropped, and anything past the end too. Pieces
   * must come in time order.
   */
  push(channels: Float32Array[], timestamp: number): void {
    if (!channels.length || !channels[0].length) return;
    const at = Math.round(timestamp * this.srcRate);
    if (at >= this.srcStop) return;
    let mono = mixDown(channels);
    if (at + mono.length > this.srcStop) mono = mono.subarray(0, this.srcStop - at);
    // Within a couple of samples counts as back to back: timestamps are rounded.
    if (at < this.srcEnd - 2) {
      const skip = this.srcEnd - at;
      if (skip >= mono.length) return;
      mono = mono.subarray(skip);
    } else if (at > this.srcEnd + 2) {
      this.append(new Float32Array(at - this.srcEnd));
    }
    this.append(mono);
    this.drain(false);
  }

  /** The 16 kHz track, as long as the sound received (rounded up to a whole sample). */
  finish(): Float32Array {
    this.drain(true);
    return this.out.subarray(0, this.written);
  }

  private append(samples: Float32Array) {
    const joined = new Float32Array(this.tail.length + samples.length);
    joined.set(this.tail);
    joined.set(samples, this.tail.length);
    this.tail = joined;
    this.srcEnd += samples.length;
  }

  /**
   * Writes every output sample the received sound covers. Output n sits at
   * source position n * srcRate / outRate, worked out in whole numbers so
   * long files don't drift. At the very end, with no next sample to lean
   * toward, the last one is held (as the browser did).
   */
  private drain(final: boolean) {
    const { srcRate, outRate } = this;
    const total = final ? Math.ceil((this.srcEnd * outRate) / srcRate) : Infinity;
    for (let n = this.written; ; n++) {
      const pos = n * srcRate;
      const i = Math.floor(pos / outRate);
      if (final ? n >= total : i + 1 >= this.srcEnd) break;
      const k = i - this.tailStart;
      const a = this.tail[k];
      const b = i + 1 < this.srcEnd ? this.tail[k + 1] : a;
      const frac = (pos - i * outRate) / outRate;
      this.put(n, frac === 0 ? a : (1 - frac) * a + frac * b);
    }
    // Keep only what the next output sample still needs. The tail always runs to srcEnd.
    const need = Math.min(this.srcEnd, Math.floor((this.written * srcRate) / outRate));
    if (need > this.tailStart) {
      this.tail = this.tail.slice(need - this.tailStart);
      this.tailStart = need;
    }
  }

  private put(n: number, v: number) {
    if (n >= this.out.length) {
      const grown = new Float32Array(Math.max(n + 1, Math.ceil(this.out.length * 1.5), this.outRate * 10));
      grown.set(this.out.subarray(0, this.written));
      this.out = grown;
    }
    this.out[n] = v;
    this.written = n + 1;
  }
}

/** Averages the channels into one (what the browser's own mix does for mono and stereo). */
export function mixDown(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const len = Math.min(...channels.map((c) => c.length));
  const out = new Float32Array(len);
  for (const ch of channels) for (let i = 0; i < len; i++) out[i] += ch[i];
  const k = 1 / channels.length;
  for (let i = 0; i < len; i++) out[i] *= k;
  return out;
}
