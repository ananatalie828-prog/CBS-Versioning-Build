// The demo store must follow the same rules as the SQL functions (tests/sql).
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRepo, MemoryServiceRepo, createMemoryState, type MemoryState } from "@/lib/data/memory";
import { DEMO_PEOPLE } from "@/lib/fixtures/people";

const [riley, jordan, , sam] = DEMO_PEOPLE;
let state: MemoryState;
let asRiley: MemoryRepo, asJordan: MemoryRepo, asSam: MemoryRepo;
let story: string;

beforeEach(() => {
  state = createMemoryState();
  asRiley = new MemoryRepo(riley, state);
  asJordan = new MemoryRepo(jordan, state);
  asSam = new MemoryRepo(sam, state);
  story = [...state.stories.values()].find((s) => s.source === "chartbeat" && !state.pickups.some((p) => p.storyId === s.id))!.id;
});

describe("MemoryRepo", () => {
  it("seeds assigned stories in every state: picked up, editing, posted, plus one open", async () => {
    const statuses = (await asRiley.listActivePickups()).map((p) => p.status).sort();
    expect(statuses).toEqual(["editing", "picked_up", "picked_up", "picked_up", "posted"]);
    expect((await asRiley.getWatchlist([...state.watchlist][0].date)).length).toBe(5);
  });

  it("first claim wins; second learns who has it", async () => {
    expect((await asRiley.claim(story)).ok).toBe(true);
    expect(await asJordan.claim(story)).toMatchObject({ ok: false, error: "already_claimed", ownerName: "Riley Park" });
    expect(await asRiley.claim(story)).toMatchObject({ ok: false, error: "already_yours" });
  });

  it("concurrent claims leave exactly one owner", async () => {
    const results = await Promise.all([asRiley.claim(story), asJordan.claim(story)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("release, reclaim, and the posted lock", async () => {
    const r = await asRiley.claim(story);
    if (!r.ok) throw new Error("claim failed");
    const id = r.data.pickupId;
    expect((await asJordan.release(id)).ok).toBe(false);
    expect((await asRiley.release(id)).ok).toBe(true);
    const again = await asJordan.claim(story);
    if (!again.ok) throw new Error("reclaim failed");
    await asJordan.setStatus(again.data.pickupId, "posted");
    expect(await asJordan.release(again.data.pickupId)).toMatchObject({ ok: false, error: "posted_locked" });
    expect(await asJordan.setStatus(again.data.pickupId, "editing")).toMatchObject({ ok: false, error: "posted_locked" });
    expect(await asSam.reassign(story, riley.id)).toMatchObject({ ok: false, error: "posted_locked" });
  });

  it("only social reassigns; only the owner changes status or links", async () => {
    const r = await asRiley.claim(story);
    if (!r.ok) throw new Error();
    expect((await asJordan.reassign(story, jordan.id)).ok).toBe(false);
    expect((await asSam.setStatus(r.data.pickupId, "editing")).ok).toBe(false);
    expect((await asSam.reassign(story, jordan.id)).ok).toBe(true);
    const owner = (await asSam.listActivePickups()).find((p) => p.storyId === story)!;
    expect(owner.msjName).toBe("Jordan Lee");
    expect(await asJordan.setLinks(owner.id, { tiktok: "javascript:x" })).toMatchObject({ ok: false, error: "invalid_links" });
    expect((await asJordan.setLinks(owner.id, { tiktok: "https://tiktok.com/@wbz/1", youtube: "" })).ok).toBe(true);
  });

  it("watch list is social-only, max five, manual tone wins", async () => {
    const date = "2026-10-07";
    expect((await asRiley.saveWatchlist(date, [{ rank: 1, title: "x", url: null, angle: "", tone: "light" }])).ok).toBe(false);
    const six = Array.from({ length: 6 }, (_, i) => ({ rank: i + 1, title: `s${i}`, url: null, angle: "", tone: null }));
    expect(await asSam.saveWatchlist(date, six)).toMatchObject({ error: "invalid_entries" });
    expect((await asSam.saveWatchlist(date, [{ rank: 1, storyId: story, angle: "go", tone: "light" }])).ok).toBe(true);
    expect((await asRiley.getStory(story))!.toneSource).toBe("manual");
    await new MemoryServiceRepo(state).setAiTones([{ id: story, tone: "serious" }]);
    expect((await asRiley.getStory(story))!.tone).toBe("light");
  });

  it("re-publishing keeps a typed story and its claim", async () => {
    const date = "2026-10-07";
    await asSam.saveWatchlist(date, [{ rank: 1, title: "Bus shortage", url: null, angle: "", tone: "serious" }]);
    const id = (await asSam.getWatchlist(date))[0].storyId;
    await asRiley.claim(id);
    await asSam.saveWatchlist(date, [{ rank: 2, storyId: id, title: "Bus driver shortage", url: null, angle: "", tone: "serious" }]);
    expect((await asSam.getWatchlist(date))[0]).toMatchObject({ storyId: id, rank: 2 });
    expect((await asRiley.getStory(id))!.title).toBe("Bus driver shortage");
    expect((await asRiley.listActivePickups()).some((p) => p.storyId === id && p.msjId === riley.id)).toBe(true);
    await asSam.saveWatchlist(date, [{ rank: 1, storyId: story, title: "Hijacked", angle: "", tone: "light" }]);
    expect((await asRiley.getStory(story))!.title).not.toBe("Hijacked");
  });

  it("ranking settings are social-only and validated", async () => {
    const s = { wChartbeat: 0.5, wFit: 0.5, lightCount: 3, seriousCount: 3, feedSize: 6 };
    expect((await asRiley.saveRankingSettings(s)).ok).toBe(false);
    expect((await asSam.saveRankingSettings({ ...s, lightCount: 5 })).ok).toBe(false);
    expect((await asSam.saveRankingSettings(s)).ok).toBe(true);
    expect((await asRiley.getRankingSettings()).lightCount).toBe(3);
  });

  it("chat usage stops at the limit", async () => {
    const counts = [];
    for (let i = 0; i < 4; i++) counts.push(await asRiley.bumpChatUsage(3));
    expect(counts).toEqual([1, 2, 3, -1]);
  });

  it("never AI-tags typed-in watch-list stories", async () => {
    const typed = [...state.stories.values()].find((s) => s.source === "watchlist")!;
    expect(await new MemoryServiceRepo(state).setAiTones([{ id: typed.id, tone: "light" }])).toBe(0);
  });
});
