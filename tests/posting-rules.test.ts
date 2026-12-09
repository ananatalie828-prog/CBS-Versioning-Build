import { describe, expect, it } from "vitest";
import { POSTING_RULES, RuleFileSchema, suggestAccounts } from "@/lib/posting-rules";
import { buildPiecePrompt, piecesFor, SCRIPT_PLACEHOLDER } from "@/lib/pieces";
import { excludedFrameworks, frameworksFor, HOOK_FRAMEWORKS } from "@/lib/hooks";
import { pieceById, REVIEW_LINE } from "@/lib/pieces";
import { StationTaste } from "@/lib/station-taste";
import { newStoryInput, parseStoryInput, planFor, storyPieces, topicsFromSections, type StoryInput } from "@/lib/story-input";

describe("posting rules", () => {
  it("the shipped rule file is valid", () => {
    expect(RuleFileSchema.safeParse(POSTING_RULES).success).toBe(true);
  });

  it("reach first: every story goes to TikTok, Instagram, YouTube Shorts and Facebook, in that order", () => {
    const ids = suggestAccounts({ tone: "serious", sections: [], onWatchlist: false }).map((a) => a.id);
    expect(ids.slice(0, 4)).toEqual(["station_tiktok", "instagram_collab", "station_youtube_shorts", "station_facebook"]);
  });

  it("hard news gets YouTube and X, not reporter TikTok", () => {
    const ids = suggestAccounts({ tone: "serious", sections: ["crime"], onWatchlist: false }).map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(["station_facebook", "station_youtube", "station_x"]));
    expect(ids).not.toContain("reporter_tiktok");
  });

  it("untagged counts as serious; no duplicates", () => {
    const list = suggestAccounts({ tone: null, sections: ["crime"], onWatchlist: true });
    expect(list.map((a) => a.id)).toContain("station_x");
    expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
  });

  it("rejects a rule that names an unknown account", () => {
    const bad = { ...POSTING_RULES, rules: [{ ...POSTING_RULES.rules[0], accounts: ["nope"] }] };
    expect(RuleFileSchema.safeParse(bad).success).toBe(false);
  });

  it("asks a light story for a selfie video and a hard-news story for the aired package on YouTube and an X post", () => {
    const pieces = (tone: "light" | "serious", sections: string[] = []) => {
      const accts = suggestAccounts({ tone, sections, onWatchlist: false });
      return piecesFor([...new Set(accts.map((a) => a.platform))], accts.some((a) => a.owner === "reporter" || a.collab)).map((p) => p.def.id);
    };
    expect(pieces("light")).toEqual(["hooks", "vertical_video", "selfie_video", "captions"]);
    expect(pieces("serious", ["crime"])).toEqual(["hooks", "vertical_video", "selfie_video", "youtube_video", "captions", "x_post"]);
  });

  it("posts to Instagram once, as a station post with the reporter as collaborator", () => {
    const insta = suggestAccounts({ tone: "light", sections: [], onWatchlist: false, onCamera: true, strongVisuals: true }).filter((a) => a.platform === "instagram");
    expect(insta).toHaveLength(1);
    expect(insta[0]).toMatchObject({ owner: "station", collab: true });
  });

  it("builds a prompt that carries only what the MSJ pasted", () => {
    const [{ def, platforms }] = piecesFor(["facebook", "tiktok"], false).filter((p) => p.def.id === "captions");
    const empty = buildPiecePrompt(def, platforms, "");
    expect(empty).toContain(SCRIPT_PLACEHOLDER);
    expect(empty).toContain("Facebook: news first");
    expect(empty).not.toContain("Instagram:");
    expect(buildPiecePrompt(def, platforms, "The mayor said yes.")).toContain("The mayor said yes.");
  });

});

describe("the story an MSJ describes", () => {
  const ids = (s: StoryInput) => planFor(s).accounts.map((a) => a.id);
  const pieces = (s: StoryInput) => planFor(s).pieces.map((p) => p.def.id);

  it("starts every story on the reach platforms, before any answers", () => {
    expect(ids(newStoryInput())).toEqual(["station_tiktok", "instagram_collab", "station_youtube_shorts", "station_facebook"]);
  });

  it("tone and topic decide the platforms: light goes to Instagram and TikTok, crime adds X", () => {
    expect(ids(newStoryInput({ tone: "light" }))).toEqual(expect.arrayContaining(["instagram_collab", "station_tiktok", "reporter_tiktok"]));
    expect(ids(newStoryInput({ tone: "serious", topics: ["crime"] }))).toEqual(expect.arrayContaining(["station_youtube", "station_x"]));
  });

  it("no YouTube long-form: only serious stories get the YouTube video; strong visuals add an Instagram carousel", () => {
    const light = newStoryInput({ tone: "light" });
    expect(pieces(light)).not.toContain("youtube_video");
    expect(pieces({ ...light, longMaterial: true })).not.toContain("youtube_video");
    expect(pieces(newStoryInput({ tone: "serious" }))).toContain("youtube_video");
    expect(pieces(light)).not.toContain("carousel");
    expect(pieces({ ...light, strongVisuals: true })).toContain("carousel");
  });

  it("the selfie debrief is the default; a reporter who says no gets no personal account and no selfie video", () => {
    const light = newStoryInput({ tone: "light" });
    expect(pieces(light)).toContain("selfie_video");
    expect(pieces(newStoryInput({ tone: "serious" }))).toContain("selfie_video");
    expect(storyPieces(newStoryInput({ platforms: ["tiktok"] })).map((p) => p.def.id)).toContain("selfie_video");
    expect(storyPieces(newStoryInput({ platforms: ["tiktok"], onCamera: false })).map((p) => p.def.id)).not.toContain("selfie_video");
    const offCamera = { ...light, onCamera: false };
    expect(ids(offCamera)).not.toContain("reporter_tiktok");
    expect(pieces(offCamera)).not.toContain("selfie_video");
    // Saying yes adds the reporter's account even on a serious story.
    expect(ids(newStoryInput({ tone: "serious", onCamera: true }))).toContain("reporter_tiktok");
  });

  it("maps Chartbeat sections to topics", () => {
    expect(topicsFromSections(["local-news", "crime"])).toEqual(["crime"]);
    expect(topicsFromSections(["transportation", "politics"])).toEqual(["weather", "politics"]);
  });

  it("reads back a stored story and drops anything malformed", () => {
    const s = newStoryInput({ title: "Pumpkin regatta", tone: "light", topics: ["community"], onCamera: true });
    expect(parseStoryInput(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(parseStoryInput({ id: "x", title: "t", tone: "loud", topics: ["nope"], onCamera: "yes" })).toMatchObject({ tone: null, topics: [], onCamera: null });
    expect(parseStoryInput("junk")).toBeNull();
  });
});

describe("before a tone is picked", () => {
  it("shows only the every-story accounts, not the hard-news extras", () => {
    const ids = planFor(newStoryInput()).accounts.map((a) => a.id);
    expect(ids).toEqual(["station_tiktok", "instagram_collab", "station_youtube_shorts", "station_facebook"]);
    expect(planFor(newStoryInput({ topics: ["crime"] })).accounts.map((a) => a.id)).toContain("station_x");
  });
});

describe("hooks follow the story's tone (hook-creator + prompt coach)", () => {
  const ids = (t: "light" | "serious" | null) => frameworksFor(t).map((f) => f.id);

  it("serious stories get only plain, fact-first hooks; light stories add curiosity, contrarian and pattern-break", () => {
    expect(ids("serious")).not.toEqual(expect.arrayContaining(["curiosity_gap"]));
    for (const id of ["curiosity_gap", "contrarian", "pattern_break"]) {
      expect(ids("serious")).not.toContain(id);
      expect(ids("light")).toContain(id);
    }
    expect(ids("serious")).toEqual(expect.arrayContaining(["result_first", "soundbite", "real_question", "specific_number"]));
    expect(ids(null)).toEqual(ids("serious"));
    expect(ids("light")).toHaveLength(HOOK_FRAMEWORKS.length);
  });

  it("a serious story's prompt lists the allowed hooks, names the excluded ones, and states the tone rule", () => {
    const def = pieceById("vertical_video")!;
    const p = buildPiecePrompt(def, ["tiktok"], "The council voted 7-2 on Tuesday.", "serious");
    expect(p).toContain("write 3 hook options");
    expect(p).toContain("- Result first:");
    expect(p).not.toContain("- Curiosity gap:");
    expect(p).toMatch(/Don't use these for this story's tone: .*Curiosity gap/);
    expect(p).toContain("No jokes, no suspense teasers");
    const light = buildPiecePrompt(def, ["tiktok"], "A dog walked 40 miles home.", "light");
    expect(light).toContain("- Curiosity gap:");
    expect(light).not.toContain("Don't use these");
    expect(excludedFrameworks("light")).toEqual([]);
  });

  it("every prompt follows the prompt coach: role, material, fact rule, review line; nothing but the pasted text", () => {
    const def = pieceById("captions")!;
    const p = buildPiecePrompt(def, ["facebook"], "The mayor said yes.", "light");
    expect(p.startsWith("You are a social media editor for a local CBS station.")).toBe(true);
    expect(p).toContain("Here is my material:\nThe mayor said yes.");
    expect(p).toContain("Write [CHECK: what's missing]");
    expect(p.trim().endsWith(REVIEW_LINE)).toBe(true);
  });

  it("writes as the station when it has saved a style, and leaves the placeholders when it hasn't", () => {
    const def = pieceById("captions")!;
    const station = StationTaste.parse({ station: "WBZ-TV", market: "Boston", offLimits: "No crime-scene victims.", onBrand: "Neighborly, local first." });
    const p = buildPiecePrompt(def, ["facebook"], "The mayor said yes.", "light", station);
    expect(p.startsWith("You are a social media editor for WBZ-TV, a local CBS station.")).toBe(true);
    expect(p).toContain("My station's style (from its TASTE.md). Follow it for voice and what to leave out; it never adds facts:\n- Station: WBZ-TV, Boston\n- Off-limits: No crime-scene victims.\n- On-brand: Neighborly, local first.");
    expect(p).toContain('"Full story at [TIME] on WBZ-TV"');
    expect(p).toContain("on-brand for WBZ-TV.");
    // Cutting choices are the Editor's, not the Writer's.
    expect(p).not.toMatch(/Pace|Punctuation/);
    const none = buildPiecePrompt(def, ["facebook"], "The mayor said yes.", "light", null);
    expect(none).toBe(buildPiecePrompt(def, ["facebook"], "The mayor said yes.", "light"));
    expect(none).toContain('"Full story at [TIME] on [STATION]"');
    expect(none).not.toContain("My station's style");
  });

  it("every story gets the 10-option Hook options piece", () => {
    const hooks = pieceById("hooks")!;
    expect(hooks.hookCount).toBe(10);
    expect(buildPiecePrompt(hooks, ["facebook"], "", "serious")).toContain("Top 3 to test");
    expect(planFor(newStoryInput()).pieces[0].def.id).toBe("hooks");
  });
});
