import { endsPhrase } from "./captions";
import type { Cut } from "./cut";
import { wordEnd } from "./text";
import type { Plan, SourceAnalysis, Word } from "./types";

/**
 * What the reel leaves out: the stretches of speech in the footage that no
 * beat uses, so the journalist can spot a soundbite they'd have kept.
 *
 * Most of a package never makes a 30-second reel, so a list of every unused
 * second would be noise. This keeps what reads as a soundbite: a run of unused
 * speech with a minimum length, split where the speech pauses, where the
 * transcript marks a new speaker, and into sentence-sized pieces when it runs
 * long. Short scraps (a two-word tail after a beat, a stray "yeah") are only
 * counted. A soundbite the plan weighed as an alternate is kept whole and is
 * always listed, whatever its length.
 *
 * A speaker is named only where the plan says who speaks those words: a
 * soundbite it weighed and turned down (an alternate), or the rest of a
 * sentence one of its beats cuts into. Anything else has no speaker. The
 * transcript doesn't say who is talking, and guessing a speaker is worse than
 * leaving it blank.
 *
 * All of it is worked out here from the transcript and the cut. No AI request.
 */

export interface Omission {
  /** Source id ("s1"). */
  source: string;
  /** Source seconds: the first word's start and the last word's end. */
  from: number;
  to: number;
  text: string;
  words: number;
  /** Who speaks, when the plan says so. */
  speaker: string | null;
  /** The plan weighed this as an alternate, and this is why it didn't use it. */
  considered: string | null;
  /** Part of a sentence a beat cuts into: "after" is the rest of the sentence the beat stops in, "before" the start of one it begins in. */
  joins: { beat: number; side: "before" | "after" } | null;
}

export interface LeftOut {
  /** In the order they play, source by source. */
  items: Omission[];
  /** Seconds of speech in the footage, and how much of it the reel uses. */
  spokenS: number;
  usedS: number;
  /** Unused bits too short to list. */
  scraps: number;
}

/** Fewer words than this is a scrap, not an omission. */
export const MIN_WORDS = 6;
/** A gap this long between one word's start and the next is a pause between soundbites. */
export const PAUSE_S = 1.0;
/** A run of unused speech longer than this is listed in pieces of about PIECE_S, split at sentence ends. */
export const LONG_S = 25;
const PIECE_S = 15;

/** Whisper's marks for a change of speaker: ">>" or a dash on its own, or a word that starts with a dash. */
const isSpeakerMark = (w: string) => w === ">>" || w === "-" || w === "–" || w === "—";
const startsWithDash = (w: string) => /^[-–—]\S/.test(w);
/** Ends a sentence, not just a phrase: "dawn." but not "Dr." or "wife,". */
const endsSentence = (w: string) => /[.?!]["')\]]*$/.test(w) && endsPhrase(w.replace(/["')\]]+$/, ""));

/** Words first..last of a source; alt is the alternate they fall in, or -1. */
interface Run {
  first: number;
  last: number;
  alt: number;
}

export function leftOut(plan: Plan, cut: Cut, analyses: Map<string, SourceAnalysis>): LeftOut {
  const items: Omission[] = [];
  let spokenS = 0;
  let usedS = 0;
  let scraps = 0;

  for (const [src, an] of analyses) {
    const words: Word[] = an.words;
    if (!words.length) continue;

    // What the reel uses from this source: each beat from its first kept word to its last.
    // Pauses and ums the cut takes out inside a beat don't count as left out.
    const spans = plan.beats
      .filter((b) => b.audio.source === src)
      .map((b) => {
        const segs = cut.beats.find((x) => x.n === b.n)?.segs;
        const [a, e] = segs?.length ? [segs[0][0], segs[segs.length - 1][1]] : [b.audio.src_in, b.audio.src_out];
        return { n: b.n, speaker: b.audio.speaker, a, e };
      });
    const beatAt = (i: number) => spans.find((s) => words[i].t >= s.a - 0.05 && words[i].t < s.e);
    const used = words.map((_, i) => Boolean(beatAt(i)));
    // Soundbites the plan weighed and turned down. Each is kept whole, pauses and all, and
    // always listed: the plan itself thought it worth considering.
    const alts = plan.beats.flatMap((b) => b.alternates).filter((x) => x.source === src);
    const altAt = (i: number) => alts.findIndex((x) => words[i].t >= x.src_in - 0.05 && words[i].t < x.src_out);

    // Runs of unused speech, broken at pauses, at a new speaker, and where an alternate starts or ends.
    const runs: Run[] = [];
    let open: Run | null = null;
    words.forEach((w, i) => {
      if (isSpeakerMark(w.w)) {
        open = null;
        return;
      }
      const dur = wordEnd(words, i) - w.t;
      spokenS += dur;
      if (used[i]) {
        usedS += dur;
        open = null;
        return;
      }
      const alt = altAt(i);
      const pause = i > 0 && w.t - words[i - 1].t > PAUSE_S;
      if (!open || alt !== open.alt || (alt < 0 && (pause || startsWithDash(w.w)))) runs.push((open = { first: i, last: i, alt }));
      else open.last = i;
    });

    for (const run of runs.flatMap((r) => (r.alt >= 0 ? [r] : pieces(words, r)))) {
      const count = run.last - run.first + 1;
      if (count < MIN_WORDS && run.alt < 0) {
        scraps++;
        continue;
      }
      const from = words[run.first].t;
      const to = wordEnd(words, run.last);
      // A sentence a beat cuts into: the speech runs straight on, with no sentence end between.
      const prev = run.first - 1;
      const next = run.last + 1;
      const after = prev >= 0 && used[prev] && !endsSentence(words[prev].w) && from - words[prev].t <= PAUSE_S ? beatAt(prev) : undefined;
      const before = next < words.length && used[next] && !endsSentence(words[run.last].w) && words[next].t - words[run.last].t <= PAUSE_S ? beatAt(next) : undefined;
      const joined = after ?? before;
      const alt = run.alt >= 0 ? alts[run.alt] : undefined;
      items.push({
        source: src,
        from,
        to,
        text: words
          .slice(run.first, run.last + 1)
          .map((w) => w.w)
          .join(" "),
        words: count,
        speaker: alt?.speaker || joined?.speaker || null,
        considered: alt?.why_not?.trim() || null,
        joins: joined ? { beat: joined.n, side: after ? "after" : "before" } : null,
      });
    }
  }
  return { items, spokenS, usedS, scraps };
}

/** A long run, split at sentence ends into pieces of about PIECE_S. A short one is left whole. */
function pieces(words: Word[], r: Run): Run[] {
  if (wordEnd(words, r.last) - words[r.first].t <= LONG_S) return [r];
  const out: Run[] = [];
  let start = r.first;
  for (let i = r.first; i <= r.last; i++) {
    const long = wordEnd(words, i) - words[start].t >= PIECE_S;
    if (i === r.last || (long && endsSentence(words[i].w))) {
      out.push({ first: start, last: i, alt: r.alt });
      start = i + 1;
    }
  }
  return out;
}

/** Source seconds as the time into the file, M:SS or H:MM:SS. */
export function fileTime(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
