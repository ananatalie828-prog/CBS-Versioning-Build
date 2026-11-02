import { describe, expect, it } from "vitest";
import { orderWatchlist, rankRecommendations, type RankInput } from "@/lib/ranking";
import type { Story, Tone } from "@/lib/types";

const now = new Date("2026-10-07T14:00:00Z");
let n = 0;
function story(p: Partial<Story> & { concurrents?: number; tone?: Tone | null } = {}): Story {
  n++;
  return {
    id: p.id ?? `s${String(n).padStart(3, "0")}`,
    source: p.source ?? "chartbeat",
    url: `https://news.example.com/${n}`,
    title: p.title ?? `Story ${n}`,
    sections: p.sections ?? [],
    concurrents: p.concurrents ?? 100,
    capturedAt: p.capturedAt ?? new Date(now.getTime() - 5 * 60_000).toISOString(),
    tone: p.tone === undefined ? "serious" : p.tone,
    toneSource: p.tone === null ? null : "ai",
  };
}
function input(candidates: Story[], over: Partial<RankInput> = {}): RankInput {
  return {
    candidates,
    watchlistStoryIds: new Set(),
    claimedStoryIds: new Set(),
    beats: [],
    beatMap: { crime: ["crime"] },
    settings: { wChartbeat: 0.7, wFit: 0.3, lightCount: 2, seriousCount: 4, feedSize: 8 },
    now,
    ...over,
  };
}

describe("rankRecommendations", () => {
  it("returns nothing when there are no candidates", () => {
    expect(rankRecommendations(input([]))).toEqual([]);
  });

  it("gives a single candidate full popularity", () => {
    const [r] = rankRecommendations(input([story({ concurrents: 7 })]));
    expect(r.popularity).toBe(1);
  });

  it("gives every candidate full popularity when concurrents are equal", () => {
    const res = rankRecommendations(input([story({ concurrents: 50 }), story({ concurrents: 50 })]));
    expect(res.map((r) => r.popularity)).toEqual([1, 1]);
  });

  it("gives zero concurrents zero popularity and drops the trending reason", () => {
    const res = rankRecommendations(input([story({ concurrents: 0, id: "zero" }), story({ concurrents: 500 })]));
    const zero = res.find((r) => r.story.id === "zero")!;
    expect(zero.popularity).toBe(0);
    expect(zero.reasons).not.toContain("trending");
  });

  it("normalizes on a log scale so one viral story doesn't flatten the rest", () => {
    const res = rankRecommendations(input([story({ concurrents: 10, id: "a" }), story({ concurrents: 100, id: "b" }), story({ concurrents: 10000, id: "c" })]));
    const b = res.find((r) => r.story.id === "b")!;
    expect(b.popularity).toBeGreaterThan(0.2); // linear would be ~0.009
  });

  it("boosts stories on the MSJ's beat", () => {
    const onBeat = story({ concurrents: 100, sections: ["crime"], id: "beat" });
    const offBeat = story({ concurrents: 120, sections: ["food"], id: "off" });
    const viral = story({ concurrents: 5000, sections: ["food"], id: "viral" });
    const res = rankRecommendations(input([onBeat, offBeat, viral], { beats: ["crime"] }));
    expect(res.map((r) => r.story.id)).toEqual(["viral", "beat", "off"]);
    expect(res[1].reasons).toContain("your_beat");
  });

  it("labels any story with readers as trending, even the least-read one", () => {
    const res = rankRecommendations(input([story({ concurrents: 10 }), story({ concurrents: 900 })]));
    expect(res.every((r) => r.reasons.includes("trending"))).toBe(true);
  });

  it("treats missing sections as no beat match", () => {
    const res = rankRecommendations(input([story({ sections: [] })], { beats: ["crime"] }));
    expect(res[0].fit).toBe(0);
  });

  it("excludes watch-list stories, non-Chartbeat stories, and anything older than 12 hours", () => {
    const wl = story({ id: "wl" });
    const typed = story({ id: "typed", source: "watchlist" });
    const old = story({ id: "old", capturedAt: new Date(now.getTime() - 13 * 3600_000).toISOString() });
    const ok = story({ id: "ok" });
    const res = rankRecommendations(input([wl, typed, old, ok], { watchlistStoryIds: new Set(["wl"]) }));
    expect(res.map((r) => r.story.id)).toEqual(["ok"]);
  });

  it("fills tone quotas", () => {
    const lights = Array.from({ length: 5 }, (_, i) => story({ tone: "light", concurrents: 1000 + i }));
    const serious = Array.from({ length: 5 }, (_, i) => story({ tone: "serious", concurrents: 10 + i }));
    const res = rankRecommendations(input([...lights, ...serious], { settings: { wChartbeat: 1, wFit: 0, lightCount: 1, seriousCount: 3, feedSize: 4 } }));
    expect(res.filter((r) => r.tone === "light")).toHaveLength(1);
    expect(res.filter((r) => r.tone === "serious")).toHaveLength(3);
  });

  it("backfills from the other tone when one runs short", () => {
    const lights = [story({ tone: "light" })];
    const serious = Array.from({ length: 6 }, () => story({ tone: "serious" }));
    const res = rankRecommendations(input([...lights, ...serious], { settings: { wChartbeat: 1, wFit: 0, lightCount: 4, seriousCount: 2, feedSize: 6 } }));
    expect(res).toHaveLength(6);
    expect(res.filter((r) => r.tone === "light")).toHaveLength(1);
  });

  it("fills slots the quotas leave open with the best remaining", () => {
    const res = rankRecommendations(
      input(Array.from({ length: 10 }, (_, i) => story({ concurrents: i * 10 + 1 })), { settings: { wChartbeat: 1, wFit: 0, lightCount: 0, seriousCount: 2, feedSize: 5 } }),
    );
    expect(res).toHaveLength(5);
  });

  it("counts untagged stories as serious", () => {
    const res = rankRecommendations(input([story({ tone: null })], { settings: { wChartbeat: 1, wFit: 0, lightCount: 0, seriousCount: 1, feedSize: 1 } }));
    expect(res[0].tone).toBe("serious");
  });

  it("puts open stories before claimed ones", () => {
    const hot = story({ id: "hot", concurrents: 5000 });
    const cool = story({ id: "cool", concurrents: 50 });
    const res = rankRecommendations(input([hot, cool], { claimedStoryIds: new Set(["hot"]) }));
    expect(res.map((r) => r.story.id)).toEqual(["cool", "hot"]);
    expect(res[1].claimed).toBe(true);
  });

  it("breaks ties on concurrents, then recency", () => {
    const older = story({ id: "older", concurrents: 100, capturedAt: new Date(now.getTime() - 60 * 60_000).toISOString() });
    const newer = story({ id: "newer", concurrents: 100 });
    const res = rankRecommendations(input([older, newer], { settings: { wChartbeat: 0, wFit: 1, lightCount: 0, seriousCount: 0, feedSize: 2 } }));
    expect(res.map((r) => r.story.id)).toEqual(["newer", "older"]);
  });
});

describe("orderWatchlist", () => {
  it("keeps rank order with open items first", () => {
    const out = orderWatchlist([
      { rank: 1, claimed: true },
      { rank: 2, claimed: false },
      { rank: 3, claimed: false },
    ]);
    expect(out.map((x) => x.rank)).toEqual([2, 3, 1]);
  });
});
