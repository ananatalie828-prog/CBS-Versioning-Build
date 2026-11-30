import { Envelope } from "./envelope";
import { FILLER, locate, norm, wordEnd } from "./text";
import type { PlanBeat, PlanShot, ShotFit, SourceAnalysis, SourceInfo, Trim } from "./types";

/**
 * Turns a plan into exact cuts. The model picks lines and shots; this code
 * decides the frames: it snaps each line to the pauses around it, takes out
 * long pauses and ums, and lays the pictures over the trimmed audio. A cut
 * inside a shot of someone talking gets a punch-in so it doesn't jump.
 */

export const PAUSE_MAX = 0.5; // pauses longer than this are shortened...
export const PAUSE_KEEP = 0.25; // ...to this
export const PUNCH_IN = 1.12;
/** A soundbite running past its shot by less than this (seconds) is covered; longer, it follows the package. */
export const SPILL_COVER_MAX = 0.6;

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
 * How long each shot runs in a beat that lasts D seconds after trimming. Shots
 * share D in proportion to their planned lengths, but B-roll is capped at the
 * length of its shot (so it never runs into the next shot) and the spare time
 * goes to shots that have room. A shot of the speaker follows the audio, so it
 * has no cap.
 */
export function shotWindows(shots: PlanShot[], beat: PlanBeat, D: number): number[] {
  if (!shots.length) return [];
  const planned = shots.map((s) => Math.max(0.2, s.src_out - s.src_in));
  const P = planned.reduce((x, y) => x + y, 0);
  const cap = shots.map((s) => (isSync(s, beat) || s.shot_end == null || s.shot_start == null ? Infinity : Math.max(0.2, s.shot_end - s.shot_start)));
  const w = planned.map((p) => (p / P) * D);
  for (let pass = 0; pass < shots.length + 1; pass++) {
    let excess = 0;
    w.forEach((x, j) => {
      if (x > cap[j]) {
        excess += x - cap[j];
        w[j] = cap[j];
      }
    });
    if (excess < 1e-6) break;
    const room = w.map((x, j) => Math.max(0, cap[j] - x));
    const total = room.reduce((a, b) => a + b, 0);
    if (total < 1e-6) {
      w[w.length - 1] += excess; // every shot is used up: the last one runs long (rare)
      break;
    }
    w.forEach((_, j) => (w[j] += (excess * room[j]) / total));
  }
  return w;
}

/**
 * Builds the whole cut. Beats play end to end. Within a beat the planned shots
 * share the trimmed audio's length in proportion to their planned lengths.
 */
export function buildCut(beats: PlanBeat[], analyses: Map<string, SourceAnalysis>, sources: Map<string, SourceInfo>): Cut {
  const out: Cut = { beats: [], audio: [], video: [], duration: 0 };
  let reel = 0;
  for (const beat of beats) {
    const an = analyses.get(beat.audio.source);
    const [a, b] = snapLine(beat, an);
    const { cuts, trims } = beat.keep_pauses ? { cuts: [], trims: [] } : findTrims(a, b, an);
    const segs = subtract(a, b, cuts);
    const D = segs.reduce((acc, [s, e]) => acc + (e - s), 0);
    const label = `${beat.n} ${beat.audio.speaker}`;
    let pos = reel;
    for (const [s, e] of segs) {
      out.audio.push({ beat: beat.n, label, source: beat.audio.source, src_in: round3(s), reel_in: round3(pos), reel_out: round3(pos + (e - s)) });
      pos += e - s;
    }

    const shots = beat.video.length ? beat.video : [];
    const windows = shotWindows(shots, beat, D);
    let tau = 0;
    shots.forEach((shot, j) => {
      const w = windows[j];
      const r0 = tau;
      const r1 = tau + w;
      tau = r1;
      const srcDur = sources.get(shot.source)?.duration ?? Infinity;
      const shotStart = shot.shot_start ?? 0;
      const shotEnd = Math.min(shot.shot_end ?? srcDur, srcDur);
      const panAt = (f: number) => (shot.cx_end == null ? shot.cx : lerp(shot.cx, shot.cx_end, f));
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
          fit: shot.fit ?? "fill",
        });
      };
      if (isSync(shot, beat)) {
        // Follow the audio, and punch in or out at every cut so the face doesn't jump.
        const other = (z: number) => (z > shot.zoom ? shot.zoom : round3(shot.zoom * PUNCH_IN));
        let zoom = shot.zoom;
        let x = r0;
        while (x < r1 - 1e-6) {
          const { seg } = beatToSrc(segs, x);
          let segEndTau = 0;
          for (let k = 0; k <= seg; k++) segEndTau += segs[k][1] - segs[k][0];
          const y = Math.min(r1, segEndTau);
          const a = beatToSrc(segs, x).t;
          const b = a + (y - x);
          // If the line runs a moment past the speaker's shot, cover that moment with other
          // frames of the same shot, punched in, so the package's next shot doesn't flash up.
          // A longer run stays on the package's own picture: it aired with these words, so
          // the lips match, and a detected "cut" inside a close-up is often just a name super
          // going off.
          const spill = (s: number) => (s > 0 && s < SPILL_COVER_MAX ? s : 0);
          const head = spill(Math.min(y - x, shotStart - a));
          const tail = spill(Math.min(y - x - head, b - shotEnd));
          if (head > 0) push(Math.min(shotEnd - head, Math.max(shotStart, b + 0.04)), x, x + head, other(zoom));
          push(a + head, x + head, y - tail, zoom);
          if (tail > 0) push(Math.max(shotStart, Math.min(shotEnd - tail, a - tail - 0.04)), y - tail, y, other(zoom));
          if (y < r1 - 1e-6) zoom = other(zoom);
          x = y;
        }
      } else {
        // B-roll stays inside its own shot.
        const room = shotEnd - shotStart;
        const srcIn = w <= room ? Math.min(Math.max(shot.src_in, shotStart), shotEnd - w) : shotStart;
        push(srcIn, r0, r1, shot.zoom);
      }
    });
    out.beats.push({ n: beat.n, reel_in: round3(reel), reel_out: round3(reel + D), segs, trims });
    reel += D;
  }
  out.duration = round3(reel);
  return out;
}
