import type { Word } from "./types";

/** Lowercase letters and digits only, so "Smith," and "smith" match. */
export const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

export const tokens = (text: string) => text.split(/\s+/).filter((t) => norm(t));

/**
 * Longest-common-subsequence alignment of two token lists. Returns, for each
 * item of `a`, the index it matched in `b` (or -1). Used to give caption words
 * Whisper's timings and to find a quoted line in the transcript.
 */
export function alignTokens(a: string[], b: string[]): number[] {
  return alignDetail(a, b).match;
}

/** Like alignTokens, plus every item of `b` that any part of `a` matched ("five", "year" and "old" for "five-year-old"). */
export function alignDetail(a: string[], b: string[]): { match: number[]; usedB: Set<number> } {
  // Match hyphenated words part by part: "five-year-old" in a line and "five year old" in the transcript are the same words.
  const A = expand(a);
  const B = expand(b);
  const sub = alignParts(A.parts, B.parts);
  const match = new Array<number>(a.length).fill(-1);
  const usedB = new Set<number>();
  sub.forEach((j, i) => {
    if (j < 0) return;
    usedB.add(B.owner[j]);
    if (match[A.owner[i]] < 0) match[A.owner[i]] = B.owner[j];
  });
  return { match, usedB };
}

function expand(list: string[]): { parts: string[]; owner: number[] } {
  const parts: string[] = [];
  const owner: number[] = [];
  list.forEach((t, i) => {
    const ps = t.split(/[-–—]/).map(norm).filter(Boolean);
    for (const p of ps.length ? ps : [norm(t)]) {
      parts.push(p);
      owner.push(i);
    }
  });
  return { parts, owner };
}

function alignParts(an: string[], bn: string[]): number[] {
  const n = an.length;
  const m = bn.length;
  // lengths[i][j] = LCS of a[i:] and b[j:]
  const lengths: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lengths[i][j] = an[i] === bn[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }
  const match = new Array<number>(n).fill(-1);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (an[i] === bn[j]) {
      match[i] = j;
      i++;
      j++;
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++;
    else j++;
  }
  return match;
}

/** Word end time: the next word's start, capped so a word before a long pause doesn't swallow it. */
export function wordEnd(words: Word[], i: number): number {
  const next = words[i + 1]?.t;
  return next == null ? words[i].t + 0.4 : Math.min(next, words[i].t + 1.0);
}

export interface Located {
  first: number; // index into words
  last: number;
  score: number; // share of the line's words found, 0..1
}

/**
 * Finds a quoted line in one source's transcript. Looks near the hinted times
 * first, then the whole transcript. A line counts as verified at score >= 0.85:
 * Whisper mishears a word now and then ("can tell" for "gonna tell"), which a
 * person checks in review.
 */
export function locate(text: string, words: Word[], hintIn?: number, hintOut?: number): Located | null {
  const toks = tokens(text);
  if (!toks.length || !words.length) return null;
  const heads = new Set(toks.slice(0, 3).flatMap((t) => t.split(/[-–—]/)).map(norm).filter(Boolean));
  // "five-year-old" may be three words in the transcript, so size the window by word parts.
  const parts = toks.reduce((n, t) => n + Math.max(1, t.split(/[-–—]/).filter((p) => norm(p)).length), 0);
  const slack = Math.max(4, Math.ceil(parts * 0.3));
  /**
   * The tightest stretch of words that matches the line. A plain alignment can
   * grab an earlier "I got to" ("I got to hold him. I got to lay down next to
   * him"), which would put words in the reel that aren't in the line.
   */
  const tryRange = (lo: number, hi: number): Located | null => {
    let best: (Located & { value: number }) | null = null;
    for (let s = lo; s < hi; s++) {
      if (!heads.has(norm(words[s].w).split(/[-–—]/)[0]) && !heads.has(norm(words[s].w))) continue;
      const slice = words.slice(s, Math.min(hi, s + parts + slack));
      const { match, usedB } = alignDetail(
        toks,
        slice.map((w) => w.w),
      );
      const hits = match.filter((j) => j >= 0);
      if (!hits.length) continue;
      const first = Math.min(...usedB);
      const last = Math.max(...usedB);
      const extra = last - first + 1 - usedB.size; // words inside the stretch that aren't in the line
      const value = hits.length - 0.7 * extra;
      if (!best || value > best.value) best = { first: s + first, last: s + last, score: hits.length / toks.length, value };
    }
    return best && { first: best.first, last: best.last, score: best.score };
  };
  let best: Located | null = null;
  if (hintIn != null && hintOut != null) {
    const lo = Math.max(0, words.findIndex((w) => w.t >= hintIn - 4));
    let hi = words.findIndex((w) => w.t > hintOut + 4);
    if (hi < 0) hi = words.length;
    if (lo < hi) best = tryRange(lo, hi);
  }
  if (!best || best.score < 0.85) {
    const all = tryRange(0, words.length);
    if (all && (!best || all.score > best.score)) best = all;
  }
  return best;
}

export const VERIFIED_SCORE = 0.85;

/** Filler words removed from the audio when the transcript shows them. */
export const FILLER = /^(um+|uh+|uhm+|erm+|hmm+|mm+|ah+)$/i;
