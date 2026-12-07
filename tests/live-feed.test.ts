import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRepo, createMemoryState, resetMemoryState, memoryState } from "@/lib/data/memory";
import { buildHomeView } from "@/lib/feed";

const page = (slug: string, people: number, sections: string[]) => ({
  path: `/boston/news/${slug}/`,
  host: "cbsnews.com",
  title: slug.replace(/-/g, " "),
  sections: [...sections, "edition-boston", "page-news-item"],
  stats: { people, type: "Article" },
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetMemoryState();
});

describe("live Chartbeat feed on a fresh server instance", () => {
  it("shows the real stories on the very first page view", async () => {
    vi.stubEnv("CHARTBEAT_PARTNER", "test");
    const body = { pages: [page("wind-closes-290", 40, ["bos-weather"]), page("patriots-win", 6, ["bos-sports"])] };
    // A slow response, so the page's parallel reads overlap the pull.
    vi.stubGlobal("fetch", vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 30));
      return new Response(JSON.stringify(body), { status: 200 });
    }));
    resetMemoryState(createMemoryState());
    const view = await buildHomeView(new MemoryRepo({ id: "x", email: "", name: "", role: "msj", beats: [] }, memoryState()));
    expect(view.state).toBe("ok");
    expect(view.chartbeat.map((s) => s.url)).toEqual([
      "https://www.cbsnews.com/boston/news/wind-closes-290",
      "https://www.cbsnews.com/boston/news/patriots-win",
    ]);
    expect(view.chartbeat.some((s) => (s.url ?? "").includes("example.com"))).toBe(false);
  });
});
