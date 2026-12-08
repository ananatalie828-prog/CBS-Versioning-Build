import { describe, expect, it } from "vitest";
import { heldPackage, heldWords, holdPackage } from "@/lib/edit/browser/handoff";
import { isDeviceLost } from "@/lib/edit/browser/gpu";
import { findCuts, frameShots, isSilent, pickFrames, SAME_PICTURE, sharpChanges, sharpestChange, shotsFromCuts } from "@/lib/edit/browser/media";
import { speechError } from "@/lib/edit/browser/whisper";

const gray = (v: number) => new Uint8Array(48 * 27).fill(v);

describe("isSilent", () => {
  it("flags a silent soundtrack (a Mac screen recording without sound)", () => {
    expect(isSilent(new Float32Array(16000 * 5))).toBe(true);
    expect(isSilent(new Float32Array(16000).fill(0.00002))).toBe(true); // about -91 dB, as measured on a real one
  });
  it("passes a soundtrack with speech", () => {
    const s = new Float32Array(16000 * 5);
    s[40000] = 0.2;
    expect(isSilent(s)).toBe(false);
  });
});

describe("frameShots", () => {
  const shots = [
    { id: "s1-V01", sourceId: "s1", start: 0, end: 2 },
    { id: "s1-V02", sourceId: "s1", start: 2, end: 4 },
    { id: "s1-V03", sourceId: "s1", start: 4, end: 6 },
  ];
  const samples = [
    { t: 1, g: gray(100), jpeg: "A" },
    { t: 3, g: gray(200), jpeg: "B" },
    { t: 5, g: gray(100 + SAME_PICTURE - 2), jpeg: "C" }, // the first picture coming back
  ];

  it("takes each shot's frame from the pass, nearest its middle", () => {
    expect(frameShots(shots, samples).map((s) => s.frame)).toEqual(["A", "B", "C"]);
  });
  it("marks a repeat of an earlier picture instead of sending it again", () => {
    const out = frameShots(shots, samples);
    expect(out[0].sameAs).toBeUndefined();
    expect(out[1].sameAs).toBeUndefined();
    expect(out[2].sameAs).toBe("s1-V01");
  });
});

describe("handoff transcript", () => {
  it("carries the story page's transcript to Edit for that exact file only", () => {
    const file = new File(["x"], "aired.mp4", { type: "video/mp4" });
    const words = [{ t: 0.5, w: "Hello" }];
    holdPackage("story-9", file, words);
    expect(heldPackage("story-9")).toBe(file);
    expect(heldWords(file)).toEqual(words);
    expect(heldWords(new File(["x"], "aired.mp4", { type: "video/mp4" }))).toBeNull();
  });
  it("has no transcript when none was made", () => {
    const file = new File(["y"], "b.mp4");
    holdPackage("story-9", file);
    expect(heldWords(file)).toBeNull();
  });
});

// The text Chrome gave a journalist when the graphics card died part-way through a 7-minute package.
const LOST_DEVICE =
  "failed to call OrtRun(). ERROR_CODE: 1, ERROR_MESSAGE: /onnxruntime/core/providers/webgpu/buffer_manager.cc:643 " +
  "map_async_result.status == wgpu::MapAsyncStatus::Success was false. Failed to download data from buffer. " +
  "wgpu::MapAsyncStatus value: 4, message: Failed to execute 'mapAsync' on 'GPUBuffer': [Device] is lost.";

describe("a lost graphics device", () => {
  it("is told apart from an ordinary failure, so the model can be loaded again on the processor", () => {
    expect(isDeviceLost(LOST_DEVICE)).toBe(true);
    expect(isDeviceLost("Unexpected token < in JSON at position 0")).toBe(false);
  });
  it("reaches the journalist as a sentence, not as library text", () => {
    expect(speechError(LOST_DEVICE)).toContain("graphics card");
    expect(speechError(LOST_DEVICE)).not.toContain("OrtRun");
  });
  it("leaves a message that already reads properly alone", () => {
    expect(speechError("Couldn't hear any speech in the footage.")).toBe("Couldn't hear any speech in the footage.");
  });
});

describe("pickFrames", () => {
  const shots = [
    { id: "s1-V01", sourceId: "s1", start: 0, end: 2 },
    { id: "s1-V02", sourceId: "s1", start: 2, end: 4 },
  ];
  const samples = [{ t: 1, g: gray(100) }, { t: 3, g: gray(200) }];

  it("names the sample each shot's picture comes from, so only those are encoded", () => {
    expect(pickFrames(shots, samples).map((p) => p.index)).toEqual([0, 1]);
  });
  it("picks nothing when the pass came back empty", () => {
    expect(pickFrames(shots, [])).toEqual([]);
  });
});

describe("shot changes found to the frame", () => {
  // Samples at 10.125 (old shot) and 10.375 (new shot); every frame between them at 30 fps.
  const ts = [10.0917, 10.125, 10.1583, 10.1917, 10.225, 10.2583, 10.2917, 10.325, 10.3583];
  const change = { from: 10.125, to: 10.375, jump: 120 };
  // A little movement inside each shot, so frames differ slightly even without a cut.
  const moving = (t: number, base: number) => gray(base + Math.round((t - 10) * 30) % 3);

  it("puts the change on the first frame of the new shot", () => {
    const frames = ts.map((t) => ({ t, g: moving(t, t < 10.24 ? 40 : 160) }));
    expect(sharpestChange(frames, change)).toBe(10.2583);
  });
  it("leaves the estimate where no one frame stands out, as in a whip pan", () => {
    const frames = ts.map((t, k) => ({ t, g: gray(40 + k * 15) }));
    expect(sharpestChange(frames, change)).toBeNull();
  });
  it("leaves the estimate when the biggest change isn't between the two samples", () => {
    // The sample at `from` already showed the new picture, so a change before it is something else.
    const frames = ts.map((t) => ({ t, g: moving(t, t < 10.12 ? 40 : 160) }));
    expect(sharpestChange(frames, change)).toBeNull();
    expect(sharpestChange([], change)).toBeNull();
  });
  it("leaves the estimate when the frames change much less than the samples did", () => {
    const frames = ts.map((t) => ({ t, g: moving(t, t < 10.24 ? 40 : 60) }));
    expect(sharpestChange(frames, change)).toBeNull();
  });

  it("marks exact edges and keeps their frame time", () => {
    const shots = shotsFromCuts(
      [
        { at: 4.2583, from: 4.125, to: 4.375, jump: 90, hard: true, exact: true },
        { at: 9.875, from: 9.625, to: 10.125, jump: 50, hard: false },
      ],
      "s1",
      20.02,
    );
    expect(shots).toEqual([
      { id: "s1-V01", sourceId: "s1", start: 0, end: 4.2583, exact: { start: false, end: true } },
      { id: "s1-V02", sourceId: "s1", start: 4.2583, end: 9.88, exact: { start: true, end: false } },
      { id: "s1-V03", sourceId: "s1", start: 9.88, end: 20.02 },
    ]);
  });
  it("hands each straight cut on with the samples either side, for the look frame by frame", () => {
    const samples = [0.125, 0.375, 0.625, 0.875, 1.125].map((t) => ({ t, g: gray(t < 0.5 ? 40 : 160) }));
    // Found once: the dissolve test, which spans two samples, doesn't find the same cut again.
    expect(findCuts(samples)).toEqual([{ at: 0.5, from: 0.375, to: 0.625, jump: 120, hard: true }]);
  });

  it("finds a shot of a few frames that falls between two samples: two cuts, not one", () => {
    // Old shot, then 5 frames of another (10.1917-10.325), then the new shot; the samples only saw old and new.
    const frames = ts.map((t) => ({ t, g: moving(t, t < 10.19 ? 40 : t < 10.32 ? 220 : 130) }));
    expect(sharpChanges(frames, { from: 10.125, to: 10.375, jump: 90 })).toEqual([10.1917, 10.325]);
    expect(sharpestChange(frames, { from: 10.125, to: 10.375, jump: 90 })).toBeNull(); // not one cut
  });

  it("finds both cuts around a shot only one sample long, and marks the smaller one to confirm", () => {
    const at = [0.125, 0.375, 0.625, 0.875, 1.125, 1.375];
    // 40, then a shot seen by one sample (200), then 120.
    const samples = at.map((t, i) => ({ t, g: gray(i < 2 ? 40 : i === 2 ? 200 : 120) }));
    const cuts = findCuts(samples);
    expect(cuts.map((c) => [c.at, Boolean(c.unconfirmed)])).toEqual([[0.5, false], [0.75, true]]);
    // A cutaway and back to the same shot (40, 200, 50) is two cuts as well: the look frame by frame decides.
    const back = at.map((t, i) => ({ t, g: gray(i < 2 ? 40 : i === 2 ? 200 : 50) }));
    expect(findCuts(back).map((c) => [c.at, Boolean(c.unconfirmed)])).toEqual([[0.5, false], [0.75, true]]);
    // A single jump is never doubled.
    expect(findCuts(at.map((t, i) => ({ t, g: gray(i < 2 ? 40 : 200) })))).toHaveLength(1);
  });

  it("keeps a short shot as its own shot instead of folding it into the next", () => {
    const shots = shotsFromCuts(
      [
        { at: 4.2583, from: 4.125, to: 4.375, jump: 90, hard: true, exact: true },
        { at: 4.4583, from: 4.375, to: 4.625, jump: 90, hard: true, exact: true },
      ],
      "s1",
      10,
    );
    expect(shots.map((s) => [s.start, s.end])).toEqual([[0, 4.2583], [4.2583, 4.4583], [4.4583, 10]]);
  });
});
