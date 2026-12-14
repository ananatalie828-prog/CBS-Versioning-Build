/**
 * Scenes on screen. A scene is what the viewer takes for one picture: the
 * footage between two of its cuts or dissolves. Every scene stays up for at
 * least MIN_SCENE_FRAMES at the reel's rate, and no clip shows a few frames of
 * a scene it wasn't cut for (Sean Barnacoat, WBZ: flash frames in two reels,
 * Dec 2026). The same shot punched in or out is the same scene; a new angle of
 * the same person is a new one.
 *
 * Two passes use this. The cutter (buildCut) knows the footage only from the
 * shot list, which samples four frames a second: it holds each shot it knows
 * of for the minimum (holdScenes over shotPieces). "Build the files" then reads
 * every frame around every clip (lib/edit/browser/frames.ts), labels the scenes
 * it sees (sceneLabels) and runs the same pass again with them (cleanCut),
 * which also catches what the shot list missed: a dissolve, a cut no sample
 * landed near, an edge that was only an estimate.
 */
import type { Cut, VideoClip } from "./cut";
import type { SourceInfo } from "./types";

export const MIN_SCENE_FRAMES = 15;

/** The shortest a scene may be on screen, seconds, at the reel's rate. */
export const minScene = (fps: number) => MIN_SCENE_FRAMES / fps;

/**
 * How far a speaker's picture may run ahead of their words, seconds: 3 frames
 * at 30 fps. Lips a little ahead of the sound pass unnoticed; behind, they show.
 */
export const LIP_LEAD = 0.1;

/* ---------- Labelling frames ---------- */

/** A frame of a dissolve or a dip to white: a mix of two scenes, not a scene of its own. */
export const TRANSITION = -1;

const N_MIN = 1;
const diff = (a: Uint8Array, b: Uint8Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / Math.max(N_MIN, a.length);
};
const mean = (a: Uint8Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s / Math.max(N_MIN, a.length);
};
/** The difference left once each frame's overall brightness is taken out: small for a camera flash on the same picture. */
const shapeDiff = (a: Uint8Array, b: Uint8Array) => {
  const ma = mean(a);
  const mb = mean(b);
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - ma - (b[i] - mb));
  return s / Math.max(N_MIN, a.length);
};
const medianOf = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((x, y) => x - y);
  return s[s.length >> 1];
};

/**
 * Thresholds, in the shot finder's measure (mean absolute difference of 48x27
 * grayscale frames, 0-255). Tuned on Sean's five clean packages (20261214)
 * against their frames read by eye: a straight cut, a dip to white between two
 * shots, dissolves of 10 to 20 frames, a handheld interview, a camera zooming
 * after a football play, a car passing close.
 */
const CUT_FLOOR = 14;
const DIP_APART = 25;
const DIP_LONGEST = 12;
const MIX_APART = 25;

/**
 * Each frame's scene, from every frame of a stretch of footage, in order: an
 * id that goes up at each change, or TRANSITION for a dissolve's frames.
 *
 * A straight cut is a frame-to-frame change that stands out from the movement
 * around it. Two in a row are a one-frame shot, unless the frame either side is
 * the same picture and the odd one is only brighter: a camera flash. Three to
 * a dozen in a row between two different pictures are a dip to white or black;
 * more, or back to the same picture, are movement (a whip pan, a car passing).
 * A dissolve changes the picture a lot over a few frames with no one frame
 * standing out, its middle frame is a blend of its two ends, and the change
 * comes in a burst: a zoom, a pan or a handheld camera changes as much, but
 * steadily. Frames within about 8 of either end of the stretch can't be told
 * as surely, so callers read a little either side of what they need.
 */
export function sceneLabels(frames: Uint8Array[]): Int32Array {
  const T = frames.length;
  const out = new Int32Array(T);
  if (T < 2) return out;
  const d1 = frames.map((g, k) => (k ? diff(g, frames[k - 1]) : 0));
  const around = (k: number) => {
    const xs: number[] = [];
    for (let j = Math.max(1, k - 12); j <= Math.min(T - 1, k + 12); j++) if (Math.abs(j - k) > 1) xs.push(d1[j]);
    return Math.max(3, medianOf(xs));
  };
  const big = d1.map((x, k) => {
    if (k === 0) return false;
    const m = around(k);
    return x >= Math.max(CUT_FLOOR, 2.5 * m, m + 15);
  });
  const cut = new Uint8Array(T);
  const mix = new Uint8Array(T);
  for (let k = 1; k < T; k++) {
    if (!big[k] || big[k - 1]) continue;
    let b = k;
    while (b + 1 < T && big[b + 1]) b++;
    const run = b - k + 1;
    if (run === 1) {
      if (d1[k] >= 1.5 * Math.max(d1[k - 1], d1[k + 1] ?? 0)) cut[k] = 1;
    } else if (run === 2) {
      const flash = diff(frames[k - 1], frames[k + 1]) < 0.35 * Math.min(d1[k], d1[k + 1]) && shapeDiff(frames[k], frames[k - 1]) < 0.5 * d1[k];
      if (!flash) cut[k] = cut[k + 1] = 1;
    } else if (run <= DIP_LONGEST && b + 1 < T && diff(frames[k - 1], frames[b + 1]) >= DIP_APART) {
      for (let j = k; j <= b; j++) mix[j] = 1;
    }
  }
  for (const w of [5, 8]) {
    for (let k = w; k + w < T; k++) {
      let cutNear = false;
      for (let j = k - w + 1; j <= k + w && !cutNear; j++) cutNear = cut[j] === 1;
      if (cutNear) continue;
      const D = diff(frames[k - w], frames[k + w]);
      if (D < MIX_APART) continue;
      let inside = 0;
      for (let j = k - w + 1; j <= k + w; j++) inside += d1[j];
      inside /= 2 * w;
      const calm = medianOf([...d1.slice(Math.max(1, k - w - 30), k - w), ...d1.slice(k + w + 1, k + w + 31)]);
      if (inside < 1.8 * calm) continue;
      let r = 0;
      const [a, m, z] = [frames[k - w], frames[k], frames[k + w]];
      for (let i = 0; i < m.length; i++) r += Math.abs(m[i] - (a[i] + z[i]) / 2);
      r /= Math.max(N_MIN, m.length);
      if (r > 0.3 * D && !(D >= 35 && r <= 0.45 * D)) continue;
      // The window reaches into the shots either side: only the frames changing in the burst are the dissolve's.
      const burst = calm + 0.4 * (inside - calm);
      const moving = (j: number) => Math.min(d1[j], d1[j + 1] ?? 0) >= burst;
      let from = k - w + 1;
      let to = k + w - 1;
      while (from <= to && !moving(from)) from++;
      while (to >= from && !moving(to)) to--;
      for (let j = from; j <= to; j++) mix[j] = 1;
    }
  }
  let id = 0;
  for (let k = 0; k < T; k++) {
    if (mix[k]) {
      out[k] = TRANSITION;
      continue;
    }
    if (k > 0 && (cut[k] || mix[k - 1])) id++;
    out[k] = id;
  }
  return out;
}

/* ---------- Holding each scene ---------- */

/** The key of a transition's frames: a piece showing part of a dissolve or a dip. */
export const MIXED = "~";

/** A stretch of a clip that shows one scene. */
export interface Piece {
  /** The clip's settings, with this piece's times. */
  clip: VideoClip;
  /** The clip it came from, by index. Pieces of one clip side by side are as the footage has them. */
  from: number;
  /** The scene it shows: MIXED for part of a dissolve, null where the picture isn't known (never moved). */
  key: string | null;
  /** Source seconds between which the scene's frames may be shown. */
  lo: number;
  hi: number;
  /** A speaker in step with their words: may run on or start early only with frames of their own, or lead by LIP_LEAD. */
  lip: boolean;
  /** A scene b-roll shows that isn't the one it was cut for: taken out however long it is. */
  stray?: boolean;
}

/** Something on screen the viewer may see as a flash, for "Check by eye". */
export interface SceneNote {
  /** Reel seconds it starts at. */
  at: number;
  frames: number;
  beat: number;
  /** "short": a scene up for under MIN_SCENE_FRAMES. "mix": part of a dissolve or dip at a cut. "stray": b-roll showing a scene it wasn't cut for. */
  kind: "short" | "mix" | "stray";
  /** Inside one clip of a line's own picture, as the package aired it, so left alone. */
  aired: boolean;
}

const EPS = 1e-4;
const round3 = (x: number) => Math.round(x * 1000) / 1000;
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

/**
 * Gives every scene at least MIN_SCENE_FRAMES on screen, in reel frames at
 * `fps`, and takes out any part of a dissolve at a cut. A scene that is too
 * short is folded: the scene before runs on over it, or (its frames running
 * out) the scene after comes in early, or the two share it. A soundbite's
 * opening picture of the speaker is kept and lengthened instead, so the viewer
 * still sees who is talking. A speaker's picture stays in step with the words
 * (or leads them by at most LIP_LEAD); other pictures may slide within their
 * scene. A short scene inside one clip of a line's own picture is left as the
 * package aired it. What can't be fixed is left as it is and reported.
 */
export function holdScenes(input: Piece[], fps: number): { pieces: Piece[]; left: SceneNote[] } {
  const ps = input.map((p) => ({ ...p, clip: { ...p.clip } }));
  const F = (t: number) => Math.round(t * fps);
  const len = (p: Piece) => p.clip.reel_out - p.clip.reel_in;
  const srcEnd = (p: Piece) => p.clip.src_in + len(p);
  const movable = (p: Piece | undefined): p is Piece => !!p && p.key !== null && p.key !== MIXED;
  // Pieces of one clip side by side: what's between them is the footage as it runs.
  const joined = (a: Piece | undefined, b: Piece | undefined) => !!a && !!b && a.from === b.from;

  /** p's new src_in if its end runs `d` later, or null. */
  const runOn = (p: Piece | undefined, d: number): number | null => {
    if (!movable(p)) return null;
    if (srcEnd(p) + d <= p.hi + EPS) return p.clip.src_in;
    if (!p.lip && len(p) + d <= p.hi - p.lo + EPS) return Math.max(p.lo, p.hi - (len(p) + d));
    return null;
  };
  /** p's new src_in if it starts `d` earlier, or null. */
  const startEarly = (p: Piece | undefined, d: number): number | null => {
    if (!movable(p)) return null;
    if (p.clip.src_in - d >= p.lo - EPS) return p.clip.src_in - d;
    if (!p.lip) return len(p) + d <= p.hi - p.lo + EPS ? p.lo : null;
    // A speaker without the frames: their picture leads the words by what's missing, if that's little enough.
    const lead = p.lo - (p.clip.src_in - d);
    return lead <= LIP_LEAD + EPS && p.lo + len(p) + d <= p.hi + EPS ? p.lo : null;
  };
  /** How far p can run on, seconds, whole reel frames. */
  const roomAfter = (p: Piece | undefined): number => {
    if (!movable(p)) return 0;
    const r = p.lip ? p.hi - srcEnd(p) : Math.max(p.hi - srcEnd(p), p.hi - p.lo - len(p));
    return Math.max(0, Math.floor(r * fps + EPS) / fps);
  };

  type Run = { i: number; j: number; kind: SceneNote["kind"]; aired: boolean };
  /** The scenes in reel order: pieces side by side with the same key. A stray piece is one on its own. */
  const runs = (): Run[] => {
    const out: Run[] = [];
    for (let i = 0; i < ps.length; ) {
      let j = i;
      if (ps[i].key !== null && !ps[i].stray) while (j + 1 < ps.length && !ps[j + 1].stray && ps[j + 1].key === ps[i].key) j++;
      const p = ps[i];
      const frames = F(ps[j].clip.reel_out) - F(p.clip.reel_in);
      // Inside one clip of a line's own picture: the package's own cut or dissolve, as it aired. A run that
      // crosses an edit isn't, even when both its ends run on in their own clips.
      const aired = Boolean(p.clip.sync) && joined(ps[i - 1], p) && joined(ps[j], ps[j + 1]) && ps.slice(i, j + 1).every((x) => x.from === p.from);
      if (p.stray) out.push({ i, j, kind: "stray", aired: false });
      else if (p.key === MIXED) out.push({ i, j, kind: "mix", aired });
      else if (p.key !== null && frames < MIN_SCENE_FRAMES) out.push({ i, j, kind: "short", aired });
      i = j + 1;
    }
    return out;
  };

  const remove = (r: Run): boolean => {
    const P = ps[r.i - 1];
    const N = ps[r.j + 1];
    const start = ps[r.i].clip.reel_in;
    const end = ps[r.j].clip.reel_out;
    const d = end - start;
    const cut = () => ps.splice(r.i, r.j - r.i + 1);
    const fromBefore = () => {
      const s = runOn(P, d);
      if (!P || s == null) return false;
      P.clip.src_in = s;
      P.clip.reel_out = end;
      cut();
      return true;
    };
    const fromAfter = () => {
      const s = startEarly(N, d);
      if (!N || s == null) return false;
      N.clip.src_in = s;
      N.clip.reel_in = start;
      cut();
      return true;
    };
    // A few frames before a speaker's own picture: their picture slides up to them, leading the words slightly.
    if (N?.lip && joined(ps[r.j], N) && d <= LIP_LEAD + EPS && fromAfter()) return true;
    // A clip that runs into another scene (or a dissolve) takes the time back itself, sliding within its own
    // scene, so the cut stays where it was planned. A scene that is only short gives way to the one before.
    if (r.kind !== "short") {
      if (joined(ps[r.j], N) && !N?.lip && fromAfter()) return true;
      if (joined(P, ps[r.i]) && !P?.lip && fromBefore()) return true;
    }
    if (fromBefore() || fromAfter()) return true;
    // Shared: the scene before runs on as far as it can, the one after comes in early for the rest.
    const dP = Math.min(d, roomAfter(P));
    if (P && N && dP > 0) {
      const s = runOn(P, dP);
      const n = startEarly(N, d - dP);
      if (s != null && n != null) {
        P.clip.src_in = s;
        P.clip.reel_out = start + dP;
        N.clip.src_in = n;
        N.clip.reel_in = start + dP;
        cut();
        return true;
      }
    }
    return r.kind !== "short" && push(r, d);
  };

  /**
   * The rest of a clip that runs into another scene keeps its frames and moves
   * over the stray's time, when it has none to spare: the picture on its far
   * side runs on, or comes in early, into the gap. Not a speaker's picture,
   * which stays with the words.
   */
  const push = (r: Run, d: number): boolean => {
    const from = ps[r.i].from;
    if (r.i > 0 && ps[r.i - 1].from === from) {
      let s = r.i - 1;
      while (s > 0 && ps[s - 1].from === from) s--;
      const Q = ps[s - 1];
      const q = runOn(Q, d);
      if (!Q || q == null || ps.slice(s, r.i).some((p) => p.lip)) return false;
      Q.clip.src_in = q;
      Q.clip.reel_out += d;
      for (const p of ps.slice(s, r.i)) {
        p.clip.reel_in += d;
        p.clip.reel_out += d;
      }
      ps.splice(r.i, r.j - r.i + 1);
      return true;
    }
    if (r.j + 1 < ps.length && ps[r.j + 1].from === from) {
      let e = r.j + 1;
      while (e + 1 < ps.length && ps[e + 1].from === from) e++;
      const R = ps[e + 1];
      const n = startEarly(R, d);
      if (!R || n == null || ps.slice(r.j + 1, e + 1).some((p) => p.lip)) return false;
      R.clip.src_in = n;
      R.clip.reel_in -= d;
      for (const p of ps.slice(r.j + 1, e + 1)) {
        p.clip.reel_in -= d;
        p.clip.reel_out -= d;
      }
      ps.splice(r.i, r.j - r.i + 1);
      return true;
    }
    return false;
  };

  /** Lengthens a short scene to the minimum, taking the time from the scene after it, or else before. */
  const grow = (r: Run): boolean => {
    const first = ps[r.i];
    const last = ps[r.j];
    const P = ps[r.i - 1];
    const N = ps[r.j + 1];
    const need = (MIN_SCENE_FRAMES - (F(last.clip.reel_out) - F(first.clip.reel_in)) + 0.5) / fps;
    if (N && movable(N) && F(N.clip.reel_out) - F(N.clip.reel_in + need) >= MIN_SCENE_FRAMES) {
      const s = runOn(last, need);
      if (s != null) {
        last.clip.src_in = s;
        last.clip.reel_out += need;
        N.clip.reel_in += need;
        N.clip.src_in += need;
        return true;
      }
    }
    if (P && movable(P) && F(P.clip.reel_out - need) - F(P.clip.reel_in) >= MIN_SCENE_FRAMES) {
      const s = startEarly(first, need);
      if (s != null) {
        first.clip.src_in = s;
        first.clip.reel_in -= need;
        P.clip.reel_out -= need;
        return true;
      }
    }
    return false;
  };

  const given = new Set<Piece>();
  for (let guard = 0; guard < 4 * input.length + 10; guard++) {
    const r = runs().find((x) => !x.aired && !given.has(ps[x.i]));
    if (!r) break;
    const opens = ps.slice(r.i, r.j + 1).some((p) => p.clip.opens);
    const done = r.kind !== "short" ? remove(r) : opens ? grow(r) || remove(r) : remove(r) || grow(r);
    if (!done) given.add(ps[r.i]);
  }
  const left: SceneNote[] = runs()
    .filter((r) => !(r.kind === "mix" && r.aired))
    .map((r) => ({ at: round3(ps[r.i].clip.reel_in), frames: F(ps[r.j].clip.reel_out) - F(ps[r.i].clip.reel_in), beat: ps[r.i].clip.beat, kind: r.kind, aired: r.aired }));
  return { pieces: ps, left };
}

/** Splits a clip at source times inside it, the pan shared out over the pieces. */
export function splitClip(c: VideoClip, at: number[]): VideoClip[] {
  const end = c.src_in + (c.reel_out - c.reel_in);
  const cuts = [c.src_in, ...at.filter((t) => t > c.src_in + EPS && t < end - EPS).sort((a, b) => a - b), end];
  const w = c.reel_out - c.reel_in || 1;
  const panAt = (t: number) => (c.cx_end == null ? c.cx : lerp(c.cx, c.cx_end, (t - c.src_in) / w));
  return cuts.slice(0, -1).map((a, k) => {
    const b = cuts[k + 1];
    return { ...c, src_in: a, reel_in: c.reel_in + (a - c.src_in), reel_out: c.reel_in + (b - c.src_in), cx: panAt(a), cx_end: c.cx_end == null ? null : panAt(b), opens: c.opens && k === 0 };
  });
}

/** Puts pieces of one clip that still run on from each other back together. */
export function joinPieces(ps: Piece[]): VideoClip[] {
  const out: { from: number; clip: VideoClip }[] = [];
  for (const p of ps) {
    const prev = out[out.length - 1];
    const c = p.clip;
    if (prev && prev.from === p.from && Math.abs(prev.clip.reel_out - c.reel_in) < EPS && Math.abs(prev.clip.src_in + (prev.clip.reel_out - prev.clip.reel_in) - c.src_in) < EPS) {
      prev.clip = { ...prev.clip, reel_out: c.reel_out, cx_end: prev.clip.cx_end == null ? null : c.cx_end };
    } else out.push({ from: p.from, clip: { ...c } });
  }
  return out.map((x) => ({ ...x.clip, src_in: round3(x.clip.src_in), reel_in: round3(x.clip.reel_in), reel_out: round3(x.clip.reel_out) }));
}

/* ---------- Checking the cut against the frames ---------- */

/** Every frame read of a stretch of one file, labelled by sceneLabels: frames first .. first + labels.length - 1, at the file's own rate. */
export interface ReadStretch {
  first: number;
  labels: Int32Array;
}

/** Reads a scene off the stretches: its key at a frame, and the frames it runs between. */
export function sceneReader(read: Map<string, ReadStretch[]>) {
  const find = (source: string, f: number) => {
    const list = read.get(source) ?? [];
    for (let s = 0; s < list.length; s++) if (f >= list[s].first && f < list[s].first + list[s].labels.length) return { s, st: list[s] };
    return null;
  };
  return {
    key(source: string, f: number): string | null {
      const hit = find(source, f);
      if (!hit) return null;
      const l = hit.st.labels[f - hit.st.first];
      return l === TRANSITION ? MIXED : `${source}#${hit.s}:${l}`;
    },
    /** The first and last frame of the scene frame f is in, within what was read. */
    span(source: string, f: number): [number, number] | null {
      const hit = find(source, f);
      if (!hit) return null;
      const { first, labels } = hit.st;
      const l = labels[f - first];
      if (l === TRANSITION) return null;
      let a = f;
      let b = f;
      while (a - 1 >= first && labels[a - 1 - first] === l) a--;
      while (b + 1 < first + labels.length && labels[b + 1 - first] === l) b++;
      return [a, b];
    },
  };
}

/** The file frames a clip shows, as the XML asks Premiere for them (buildXml): its in, for its length at the file's rate. */
export function clipFrames(c: VideoClip, srcFps: number, fps: number): [number, number] {
  const inF = Math.round(c.src_in * srcFps);
  const n = Math.max(1, Math.round(((Math.round(c.reel_out * fps) - Math.round(c.reel_in * fps)) / fps) * srcFps));
  return [inF, inF + n];
}

/**
 * Where a clip starts on a reel frame, its in a third of a frame into its first
 * file frame: Premiere (rounding) and the preview (the frame on screen at a
 * time) then both start on that frame, and the frames checked are the ones shown.
 */
function onFrames(c: VideoClip, srcFps: number, fps: number): VideoClip {
  const reel_in = Math.round(c.reel_in * fps) / fps;
  const reel_out = Math.round(c.reel_out * fps) / fps;
  const src_in = (Math.round((c.src_in + (reel_in - c.reel_in)) * srcFps) + 0.3) / srcFps;
  return { ...c, reel_in, reel_out, src_in };
}

/**
 * The cut checked against every frame read around its clips. Each clip is
 * split where its picture changes scene, its pieces get the scene's own
 * frames as their room, and holdScenes folds what shows for too short a time
 * and takes out any part of a dissolve at a cut. So a clip that opens on a few
 * frames of the shot before slides onto its own (a speaker by up to LIP_LEAD),
 * or the picture before runs on until the clean frames start; one that runs
 * into the next shot or a dissolve stops short and the next picture comes in
 * early. Frames that weren't read are left as they are. `left` is what the
 * viewer will still see, for "Check by eye".
 */
export function cleanCut(cut: Cut, read: Map<string, ReadStretch[]>, sources: Map<string, SourceInfo>, fps: number): { cut: Cut; left: SceneNote[] } {
  const scenes = sceneReader(read);
  const pieces: Piece[] = cut.video.flatMap((c0, i) => {
    const srcFps = sources.get(c0.source)?.fps || fps;
    const c = onFrames(c0, srcFps, fps);
    const [f0, f1] = clipFrames(c, srcFps, fps);
    const lip = c.face && !c.cover;
    // Where the clip's picture changes key, frame by frame.
    const keys: (string | null)[] = [];
    for (let f = f0; f < f1; f++) keys.push(scenes.key(c.source, f));
    const at: number[] = [];
    for (let k = 1; k < keys.length; k++) if (keys[k] !== keys[k - 1]) at.push((f0 + k + 0.3) / srcFps);
    const own: Piece[] = splitClip(c, at).map((clip) => {
      const f = Math.round(clip.src_in * srcFps - 0.3);
      const key = scenes.key(c.source, f);
      const span = key && key !== MIXED ? scenes.span(c.source, f) : null;
      // The scene's frames, a third of a frame inside each end (see onFrames).
      const [lo, hi] = span ? [(span[0] + 0.3) / srcFps, (span[1] + 0.7) / srcFps] : [clip.src_in, clip.src_in + (clip.reel_out - clip.reel_in)];
      return { clip, from: i, key: span || key === MIXED ? key : null, lo, hi, lip };
    });
    // A clip that opens on a few frames of another scene opens on the picture it was cut for: the first that holds.
    const holds = own.find((p) => p.key !== null && p.key !== MIXED && Math.round(p.clip.reel_out * fps) - Math.round(p.clip.reel_in * fps) >= MIN_SCENE_FRAMES);
    if (c.opens && holds && holds !== own[0]) for (const p of own) p.clip.opens = p === holds;
    // B-roll was cut for one scene: the one it shows most of. Any other it runs into is a stray, however long.
    if (!c.sync && own.length > 1) {
      const main = own.filter((p) => p.key !== null && p.key !== MIXED).sort((x, y) => y.clip.reel_out - y.clip.reel_in - (x.clip.reel_out - x.clip.reel_in))[0];
      for (const p of own) if (main && p !== main && p.key !== null && p.key !== main.key) p.stray = true;
    }
    return own;
  });
  const { pieces: held, left } = holdScenes(pieces, fps);
  return { cut: { ...cut, video: joinPieces(held) }, left };
}

/* ---------- Checking what the preview shows ---------- */

/**
 * The scenes the viewer sees, from the footage the preview drew at every reel
 * frame (before framing and captions): each scene up for under
 * MIN_SCENE_FRAMES, and any part of a dissolve at a cut, for "Check by eye".
 * `clipOf` is the clip each frame came from (-1: none). The cut list says
 * where a speaker cuts to their own shot punched in (a cover): the same scene,
 * however much the picture moved between the two moments. A short scene inside
 * one clip is as the footage has it, so it's marked aired.
 */
export function reelNotes(grays: Uint8Array[], clipOf: ArrayLike<number>, video: VideoClip[], fps: number): SceneNote[] {
  const T = grays.length;
  if (!T) return [];
  const labels = sceneLabels(grays);
  const clip = (j: number) => (j >= 0 && j < T ? clipOf[j] : -1);
  const edit = (j: number) => j <= 0 || j >= T || clip(j) !== clip(j - 1);
  const coverJoin = (j: number) => {
    const a = video[clip(j - 1)];
    const b = video[clip(j)];
    return Boolean(a && b && a !== b && a.source === b.source && (a.cover || b.cover));
  };
  const notes: SceneNote[] = [];
  for (let i = 0; i < T; ) {
    let j = i;
    const mixed = labels[i] === TRANSITION;
    while (j + 1 < T && (labels[j + 1] === labels[j] || (!mixed && labels[j + 1] !== TRANSITION && coverJoin(j + 1)))) j++;
    const frames = j - i + 1;
    const atEdit = edit(i) || edit(j + 1);
    const beat = video[clip(i)]?.beat ?? 0;
    if (mixed ? atEdit : frames < MIN_SCENE_FRAMES) notes.push({ at: round3(i / fps), frames, beat, kind: mixed ? "mix" : "short", aired: !atEdit });
    i = j + 1;
  }
  return notes;
}

/** A note as the Files step words it. */
export function noteText(n: SceneNote): string {
  const t = `${Math.floor(n.at / 60)}:${(n.at % 60).toFixed(1).padStart(4, "0")}`;
  const where = `${t}${n.beat ? ` (beat ${n.beat})` : ""}`;
  const f = `${n.frames} frame${n.frames === 1 ? "" : "s"}`;
  if (n.kind === "mix") return `part of a dissolve, ${f}, at ${where}`;
  if (n.kind === "stray") return `a second shot inside b-roll, ${f}, at ${where}`;
  return `a shot up for only ${f} at ${where}${n.aired ? ", as the package aired it" : ""}`;
}
