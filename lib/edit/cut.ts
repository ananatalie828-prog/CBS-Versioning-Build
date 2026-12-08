import { Envelope } from "./envelope";
import { paceOf, type Pace } from "../station-taste";
import { FILLER, locate, norm, tokens, wordEnd } from "./text";
import type { PlanBeat, PlanShot, ShotEdges, ShotFit, SourceAnalysis, SourceInfo, Trim, Word } from "./types";

/**
 * Turns a plan into exact cuts. The model picks lines and shots; this code
 * decides the frames: it snaps each line to the pauses around it, takes out
 * long pauses and ums, and lays the pictures over the trimmed audio. A cut
 * inside a shot of someone talking gets a punch-in so it doesn't jump.
 *
 * Pace, cut timing and gaps follow b-roll-finder by Louise de Sadeleer (MIT):
 * no shot under the readable minimum except in one quick montage, each shot
 * lands just after its cue word, and a face that would flash briefly between
 * two cutaways is covered by the first. The numbers come from the station's
 * style profile (lib/station-taste.ts).
 */

export const PAUSE_MAX = 0.5; // pauses longer than this are shortened...
export const PAUSE_KEEP = 0.25; // ...to this
export const PUNCH_IN = 1.12;
/** A soundbite running past its shot by less than this (seconds) is covered; longer, it follows the package. */
export const SPILL_COVER_MAX = 0.6;
/** A speaker's picture may slide this much (seconds, a frame at 24 fps) to keep off an exact shot change. */
export const SLIP_MAX = 1 / 24;

export interface AudioClip {
  beat: number;
  label: string;
  source: string;
  src_in: number;
  reel_in: number;
  reel_out: number;
}

export interface VideoClip {
  beat: number;
  label: string;
  source: string;
  src_in: number;
  reel_in: number;
  reel_out: number;
  cx: number;
  cx_end: number | null;
  zoom: number;
  /** The speaker's own picture under their own words (not b-roll). */
  face: boolean;
  /** The first picture of a soundbite or on-camera beat: always shows who is talking. */
  opens: boolean;
  /** Crop to fill the 9:16 frame, or show the whole frame smaller. */
  fit: ShotFit;
}

export interface BeatCut {
  n: number;
  reel_in: number;
  reel_out: number;
  /** Kept audio, source seconds, in order. */
  segs: [number, number][];
  trims: Trim[];
}

export interface Cut {
  beats: BeatCut[];
  audio: AudioClip[];
  video: VideoClip[];
  duration: number;
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** Snaps a line's in and out points to where speech starts and stops. */
export function snapLine(beat: PlanBeat, an: SourceAnalysis | undefined): [number, number] {
  let a = beat.audio.src_in;
  let b = beat.audio.src_out;
  if (!an || !an.words.length) return [a, b];
  const env = new Envelope(an.env);
  const loc = locate(beat.audio.text, an.words, a, b);
  if (loc && loc.score >= 0.5) {
    const first = an.words[loc.first].t;
    const last = an.words[loc.last].t;
    const prevEnd = loc.first > 0 ? an.words[loc.first - 1].t + 0.05 : first - 1;
    const nextStart = an.words[loc.last + 1]?.t ?? wordEnd(an.words, loc.last) + 1.5;
    const thr = env.threshold(first - 1, wordEnd(an.words, loc.last) + 1);
    const on = env.onset(first, Math.max(prevEnd, first - 0.6), thr);
    a = Math.max(prevEnd, (on ?? first - 0.12) - 0.06);
    b = Math.min(nextStart - 0.04, env.speechEnd(last, nextStart, thr) + 0.1);
  }
  return [round3(a), round3(Math.max(b, a + 0.3))];
}

/** Long pauses and ums inside [a, b], as cut intervals, plus what to tell the reviewer. */
export function findTrims(a: number, b: number, an: SourceAnalysis | undefined): { cuts: [number, number][]; trims: Trim[] } {
  if (!an) return { cuts: [], trims: [] };
  const env = new Envelope(an.env);
  const thr = env.threshold(a, b);
  const raw: { kind: Trim["kind"]; s: number; e: number }[] = [];
  for (const [s, e] of env.quietRuns(a, b, thr, PAUSE_MAX)) {
    const cutS = s + PAUSE_KEEP / 2;
    const cutE = e - PAUSE_KEEP / 2;
    if (cutE - cutS > 0.05) raw.push({ kind: "pause", s: cutS, e: cutE });
  }
  an.words.forEach((w, i) => {
    if (w.t <= a || w.t >= b || !FILLER.test(norm(w.w))) return;
    const s = w.t - 0.06; // Whisper times run a little late
    const e = Math.min(wordEnd(an.words, i) - 0.02, b - 0.05);
    if (e - s > 0.08) raw.push({ kind: "um", s, e });
  });
  raw.sort((x, y) => x.s - y.s);
  const merged: typeof raw = [];
  for (const r of raw) {
    const last = merged[merged.length - 1];
    if (last && r.s <= last.e + 0.02) {
      last.e = Math.max(last.e, r.e);
      if (r.kind === "um") last.kind = "um";
    } else merged.push({ ...r });
  }
  return {
    cuts: merged.map((m) => [round3(m.s), round3(m.e)]),
    trims: merged.map((m) => ({ kind: m.kind, src_at: round3(m.s), dur: round3(m.e - m.s) })),
  };
}

function subtract(a: number, b: number, cuts: [number, number][]): [number, number][] {
  const segs: [number, number][] = [];
  let cur = a;
  for (const [s, e] of cuts) {
    if (s > cur) segs.push([cur, s]);
    cur = Math.max(cur, e);
  }
  if (b > cur) segs.push([cur, b]);
  return segs.filter(([s, e]) => e - s > 0.02);
}

/** Maps a source time inside a beat to seconds from the beat's start in the reel. */
export function srcToBeat(segs: [number, number][], t: number): number {
  let acc = 0;
  for (const [s, e] of segs) {
    if (t <= s) return acc;
    if (t < e) return acc + (t - s);
    acc += e - s;
  }
  return acc;
}

function beatToSrc(segs: [number, number][], tau: number): { t: number; seg: number } {
  let acc = 0;
  for (let k = 0; k < segs.length; k++) {
    const [s, e] = segs[k];
    if (tau < acc + (e - s) || k === segs.length - 1) return { t: s + Math.min(tau - acc, e - s), seg: k };
    acc += e - s;
  }
  return { t: segs[0]?.[0] ?? 0, seg: 0 };
}

const isSync = (shot: PlanShot, beat: PlanBeat) => {
  if (shot.source !== beat.audio.source) return false;
  const overlap = Math.min(shot.src_out, beat.audio.src_out) - Math.max(shot.src_in, beat.audio.src_in);
  return overlap >= 0.5 * Math.max(0.1, shot.src_out - shot.src_in);
};

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

/**
 * How far b-roll keeps inside a shot change that is only estimated, in seconds.
 *
 * Shot changes are found from frames sampled 4 times a second (SHOT_FPS in
 * browser/media.ts), and each one is put halfway between two samples, so the
 * real change can be up to 1/8 s either side of where we think it is. A clip
 * cut right at an estimated edge could show up to 4 frames of the neighbouring
 * shot: the flash frames the newsroom saw. One more frame at 30 fps covers the
 * rest. If the sampling rate changes, change this with it.
 *
 * Most changes are then found to the frame (ShotEdges), and keep EXACT_GUARD
 * instead. The estimate remains for a dissolve, a browser that can't decode the
 * picture frame by frame, and shot lists saved before that existed.
 */
export const SHOT_GUARD = 1 / 8 + 1 / 30;

/**
 * How far a clip keeps inside a shot change found to the frame, in seconds:
 * a third of a frame at 30 fps. An exact edge is the time of the new shot's
 * first frame. The preview shows the frame on screen at a time, so a clip that
 * started a hair before it would open on the old shot's last frame; the XML
 * rounds to the nearest frame, so a hair after still starts on the new one.
 */
export const EXACT_GUARD = 0.01;

/**
 * The part of a shot a clip may use: a guard inside each change, EXACT_GUARD
 * where it was found to the frame and SHOT_GUARD where it is an estimate. The
 * start and end of the file are real edges, so they keep no guard. A very
 * short shot keeps its middle half rather than vanish.
 */
export function usableShot(start: number, end: number, fileEnd = Infinity, exact: ShotEdges = {}): [number, number] {
  const g = (sharp?: boolean) => Math.max(0, Math.min(sharp ? EXACT_GUARD : SHOT_GUARD, (end - start) / 4));
  return [start > 1e-3 ? start + g(exact.start) : start, end < fileEnd - 1e-3 ? end - g(exact.end) : end];
}

/** Which of a planned shot's edges were found to the frame, from the shot list it was planned from. */
export function edgesOf(shot: Pick<PlanShot, "shot" | "source" | "shot_start" | "shot_end">, analyses: Map<string, SourceAnalysis>): ShotEdges {
  const s = analyses.get(shot.source)?.shots.find((x) => x.id === shot.shot);
  // The plan carries its own copy of the edges: trust the flags only while the two agree.
  if (!s?.exact || shot.shot_start == null || shot.shot_end == null) return {};
  return { start: s.exact.start && Math.abs(s.start - shot.shot_start) < 1e-3, end: s.exact.end && Math.abs(s.end - shot.shot_end) < 1e-3 };
}

/**
 * B-roll never runs past the end of its own shot: running on would show the
 * package's next shot, a picture nobody chose. A span longer than its shot is
 * shortened, and the spare time goes first to the shots before it (their cuts
 * land later, which the cue rule allows), then to the shots after, but only
 * across shots with no cue word: moving a cued shot's cut earlier would land it
 * before its word. The station's pace still holds: no shot is capped below
 * `minShot`, the same floor shotSpans keeps. A shot of the speaker follows the
 * audio, so it has no cap. If no shot has room, the span runs long (rare).
 * A shot's length is the part b-roll may use: `usable` gives it (usableShot,
 * with the file's length and which edges are exact; by default every edge is
 * an estimate inside an endless file).
 */
export function capSpans<T extends { shot: PlanShot; r0: number; r1: number }>(
  spans: T[],
  beat: PlanBeat,
  minShot = 0.2,
  usableOf: (s: PlanShot) => [number, number] = (s) => usableShot(s.shot_start!, s.shot_end!),
): T[] {
  const out = spans.map((x) => ({ ...x }));
  const usable = (s: PlanShot) => {
    const [a, b] = usableOf(s);
    return b - a;
  };
  const cap = (x: T) => (isSync(x.shot, beat) || x.shot.shot_end == null || x.shot.shot_start == null ? Infinity : Math.max(minShot, usable(x.shot)));
  const room = (k: number) => cap(out[k]) - (out[k].r1 - out[k].r0);
  for (let j = 0; j < out.length; j++) {
    let excess = -room(j);
    for (let k = j - 1; k >= 0 && excess > 1e-6; k--) {
      const give = Math.min(excess, Math.max(0, room(k)));
      if (give <= 0) continue;
      out[k].r1 += give;
      for (let m = k + 1; m < j; m++) {
        out[m].r0 += give;
        out[m].r1 += give;
      }
      out[j].r0 += give;
      excess -= give;
    }
    for (let k = j + 1; k < out.length && excess > 1e-6; k++) {
      if (out[k].shot.cue?.trim()) break; // its cut would land before its cue word
      const give = Math.min(excess, Math.max(0, room(k)));
      if (give <= 0) continue;
      out[j].r1 -= give;
      for (let m = j + 1; m < k; m++) {
        out[m].r0 -= give;
        out[m].r1 -= give;
      }
      out[k].r0 -= give;
      excess -= give;
    }
  }
  return out;
}

/**
 * Builds the whole cut. Beats play end to end. Within a beat the planned shots
 * share the trimmed audio's length in proportion to their planned lengths.
 */
export function buildCut(beats: PlanBeat[], analyses: Map<string, SourceAnalysis>, sources: Map<string, SourceInfo>, pace: Pace = paceOf()): Cut {
  const out: Cut = { beats: [], audio: [], video: [], duration: 0 };
  let reel = 0;
  // One quick montage per reel at most: the first beat that plans 3 or more shots under the minimum.
  const montageBeat = pace.montage ? beats.find((b) => b.video.filter((v) => v.src_out - v.src_in < pace.minShot).length >= 3)?.n : undefined;
  for (const beat of beats) {
    const an = analyses.get(beat.audio.source);
    const [a, b] = snapLine(beat, an);
    // Pauses and ums come out only under voice-over, where the picture is b-roll and the trim
    // doesn't show. Over a speaker on camera every trim is a visible jump, so the answer plays
    // as spoken; the reel is tightened by choosing lines, not by cutting inside them.
    const { cuts, trims } = beat.keep_pauses || beat.audio.kind !== "VO" ? { cuts: [], trims: [] } : findTrims(a, b, an);
    const segs = subtract(a, b, cuts);
    const D = segs.reduce((acc, [s, e]) => acc + (e - s), 0);
    const label = `${beat.n} ${beat.audio.speaker}`;
    let pos = reel;
    for (const [s, e] of segs) {
      out.audio.push({ beat: beat.n, label, source: beat.audio.source, src_in: round3(s), reel_in: round3(pos), reel_out: round3(pos + (e - s)) });
      pos += e - s;
    }

    const minShot = beat.n === montageBeat ? MONTAGE_MIN : pace.minShot;
    const usableOf = (s: PlanShot) => usableShot(s.shot_start!, s.shot_end!, sources.get(s.source)?.duration ?? Infinity, edgesOf(s, analyses));
    const spans = capSpans(shotSpans(beat.video, segs, D, an?.words ?? [], pace.cueLead, minShot), beat, minShot, usableOf);
    let first = true;
    spans.forEach(({ shot, r0, r1 }) => {
      const w = r1 - r0;
      const srcDur = sources.get(shot.source)?.duration ?? Infinity;
      const shotStart = shot.shot_start ?? 0;
      const shotEnd = Math.min(shot.shot_end ?? srcDur, srcDur);
      const exact = edgesOf(shot, analyses);
      const [useStart, useEnd] = usableShot(shotStart, shotEnd, srcDur, exact);
      const panAt = (f: number) => (shot.cx_end == null ? shot.cx : lerp(shot.cx, shot.cx_end, f));
      const face = beat.audio.kind !== "VO" && isSync(shot, beat);
      const opens = first && beat.audio.kind !== "VO";
      first = false;
      const push = (srcIn: number, x: number, y: number, zoom: number) => {
        if (y - x < 1e-4) return;
        out.video.push({
          beat: beat.n,
          label: shot.label,
          source: shot.source,
          src_in: round3(srcIn),
          reel_in: round3(reel + x),
          reel_out: round3(reel + y),
          cx: panAt((x - r0) / (w || 1)),
          cx_end: shot.cx_end == null ? null : panAt((y - r0) / (w || 1)),
          zoom,
          face,
          opens: opens && x === r0,
          fit: shot.fit ?? "fill",
        });
      };
      if (isSync(shot, beat)) {
        // The speaker's picture runs to an exact edge less its sliver of a frame. An estimated edge is
        // taken as it stands: keeping SHOT_GUARD clear of it would cover the face at nearly every soundbite.
        const lo = exact.start ? useStart : shotStart;
        const hi = exact.end ? useEnd : shotEnd;
        // Follow the audio, and punch in or out at every cut so the face doesn't jump.
        const other = (z: number) => (z > shot.zoom ? shot.zoom : round3(shot.zoom * PUNCH_IN));
        let zoom = shot.zoom;
        let x = r0;
        while (x < r1 - 1e-6) {
          const { seg } = beatToSrc(segs, x);
          let segEndTau = 0;
          for (let k = 0; k <= seg; k++) segEndTau += segs[k][1] - segs[k][0];
          const y = Math.min(r1, segEndTau);
          const at = beatToSrc(segs, x).t;
          // Within a frame of an exact edge the picture slides onto the shot instead of a sliver being
          // covered: a frame's slip doesn't show on the lips, and a one-frame punch-in would.
          const over = lo - at;
          const under = at + (y - x) - hi;
          const slip = exact.start && over > 0 && over < SLIP_MAX ? over : exact.end && under > 0 && under < SLIP_MAX ? -under : 0;
          const a = at + slip;
          const b = a + (y - x);
          // If the line runs a moment past the speaker's shot, cover that moment with other
          // frames of the same shot, punched in, so the package's next shot doesn't flash up.
          // A longer run stays on the package's own picture: it aired with these words, so
          // the lips match, and a detected "cut" inside a close-up is often just a name super
          // going off.
          const spill = (s: number) => (s > 0 && s < SPILL_COVER_MAX ? s : 0);
          const head = spill(Math.min(y - x, lo - a));
          const tail = spill(Math.min(y - x - head, b - hi));
          if (head > 0) push(Math.min(hi - head, Math.max(lo, b + 0.04)), x, x + head, other(zoom));
          push(a + head, x + head, y - tail, zoom);
          if (tail > 0) push(Math.max(lo, Math.min(hi - tail, a - tail - 0.04)), y - tail, y, other(zoom));
          if (y < r1 - 1e-6) zoom = other(zoom);
          x = y;
        }
      } else {
        // B-roll stays inside its own shot, a guard clear of each edge (usableShot).
        const room = useEnd - useStart;
        const whole = shotEnd - shotStart;
        // A span longer than the guarded part (the station's minimum shot can be) is centred in
        // the whole shot, so what margin there is splits evenly between the two edges.
        const srcIn = w <= room ? Math.min(Math.max(shot.src_in, useStart), useEnd - w) : w <= whole ? shotStart + (whole - w) / 2 : shotStart;
        push(srcIn, r0, r1, shot.zoom);
      }
    });
    out.beats.push({ n: beat.n, reel_in: round3(reel), reel_out: round3(reel + D), segs, trims });
    reel += D;
  }
  out.video = bridgeGaps(out.video, analyses, sources, pace.bridgeGap);
  out.duration = round3(reel);
  return out;
}

/** Shots inside a quick montage may run this short. */
export const MONTAGE_MIN = 0.4;

/** Where a cue word starts, searching the line's words after `lo`. Null if it isn't there. */
export function cueTime(cue: string | undefined, words: Word[], lo: number, hi: number): number | null {
  const want = tokens(cue ?? "").map(norm).filter(Boolean);
  if (!want.length) return null;
  let fallback: number | null = null;
  for (let k = 0; k < words.length; k++) {
    const w = words[k];
    if (w.t < lo - 0.05 || w.t > hi) continue;
    if (norm(w.w) !== want[0]) continue;
    if (want.every((t, i) => words[k + i] && norm(words[k + i].w) === t)) return w.t;
    fallback ??= w.t;
  }
  return fallback;
}

/**
 * Lays a beat's shots over its trimmed audio (D seconds). Each shot after the
 * first starts just after its cue word, or in proportion to its planned length
 * when it has none. No shot runs under minShot; one that would is merged into
 * the shot before it.
 */
export function shotSpans(shots: PlanShot[], segs: [number, number][], D: number, words: Word[], cueLead: number, minShot: number): { shot: PlanShot; r0: number; r1: number }[] {
  if (!shots.length) return [];
  const planned = shots.map((s) => Math.max(0.2, s.src_out - s.src_in));
  const P = planned.reduce((x, y) => x + y, 0) || 1;
  const end = segs.length ? segs[segs.length - 1][1] : 0;
  const bounds = [0];
  let acc = 0;
  for (let j = 1; j < shots.length; j++) {
    acc += planned[j - 1];
    const prop = (acc / P) * D;
    const prev = bounds[j - 1];
    const lo = prev + minShot;
    const hi = D - minShot * (shots.length - j);
    const t = cueTime(shots[j].cue, words, beatToSrc(segs, prev).t, end);
    const want = t == null ? prop : srcToBeat(segs, t) + cueLead;
    bounds.push(lo <= hi ? Math.min(hi, Math.max(lo, want)) : Math.max(prev, Math.min(D, prop)));
  }
  bounds.push(D);
  const spans = shots.map((shot, j) => ({ shot, r0: bounds[j], r1: bounds[j + 1] }));
  // Too little time for every shot at the minimum: fold the short ones into their neighbours.
  for (;;) {
    if (spans.length < 2) break;
    const k = spans.findIndex((s) => s.r1 - s.r0 < minShot - 1e-6);
    if (k < 0) break;
    if (k === 0) spans[1].r0 = spans[0].r0;
    else spans[k - 1].r1 = spans[k].r1;
    spans.splice(k, 1);
  }
  return spans;
}

/**
 * A face that would show for less than `gap` seconds between two cutaways
 * reads as an error: the first cutaway keeps running to the second's start.
 * Never over the start of a soundbite, and only while the first cutaway stays
 * inside its own shot (running on would show a picture nobody chose).
 */
export function bridgeGaps(video: VideoClip[], analyses: Map<string, SourceAnalysis>, sources: Map<string, SourceInfo>, gap: number): VideoClip[] {
  if (gap <= 0) return video;
  const out = [...video];
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    if (a.face) continue;
    let k = i + 1;
    let dur = 0;
    while (k < out.length && out[k].face) dur += out[k].reel_out - out[k++].reel_in;
    if (k === i + 1 || k >= out.length || dur >= gap - 1e-6) continue;
    if (out.slice(i + 1, k).some((c) => c.opens)) continue;
    const len = out[k].reel_in - a.reel_in;
    const shot = analyses.get(a.source)?.shots.find((s) => s.start <= a.src_in + 1e-3 && s.end > a.src_in);
    const fileEnd = sources.get(a.source)?.duration ?? Infinity;
    // The same guard as the b-roll itself: a bridged cutaway mustn't run into the next shot either.
    const [useStart, shotEnd] = shot ? usableShot(shot.start, shot.end, fileEnd, shot.exact) : [0, fileEnd];
    let srcIn = a.src_in;
    if (srcIn + len > shotEnd) srcIn = shotEnd - len;
    if (srcIn < Math.min(useStart, a.src_in) - 1e-3) continue;
    out.splice(i, k - i, { ...a, src_in: round3(srcIn), reel_out: out[k].reel_in });
  }
  return out;
}
