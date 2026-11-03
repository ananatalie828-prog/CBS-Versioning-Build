import { describe, expect, it } from "vitest";
import { POSTING_RULES, RuleFileSchema, suggestAccounts } from "@/lib/posting-rules";
import { buildPiecePrompt, piecesFor, SCRIPT_PLACEHOLDER } from "@/lib/pieces";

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
    const insta = suggestAccounts({ tone: "light", sections: [], onWatchlist: true }).filter((a) => a.platform === "instagram");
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
