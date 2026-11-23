import { describe, expect, it } from "vitest";
import { heldPackage, heldWords, holdPackage } from "@/lib/edit/browser/handoff";
import { frameShots, isSilent, SAME_PICTURE } from "@/lib/edit/browser/media";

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
