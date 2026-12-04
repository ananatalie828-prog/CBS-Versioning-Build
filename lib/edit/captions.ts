import { srcToBeat, type Cut } from "./cut";
import { Envelope } from "./envelope";
import type { CaptionPunctuation } from "../station-taste";
import { alignTokens, norm, tokens } from "./text";
import type { Caption, PlanBeat, SourceAnalysis } from "./types";

/**
 * Automatic captions, ported from the generator used for the first test reel with
 * the same rules. The words are the plan's verified lines; only the timing comes
 * from Whisper, snapped to the loudness trace. Cards hold 1 to 5 words on one
 * line (26 characters or fewer), break at punctuation and pauses, avoid ending
 * on "the" or "and", and avoid flashing for less than about half a second.
 *
 * Cards break at punctuation, so nearly every comma and period lands at the end
 * of a card. They stay there unless the station's style says to take them off.
 */

const PUNCT_END = /[.?!,;:]$/;
const FUNCTION_WORDS = new Set(
  "a an the and or but of to in on at for with from by as is are was were be that this his her their my your our its i you he she we they".split(" "),
);
const SIZE_COST: Record<number, number> = { 1: 2.5, 2: 0.6, 3: 0, 4: 0.3, 5: 0.7 };

export const CAPTION_STYLE = { maxWords: 5, maxChars: 26, leadFrames: 1, holdFrames: 6, bridgeFrames: 15, minFrames: 12, readFrames: 18 } as const;

/** Gives each caption token a time from the matching Whisper word and interpolates the rest. */
export function alignTimes(toks: string[], words: { t: number; w: string }[]): { times: number[]; unmatched: string[] } {
  const match = alignTokens(
    toks,
    words.map((w) => w.w),
  );
  const times: (number | null)[] = match.map((j) => (j >= 0 ? words[j].t : null));
  const known = times.flatMap((t, i) => (t == null ? [] : [i]));
  const unmatched = toks.filter((_, i) => times[i] == null);
  if (!known.length) return { times: toks.map((_, i) => (words[0]?.t ?? 0) + 0.3 * i), unmatched };
  const filled = times.map((t, i) => {
    if (t != null) return t;
    const p = [...known].reverse().find((k) => k < i);
    const n = known.find((k) => k > i);
    if (p == null) return times[n!]! - 0.25 * (n! - i);
    if (n == null) return times[p]! + 0.25 * (i - p);
    return times[p]! + ((times[n]! - times[p]!) * (i - p)) / (n - p);
  });
  return { times: filled, unmatched };
}

// A period after these isn't the end of a sentence ("Dr. Maya Ortiz" stays on one card).
const ABBREVIATIONS = new Set("dr mr mrs ms st jr sr gov sen rep lt sgt capt col gen prof mt ft no vs inc co corp dept ave blvd rev".split(" "));

/** True when a card may end after this word: punctuation that ends a phrase, but not "Dr." or an initial like "J.". */
export function endsPhrase(tok: string): boolean {
  if (!PUNCT_END.test(tok)) return false;
  if (!tok.endsWith(".")) return true;
  const bare = tok.replace(/[.]+$/, "");
  if (ABBREVIATIONS.has(bare.toLowerCase())) return false;
  if (/^[A-Z]$/.test(bare)) return false;
  return true;
}

export function phrases(toks: string[], gaps: number[], hardGap = 0.6): number[][] {
  const out: number[][] = [[0]];
  for (let i = 1; i < toks.length; i++) {
    if (endsPhrase(toks[i - 1]) || gaps[i] >= hardGap) out.push([i]);
    else out[out.length - 1].push(i);
  }
  return out;
}

/** Splits one phrase into cards with the lowest total cost (dynamic programming). */
export function splitPhrase(idx: number[], toks: string[], times: number[], gaps: number[], maxWords: number, maxChars: number, minDur = 0.5): number[][] {
  const n = idx.length;
  const best = [0, ...new Array<number>(n).fill(Infinity)];
  const back = new Array<number>(n + 1).fill(0);
  for (let e = 1; e <= n; e++) {
    for (let s = Math.max(0, e - maxWords); s < e; s++) {
      const chunk = idx.slice(s, e);
      let cost = 1 + (SIZE_COST[chunk.length] ?? 1);
      if (chunk.map((k) => toks[k]).join(" ").length > maxChars) cost += 5;
      const tEnd = e < n ? times[idx[e]] : times[chunk[chunk.length - 1]] + 0.3;
      cost += (4 * Math.max(0, minDur - (tEnd - times[chunk[0]]))) / minDur;
      if (e < n) {
        const last = chunk[chunk.length - 1];
        if (FUNCTION_WORDS.has(norm(toks[last]))) cost += 2;
        if (/\.$/.test(toks[last]) && !endsPhrase(toks[last])) cost += 6; // never strand "Dr." at the end of a card
        cost -= 4 * gaps[last + 1];
      }
      if (best[s] + cost < best[e]) {
        best[e] = best[s] + cost;
        back[e] = s;
      }
    }
  }
  const chunks: number[][] = [];
  for (let e = n; e > 0; e = back[e]) chunks.push(idx.slice(back[e], e));
  return chunks.reverse();
}

export interface CaptionResult {
  captions: Caption[];
  warnings: string[];
  /** Caption words with no match in the transcript, by beat: the same finding as `warnings`, for the Words step to show beside each line. */
  unmatched: { beat: number; words: string[] }[];
}

export interface CaptionOptions {
  /** Names the reviewer confirmed in place of a mishearing; they won't match the transcript, and that's expected. */
  corrected?: string[];
  /** "keep" (the default) leaves a card's closing comma or period on it. "strip" takes it off, the station's choice. */
  punctuation?: CaptionPunctuation;
  /**
   * The words to show for a beat, by beat number, where they differ from the
   * plan's: a confirmed spelling, a grammar fix (see words.ts). The beats
   * themselves are never rewritten, because the cut is located from their text.
   */
  lines?: Record<number, string>;
}

export function buildCaptions(beats: PlanBeat[], cut: Cut, analyses: Map<string, SourceAnalysis>, fps: number, opts: CaptionOptions = {}): CaptionResult {
  const expected = new Set((opts.corrected ?? []).flatMap((n) => tokens(n).map(norm)));
  const strip = opts.punctuation === "strip";
  const S = CAPTION_STYLE;
  const cards: { in: number; out: number; text: string; beat: number }[] = [];
  const warnings: string[] = [];
  const unmatchedBy: CaptionResult["unmatched"] = [];
  for (const beat of beats) {
    const bc = cut.beats.find((b) => b.n === beat.n);
    const an = analyses.get(beat.audio.source);
    if (!bc || !bc.segs.length) continue;
    const a = bc.segs[0][0];
    const b = bc.segs[bc.segs.length - 1][1];
    const toks = tokens(opts.lines?.[beat.n] ?? beat.audio.text);
    if (!toks.length) continue;
    const words = (an?.words ?? []).filter((w) => w.t >= a - 0.15 && w.t < b + 0.1);
    const { times: raw, unmatched } = alignTimes(toks, words);
    const surprising = unmatched.filter((u) => !expected.has(norm(u)));
    if (surprising.length) {
      warnings.push(`Beat ${beat.n}: no transcript match for ${surprising.map((u) => `"${u}"`).join(", ")} (timing estimated).`);
      unmatchedBy.push({ beat: beat.n, words: surprising });
    }
    const times = raw.map((t) => Math.min(Math.max(t, a), b));
    const env = an ? new Envelope(an.env) : null;
    const thr = env ? env.threshold(a, b) : 0;
    const gaps = [0, ...toks.slice(1).map((_, k) => (env ? env.longestQuiet(times[k], times[k + 1], thr) : Math.max(0, times[k + 1] - times[k] - 0.3)))];
    const toReel = (t: number) => bc.reel_in + srcToBeat(bc.segs, t);
    for (const ph of phrases(toks, gaps)) {
      for (const ch of splitPhrase(ph, toks, times, gaps, S.maxWords, S.maxChars)) {
        const t0 = times[ch[0]];
        const t1 = times[ch[ch.length - 1]];
        const prev = ch[0] > 0 ? times[ch[0] - 1] + 0.05 : a;
        const next = ch[ch.length - 1] + 1 < toks.length ? times[ch[ch.length - 1] + 1] : b;
        let start: number;
        let end: number;
        if (env) {
          const on = env.onset(t0, Math.max(a, prev), thr);
          start = on ?? Math.max(a, prev, t0 - 0.12);
          end = env.speechEnd(t1, next, thr);
        } else {
          start = Math.max(a, t0 - 0.1);
          end = Math.min(next, t1 + 0.3);
        }
        const words = ch.map((k) => toks[k]).join(" ");
        const text = strip && endsPhrase(toks[ch[ch.length - 1]]) ? words.replace(/[,.;:]+$/, "") : words;
        cards.push({ in: toReel(start) - S.leadFrames / fps, out: toReel(end) + S.holdFrames / fps, text, beat: beat.n });
      }
    }
  }
  // Same tidy-up as the first test reel's captions: no overlaps, short gaps bridged, no flashes.
  const total = cut.duration;
  for (let i = 0; i < cards.length; i++) cards[i].in = Math.max(cards[i].in, 0, i ? cards[i - 1].in + 1 / fps : 0);
  // When each card's own words (plus its hold) are done, before any bridging.
  const wordsDone = cards.map((c) => c.out);
  for (let i = 0; i < cards.length; i++) {
    const next = i + 1 < cards.length ? cards[i + 1].in : total;
    if (next - cards[i].out < S.bridgeFrames / fps) cards[i].out = next;
    cards[i].out = Math.min(Math.max(cards[i].out, cards[i].in + S.minFrames / fps), next);
  }
  // A card squeezed by fast speech stays on screen long enough to read instead of flashing.
  // First it comes up a little early, taking only time the card before no longer needs (after
  // that card's words are done, and never leaving it less than its own read time). If that's
  // not enough, it stays up a little into the next card's time, if that card can spare it.
  const read = S.readFrames / fps;
  for (let i = 0; i < cards.length; i++) {
    let short = read - (cards[i].out - cards[i].in);
    if (short <= 0) continue;
    const free = i ? Math.max(wordsDone[i - 1], cards[i - 1].in + read) : 0;
    const early = Math.max(0, Math.min(short, cards[i].in - free));
    cards[i].in -= early;
    short -= early;
    if (i && cards[i].in - cards[i - 1].out < S.bridgeFrames / fps) cards[i - 1].out = cards[i].in;
    if (short <= 0) continue;
    const nextIn = i + 1 < cards.length ? cards[i + 1].in : total;
    const intoGap = Math.max(0, Math.min(short, nextIn - cards[i].out));
    cards[i].out += intoGap;
    short -= intoGap;
    if (short > 0 && i + 1 < cards.length && cards[i].out >= cards[i + 1].in - 1e-9) {
      const take = Math.max(0, Math.min(short, cards[i + 1].out - cards[i + 1].in - read));
      cards[i].out += take;
      cards[i + 1].in += take;
    }
  }
  const snap = (t: number) => Math.round(t * fps) / fps;
  return { captions: cards.map((c) => ({ in: snap(c.in), out: snap(c.out), text: c.text, beat: c.beat })), warnings, unmatched: unmatchedBy };
}

const srtTime = (t: number) => {
  const ms = Math.round(t * 1000);
  const pad = (x: number, n = 2) => String(x).padStart(n, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};

export function toSrt(captions: Caption[]): string {
  return captions.map((c, i) => `${i + 1}\n${srtTime(c.in)} --> ${srtTime(c.out)}\n${c.text}\n`).join("\n");
}
