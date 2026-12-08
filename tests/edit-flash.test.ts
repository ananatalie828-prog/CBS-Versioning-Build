import { describe, expect, it } from "vitest";
import { CUT_HARD, findCuts, sampleTimes, sharpChanges, shotsFromCuts, type ShotChange } from "@/lib/edit/browser/media";
import { buildCut, MIN_PICTURE } from "@/lib/edit/cut";
import type { PlanBeat, SourceAnalysis, SourceInfo } from "@/lib/edit/types";

/**
 * Flash frames, end to end. A made-up package of three minutes at 29.97 fps
 * where one shot in seven is only 3 to 14 frames long (Sean Barnacoat, WBZ,
 * Dec 7 2026: the edits showed a few frames of a removed shot at the cuts).
 * It goes through the shot finder as the browser runs it (samples four times
 * a second, then each cut frame by frame), then 40 voiceover beats over random
 * b-roll picks go through the cutter. Every cut must be found to the frame, no
 * clip may show a frame of a shot it wasn't cut from, and nothing may be on
 * screen for under MIN_PICTURE.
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
  return { total, cutFrames, base, gray, duration: total / FPS };
}

type File = ReturnType<typeof makeFile>;
const frameAt = (file: File, t: number) => Math.min(file.total - 1, Math.floor(t * FPS + 1e-9));

/** The shot finder as detectShots runs it, with the file's frames in place of the decoder's. */
function detect(file: File) {
  const samples: { t: number; g: Uint8Array }[] = [];
  for (const t of sampleTimes(file.duration)) samples.push({ t, g: file.gray(frameAt(file, t)) });
  const out: ShotChange[] = [];
  for (const c of findCuts(samples)) {
    if (!c.hard) {
      out.push(c);
      continue;
    }
    const frames: { t: number; g: Uint8Array }[] = [];
    for (let k = frameAt(file, Math.max(0, c.from - 0.05)); k < file.total && k / FPS <= c.to + 1e-3; k++) frames.push({ t: k / FPS, g: file.gray(k) });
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
        expect(c.reel_out - c.reel_in, c.label).toBeGreaterThanOrEqual(MIN_PICTURE - 1e-3);
      }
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
