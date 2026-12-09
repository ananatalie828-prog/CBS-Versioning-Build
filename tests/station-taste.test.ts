import { describe, expect, it } from "vitest";
import { captionPunctuationOf, DEFAULT_TASTE, MIN_SHOT, paceOf, parseTaste, ReelStyle, StationTaste, stationName, tasteFrom, tasteMarkdown, tastePromptBlock, writerStyleLines } from "@/lib/station-taste";

const wbz = StationTaste.parse({ station: "WBZ-TV", market: "Boston", confirmedBy: "Sam Lee", role: "Social lead", confirmedAt: "2026-11-27", pace: "quick", offLimits: "No minors' faces." });

describe("station taste", () => {
  it("defaults to b-roll-finder's general rules before anything is saved", () => {
    expect(DEFAULT_TASTE.pace).toBe("standard");
    expect(paceOf(null)).toEqual({ minShot: MIN_SHOT, cueLead: 0.2, bridgeGap: 2 });
    expect(tasteMarkdown(DEFAULT_TASTE)).toContain("Not saved yet: the defaults below apply");
  });

  it("asks for nothing: a profile saved with every question left alone still counts, and says only what was given", () => {
    const blank = { ...DEFAULT_TASTE, confirmedAt: "2026-12-08", captionPunctuation: "strip" as const };
    expect(captionPunctuationOf(blank)).toBe("strip");
    expect(tasteMarkdown(blank)).toContain("Saved: (2026-12-08)");
    expect(tasteMarkdown(blank)).toContain("**Off-limits:** _(none given)_");
    expect(tastePromptBlock(blank)).not.toContain("Station:");
    expect(writerStyleLines(blank)).toEqual([]);
    expect(stationName(blank)).toBe("");
  });

  it("writes a TASTE.md with who saved it, pace, the Editor's captions and the fixed CBS rules, and no per-reel choices", () => {
    const md = tasteMarkdown(wbz);
    expect(md).toContain("Saved: Sam Lee, Social lead (2026-11-27)");
    expect(md).toContain("## Editor\n\n### Captions\n");
    expect(md).toContain("the Writer follows the station and its guardrails, and the Editor follows all of it");
    expect(md).not.toMatch(/montage.*per reel|Long holds/i);
    expect(md).toContain("Quick, 1.5 to 2.5 seconds");
    expect(md).toContain("- **Cut timing:** the same for every reel. B-roll comes in just after the word it illustrates, never before, and a face that would flash for under 2 seconds between two cutaways is covered by the first.");
    expect(md).not.toMatch(/B-roll we use|Natural sound|unaired/);
    expect(md).toContain("No minors' faces.");
    expect(md).toContain("No AI-generated footage.");
  });

  it("gives the planner the station's numbers and the cutter its pace", () => {
    const block = tastePromptBlock(wbz);
    expect(block).toContain("b-roll shots about 1.5 to 2.5 seconds");
    expect(block).toContain("Off-limits: No minors' faces.");
    // No limit on quick montages or long holds: the station isn't asked, and the planner isn't told one.
    expect(block).not.toMatch(/montage|long hold/i);
    expect(paceOf(wbz)).toEqual({ minShot: MIN_SHOT, cueLead: 0.2, bridgeGap: 2 });
  });

  it("gives the Writer the station's name, market and guardrails, and nothing about cutting", () => {
    expect(writerStyleLines(wbz)).toEqual(["Station: WBZ-TV, Boston", "Off-limits: No minors' faces."]);
    expect(writerStyleLines({ ...wbz, station: "", onBrand: "Neighborly." })).toEqual(["Market: Boston", "Off-limits: No minors' faces.", "On-brand: Neighborly."]);
    expect(writerStyleLines(null)).toEqual([]);
    expect(stationName(wbz)).toBe("WBZ-TV");
  });

  it("checks the profile a request brings from the browser", () => {
    expect(tasteFrom(null)).toBeNull();
    expect(tasteFrom("WBZ-TV")).toBeNull();
    expect(tasteFrom({ station: "WBZ-TV", offLimits: "x".repeat(5000) })).toMatchObject({ station: "WBZ-TV", offLimits: "" });
    expect(tasteFrom(wbz)).toEqual(wbz);
  });

  it("cuts every reel with the same timing and gaps, and drops the choices a reel can't make any more", () => {
    expect(paceOf(wbz)).toEqual({ minShot: MIN_SHOT, cueLead: 0.2, bridgeGap: 2 });
    // A brief saved when it still asked for cut timing, gaps and look and sound keeps only its font and logo choice.
    expect(ReelStyle.parse({ cueLead: 0.5, bridgeGap: 3, natSound: "up", stills: "static", credits: false, captionFont: "Georgia", logo: false })).toEqual({ captionFont: "Georgia", logo: false });
  });

  it("keeps caption punctuation unless a confirmed profile says to take it off", () => {
    expect(DEFAULT_TASTE.captionPunctuation).toBe("keep");
    expect(captionPunctuationOf(null)).toBe("keep");
    expect(captionPunctuationOf(wbz)).toBe("keep");
    expect(captionPunctuationOf({ ...wbz, captionPunctuation: "strip" })).toBe("strip");
    // Saved without a name or station, it still counts.
    expect(captionPunctuationOf({ ...wbz, captionPunctuation: "strip", station: "", confirmedBy: "" })).toBe("strip");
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
    // So does one saved when the page asked for a montage and long-hold limit.
    const old = parseTaste(JSON.stringify({ station: "KPIX", montage: "never", longHold: "once" }));
    expect(old).toMatchObject({ station: "KPIX" });
    expect(old).not.toHaveProperty("montage");
    expect(old).not.toHaveProperty("longHold");
  });
});
