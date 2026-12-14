import { describe, expect, it } from "vitest";
import { CUT_HARD, findCuts, sampleTimes, sharpChanges, shotsFromCuts, type ShotChange } from "@/lib/edit/browser/media";
import { buildCut, type Cut } from "@/lib/edit/cut";
import { cleanCut, LIP_LEAD, MIN_SCENE_FRAMES, sceneLabels } from "@/lib/edit/scenes";
import type { PlanBeat, PlanShot, Shot, SourceAnalysis, SourceInfo } from "@/lib/edit/types";

/**
 * Flash frames, end to end. A made-up package of three minutes at 29.97 fps
 * where one shot in seven is only 3 to 14 frames long (Sean Barnacoat, WBZ,
 * Dec 7 2026: the edits showed a few frames of a removed shot at the cuts).
 * It goes through the shot finder as the browser runs it (samples four times
 * a second, then each cut frame by frame), then 40 voiceover beats over random
 * b-roll picks go through the cutter. Every cut must be found to the frame, no
 * clip may show a frame of a shot it wasn't cut from, and no shot may be on
 * screen for under MIN_SCENE_FRAMES (clips of one shot side by side counted
 * together).
 *
 * Then a second set, closer to a real package: pictures with texture and
 * movement, one change in five a dissolve, soundbites (the package's own
 * picture under its own words) among the voice-overs, at 29.97 and 23.976 fps,
 * through the cutter and then the check of every frame (cleanCut).
 *
 * One kind of cut can't be found at four samples a second: a shot so short no
 * sample lands on it, between two shots that look alike (a cutaway of a few
 * frames and straight back). The samples either side then show nothing
 * changed. Those are counted apart, as the known limit.
 */

const FPS = 30000 / 1001;
const N = 48 * 27;

function rng(seed: number) {
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

function makeFile(seed: number) {
  const r = rng(seed);
  const cutFrames: number[] = [];
  const base: number[] = [];
  const total = Math.round(180 * FPS);
  let v = 100;
  while (base.length < total) {
    const len = r() < 0.15 ? 3 + Math.floor(r() * 12) : Math.round((1 + r() * 3) * FPS);
    let nv = v;
    while (Math.abs(nv - v) < 60) nv = 20 + Math.floor(r() * 200);
    v = nv;
    if (base.length) cutFrames.push(base.length);
    for (let k = 0; k < len && base.length < total; k++) base.push(v);
  }
  // A little movement inside each shot, so frames differ slightly even without a cut.
  const gray = (k: number) => new Uint8Array(N).fill(base[k] + ((k * 7) % 3));
  return { total, cutFrames, base, gray, duration: total / FPS, fps: FPS };
}

type File = ReturnType<typeof makeFile>;
type Frames = { total: number; duration: number; fps: number; gray: (k: number) => Uint8Array };
const frameAt = (file: Frames, t: number) => Math.min(file.total - 1, Math.floor(t * file.fps + 1e-9));

/** The shot finder as detectShots runs it, with the file's frames in place of the decoder's. */
function detect(file: Frames) {
  const samples: { t: number; g: Uint8Array }[] = [];
  for (const t of sampleTimes(file.duration)) samples.push({ t, g: file.gray(frameAt(file, t)) });
  const out: ShotChange[] = [];
  for (const c of findCuts(samples)) {
    if (!c.hard) {
      out.push(c);
      continue;
    }
    const frames: { t: number; g: Uint8Array }[] = [];
    for (let k = frameAt(file, Math.max(0, c.from - 0.05)); k < file.total && k / file.fps <= c.to + 1e-3; k++) frames.push({ t: k / file.fps, g: file.gray(k) });
    const at = sharpChanges(frames, c);
    if (at) for (const t of at) out.push({ ...c, at: t, exact: true });
    else if (!c.unconfirmed) out.push(c);
  }
  return { samples, shots: shotsFromCuts(out, "s2", file.duration) };
}

/** Cuts no sample can see: a shot no sample lands on, between two shots that look alike. */
function unseeable(file: File, samples: { t: number }[]) {
  const sampled = new Set(samples.map((s) => frameAt(file, s.t)));
  const out = new Set<number>();
  file.cutFrames.forEach((k, i) => {
    const end = file.cutFrames[i + 1] ?? file.total;
    let seen = false;
    for (let f = k; f < end && !seen; f++) seen = sampled.has(f);
    if (!seen && end < file.total && Math.abs(file.base[k - 1] - file.base[end]) <= CUT_HARD) out.add(k).add(end);
  });
  return out;
}

describe("no flash frames in a package full of short shots", () => {
  let limit = 0;
  for (let seed = 1; seed <= 20; seed++) {
    it(`package ${seed}`, () => {
      const file = makeFile(seed);
      const { samples, shots } = detect(file);
      const blind = unseeable(file, samples);
      limit += blind.size / 2;

      const edges = new Set(shots.flatMap((s) => [s.start, s.end]).map((t) => Math.round(t * FPS)));
      expect(file.cutFrames.filter((k) => !edges.has(k) && !blind.has(k))).toEqual([]);

      const r = rng(seed * 99);
      const voice: SourceInfo = { id: "s1", role: "voiceover", originalName: "vo.wav", originalFolder: "", width: 0, height: 0, fps: FPS, duration: 200, hasVideo: false, audioRate: 48000, audioChannels: 2 };
      const pkg: SourceInfo = { ...voice, id: "s2", role: "package", originalName: "pkg.mov", hasVideo: true, width: 1920, height: 1080, duration: file.duration };
      const loud = { t0: 0.01, step: 0.02, db: new Array(10000).fill(-18) };
      const analyses = new Map<string, SourceAnalysis>([
        ["s1", { sourceId: "s1", words: [], env: loud, shots: [] }],
        ["s2", { sourceId: "s2", words: [], env: loud, shots }],
      ]);
      const beats: PlanBeat[] = Array.from({ length: 40 }, (_, i) => {
        const video = Array.from({ length: 1 + Math.floor(r() * 4) }, () => {
          const s = shots[Math.floor(r() * shots.length)];
          return { shot: s.id, source: "s2", src_in: s.start, src_out: s.end, shot_start: s.start, shot_end: s.end, label: s.id, framing: "", fit: "fill" as const, cx: 0.5, cx_end: null, zoom: 1 };
        });
        const start = 4 * (i + 1);
        return { n: i + 1, reel_in: 0, reel_out: 0, audio: { kind: "VO", speaker: "Reporter", text: "", source: "s1", src_in: start, src_out: start + 2 + r() * 4, verified: true }, video, keep_pauses: true, trims: [], note: "", alternates: [] };
      });
      const cut = buildCut(beats, analyses, new Map([["s1", voice], ["s2", pkg]]));

      for (const c of cut.video) {
        // The frames the XML asks Premiere for: in to in + length, rounded as buildXml rounds them.
        const inF = Math.round(c.src_in * FPS);
        const len = Math.round(c.reel_out * FPS) - Math.round(c.reel_in * FPS);
        const crossed = file.cutFrames.filter((k) => k > inF && k < inF + len && !blind.has(k));
        expect(crossed, `${c.label} frames ${inF}-${inF + len}`).toEqual([]);
      }
      // Each shot on screen for at least 15 frames, clips of one shot side by side counted together (the known
      // limit's cuts aside).
      const shotOf = (k: number) => file.cutFrames.filter((c) => c <= k && !blind.has(c)).length;
      const shown = reelFrames(cut, FPS, () => FPS).map((f) => ({ ...f, scene: shotOf(f.frame) }));
      const short = sceneRuns(shown).filter((r) => r.frames < MIN_SCENE_FRAMES);
      expect(short).toEqual([]);
      expect(cut.video.reduce((s, c) => s + c.reel_out - c.reel_in, 0)).toBeCloseTo(cut.duration, 3);
    });
  }
  it("the known limit stays rare", () => {
    // About 1,700 cuts in the 20 packages, and 17 of these (1%) when this was written: a shot too short for any
    // sample, between shots that look alike. The made-up shots are plain shades, so neighbours look alike far more
    // often than in real footage. Comparing every frame in the first pass would find these too.
    expect(limit).toBeLessThanOrEqual(20);
  });
});

/* ---------- What the reel shows, frame by frame ---------- */

type Shown = { clip: number; frame: number; scene: number };

/** Every reel frame: the clip on screen and the file frame it shows, as buildXml asks Premiere for them. */
function reelFrames(cut: Cut, fps: number, srcFps: (source: string) => number): Omit<Shown, "scene">[] {
  const out: Omit<Shown, "scene">[] = [];
  cut.video.forEach((c, i) => {
    const a = Math.round(c.reel_in * fps);
    const b = Math.round(c.reel_out * fps);
    const inF = Math.round(c.src_in * srcFps(c.source));
    for (let j = a; j < b; j++) out[j] = { clip: i, frame: inF + Math.round(((j - a) / fps) * srcFps(c.source)) };
  });
  return out;
}

/** The scenes the viewer sees in turn (-1: a dissolve), and whether each starts or ends at an edit. */
function sceneRuns(shown: Shown[]) {
  const runs: { at: number; frames: number; scene: number; atEdit: boolean }[] = [];
  for (let i = 0; i < shown.length; ) {
    let j = i;
    while (j + 1 < shown.length && shown[j + 1].scene === shown[i].scene) j++;
    const atEdit = i === 0 || j === shown.length - 1 || shown[i - 1].clip !== shown[i].clip || shown[j + 1].clip !== shown[j].clip;
    runs.push({ at: i, frames: j - i + 1, scene: shown[i].scene, atEdit });
    i = j + 1;
  }
  return runs;
}

/* ---------- A package closer to the real thing ---------- */

const W = 48;
const H = 27;

/** A picture with some shape to it (its own stripes for each look), panned `dx` pixels, with a little noise. */
function picture(look: number, dx: number, noise: () => number): Uint8Array {
  const q = rng(look * 977 + 13);
  const [base, fx, fy, fxy, p1, p2] = [60 + q() * 130, 0.08 + q() * 0.17, 0.15 + q() * 0.25, (q() - 0.5) * 0.2, q() * 6.28, q() * 6.28];
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = base + 40 * Math.sin((x + dx) * fx + p1) + 30 * Math.sin(y * fy + (x + dx) * fxy + p2) + (noise() - 0.5) * 2;
      g[y * W + x] = Math.max(0, Math.min(255, Math.round(v)));
    }
  return g;
}
const apart = (a: Uint8Array, b: Uint8Array) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length;

/**
 * Ninety seconds of package at `fps`: shots of 1 to 4 s, one in seven of 3 to 14
 * frames, each slowly panning and clearly different from the one before; one
 * change in five between longer shots a
 * dissolve of 8 to 16 frames. `scene` is each frame's shot, -1 inside a
 * dissolve (its first and last tenth look like the shot either side, so they
 * count as that shot).
 */
function makePackage(seed: number, fps: number) {
  const r = rng(seed);
  const total = Math.round(90 * fps);
  const frames: Uint8Array[] = [];
  const scene: number[] = [];
  let shot = 0;
  let look = 0;
  let prevLen = 0;
  while (frames.length < total) {
    // A new shot looks clearly different from the last.
    const last = frames[frames.length - 1];
    let nl = look;
    while (nl === look || (last && apart(picture(nl, 0, () => 0.5), last) < 35)) nl = 1 + Math.floor(r() * 400);
    look = nl;
    const len = r() < 0.15 ? 3 + Math.floor(r() * 12) : Math.round((1 + r() * 3) * fps);
    const pan = (r() - 0.5) * 0.3;
    const at = (k: number) => picture(look, pan * k, r);
    if (shot > 0 && prevLen > fps && len > fps && r() < 0.2) {
      const from = frames[frames.length - 1];
      const to = at(0);
      const w = 8 + Math.floor(r() * 9);
      for (let k = 0; k < w && frames.length < total; k++) {
        const f = (k + 1) / (w + 1);
        frames.push(from.map((x, i) => Math.round(x + (to[i] - x) * f)));
        scene.push(f < 0.1 ? shot - 1 : f > 0.9 ? shot : -1);
      }
    }
    for (let k = 0; k < len && frames.length < total; k++) {
      frames.push(at(k));
      scene.push(shot);
    }
    shot++;
    prevLen = len;
  }
  return { total, fps, frames, scene, gray: (k: number) => frames[k], duration: total / fps };
}

describe("no flash frames with soundbites and dissolves, checked against every frame", () => {
  const all: { runs: number; bad: number }[] = [];
  const cases = [...Array.from({ length: 8 }, (_, i) => ({ seed: 100 + i, fps: FPS })), ...Array.from({ length: 4 }, (_, i) => ({ seed: 200 + i, fps: 24000 / 1001 }))];
  for (const { seed, fps } of cases) {
    it(`package ${seed} at ${fps.toFixed(3)} fps`, () => {
      const file = makePackage(seed, fps);
      const { shots } = detect(file);
      const r = rng(seed * 31);
      const voice: SourceInfo = { id: "s1", role: "voiceover", originalName: "vo.wav", originalFolder: "", width: 0, height: 0, fps, duration: 200, hasVideo: false, audioRate: 48000, audioChannels: 2 };
      const pkg: SourceInfo = { ...voice, id: "s2", role: "package", originalName: "pkg.mov", hasVideo: true, width: 1920, height: 1080, duration: file.duration };
      const sources = new Map([["s1", voice], ["s2", pkg]]);
      const loud = { t0: 0.01, step: 0.02, db: new Array(10000).fill(-18) };
      const analyses = new Map<string, SourceAnalysis>([
        ["s1", { sourceId: "s1", words: [], env: loud, shots: [] }],
        ["s2", { sourceId: "s2", words: [], env: loud, shots }],
      ]);
      const pick = (s: Shot, a = s.start, b = s.end): PlanShot => ({ shot: s.id, source: "s2", src_in: a, src_out: b, shot_start: s.start, shot_end: s.end, label: s.id, framing: "", fit: "fill", cx: 0.5, cx_end: null, zoom: 1 });
      const beats: PlanBeat[] = Array.from({ length: 24 }, (_, i) => {
        if (i % 3 === 1) {
          // A soundbite: the package's own words, under its own picture.
          const t = 1 + r() * (file.duration - 8);
          const end = t + 2 + r() * 4;
          const s = shots.find((x) => x.start <= t && x.end > t)!;
          return { n: i + 1, reel_in: 0, reel_out: 0, audio: { kind: "SOT", speaker: "Speaker", text: "", source: "s2", src_in: t, src_out: end, verified: true }, video: [pick(s, t, end)], keep_pauses: true, trims: [], note: "", alternates: [] };
        }
        const video = Array.from({ length: 1 + Math.floor(r() * 4) }, () => pick(shots[Math.floor(r() * shots.length)]));
        const start = 4 * (i + 1);
        return { n: i + 1, reel_in: 0, reel_out: 0, audio: { kind: "VO", speaker: "Reporter", text: "", source: "s1", src_in: start, src_out: start + 2 + r() * 4, verified: true }, video, keep_pauses: true, trims: [], note: "", alternates: [] };
      });
      const planned = buildCut(beats, analyses, sources);
      const { cut, left } = cleanCut(planned, new Map([["s2", [{ first: 0, labels: sceneLabels(file.frames) }]]]), sources, fps);

      // The picture runs end to end, the same length as the words, to the frame.
      const F = (t: number) => Math.round(t * fps);
      expect(cut.duration).toBeCloseTo(planned.duration, 6);
      cut.video.forEach((c, i) => expect(F(c.reel_in), c.label).toBe(i ? F(cut.video[i - 1].reel_out) : 0));
      expect(F(cut.video[cut.video.length - 1].reel_out)).toBe(F(cut.duration));

      // A speaker's picture in step with their words, or leading them by at most LIP_LEAD.
      for (const c of cut.video.filter((v) => v.face && !v.cover)) {
        const mid = (c.reel_in + c.reel_out) / 2;
        const a = cut.audio.find((x) => x.source === c.source && x.reel_in <= mid && x.reel_out > mid);
        if (!a) continue;
        const lead = c.src_in - c.reel_in - (a.src_in - a.reel_in);
        expect(lead, `${c.label} at ${c.reel_in}`).toBeGreaterThanOrEqual(-0.5 / fps);
        expect(lead, `${c.label} at ${c.reel_in}`).toBeLessThanOrEqual(LIP_LEAD + 0.5 / fps);
      }

      // B-roll shows one shot. At every edit, each shot is up for at least 15 frames, with no part of a dissolve.
      const shown = reelFrames(cut, fps, () => fps).map((f) => ({ ...f, scene: file.scene[f.frame] ?? -2 }));
      const runs = sceneRuns(shown);
      const bad = runs.filter((x) => x.atEdit && (x.scene === -1 || x.frames < MIN_SCENE_FRAMES));
      // What can't be fixed is said, with its time, for "Check by eye".
      const said = (a: number, n: number) => left.some((x) => F(x.at) <= a + n && F(x.at) + x.frames >= a);
      expect(bad.filter((x) => !said(x.at, x.frames))).toEqual([]);
      for (const [i, c] of cut.video.entries()) {
        if (c.sync) continue;
        const seen = new Set(shown.filter((f) => f.clip === i).map((f) => f.scene));
        if (seen.size > 1) expect(said(F(c.reel_in), F(c.reel_out) - F(c.reel_in)), `${c.label} at ${c.reel_in}`).toBe(true);
      }
      all.push({ runs: runs.length, bad: bad.length });
    });
  }
  it("what's left at a cut is rare", () => {
    // 6 of 723 scenes when this was written: a clip that runs into a dissolve or another shot where neither it nor
    // anything next to it has frames to spare (a speaker's picture stays with the words). All 6 are reported.
    const runs = all.reduce((s, x) => s + x.runs, 0);
    const bad = all.reduce((s, x) => s + x.bad, 0);
    expect(runs).toBeGreaterThan(600);
    expect(bad).toBeLessThanOrEqual(0.01 * runs);
  });
});
