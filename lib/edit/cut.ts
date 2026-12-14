import { Envelope } from "./envelope";
import { paceOf, type Pace } from "../station-taste";
import { FILLER, locate, norm, tokens, wordEnd } from "./text";
import type { PlanBeat, PlanShot, ShotEdges, ShotFit, SourceAnalysis, SourceInfo, Trim, Word } from "./types";
import { holdScenes, joinPieces, LIP_LEAD, minScene, splitClip, type Piece } from "./scenes";
import { sequenceRate } from "./xml";

/**
 * Turns a plan into exact cuts. The model picks lines and shots; this code
 * decides the frames: it snaps each line to the pauses around it, takes out
 * long pauses and ums, and lays the pictures over the trimmed audio. A cut
 * inside a shot of someone talking gets a punch-in so it doesn't jump.
 *
 * Pace, cut timing and gaps follow b-roll-finder by Louise de Sadeleer (MIT):
 * no shot under the readable minimum except in a quick montage, each shot
 * lands just after its cue word, and a face that would flash briefly between
 * two cutaways is covered by the first. The numbers come from the station's
 * style profile (lib/station-taste.ts).
 */

export const PAUSE_MAX = 0.5; // pauses longer than this are shortened...
export const PAUSE_KEEP = 0.25; // ...to this
export const PUNCH_IN = 1.12;
/** A soundbite running past its shot by less than this (seconds) is covered; longer, it follows the package. */
export const SPILL_COVER_MAX = 0.6;
/**
 * A speaker's picture may slide this much (seconds, a frame at 24 fps) to keep off an exact shot change at
 * the end of their shot. The picture then runs ahead of the sound, i.e. the sound leads: viewers notice that
 * at about 45 ms (ITU-R BT.1359), so no more than a frame.
 */
export const SLIP_MAX = 1 / 24;
/**
 * At the start of their shot the slide goes the other way: the sound lags the picture, which viewers don't
 * notice up to about 125 ms (same source). Three frames at 30 fps stays under that, and saves the short
 * punched-in cover that would otherwise flicker on screen.
 */
export const SLIP_HEAD_MAX = LIP_LEAD;
/**
 * Nothing is on screen for less than 15 frames. From Sean Barnacoat (WBZ), Dec 7 2026: 15 to 20 frames is
 * the floor, a full second would rule out legitimate fast cuts of 0.5 to 0.7 s. A shorter piece of picture
 * reads as a flash frame or a mistake. This is that floor at 29.97 fps, seconds; the cutter counts it in
 * frames at the reel's own rate (minScene in scenes.ts), so at 23.976 it is 0.63 s.
 */
export const MIN_PICTURE = 0.5;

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
  /** Other frames of the speaker's shot, punched in, covering where the line runs past the shot (see buildCut). */
  cover?: "head" | "tail";
  /**
   * The line's own picture, in step with its words: the speaker, or a voice-over over the picture it aired
   * with. It may run across the package's own cuts, as aired. Without it the clip is b-roll, cut for one scene.
   */
  sync?: boolean;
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
 * package's next shot, a picture nobody chose, often for only a few frames.
 * A span longer than its shot is shortened, and the spare time goes first to
 * the shots before it (their cuts land later, which the cue rule allows), then
 * to the shots after, but only across shots with no cue word: moving a cued
 * shot's cut earlier would land it before its word. Only if that leaves a shot
 * still too long does a cued cut move earlier: a cut a little early beats a
 * flash of the wrong picture. A shot is capped at its own length even below
 * the station's minimum (a clean 0.7 s shot is a fast cut; stretching it to
 * the minimum would show the next shot). A shot of the speaker follows the
 * audio, so it has no cap. Whatever no shot has room for is left on the span
 * that overran, for buildCut to fill with the picture under the line.
 * A shot's length is the part b-roll may use: `usableOf` gives it (usableShot,
 * with the file's length and which edges are exact; by default every edge is
 * an estimate inside an endless file).
 */
export function capSpans<T extends { shot: PlanShot; r0: number; r1: number }>(
  spans: T[],
  beat: PlanBeat,
  usableOf: (s: PlanShot) => [number, number] = (s) => usableShot(s.shot_start!, s.shot_end!),
): T[] {
  const out = spans.map((x) => ({ ...x }));
  const cap = (x: T) => (isSync(x.shot, beat) || x.shot.shot_end == null || x.shot.shot_start == null ? Infinity : lengthOf(usableOf(x.shot)));
  const room = (k: number) => cap(out[k]) - (out[k].r1 - out[k].r0);
  for (const pastCues of [false, true]) {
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
        if (!pastCues && out[k].shot.cue?.trim()) break; // its cut would land before its cue word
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
  }
  return out;
}

const lengthOf = ([a, b]: [number, number]) => b - a;

/**
 * The picture under the line itself, as a shot to cut to: what aired with
 * these words in a package, the speaker in an interview. Used where the
 * planned b-roll runs out. Null when the line's file has no picture or no shot
 * list there. Its times are the line's own, so the cutter treats it as the
 * speaker's picture and keeps it in sync with the words.
 */
function lineShot(beat: PlanBeat, an: SourceAnalysis | undefined, sources: Map<string, SourceInfo>, at: number): PlanShot | null {
  if (!sources.get(beat.audio.source)?.hasVideo) return null;
  const s = an?.shots.find((x) => x.start <= at + 1e-3 && x.end > at);
  if (!s) return null;
  return { shot: s.id, source: s.sourceId, src_in: beat.audio.src_in, src_out: beat.audio.src_out, shot_start: s.start, shot_end: s.end, label: "Picture under the line", framing: "", fit: "fill", cx: 0.5, cx_end: null, zoom: 1 };
}

/**
 * Leaves out a pause or um whose cut would leave a piece of the line shorter
 * than `min`: where the line's own picture shows, every cut is a jump, and one
 * only a few frames after another flickers. A piece between two cuts with no
 * word in it (the breath between a pause and an um) is cut too, so both trims
 * stay. Otherwise the shorter of the two cuts either side of the piece stays
 * in, until no piece is that short: a word is never cut to save a frame count.
 * `cuts` and `trims` are findTrims's, one trim per cut.
 */
export function keepWholePieces(a: number, b: number, cuts: [number, number][], trims: Trim[], min = MIN_PICTURE, words: Word[] = []): { cuts: [number, number][]; trims: Trim[] } {
  const c = cuts.map((x, i) => ({ x, t: trims[i] }));
  for (;;) {
    if (!c.length) break;
    let k = -1;
    for (let j = 0; j <= c.length && k < 0; j++) {
      const len = (j === c.length ? b : c[j].x[0]) - (j === 0 ? a : c[j - 1].x[1]);
      // A piece of 0.02 s or less isn't kept at all (subtract), so it shows nothing.
      if (len > 0.02 && len < min - 1e-6) k = j;
    }
    if (k < 0) break;
    if (k > 0 && k < c.length) {
      const [s, e] = [c[k - 1].x[1], c[k].x[0]];
      if (!words.some((w, i) => w.t < e && wordEnd(words, i) > s)) {
        const t = c[k - 1].t;
        c[k - 1] = { x: [c[k - 1].x[0], e], t: { ...t, dur: round3(e - t.src_at) } };
        continue;
      }
    }
    const size = (i: number) => c[i].x[1] - c[i].x[0];
    const left = k - 1;
    const right = k < c.length ? k : -1;
    c.splice(left < 0 ? right : right < 0 ? left : size(left) <= size(right) ? left : right, 1);
  }
  return { cuts: c.map((z) => z.x), trims: c.map((z) => z.t) };
}

/**
 * Builds the whole cut. Beats play end to end. Within a beat the planned shots
 * share the trimmed audio's length in proportion to their planned lengths.
 */
export function buildCut(beats: PlanBeat[], analyses: Map<string, SourceAnalysis>, sources: Map<string, SourceInfo>, pace: Pace = paceOf()): Cut {
  const out: Cut = { beats: [], audio: [], video: [], duration: 0 };
  let reel = 0;
  const fps = sequenceRate([...sources.values()]).fps;
  // The shortest any picture may be on screen: MIN_SCENE_FRAMES at the reel's rate.
  const minPic = minScene(fps);
  // A quick montage is a beat that plans 3 or more shots under the minimum. A reel may have as many as its story needs.
  const montageBeats = new Set(beats.filter((b) => b.video.filter((v) => v.src_out - v.src_in < pace.minShot).length >= 3).map((b) => b.n));
  void MONTAGE_MIN;
  for (const beat of beats) {
    const an = analyses.get(beat.audio.source);
    const [a, b] = snapLine(beat, an);
    // Pauses and ums come out only under voice-over, where the picture is b-roll and the trim
    // doesn't show. Over a speaker on camera every trim is a visible jump, so the answer plays
    // as spoken; the reel is tightened by choosing lines, not by cutting inside them.
    // A cut that leaves a sliver of the line would flicker wherever the line's own picture shows
    // (keepWholePieces). A voice-over file with no picture can't show one, so it's cut freely.
    const found = beat.keep_pauses || beat.audio.kind !== "VO" ? null : findTrims(a, b, an);
    const pictured = sources.get(beat.audio.source)?.hasVideo ?? false;
    const trimmed = !found ? { cuts: [], trims: [] } : pictured ? keepWholePieces(a, b, found.cuts, found.trims, minPic, an?.words) : found;
    const layout = (cuts: [number, number][]) => {
      const segs = subtract(a, b, cuts);
      const D = segs.reduce((acc, [s, e]) => acc + (e - s), 0);

      const minShot = montageBeats.has(beat.n) ? minPic : pace.minShot;
      const usableOf = (s: PlanShot) => usableShot(s.shot_start!, s.shot_end!, sources.get(s.source)?.duration ?? Infinity, edgesOf(s, analyses));
      const known = (s: PlanShot) => !isSync(s, beat) && s.shot_start != null && s.shot_end != null;
      // B-roll too short to show for the minimum is left out: any use of it would be a flash.
      const planned = beat.video.filter((s) => !known(s) || lengthOf(usableOf(s)) >= minPic - 1e-6);
      const under = (r0: number, r1: number) => {
        const fill = lineShot(beat, an, sources, beatToSrc(segs, r0).t);
        return fill ? [{ shot: fill, r0, r1 }] : [];
      };
      const onward = <T extends { shot: PlanShot; r0: number; r1: number }>(sp: T, first: number): T[] => {
        const all = analyses.get(sp.shot.source)?.shots ?? [];
        const fileEnd = sources.get(sp.shot.source)?.duration ?? Infinity;
        // The shots filmed after it, then (the file ending first) those before it, nearest first.
        const next = [
          ...all.filter((s) => s.start >= sp.shot.shot_end! - 1e-3).sort((x, y) => x.start - y.start),
          ...all.filter((s) => s.end <= sp.shot.shot_start! + 1e-3).sort((x, y) => y.start - x.start),
        ];
        const pieces: { shot: PlanShot; len: number }[] = [];
        let left = sp.r1 - sp.r0;
        const take = (shot: PlanShot, room: number) => {
          if (room <= 1e-6) return;
          let len = Math.min(room, left);
          if (left - len > 1e-6 && left - len < minPic) {
            // Never leave a sliver for the last piece: this one stops short to give it the minimum. Under two
            // minimums left, that can't be done: wait for a shot that takes all of it.
            if (left < 2 * minPic) return;
            len = left - minPic;
          }
          pieces.push({ shot, len });
          left -= len;
        };
        take(sp.shot, first);
        for (const s of next) {
          if (left <= 1e-6) break;
          const room = lengthOf(usableShot(s.start, s.end, fileEnd, s.exact));
          if (room < minPic - 1e-6) continue; // a sliver: never on screen
          take({ ...sp.shot, shot: s.id, src_in: s.start, src_out: s.end, shot_start: s.start, shot_end: s.end, label: `${sp.shot.label} (continued)`, cue: "" }, room);
        }
        if (left > 1e-6) return [sp]; // not enough whole shots in the whole file: the b-roll runs long (rare)
        let r = sp.r0;
        return pieces.map((p) => ({ ...sp, shot: p.shot, r0: r, r1: (r += p.len) }));
      };
      const capped = planned.length ? capSpans(shotSpans(planned, segs, D, an?.words ?? [], pace.cueLead, minShot), beat, usableOf) : under(0, D);
      // Where the b-roll ran out (no shot had room), the picture under the line takes the rest, rather than the
      // b-roll running on into whatever was shot next. The b-roll keeps its own whole length, and the picture
      // under the line at least the minimum, unless that leaves the b-roll under it too.
      const spans = (capped.length ? capped : shotSpans(beat.video, segs, D, an?.words ?? [], pace.cueLead, minShot)).flatMap((sp) => {
        if (!known(sp.shot)) return [sp];
        const len = sp.r1 - sp.r0;
        // A sliver (only here when every planned shot was one) has nothing it may show.
        const room = lengthOf(usableOf(sp.shot));
        const own = room >= minPic - 1e-6 ? room : 0;
        const over = len - own;
        if (over <= 1e-3) return [sp];
        let keep = len - Math.max(over, minPic);
        if (keep < minPic) keep = 0;
        const fill = under(sp.r0 + keep, sp.r1);
        if (fill.length) return keep > 0 ? [{ ...sp, r1: sp.r0 + keep }, ...fill] : fill;
        // No picture under the line (a voiceover recorded on its own): the b-roll carries on into the shots
        // filmed after it (or before, at the end of the file), each whole and clean, rather than running into
        // whatever comes next for a few frames.
        return onward(sp, own);
      });
      return { segs, D, spans };
    };
    // A voice-over from a package often plays over the package's own aired picture. That picture is tied
    // to the line, so a pause cut from the line would jump the picture forward with it: then the line
    // plays as spoken, like a speaker on camera. Trims stay only where every shot under the line is
    // b-roll from elsewhere.
    let trims = trimmed.trims;
    let { segs, D, spans } = layout(trimmed.cuts);
    if (trimmed.cuts.length && spans.some((sp) => isSync(sp.shot, beat))) {
      ({ segs, D, spans } = layout([]));
      trims = [];
    }
    const label = `${beat.n} ${beat.audio.speaker}`;
    let pos = reel;
    for (const [s, e] of segs) {
      out.audio.push({ beat: beat.n, label, source: beat.audio.source, src_in: round3(s), reel_in: round3(pos), reel_out: round3(pos + (e - s)) });
      pos += e - s;
    }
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
      const push = (srcIn: number, x: number, y: number, zoom: number, cover?: VideoClip["cover"]) => {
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
          ...(cover ? { cover } : {}),
          ...(isSync(shot, beat) ? { sync: true } : {}),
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
        // A soundbite opens at its planned zoom, even right after another from the same take: the
        // planner is told to cover that join with b-roll. A punch-in there was tried and dropped
        // (20261214): it also caught b-roll from the same package before a soundbite, which isn't a jump.
        let x = r0;
        while (x < r1 - 1e-6) {
          const { seg } = beatToSrc(segs, x);
          let segEndTau = 0;
          for (let k = 0; k <= seg; k++) segEndTau += segs[k][1] - segs[k][0];
          const y = Math.min(r1, segEndTau);
          const at = beatToSrc(segs, x).t;
          // Close to an exact edge the picture slides onto the shot instead of a sliver being covered:
          // a slip that small doesn't show on the lips (SLIP_HEAD_MAX, SLIP_MAX), a few frames' punch-in would.
          const over = lo - at;
          const past = at + (y - x) - hi;
          const slip = exact.start && over > 0 && over <= SLIP_HEAD_MAX ? over : exact.end && past > 0 && past < SLIP_MAX ? -past : 0;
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
          if (head > 0) push(Math.min(hi - head, Math.max(lo, b + 0.04)), x, x + head, other(zoom), "head");
          push(a + head, x + head, y - tail, zoom);
          if (tail > 0) push(Math.max(lo, Math.min(hi - tail, a - tail - 0.04)), y - tail, y, other(zoom), "tail");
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
  out.video = holdShots(bridgeGaps(splitEdits(out.video, analyses, sources), analyses, sources, pace.bridgeGap), analyses, sources, fps);
  out.duration = round3(reel);
  return out;
}

/** Shots inside a quick montage may run this short: no shorter than anything else may (the minimum, at 29.97 fps). */
export const MONTAGE_MIN = MIN_PICTURE;

/**
 * The cut's pictures as the shot list sees them: each clip split where it
 * crosses a shot change (only the line's own picture does), each piece's room
 * the usable part of its shot, as usableShot gives it. Unknown where the
 * file has no shot list.
 */
export function shotPieces(video: VideoClip[], analyses: Map<string, SourceAnalysis>, sources: Map<string, SourceInfo>): Piece[] {
  return video.flatMap((c, i): Piece[] => {
    const shots = analyses.get(c.source)?.shots ?? [];
    const fileEnd = sources.get(c.source)?.duration ?? Infinity;
    const end = c.src_in + (c.reel_out - c.reel_in);
    const lip = c.face && !c.cover;
    const under = shots.filter((s) => s.end > c.src_in + 1e-3 && s.start < end - 1e-3);
    if (!under.length) return [{ clip: c, from: i, key: null, lo: c.src_in, hi: end, lip }];
    return splitClip(
      c,
      under.slice(1).map((s) => s.start),
    ).map((clip) => {
      const s = under.find((x) => x.end > clip.src_in + 1e-3) ?? under[under.length - 1];
      const [lo, hi] = usableShot(s.start, s.end, fileEnd, s.exact);
      return { clip, from: i, key: `${c.source}/${s.id}`, lo, hi, lip };
    });
  });
}

/** Every shot the cut shows stays up for the minimum (holdScenes), as far as the shot list can tell. */
function holdShots(video: VideoClip[], analyses: Map<string, SourceAnalysis>, sources: Map<string, SourceInfo>, fps: number): VideoClip[] {
  return joinPieces(holdScenes(shotPieces(video, analyses, sources), fps).pieces);
}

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

/** The part of the shot a clip's first frame is in that a clip may use, or null if the shot list doesn't cover it. */
function usableAt(c: VideoClip, analyses: Map<string, SourceAnalysis>, sources: Map<string, SourceInfo>): [number, number] | null {
  const shot = analyses.get(c.source)?.shots.find((s) => s.start <= c.src_in + 1e-3 && s.end > c.src_in);
  return shot ? usableShot(shot.start, shot.end, sources.get(c.source)?.duration ?? Infinity, shot.exact) : null;
}

/**
 * Where a speaker's line starts before their shot does (a package often cuts
 * to the speaker a few frames after they start talking), buildCut covers the
 * gap with other frames of their shot, punched in: on screen, a short zoom in
 * and back out. An editor would let the cutaway before run on under the first
 * words instead (a split edit, or J-cut), and so does this, when the cutaway
 * right before is b-roll with that much of its shot left. Likewise at the end:
 * a line that runs past the speaker's shot lets the next beat's b-roll come in
 * early (an L-cut), when it has the frames before it. Only into the next beat,
 * whose first shot has no cue word to keep after. Where neither is possible
 * the cover stays.
 */
export function splitEdits(video: VideoClip[], analyses: Map<string, SourceAnalysis>, sources: Map<string, SourceInfo>): VideoClip[] {
  const out = [...video];
  for (let i = 0; i < out.length; i++) {
    const c = out[i];
    const len = c.reel_out - c.reel_in;
    if (c.cover === "head" && i > 0) {
      const p = out[i - 1];
      const u = usableAt(p, analyses, sources);
      if (p.face || p.cover || Math.abs(p.reel_out - c.reel_in) > 1e-3 || !u) continue;
      if (p.src_in + (p.reel_out - p.reel_in) + len > u[1] + 1e-6) continue;
      out[i - 1] = { ...p, reel_out: c.reel_out };
      if (c.opens && out[i + 1]) out[i + 1] = { ...out[i + 1], opens: true };
      out.splice(i--, 1);
    } else if (c.cover === "tail" && i + 1 < out.length) {
      const n = out[i + 1];
      const u = usableAt(n, analyses, sources);
      if (n.face || n.cover || n.beat === c.beat || Math.abs(n.reel_in - c.reel_out) > 1e-3 || !u) continue;
      if (n.src_in - len < u[0] - 1e-6) continue;
      out[i + 1] = { ...n, src_in: round3(n.src_in - len), reel_in: c.reel_in };
      out.splice(i--, 1);
    }
  }
  return out;
}
