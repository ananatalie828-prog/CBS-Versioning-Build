import { describe, expect, it } from "vitest";
import { POSTING_RULES, RuleFileSchema, suggestAccounts } from "@/lib/posting-rules";
import { buildPiecePrompt, piecesFor, SCRIPT_PLACEHOLDER } from "@/lib/pieces";
import { newStoryInput, parseStoryInput, planFor, topicsFromSections, type StoryInput } from "@/lib/story-input";

describe("posting rules", () => {
  it("the shipped rule file is valid", () => {
    expect(RuleFileSchema.safeParse(POSTING_RULES).success).toBe(true);
  });

  it("every story goes to the paying platforms first", () => {
    const ids = suggestAccounts({ tone: "light", sections: [], onWatchlist: false }).map((a) => a.id);
    expect(ids.slice(0, 1)).toEqual(["station_facebook"]);
    expect(ids).toContain("station_youtube_shorts");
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

  it("asks a light story for a selfie video and a hard-news story for a YouTube cut and an X post", () => {
    const pieces = (tone: "light" | "serious", sections: string[] = []) => {
      const accts = suggestAccounts({ tone, sections, onWatchlist: false });
      return piecesFor([...new Set(accts.map((a) => a.platform))], accts.some((a) => a.owner === "reporter")).map((p) => p.def.id);
    };
    expect(pieces("light")).toEqual(["vertical_video", "selfie_video", "captions"]);
    expect(pieces("serious", ["crime"])).toEqual(["vertical_video", "youtube_video", "captions", "x_post"]);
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

  it("starts every story on the paying platforms, before any answers", () => {
    expect(ids(newStoryInput())).toEqual(expect.arrayContaining(["station_facebook", "station_youtube_shorts"]));
  });

  it("tone and topic decide the platforms: light goes to Instagram and TikTok, crime adds X", () => {
    expect(ids(newStoryInput({ tone: "light" }))).toEqual(expect.arrayContaining(["instagram_collab", "station_tiktok", "reporter_tiktok"]));
    expect(ids(newStoryInput({ tone: "serious", topics: ["crime"] }))).toEqual(expect.arrayContaining(["station_youtube", "station_x"]));
  });

  it("a long interview adds the YouTube video; strong visuals add an Instagram carousel", () => {
    const light = newStoryInput({ tone: "light" });
    expect(pieces(light)).not.toContain("youtube_video");
    expect(pieces({ ...light, longMaterial: true })).toContain("youtube_video");
    expect(pieces(light)).not.toContain("carousel");
    expect(pieces({ ...light, strongVisuals: true })).toContain("carousel");
  });

  it("a reporter who won't be on camera gets no personal account and no selfie video", () => {
    const light = newStoryInput({ tone: "light" });
    expect(pieces(light)).toContain("selfie_video");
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
  it("shows only the always-on platforms, not the hard-news extras", () => {
    const ids = planFor(newStoryInput()).accounts.map((a) => a.id);
    expect(ids).toEqual(["station_facebook", "station_youtube_shorts"]);
    expect(planFor(newStoryInput({ topics: ["crime"] })).accounts.map((a) => a.id)).toContain("station_x");
  });
});
