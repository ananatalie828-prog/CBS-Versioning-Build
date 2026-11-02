import { describe, expect, it } from "vitest";
import { POSTING_RULES, RuleFileSchema, suggestAccounts } from "@/lib/posting-rules";
import { buildSteps } from "@/lib/posting-steps";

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

  it("builds one posting step per suggested account, bracketed by prep and wrap-up", () => {
    const accts = suggestAccounts({ tone: "light", sections: [], onWatchlist: true });
    const steps = buildSteps(accts);
    expect(steps[0].id).toBe("shoot");
    expect(steps.at(-1)!.id).toBe("wrap");
    expect(steps.filter((s) => s.kind === "post")).toHaveLength(accts.length);
  });
});
