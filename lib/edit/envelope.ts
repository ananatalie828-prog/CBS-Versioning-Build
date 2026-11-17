import type { EnvelopeData } from "./types";

/**
 * A 20 ms loudness trace (dB). Whisper's word times run 0.1 to 0.2 s late and
 * are loose at sentence ends, so cuts and captions snap to what the trace shows:
 * where speech starts after a quiet stretch, and where it stops.
 * Ported from the generator used for the first test reel, same thresholds.
 */
export class Envelope {
  constructor(private readonly d: EnvelopeData) {}

  get step() {
    return this.d.step;
  }

  idx(t: number): number {
    return Math.max(0, Math.min(this.d.db.length - 1, Math.round((t - this.d.t0) / this.d.step)));
  }

  time(i: number): number {
    return this.d.t0 + i * this.d.step;
  }

  /** Between the stretch's quiet floor (10th percentile) and speech level (90th). */
  threshold(a: number, b: number, frac = 0.4): number {
    const v = this.d.db.slice(this.idx(a), this.idx(b) + 1).sort((x, y) => x - y);
    if (!v.length) return -40;
    const lo = v[Math.floor(0.1 * (v.length - 1))];
    const hi = v[Math.floor(0.9 * (v.length - 1))];
    return lo + frac * (hi - lo);
  }

  /** Latest rise above thr after at least 60 ms of quiet, shortly before word time t. Null if speech runs straight in. */
  onset(t: number, lower: number, thr: number, quiet = 0.06): number | null {
    const need = Math.max(1, Math.round(quiet / this.d.step));
    const i0 = this.idx(Math.max(lower, t - 0.35));
    const i1 = this.idx(t + 0.05);
    for (let i = i1; i >= Math.max(i0, need); i--) {
      if (this.d.db[i] < thr) continue;
      let quietBefore = true;
      for (let k = i - need; k < i; k++) if (this.d.db[k] >= thr) quietBefore = false;
      if (quietBefore) return this.time(i);
    }
    return null;
  }

  /** Start of the first quiet run (at least 120 ms below thr) after word time t. */
  speechEnd(t: number, upper: number, thr: number, quiet = 0.12): number {
    const need = Math.max(1, Math.round(quiet / this.d.step));
    let run = 0;
    for (let i = this.idx(t); i <= this.idx(upper); i++) {
      run = this.d.db[i] < thr ? run + 1 : 0;
      if (run >= need) return this.time(i - need + 1);
    }
    return upper;
  }

  /** Longest run below thr between two times, in seconds (the real pause). */
  longestQuiet(t0: number, t1: number, thr: number): number {
    let best = 0;
    let run = 0;
    for (let i = this.idx(t0); i <= this.idx(t1); i++) {
      run = this.d.db[i] < thr ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return best * this.d.step;
  }

  /** Every quiet run of at least minLen seconds strictly inside (a, b), as [start, end]. */
  quietRuns(a: number, b: number, thr: number, minLen: number): [number, number][] {
    const out: [number, number][] = [];
    let start = -1;
    const i0 = this.idx(a);
    const i1 = this.idx(b);
    for (let i = i0; i <= i1 + 1; i++) {
      const quiet = i <= i1 && this.d.db[i] < thr;
      if (quiet && start < 0) start = i;
      if (!quiet && start >= 0) {
        // Runs touching the edges are lead-in or tail silence, not pauses.
        if (start > i0 && i <= i1 && (i - start) * this.d.step >= minLen) out.push([this.time(start), this.time(i)]);
        start = -1;
      }
    }
    return out;
  }
}

/** Builds the trace from mono samples: RMS per window, in dB. */
export function buildEnvelope(samples: Float32Array, sampleRate: number, step = 0.02): EnvelopeData {
  const win = Math.max(1, Math.round(sampleRate * step));
  const n = Math.floor(samples.length / win);
  const db = new Array<number>(n);
  for (let k = 0; k < n; k++) {
    let sum = 0;
    for (let i = k * win; i < (k + 1) * win; i++) sum += samples[i] * samples[i];
    const rms = Math.sqrt(sum / win);
    db[k] = Math.round(20 * Math.log10(rms + 1e-6) * 10) / 10;
  }
  return { t0: step / 2, step, db };
}
