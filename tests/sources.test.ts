import { describe, expect, it, vi } from "vitest";
import { chartbeatSource, parseTopPages } from "@/lib/sources/chartbeat";
import { fixtureSource } from "@/lib/sources/fixture";
import { FIXTURE_STORIES } from "@/lib/fixtures/stories";

const sample = {
  pages: [
    { path: "example.com/boston/news/fire/", title: " Fire overnight ", sections: ["Crime"], stats: { people: 120, type: "Article" } },
    { path: "example.com/boston/", title: "Boston home", sections: [], stats: { people: 900, type: "LandingPage" } },
    { path: "example.com/boston/news/no-title", title: "", stats: { people: 3 } },
    { nope: true },
    { path: "example.com/boston/news/untyped", title: "No type field", stats: { people: 4 } },
  ],
};

describe("parseTopPages", () => {
  it("keeps articles, normalizes URLs and sections, skips junk", () => {
    expect(parseTopPages(sample, "example.com")).toEqual([
      { url: "https://example.com/boston/news/fire", title: "Fire overnight", sections: ["crime"], concurrents: 120 },
      { url: "https://example.com/boston/news/untyped", title: "No type field", sections: [], concurrents: 4 },
    ]);
  });
});

describe("chartbeatSource", () => {
  it("sends the key as a header, never in the URL", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(sample), { status: 200 }));
    const src = chartbeatSource({ apiKey: "secret", host: "example.com", limit: 10, fetchImpl });
    await src.fetchStories();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("host=example.com");
    expect(url).toContain("types=1");
    expect(url).not.toContain("secret");
    expect((init.headers as Record<string, string>)["X-CB-AK"]).toBe("secret");
  });

  it("throws on an error status", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 403 }));
    await expect(chartbeatSource({ apiKey: "k", host: "h.com", fetchImpl }).fetchStories()).rejects.toThrow(/403/);
  });
});

describe("fixtureSource", () => {
  it("returns every fake story with jittered counts and no tone", async () => {
    const out = await fixtureSource(() => 0.5).fetchStories();
    expect(out).toHaveLength(FIXTURE_STORIES.length);
    expect(out.every((s) => !("tone" in s))).toBe(true);
    expect(out.every((s) => s.url.startsWith("https://news.example.com/"))).toBe(true);
  });
});
