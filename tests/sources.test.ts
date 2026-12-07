import { describe, expect, it, vi } from "vitest";
import { cbsProxySource, chartbeatSource, parseTopPages } from "@/lib/sources/chartbeat";
import { toneForSections } from "@/lib/tone-map";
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

// Trimmed from a real edition-boston response (Dec 7).
const proxySample = {
  pages: [
    { path: "/boston/news/new-england-patriots-buffalo-bills/", host: "cbsnews.com", title: "Patriots beat the Bills", sections: ["bos-new-england-patriots", "bos-sports", "edition-boston", "page-news-item"], stats: { people: 6, type: "Article" } },
    { path: "/boston/news/lynn-massachusetts-house-fire-firefighter/", host: "cbsnews.com", title: "Lynn house fire", sections: ["bos-local", "bos-local-news", "bos-lynn-news", "bos-syndicated-local", "edition-boston", "page-news-item"], stats: { people: 3, type: "Article" } },
    { path: "/boston/local-news/business/", host: "cbsnews.com", title: "Business", sections: ["bos-local-news", "bos-local-news-business", "edition-boston", "page-topic-door"], stats: { people: 1, type: "Article" } },
    { path: "/boston/", host: "cbsnews.com", title: "CBS Boston", sections: ["edition-boston", "page-front-door"], stats: { people: 28, type: "LandingPage" } },
  ],
};

describe("cbsProxySource", () => {
  it("sends the partner header and the edition, keeps stories, drops section fronts", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(proxySample), { status: 200 }));
    const out = await cbsProxySource({ partner: "p", section: "edition-boston", limit: 25, fetchImpl }).fetchStories();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/^https:\/\/www\.cbsnews\.com\/trending-api\/toppages\/\?/);
    expect(url).toContain("section=edition-boston");
    expect(url).toContain("limit=25");
    expect((init.headers as Record<string, string>)["X-Partner"]).toBe("p");
    expect(out.map((s) => s.url)).toEqual([
      "https://www.cbsnews.com/boston/news/new-england-patriots-buffalo-bills",
      "https://www.cbsnews.com/boston/news/lynn-massachusetts-house-fire-firefighter",
    ]);
  });

  it("drops structural sections so a sports story isn't tagged serious", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(proxySample), { status: 200 }));
    const [patriots, fire] = await cbsProxySource({ partner: "p", section: "edition-boston", fetchImpl }).fetchStories();
    expect(patriots.sections).toEqual(["bos-new-england-patriots", "bos-sports"]);
    expect(toneForSections(patriots.sections)).toBe("light");
    expect(fire.sections).toEqual([]);
    expect(toneForSections(fire.sections)).toBeNull(); // the MSJ picks
  });

  it("throws on an error status", async () => {
    const fetchImpl = vi.fn(async () => new Response("no", { status: 403 }));
    await expect(cbsProxySource({ partner: "p", section: "edition-boston", fetchImpl }).fetchStories()).rejects.toThrow(/403/);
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
