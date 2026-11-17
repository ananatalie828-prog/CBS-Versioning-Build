import { Envelope } from "./envelope";
import type { EnvelopeData, Word } from "./types";

/**
 * Splits a soundtrack into pieces of at most `maxLen` seconds, cutting in
 * pauses, so Whisper hears each piece whole. Long-form chunking in the browser
 * build of Whisper dropped 14 seconds of a test package (a slow soundbite
 * with long pauses); transcribing pause-to-pause pieces doesn't.
 */
export function speechSegments(env: EnvelopeData, duration: number, maxLen = 25, minQuiet = 0.3): [number, number][] {
  const e = new Envelope(env);
  const thr = e.threshold(0, duration, 0.3);
  const cutPoints = e.quietRuns(0, duration, thr, minQuiet).map(([a, b]) => (a + b) / 2);
  const out: [number, number][] = [];
  let start = 0;
  while (start < duration - 0.2) {
    const limit = start + maxLen;
    if (limit >= duration) {
      out.push([start, duration]);
      break;
    }
    const inRange = cutPoints.filter((c) => c > start + 5 && c <= limit);
    const end = inRange.length ? inRange[inRange.length - 1] : limit;
    out.push([start, end]);
    start = end;
  }
  return out;
}

/** Narrows [a, b] to where speech is, with a little room either side. Null if there's no speech. */
export function trimToSpeech(env: EnvelopeData, a: number, b: number, thr: number, pad = 0.2): [number, number] | null {
  const e = new Envelope(env);
  let i0 = e.idx(a);
  let i1 = e.idx(b);
  while (i0 <= i1 && env.db[i0] < thr) i0++;
  while (i1 >= i0 && env.db[i1] < thr) i1--;
  if (i1 - i0 < 3) return null;
  return [Math.max(a, e.time(i0) - pad), Math.min(b, e.time(i1) + pad)];
}

/** Seconds of speech-level sound in [a, b]. */
export function voicedSeconds(env: EnvelopeData, a: number, b: number, thr: number): number {
  const e = new Envelope(env);
  let n = 0;
  for (let i = e.idx(a); i <= e.idx(b); i++) if (env.db[i] >= thr) n++;
  return n * env.step;
}

/** Where to split [a, b] in two: the middle of its longest pause, or the middle if there is none. */
export function splitPoint(env: EnvelopeData, a: number, b: number, thr: number): number {
  const runs = new Envelope(env).quietRuns(a + 1, b - 1, thr, 0.1);
  if (!runs.length) return (a + b) / 2;
  const [s, e] = runs.reduce((best, r) => (r[1] - r[0] > best[1] - best[0] ? r : best));
  return (s + e) / 2;
}

/** Stretches of speech (dips under maxDip seconds don't break them), at least minLen long. */
export function voicedRegions(env: EnvelopeData, thr: number, minLen = 1, maxDip = 0.25): [number, number][] {
  const e = new Envelope(env);
  const out: [number, number][] = [];
  let start = -1;
  let lastLoud = -1;
  const dip = Math.round(maxDip / env.step);
  for (let i = 0; i <= env.db.length; i++) {
    const loud = i < env.db.length && env.db[i] >= thr;
    if (loud) {
      if (start < 0) start = i;
      lastLoud = i;
    } else if (start >= 0 && i - lastLoud > dip) {
      if ((lastLoud - start + 1) * env.step >= minLen) out.push([e.time(start), e.time(lastLoud + 1)]);
      start = -1;
    }
  }
  return out;
}

/**
 * Speech the transcript has no words for: gaps between words (or before the
 * first, after the last) that are long and mostly loud. Whisper skipped them.
 */
export function missedSpeech(env: EnvelopeData, words: { t: number }[], thr: number, duration: number): [number, number][] {
  const times = words.map((w) => w.t).sort((a, b) => a - b);
  const edges = [-0.4, ...times, duration + 0.4];
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const a = Math.max(0, edges[i] + 0.4); // a word lasts about 0.4 s
    const b = Math.min(duration, edges[i + 1] - 0.05);
    if (b - a < 0.8) continue;
    if (voicedSeconds(env, a, b, thr) >= 0.8) out.push([a, b]);
  }
  return out;
}

export function speechThreshold(env: EnvelopeData, duration: number): number {
  return new Envelope(env).threshold(0, duration, 0.3);
}

/** Whisper's browser build returns "five -year -old" as three words; join the pieces back. */
export function joinWordPieces(words: Word[]): Word[] {
  const out: Word[] = [];
  for (const w of words) {
    const text = w.w.trim();
    if (!text) continue;
    if (out.length && /^[-'’]/.test(text) && !/^-{2,}/.test(text)) out[out.length - 1] = { ...out[out.length - 1], w: out[out.length - 1].w + text };
    else out.push({ t: w.t, w: text });
  }
  return out;
}
