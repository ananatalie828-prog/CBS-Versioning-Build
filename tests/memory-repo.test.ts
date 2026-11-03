// The demo store must follow the same rules as the SQL functions (tests/sql).
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRepo, MemoryServiceRepo, createMemoryState, type MemoryState } from "@/lib/data/memory";
import { DEMO_PEOPLE } from "@/lib/fixtures/people";
import { stationDate } from "@/lib/time";

const person = (name: string) => DEMO_PEOPLE.find((p) => p.name.startsWith(name))!;
const [riley, jordan, casey, sam] = [person("Riley"), person("Jordan"), person("Casey"), person("Sam")];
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
  it("seeds assigned stories in every state and an empty editorial list for the social team to type in", async () => {
    const statuses = (await asRiley.listActivePickups()).map((p) => p.status).sort();
    expect(statuses).toEqual(["editing", "picked_up", "posted"]);
    expect(state.watchlist).toEqual([]);
    expect([...state.stories.values()].every((s) => s.source === "chartbeat")).toBe(true);
  });

  it("caps an MSJ at two assignments a day", async () => {
    const open = [...state.stories.values()].filter((s) => !state.pickups.some((p) => p.storyId === s.id)).map((s) => s.id);
    // Casey starts with one (posted) story today.
    expect((await asSam.reassign(open[0], casey.id)).ok).toBe(true);
    expect(await asSam.reassign(open[1], casey.id)).toMatchObject({ ok: false, error: "msj_full" });
    // Reassigning the same story to the same person is a no-op, not a third.
    expect((await asSam.reassign(open[0], casey.id)).ok).toBe(true);
    // Unassigning frees a slot.
    const pickup = (await asSam.listActivePickups()).find((p) => p.storyId === open[0])!;
    expect((await asSam.release(pickup.id)).ok).toBe(true);
    expect((await asSam.reassign(open[1], casey.id)).ok).toBe(true);
  });

  it("b-roll notes: any MSJ sends, the social team sees all and resolves, an MSJ sees only their own", async () => {
    expect(await asRiley.flagBroll(story, "   ")).toMatchObject({ ok: false, error: "invalid_input" });
    expect((await asRiley.flagBroll(story, "Drone shot at 0:45")).ok).toBe(true);
    const forSam = await asSam.listBrollFlags();
    expect(forSam.map((f) => f.msjName)).toContain("Riley Park");
    expect((await asJordan.listBrollFlags()).every((f) => f.msjId === jordan.id)).toBe(true);
    const mine = forSam.find((f) => f.msjId === riley.id)!;
    expect((await asRiley.resolveBrollFlag(mine.id)).ok).toBe(false);
    expect((await asSam.resolveBrollFlag(mine.id)).ok).toBe(true);
    expect((await asSam.listBrollFlags()).some((f) => f.id === mine.id)).toBe(false);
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

  it("editorial list is social-only, max twenty, manual tone wins", async () => {
    const date = "2026-10-07";
    expect((await asRiley.saveWatchlist(date, [{ rank: 1, title: "x", url: null, angle: "", tone: "light" }])).ok).toBe(false);
    const six = Array.from({ length: 21 }, (_, i) => ({ rank: i + 1, title: `s${i}`, url: null, angle: "", tone: null }));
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

  it("keeps deleted editorial stories for the social team to recover", async () => {
    const date = stationDate();
    expect((await asSam.saveWatchlist(date, [{ rank: 1, title: "Apple-picking season opens", url: null, angle: "POV shot", tone: "light" }])).ok).toBe(true);
    const [item] = await asSam.getWatchlist(date);
    expect(await asRiley.rememberRemovedWriteIn(date, item.storyId, item.angle)).toMatchObject({ ok: false, error: "forbidden" });
    expect((await asSam.rememberRemovedWriteIn(date, item.storyId, item.angle)).ok).toBe(true);
    expect((await asSam.rememberRemovedWriteIn(date, item.storyId, item.angle)).ok).toBe(true); // no duplicates
    expect(await asSam.listRemovedWriteIns(date)).toMatchObject([{ storyId: item.storyId, angle: "POV shot" }]);
    expect(await asRiley.listRemovedWriteIns(date)).toEqual([]);
    expect((await asSam.forgetRemovedWriteIn(date, item.storyId)).ok).toBe(true);
    expect(await asSam.listRemovedWriteIns(date)).toEqual([]);
  });

  it("never AI-tags typed-in watch-list stories", async () => {
    const date = stationDate();
    expect((await asSam.saveWatchlist(date, [{ rank: 1, title: "Apple-picking season opens", url: null, angle: "", tone: null }])).ok).toBe(true);
    const typed = [...state.stories.values()].find((s) => s.source === "watchlist")!;
    expect(await new MemoryServiceRepo(state).setAiTones([{ id: typed.id, tone: "light" }])).toBe(0);
  });
});
