import { describe, expect, it } from "vitest";
import { buildCut, type Cut, type VideoClip } from "@/lib/edit/cut";
import { cleanCut, holdScenes, MIN_SCENE_FRAMES, reelNotes, sceneLabels, TRANSITION, type ReadStretch } from "@/lib/edit/scenes";
import type { PlanBeat, PlanShot, Shot, SourceAnalysis, SourceInfo } from "@/lib/edit/types";

const W = 48;
const H = 27;
const NTSC = 30000 / 1001;

function rng(seed: number) {
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

/** A picture with some shape to it (soft stripes), shifted `dx` pixels, with a little noise: one frame of a shot. */
function picture(look: number, dx = 0, noise = rng(look * 7 + 1)): Uint8Array {
  const g = new Uint8Array(W * H);
  const base = 60 + ((look * 53) % 130);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = base + 40 * Math.sin((x + dx) * 0.15 + look) + 25 * Math.sin(y * 0.3 - (x + dx) * 0.05 * look) + (noise() - 0.5) * 2;
      g[y * W + x] = Math.max(0, Math.min(255, Math.round(v)));
    }
  return g;
}
const shot = (look: number, n: number) => Array.from({ length: n }, () => picture(look));
const blend = (a: Uint8Array, b: Uint8Array, f: number) => a.map((x, i) => Math.round(x + (b[i] - x) * f));

describe("telling the scenes apart, frame by frame", () => {
  it("finds a straight cut on its frame", () => {
    const l = sceneLabels([...shot(1, 50), ...shot(2, 50)]);
    expect(l[49]).not.toBe(l[50]);
    expect(new Set(l.slice(0, 50)).size).toBe(1);
    expect(new Set(l.slice(50)).size).toBe(1);
  });

  it("gives a one-frame cutaway a scene of its own", () => {
    const frames = [...shot(1, 40), picture(5), ...shot(1, 40)];
    const l = sceneLabels(frames);
    expect(l[40]).not.toBe(l[39]);
    expect(l[40]).not.toBe(l[41]);
  });

  it("doesn't take a camera flash for a cut", () => {
    const frames = shot(1, 80);
    frames[40] = frames[40].map((x) => Math.min(255, x + 70));
    expect(new Set(sceneLabels(frames)).size).toBe(1);
  });

  it("marks a dip to white between two shots as neither", () => {
    const a = picture(1);
    const b = picture(3);
    const white = new Uint8Array(W * H).fill(250);
    const dip = [0.4, 0.8, 1, 1, 0.8, 0.4].map((f, k) => blend(k < 3 ? a : b, white, f));
    const l = sceneLabels([...shot(1, 40), ...dip, ...shot(3, 40)]);
    expect([...l.slice(40, 46)].every((x) => x === TRANSITION)).toBe(true);
    expect(l[30]).not.toBe(l[60]);
    expect(l[30]).not.toBe(TRANSITION);
  });

  it("marks the frames of a dissolve, and the shots either side apart", () => {
    const a = picture(1);
    const b = picture(4);
    const mix = Array.from({ length: 16 }, (_, k) => blend(a, b, (k + 1) / 17));
    const l = sceneLabels([...shot(1, 50), ...mix, ...shot(4, 50)]);
    expect(l[57]).toBe(TRANSITION);
    expect(l[20]).not.toBe(TRANSITION);
    expect(l[90]).not.toBe(TRANSITION);
    expect(l[20]).not.toBe(l[90]);
  });

  it("keeps a pan and a handheld camera in one scene", () => {
    const pan = Array.from({ length: 120 }, (_, k) => picture(2, k));
    expect(new Set(sceneLabels(pan)).size).toBe(1);
    const r = rng(9);
    const hand = Array.from({ length: 120 }, () => picture(2, Math.round((r() - 0.5) * 4)));
    expect(new Set(sceneLabels(hand)).size).toBe(1);
  });
});

/* ---------- The cut checked against labelled frames ---------- */

const src = (id: string, fps = NTSC, duration = 60): SourceInfo => ({ id, role: "package", originalName: `${id}.mov`, originalFolder: "", width: 1920, height: 1080, fps, duration, hasVideo: true, audioRate: 48000, audioChannels: 2 });
const clip = (c: Partial<VideoClip> & Pick<VideoClip, "source" | "src_in" | "reel_in" | "reel_out">): VideoClip => ({ beat: 1, label: c.source, cx: 0.5, cx_end: null, zoom: 1, face: false, opens: false, fit: "fill", ...c });
const cutOf = (video: VideoClip[]): Cut => ({ beats: [], audio: [], video, duration: video[video.length - 1].reel_out });
/** Labels for frames 0.., one scene per [frames, label] pair. */
const labels = (...parts: [number, number][]): ReadStretch[] => [{ first: 0, labels: Int32Array.from(parts.flatMap(([n, l]) => new Array(n).fill(l))) }];
const firstFrame = (c: VideoClip, fps = NTSC) => Math.round(c.src_in * fps);
const lastFrame = (c: VideoClip, fps = NTSC) => firstFrame(c, fps) + Math.round((c.reel_out - c.reel_in) * fps) - 1;

describe("checking the cut against the frames (cleanCut)", () => {
  const sources = new Map([["pkg", src("pkg")], ["b", src("b")], ["c", src("c")]]);
  const broll = labels([1800, 0]);

  it("slides a speaker who opens on two frames of the shot before onto their own shot, leading the words", () => {
    const read = new Map([["pkg", labels([100, 0], [400, 1])], ["b", broll]]);
    const video = [clip({ source: "b", src_in: 1, reel_in: 0, reel_out: 2 }), clip({ source: "pkg", src_in: 98 / NTSC, reel_in: 2, reel_out: 5, face: true, sync: true, opens: true })];
    const { cut, left } = cleanCut(cutOf(video), read, sources, NTSC);
    const face = cut.video.find((c) => c.source === "pkg")!;
    expect(firstFrame(face)).toBe(100);
    expect(face.reel_in).toBeCloseTo(2, 2);
    expect(cut.video[0].reel_out).toBeCloseTo(2, 2);
    expect(left).toEqual([]);
  });

  it("holds the b-roll before a speaker until their own shot starts, past a few frames", () => {
    const read = new Map([["pkg", labels([100, 0], [400, 1])], ["b", broll]]);
    const video = [clip({ source: "b", src_in: 1, reel_in: 0, reel_out: 2 }), clip({ source: "pkg", src_in: 92 / NTSC, reel_in: 2, reel_out: 5, face: true, sync: true, opens: true })];
    const { cut } = cleanCut(cutOf(video), read, sources, NTSC);
    const [b, face] = cut.video;
    expect(b.reel_out).toBeCloseTo(2 + 8 / NTSC, 2);
    expect(face.reel_in).toBeCloseTo(b.reel_out, 3);
    expect(firstFrame(face)).toBe(100);
    // Still in step with the words: the same source time at the same reel time as before, to within half a frame.
    expect(Math.abs(face.src_in - face.reel_in - (92 / NTSC - 2))).toBeLessThan(0.5 / NTSC);
  });

  it("slides b-roll that runs into a dissolve back inside its own scene, the cut where it was", () => {
    const read = new Map([["pkg", labels([150, 0], [16, TRANSITION], [300, 1])], ["b", broll]]);
    const video = [clip({ source: "b", src_in: 1, reel_in: 0, reel_out: 2 }), clip({ source: "pkg", src_in: 93 / NTSC, reel_in: 2, reel_out: 4 }), clip({ source: "b", src_in: 10, reel_in: 4, reel_out: 6 })];
    const { cut, left } = cleanCut(cutOf(video), read, sources, NTSC);
    expect(cut.video).toHaveLength(3);
    const mid = cut.video[1];
    expect([mid.reel_in, mid.reel_out].map((t) => Math.round(t * NTSC))).toEqual([Math.round(2 * NTSC), Math.round(4 * NTSC)]);
    expect(lastFrame(mid)).toBeLessThan(150);
    expect(left).toEqual([]);
  });

  it("keeps b-roll to the one scene it shows most of, however long the other is", () => {
    const read = new Map([["pkg", labels([80, 0], [300, 1])], ["b", broll]]);
    // 30 frames of scene 0, then 40 of scene 1: a cut the shot list missed.
    const video = [clip({ source: "b", src_in: 1, reel_in: 0, reel_out: 2 }), clip({ source: "pkg", src_in: 50 / NTSC, reel_in: 2, reel_out: 2 + 70 / NTSC }), clip({ source: "b", src_in: 10, reel_in: 2 + 70 / NTSC, reel_out: 6 })];
    const { cut } = cleanCut(cutOf(video), read, sources, NTSC);
    const mid = cut.video.find((c) => c.source === "pkg")!;
    expect(firstFrame(mid)).toBeGreaterThanOrEqual(80);
    expect(Math.round(mid.reel_in * NTSC)).toBe(Math.round(2 * NTSC));
  });

  it("folds a scene up for under 15 frames into the one before", () => {
    const read = new Map([["b", broll], ["c", labels([1800, 0])], ["pkg", labels([1800, 0])]]);
    const video = [clip({ source: "b", src_in: 1, reel_in: 0, reel_out: 2 }), clip({ source: "c", src_in: 3, reel_in: 2, reel_out: 2 + 10 / NTSC }), clip({ source: "pkg", src_in: 5, reel_in: 2 + 10 / NTSC, reel_out: 5 })];
    const { cut } = cleanCut(cutOf(video), read, sources, NTSC);
    expect(cut.video.map((c) => c.source)).toEqual(["b", "pkg"]);
    expect(cut.video[0].reel_out).toBeCloseTo(cut.video[1].reel_in, 3);
  });

  it("doesn't count the speaker's own shot punched in as a new scene", () => {
    const read = new Map([["pkg", labels([100, 0], [400, 1])], ["b", broll]]);
    const video = [
      clip({ source: "b", src_in: 1, reel_in: 0, reel_out: 2 }),
      clip({ source: "pkg", src_in: 140 / NTSC, reel_in: 2, reel_out: 2 + 10 / NTSC, face: true, sync: true, cover: "head", zoom: 1.12 }),
      clip({ source: "pkg", src_in: 110 / NTSC, reel_in: 2 + 10 / NTSC, reel_out: 5, face: true, sync: true }),
    ];
    const { cut, left } = cleanCut(cutOf(video), read, sources, NTSC);
    expect(cut.video.map((c) => c.cover ?? "")).toEqual(["", "head", ""]);
    expect(left).toEqual([]);
  });

  it("leaves a short shot inside a line's own picture as the package aired it, and says so", () => {
    const read = new Map([["pkg", labels([40, 0], [10, 1], [300, 2])], ["b", broll]]);
    const video = [clip({ source: "b", src_in: 1, reel_in: 0, reel_out: 2 }), clip({ source: "pkg", src_in: 0.3 / NTSC, reel_in: 2, reel_out: 5, sync: true, label: "Picture under the line" }), clip({ source: "b", src_in: 10, reel_in: 5, reel_out: 7 })];
    const { cut, left } = cleanCut(cutOf(video), read, sources, NTSC);
    expect(cut.video).toHaveLength(3);
    expect(left).toEqual([expect.objectContaining({ kind: "short", aired: true, frames: 10 })]);
  });

  it("takes out a dissolve that runs across an edit, though each side of it is a line's own picture", () => {
    // A voice-over over its aired picture ends 5 frames into a dissolve; the next clip starts 7 frames into it.
    const read = new Map([["pkg", labels([100, 0], [12, TRANSITION], [300, 1])], ["b", broll]]);
    const video = [
      clip({ source: "b", src_in: 1, reel_in: 0, reel_out: 2 }),
      clip({ source: "pkg", src_in: 40.3 / NTSC, reel_in: 2, reel_out: 2 + 65 / NTSC, sync: true }),
      clip({ source: "pkg", src_in: 105.3 / NTSC, reel_in: 2 + 65 / NTSC, reel_out: 2 + 260 / NTSC, sync: true }),
    ];
    const { cut, left } = cleanCut(cutOf(video), read, sources, NTSC);
    for (const c of cut.video.filter((x) => x.source === "pkg")) {
      expect(firstFrame(c) >= 112 || lastFrame(c) < 100, `${firstFrame(c)}-${lastFrame(c)}`).toBe(true);
    }
    cut.video.forEach((c, i) => expect(Math.round(c.reel_in * NTSC)).toBe(i ? Math.round(cut.video[i - 1].reel_out * NTSC) : 0));
    expect(left).toEqual([]);
  });

  it("counts 15 frames at the reel's own rate: 0.63 s at 23.976", () => {
    const FILM = 24000 / 1001;
    const s24 = new Map([["b", src("b", FILM)], ["c", src("c", FILM)], ["pkg", src("pkg", FILM)]]);
    const read = new Map([["b", labels([1500, 0])], ["c", labels([1500, 0])], ["pkg", labels([1500, 0])]]);
    const video = (len: number) => [clip({ source: "b", src_in: 1, reel_in: 0, reel_out: 2 }), clip({ source: "c", src_in: 3, reel_in: 2, reel_out: 2 + len }), clip({ source: "pkg", src_in: 5, reel_in: 2 + len, reel_out: 5 })];
    expect(cleanCut(cutOf(video(0.55)), read, s24, FILM).cut.video).toHaveLength(2);
    expect(cleanCut(cutOf(video(0.65)), read, s24, FILM).cut.video).toHaveLength(3);
    expect(cleanCut(cutOf(video(0.55)), read, sources, NTSC).cut.video).toHaveLength(3);
  });
});

describe("holding each shot for 15 frames in the cutter", () => {
  it("doesn't leave the package's next shot up for a moment under a voice-over over its own picture", () => {
    // The package cuts at 9.6 s; the line runs on to 10 s, 12 frames into the next shot.
    const shots: Shot[] = [
      { id: "s1-V01", sourceId: "s1", start: 0, end: 9.6, exact: { end: true } },
      { id: "s1-V02", sourceId: "s1", start: 9.6, end: 30, exact: { start: true } },
    ];
    const roll: Shot[] = [{ id: "s2-V01", sourceId: "s2", start: 0, end: 20 }];
    const loud = { t0: 0.01, step: 0.02, db: new Array(3000).fill(-18) };
    const analyses = new Map<string, SourceAnalysis>([
      ["s1", { sourceId: "s1", words: [], env: loud, shots }],
      ["s2", { sourceId: "s2", words: [], env: loud, shots: roll }],
    ]);
    const pick = (s: Shot, a = s.start, b = s.end): PlanShot => ({ shot: s.id, source: s.sourceId, src_in: a, src_out: b, shot_start: s.start, shot_end: s.end, label: s.id, framing: "", fit: "fill", cx: 0.5, cx_end: null, zoom: 1 });
    const beat = (n: number, a: number, b: number, video: PlanShot[]): PlanBeat => ({ n, reel_in: 0, reel_out: 0, audio: { kind: "VO", speaker: "Reporter", text: "", source: "s1", src_in: a, src_out: b, verified: true }, video, keep_pauses: true, trims: [], note: "", alternates: [] });
    const cut = buildCut([beat(1, 5, 10, [pick(shots[0], 5, 9.6), pick(shots[1], 9.6, 10)]), beat(2, 20, 24, [pick(roll[0], 2, 6)])], analyses, new Map([["s1", src("s1", NTSC, 30)], ["s2", src("s2", NTSC, 20)]]));
    // Each shot's time on screen, side by side clips of one shot counted together.
    const under = (c: VideoClip) => [...shots, ...roll].find((s) => s.sourceId === c.source && s.start <= c.src_in + 1e-3 && s.end > c.src_in)!.id;
    const runs: { id: string; frames: number }[] = [];
    for (const c of cut.video) {
      const f = Math.round(c.reel_out * NTSC) - Math.round(c.reel_in * NTSC);
      const last = runs[runs.length - 1];
      if (last?.id === under(c)) last.frames += f;
      else runs.push({ id: under(c), frames: f });
    }
    for (const r of runs) expect(r.frames, r.id).toBeGreaterThanOrEqual(MIN_SCENE_FRAMES);
    expect(runs.map((r) => r.id)).not.toContain("s1-V02");
  });

  it("leaves what it can't fix and reports it", () => {
    // A 10-frame shot between two speakers with no frames to spare: nothing can run on.
    const piece = (from: number, key: string, a: number, b: number) => ({ clip: clip({ source: key, src_in: 0, reel_in: a, reel_out: b, face: true, sync: true }), from, key, lo: 0, hi: b - a, lip: true });
    const { pieces, left } = holdScenes([piece(0, "x", 0, 2), piece(1, "y", 2, 2 + 10 / NTSC), piece(2, "z", 2 + 10 / NTSC, 4)], NTSC);
    expect(pieces).toHaveLength(3);
    expect(left).toEqual([expect.objectContaining({ kind: "short", frames: 10, aired: false })]);
  });
});

describe("checking what the preview shows (reelNotes)", () => {
  const v = (c: Partial<VideoClip>, a: number, b: number) => clip({ source: "s", src_in: 0, reel_in: a / NTSC, reel_out: b / NTSC, ...c });

  it("flags a shot up for under 15 frames at a cut, with its time", () => {
    const grays = [...shot(1, 30), ...shot(2, 8), ...shot(3, 30)];
    const clipOf = [...new Array(30).fill(0), ...new Array(8).fill(1), ...new Array(30).fill(2)];
    const notes = reelNotes(grays, clipOf, [v({ source: "a" }, 0, 30), v({ source: "b", beat: 2 }, 30, 38), v({ source: "c" }, 38, 68)], NTSC);
    expect(notes).toEqual([expect.objectContaining({ kind: "short", frames: 8, beat: 2, aired: false })]);
    expect(notes[0].at).toBeCloseTo(30 / NTSC, 2);
  });

  it("doesn't flag the speaker cutting to their own shot punched in", () => {
    const grays = [...shot(1, 30), ...shot(2, 8), ...shot(1, 30)];
    const clipOf = [...new Array(30).fill(0), ...new Array(8).fill(1), ...new Array(30).fill(2)];
    const notes = reelNotes(grays, clipOf, [v({ face: true }, 0, 30), v({ face: true, cover: "head", zoom: 1.12 }, 30, 38), v({ face: true }, 38, 68)], NTSC);
    expect(notes).toEqual([]);
  });
});
