import { describe, expect, it } from "vitest";
import { captionPunctuationOf, DEFAULT_TASTE, isConfirmed, MIN_SHOT, paceOf, parseTaste, reelStyleLines, StationTaste, tasteMarkdown, tastePromptBlock } from "@/lib/station-taste";

const wbz = StationTaste.parse({ station: "WBZ-TV", market: "Boston", confirmedBy: "Sam Lee", role: "Social lead", confirmedAt: "2026-11-27", pace: "quick", offLimits: "No minors' faces." });

describe("station taste", () => {
  it("defaults to b-roll-finder's general rules and isn't confirmed", () => {
    expect(DEFAULT_TASTE.pace).toBe("standard");
    expect(paceOf(null)).toEqual({ minShot: MIN_SHOT, cueLead: 0.2, bridgeGap: 2, montage: true });
    expect(isConfirmed(DEFAULT_TASTE)).toBe(false);
    expect(tasteMarkdown(DEFAULT_TASTE)).toContain("not confirmed yet");
  });

  it("counts as the station's only once a person confirms it", () => {
    expect(isConfirmed(wbz)).toBe(true);
    expect(isConfirmed({ ...wbz, confirmedBy: " " })).toBe(false);
    expect(isConfirmed({ ...wbz, confirmedAt: "" })).toBe(false);
  });

  it("writes a TASTE.md with the confirmation line, pace and the fixed CBS rules, and no per-reel choices", () => {
    const md = tasteMarkdown(wbz);
    expect(md).toContain("Confirmed-by: Sam Lee, Social lead (2026-11-27)");
    expect(md).toContain("Quick, 1.5 to 2.5 seconds");
    expect(md).toContain("chosen per reel in the Editor");
    expect(md).not.toMatch(/B-roll we use|Natural sound|unaired/);
    expect(md).toContain("No minors' faces.");
    expect(md).toContain("No AI-generated footage.");
  });

  it("gives the planner the station's numbers and the cutter its pace", () => {
    const block = tastePromptBlock(wbz);
    expect(block).toContain("b-roll shots about 1.5 to 2.5 seconds");
    expect(block).toContain("Off-limits: No minors' faces.");
    expect(paceOf(wbz)).toEqual({ minShot: MIN_SHOT, cueLead: 0.2, bridgeGap: 2, montage: true });
    expect(paceOf({ ...wbz, montage: "never" }).montage).toBe(false);
  });

  it("takes cut timing and gaps from the reel, defaults for anything unset", () => {
    expect(paceOf(wbz, { cueLead: 0.5, bridgeGap: 3 })).toEqual({ minShot: MIN_SHOT, cueLead: 0.5, bridgeGap: 3, montage: true });
    expect(paceOf(wbz, { bridgeGap: 0 })).toMatchObject({ cueLead: 0.2, bridgeGap: 0 });
    expect(reelStyleLines({})).toEqual([]);
    expect(reelStyleLines({ cueLead: 0.5 })).toEqual(["Cut timing for this reel: after the phrase (0.5 s after the cue word starts)"]);
  });

  it("keeps caption punctuation unless a confirmed profile says to take it off", () => {
    expect(DEFAULT_TASTE.captionPunctuation).toBe("keep");
    expect(captionPunctuationOf(null)).toBe("keep");
    expect(captionPunctuationOf(wbz)).toBe("keep");
    expect(captionPunctuationOf({ ...wbz, captionPunctuation: "strip" })).toBe("strip");
    // Not the station's choice until someone has confirmed the profile.
    expect(captionPunctuationOf({ ...wbz, captionPunctuation: "strip", confirmedAt: "" })).toBe("keep");
    // A profile saved before this setting existed keeps punctuation, and junk falls back to it.
    expect(parseTaste(JSON.stringify({ station: "KPIX", pace: "quick" }))).toMatchObject({ captionPunctuation: "keep" });
    expect(parseTaste(JSON.stringify({ station: "KPIX", captionPunctuation: "sometimes" }))).toMatchObject({ captionPunctuation: "keep" });
    expect(tasteMarkdown(wbz)).toContain("**Punctuation at the end of a caption:** kept, as written.");
    expect(tasteMarkdown({ ...wbz, captionPunctuation: "strip" })).toContain("**Punctuation at the end of a caption:** taken off");
  });

  it("reads back what it saved and shrugs off junk", () => {
    expect(parseTaste(JSON.stringify(wbz))).toEqual(wbz);
    expect(parseTaste("{not json")).toBeNull();
    expect(parseTaste(JSON.stringify({ pace: "warp", station: "KPIX" }))).toMatchObject({ pace: "standard", station: "KPIX" });
    // A profile saved before cut timing moved to the Editor still loads; the old fields are dropped.
    expect(parseTaste(JSON.stringify({ station: "KPIX", cueLead: 0.5, brollTypes: ["nat"] }))).not.toHaveProperty("cueLead");
  });
});
