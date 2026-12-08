import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { cleanHeadline, fetchPublishedStory, paragraphs, parsePublishedStory } from "@/lib/published-story";
import { MemoryRepo, createMemoryState, memoryState, resetMemoryState } from "@/lib/data/memory";
import { MemoryServiceRepo, chartbeatStoryId } from "@/lib/data/memory";
import { chartbeatSeed } from "@/lib/feed";

const html = readFileSync(path.join(import.meta.dirname, "fixtures-html/cbs-article.html"), "utf8");

describe("parsePublishedStory", () => {
  it("reads the headline, summary and text from a real CBS Boston page", () => {
    const s = parsePublishedStory(html)!;
    expect(s.headline).toBe("21 pilot whales die in mass stranding on Cape Cod");
    expect(s.description).toMatch(/pilot whales are dead/);
    expect(s.body.startsWith("Twenty-one long-finned pilot whales are dead")).toBe(true);
    expect(s.body).toContain("over the weekend.\n\nThe International Fund");
  });

  it("returns null without a NewsArticle", () => {
    expect(parsePublishedStory("<html></html>")).toBeNull();
  });
});

describe("text cleanup", () => {
  it("splits run-together paragraphs but not abbreviations", () => {
    expect(paragraphs("It rained.The U.S. Army came. 5%.Then &amp; more")).toBe("It rained.\n\nThe U.S. Army came. 5%.\n\nThen & more");
  });
  it("drops the site name from titles", () => {
    expect(cleanHeadline("Patriots beat Bills - CBS Boston")).toBe("Patriots beat Bills");
    expect(cleanHeadline("No suffix here")).toBe("No suffix here");
  });
});

describe("fetchPublishedStory", () => {
  it("only fetches www.cbsnews.com", async () => {
    const f = vi.fn();
    expect(await fetchPublishedStory("https://evil.example.com/x", f as unknown as typeof fetch)).toBeNull();
    expect(await fetchPublishedStory("http://www.cbsnews.com/x", f as unknown as typeof fetch)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});

describe("chartbeatSeed", () => {
  it("pre-fills headline, tone, topics, platforms and the published text", async () => {
    resetMemoryState(createMemoryState());
    const svc = new MemoryServiceRepo(memoryState());
    await svc.ingestChartbeat([{ url: "https://www.cbsnews.com/boston/news/pilot-whale-seed-test", title: "Whales - CBS Boston", sections: ["bos-weather"], concurrents: 9 }]);
    const repo = new MemoryRepo({ id: "x", email: "", name: "", role: "msj", beats: [] });
    const story = (await repo.listRecentChartbeat("1970-01-01")).find((s) => (s.url ?? "").endsWith("pilot-whale-seed-test"))!;
    const fetchImpl = vi.fn(async () => new Response(html, { status: 200 }));
    const seed = (await chartbeatSeed(repo, story.id, fetchImpl as unknown as typeof fetch))!;
    expect(seed.source).toBe("chartbeat");
    expect(seed.title).toBe("21 pilot whales die in mass stranding on Cape Cod");
    expect(seed.topics).toEqual(["weather"]);
    expect(seed.script.startsWith("Twenty-one long-finned pilot whales")).toBe(true);
    expect(seed.platforms.length).toBeGreaterThan(0);
    expect(seed.platforms.every((p) => ["instagram", "tiktok", "youtube_shorts", "facebook"].includes(p))).toBe(true);
    expect(seed.suggestedPlatforms).toEqual(seed.platforms);
    expect(seed.lengthS).toBe(30);
    // What the MSJ has isn't something Chartbeat knows.
    expect(seed.material).toBeNull();
    resetMemoryState();
  });

  it("resolves on another server instance that never drew the Home list", async () => {
    const story = { url: "https://www.cbsnews.com/boston/news/cross-instance-seed", title: "Two instances", sections: ["bos-news"], concurrents: 5 };
    // Instance A draws Home and links to the story's ID.
    const a = createMemoryState();
    await new MemoryServiceRepo(a).ingestChartbeat([story]);
    const linked = [...a.stories.values()][0].id;
    // Instance B has its own store; the same URL gives the same ID.
    const b = createMemoryState();
    await new MemoryServiceRepo(b).ingestChartbeat([story]);
    expect([...b.stories.values()][0].id).toBe(linked);
    expect(chartbeatStoryId(story.url)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
