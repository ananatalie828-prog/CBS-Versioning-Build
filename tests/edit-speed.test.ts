import { describe, expect, it } from "vitest";
import { heldPackage, heldWords, holdPackage } from "@/lib/edit/browser/handoff";
import { isDeviceLost } from "@/lib/edit/browser/gpu";
import { frameShots, isSilent, pickFrames, SAME_PICTURE } from "@/lib/edit/browser/media";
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
