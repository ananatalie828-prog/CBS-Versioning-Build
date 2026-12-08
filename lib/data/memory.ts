// In-memory store for demo mode and local development. Mirrors the rules in
// supabase/migrations (claim/release/status/links/watch list/ranking). State
// lives on globalThis so it survives hot reloads; it resets on server restart
// and is per-instance on serverless, so it is never the pilot's store.
import { DEMO_PEOPLE } from "../fixtures/people";
import { BEAT_SECTION_MAP, DEFAULT_RANKING, TOOL_LINKS } from "../fixtures/reference";
import { FIXTURE_STORIES } from "../fixtures/stories";
import { activeSource, isLiveSource } from "../sources";
import { mapTones } from "../tone-map";
import { stationDate } from "../time";
import type {
  ActionResult,
  BrollFlag,
  IncomingStory,
  Pickup,
  PickupStatus,
  PlatformLinks,
  Profile,
  RankingSettings,
  RemovedWriteIn,
  Story,
  Tone,
  ToolLink,
  WatchlistItem,
} from "../types";
import { MAX_ASSIGNMENTS } from "../types";
import type { RankingSettingsInput, Repo, ServiceRepo, WatchlistEntryInput } from "./repo";
import { MAX_BROLL_CHARS, validateLinks, validateRankingSettings, validateWatchlistEntries } from "./validate";

interface PickupRow {
  id: string;
  storyId: string;
  msjId: string;
  status: PickupStatus;
  platformLinks: PlatformLinks;
  claimedAt: string;
  releasedAt: string | null;
}

interface PickupEvent {
  pickupId: string;
  actorId: string;
  event: "claim" | "release" | "reassign" | "status" | "links";
  at: string;
}

export interface MemoryState {
  profiles: Map<string, Profile>;
  stories: Map<string, Story>;
  watchlist: WatchlistItem[];
  pickups: PickupRow[];
  events: PickupEvent[];
  ranking: RankingSettings[];
  toolLinks: ToolLink[];
  chatLog: { question: string; citedPage: string | null; at: string }[];
  brollFlags: Omit<BrollFlag, "msjName">[];
  removedWriteIns: (RemovedWriteIn & { date: string })[];
  chatUsage: Map<string, number>;
  lastIngestAt: number;
  /** The pull in progress, so every read in the same page view waits for it. */
  ingesting?: Promise<void>;
}

const INGEST_EVERY_MS = 10 * 60 * 1000;
const uuid = () => crypto.randomUUID();
/**
 * A Chartbeat story's ID, from its URL. On Vercel each server instance keeps
 * its own store, so a random ID made by the instance that drew Home wouldn't
 * resolve on the one that opens /start?from=…; this one does.
 */
export function chartbeatStoryId(url: string): string {
  // FNV-1a, four lanes, to fill a v4-shaped UUID. Not for security, only agreement.
  const lanes = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b].map((seed) => {
    let h = seed >>> 0;
    for (let i = 0; i < url.length; i++) h = Math.imul(h ^ url.charCodeAt(i), 0x01000193) >>> 0;
    return h.toString(16).padStart(8, "0");
  });
  const hex = lanes.join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
const nowIso = () => new Date().toISOString();

export function createMemoryState(now = new Date()): MemoryState {
  // Fixed IDs for the seed: on Vercel each server instance builds its own
  // demo store, and a story link made by one must resolve on the others.
  let seq = 0;
  const seedId = () => `00000000-0000-4000-a000-${(++seq).toString(16).padStart(12, "0")}`;
  const state: MemoryState = {
    profiles: new Map(DEMO_PEOPLE.map((p) => [p.id, { ...p, beats: [...p.beats] }])),
    stories: new Map(),
    watchlist: [],
    pickups: [],
    events: [],
    ranking: [{ ...DEFAULT_RANKING, effectiveAt: now.toISOString() }],
    toolLinks: TOOL_LINKS.map((t) => ({ ...t, id: seedId() })),
    chatLog: [],
    brollFlags: [],
    removedWriteIns: [],
    chatUsage: new Map(),
    lastIngestAt: 0,
  };

  // Fake trending stories, tagged as if the AI tagger had run. With real
  // Chartbeat data configured they're still seeded (the demo assignments point
  // at them) but dated outside the feed's window, and the first visit pulls
  // the real list straight away.
  const live = isLiveSource();
  const fixtureCapturedAt = live ? new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString() : now.toISOString();
  const ids: string[] = [];
  for (const s of FIXTURE_STORIES) {
    const id = seedId();
    ids.push(id);
    state.stories.set(id, {
      id,
      source: "chartbeat",
      url: s.url,
      title: s.title,
      sections: s.sections,
      concurrents: s.concurrents,
      capturedAt: fixtureCapturedAt,
      tone: s.tone,
      toneSource: "ai",
    });
  }
  state.lastIngestAt = live ? 0 : now.getTime();

  // The editorial-meeting list starts empty: the social team types it in each
  // morning. Nothing feeds it.

  // The social team assigns stories after the morning meeting (max 2 per MSJ
  // a day). Riley has the pumpkin regatta, Jordan is editing the seaweed story
  // with Facebook posted, Casey posted the rescue dog, and the rest are open.
  const [riley, jordan, casey] = DEMO_PEOPLE.filter((p) => p.role === "msj").map((p) => p.id);
  const row = (storyId: string, msjId: string, status: PickupRow["status"] = "picked_up", platformLinks: PickupRow["platformLinks"] = {}): PickupRow => ({
    id: seedId(),
    storyId,
    msjId,
    status,
    platformLinks,
    claimedAt: now.toISOString(),
    releasedAt: null,
  });
  state.pickups.push(
    row(ids[11], riley),
    row(ids[0], jordan, "editing", { facebook: "https://www.facebook.com/EXAMPLE" }),
    row(ids[8], casey, "posted", { facebook: "https://www.facebook.com/EXAMPLE2", instagram: "https://www.instagram.com/p/EXAMPLE" }),
  );
  state.brollFlags.push({
    id: seedId(),
    storyId: ids[0],
    msjId: jordan,
    message: "Drone pass over the whole beach at 0:45 and two kids building a seaweed 'monster' (Mimir: SEAWEED_RAW_02). Could be its own Reel.",
    createdAt: now.toISOString(),
    resolvedAt: null,
  });
  return state;
}

const globalStore = globalThis as unknown as { __msjMemoryState?: MemoryState };
export function memoryState(): MemoryState {
  globalStore.__msjMemoryState ??= createMemoryState();
  return globalStore.__msjMemoryState;
}
/** Test helper: start over. */
export function resetMemoryState(state?: MemoryState) {
  globalStore.__msjMemoryState = state ?? createMemoryState();
}

const isSocialRole = (p: Profile | undefined) => p?.role === "social" || p?.role === "admin";

export class MemoryRepo implements Repo {
  constructor(
    readonly viewer: Profile,
    private readonly s: MemoryState = memoryState(),
  ) {}

  private get me() {
    return this.s.profiles.get(this.viewer.id);
  }
  private active(storyId: string) {
    return this.s.pickups.find((p) => p.storyId === storyId && p.releasedAt === null);
  }
  private toPickup(p: PickupRow): Pickup {
    return { ...p, platformLinks: { ...p.platformLinks }, msjName: this.s.profiles.get(p.msjId)?.name ?? "" };
  }
  private log(pickupId: string, event: PickupEvent["event"]) {
    this.s.events.push({ pickupId, actorId: this.viewer.id, event, at: nowIso() });
  }
  /**
   * Stands in for the Chartbeat cron: every 10 minutes, the next page view
   * pulls the top pages (real ones when configured, otherwise fake) and tags
   * new ones light/serious from their sections. A failed pull keeps the last list.
   */
  private maybeIngest(): Promise<void> {
    if (this.s.ingesting) return this.s.ingesting;
    if (Date.now() - this.s.lastIngestAt < INGEST_EVERY_MS) return Promise.resolve();
    this.s.lastIngestAt = Date.now();
    const service = new MemoryServiceRepo(this.s);
    this.s.ingesting = (async () => {
      try {
        await service.ingestChartbeat(await activeSource().fetchStories());
        await service.setAiTones(mapTones(await service.listUntaggedChartbeat(200)));
      } catch (err) {
        console.error("chartbeat refresh failed", err);
      } finally {
        this.s.ingesting = undefined;
      }
    })();
    return this.s.ingesting;
  }

  async listProfiles() {
    return [...this.s.profiles.values()].map((p) => ({ ...p }));
  }
  async getStory(id: string) {
    // A fresh instance may not have pulled Chartbeat yet: pull, then look again.
    if (!this.s.stories.has(id)) await this.maybeIngest();
    const s = this.s.stories.get(id);
    return s ? { ...s } : null;
  }
  async getStoriesByIds(ids: string[]) {
    return ids.map((id) => this.s.stories.get(id)).filter((s): s is Story => Boolean(s)).map((s) => ({ ...s }));
  }
  async listRecentChartbeat(sinceIso: string) {
    await this.maybeIngest();
    return [...this.s.stories.values()].filter((s) => s.source === "chartbeat" && s.capturedAt >= sinceIso).map((s) => ({ ...s }));
  }
  async latestChartbeatCapture() {
    await this.maybeIngest();
    const times = [...this.s.stories.values()].filter((s) => s.source === "chartbeat").map((s) => s.capturedAt);
    return times.length ? times.sort().at(-1)! : null;
  }
  async getWatchlist(date: string) {
    return this.s.watchlist.filter((w) => w.date === date).sort((a, b) => a.rank - b.rank).map((w) => ({ ...w }));
  }
  async listActivePickups() {
    return this.s.pickups.filter((p) => p.releasedAt === null).map((p) => this.toPickup(p));
  }
  async getRankingSettings() {
    return { ...this.s.ranking.at(-1)! };
  }
  async getBeatMap() {
    return structuredClone(BEAT_SECTION_MAP);
  }
  async listToolLinks() {
    return [...this.s.toolLinks].sort((a, b) => a.sort - b.sort);
  }
  async chatUsageToday() {
    return this.s.chatUsage.get(`${this.viewer.id}:${stationDate()}`) ?? 0;
  }

  async updateMyProfile(input: { name: string; beats: string[] }): Promise<ActionResult> {
    const me = this.me;
    if (!me) return { ok: false, error: "not_authenticated" };
    me.name = input.name.slice(0, 80);
    me.beats = [...input.beats];
    return { ok: true };
  }

  async claim(storyId: string): Promise<ActionResult<{ pickupId: string }>> {
    if (!this.me) return { ok: false, error: "not_authenticated" };
    if (!this.s.stories.has(storyId)) return { ok: false, error: "not_found" };
    const current = this.active(storyId);
    if (current) {
      return {
        ok: false,
        error: current.msjId === this.viewer.id ? "already_yours" : "already_claimed",
        ownerName: this.s.profiles.get(current.msjId)?.name,
      };
    }
    const row: PickupRow = { id: uuid(), storyId, msjId: this.viewer.id, status: "picked_up", platformLinks: {}, claimedAt: nowIso(), releasedAt: null };
    this.s.pickups.push(row);
    this.log(row.id, "claim");
    return { ok: true, data: { pickupId: row.id } };
  }

  async release(pickupId: string): Promise<ActionResult> {
    const p = this.s.pickups.find((x) => x.id === pickupId && x.releasedAt === null);
    if (!p) return { ok: false, error: "not_found" };
    if (p.msjId !== this.viewer.id && !isSocialRole(this.me)) return { ok: false, error: "forbidden" };
    if (p.status === "posted") return { ok: false, error: "posted_locked" };
    p.releasedAt = nowIso();
    this.log(p.id, "release");
    return { ok: true };
  }

  async reassign(storyId: string, msjId: string): Promise<ActionResult> {
    if (!isSocialRole(this.me)) return { ok: false, error: "forbidden" };
    if (!this.s.profiles.has(msjId)) return { ok: false, error: "unknown_user" };
    if (!this.s.stories.has(storyId)) return { ok: false, error: "not_found" };
    const current = this.active(storyId);
    if (current?.status === "posted") return { ok: false, error: "posted_locked" };
    if (current?.msjId === msjId) return { ok: true };
    const today = stationDate();
    const load = this.s.pickups.filter((p) => p.msjId === msjId && p.releasedAt === null && stationDate(new Date(p.claimedAt)) === today).length;
    if (load >= MAX_ASSIGNMENTS) return { ok: false, error: "msj_full" };
    if (current) {
      current.releasedAt = nowIso();
      this.log(current.id, "reassign");
    }
    const row: PickupRow = { id: uuid(), storyId, msjId, status: "picked_up", platformLinks: {}, claimedAt: nowIso(), releasedAt: null };
    this.s.pickups.push(row);
    this.log(row.id, "reassign");
    return { ok: true };
  }

  async setStatus(pickupId: string, status: PickupStatus): Promise<ActionResult> {
    const p = this.s.pickups.find((x) => x.id === pickupId && x.releasedAt === null);
    if (!p) return { ok: false, error: "not_found" };
    if (p.msjId !== this.viewer.id) return { ok: false, error: "forbidden" };
    if (p.status === status) return { ok: true };
    if (p.status === "posted") return { ok: false, error: "posted_locked" };
    p.status = status;
    this.log(p.id, "status");
    return { ok: true };
  }

  async setLinks(pickupId: string, links: PlatformLinks): Promise<ActionResult> {
    const p = this.s.pickups.find((x) => x.id === pickupId && x.releasedAt === null);
    if (!p) return { ok: false, error: "not_found" };
    if (p.msjId !== this.viewer.id) return { ok: false, error: "forbidden" };
    const clean = validateLinks(links);
    if (!clean) return { ok: false, error: "invalid_links" };
    p.platformLinks = clean;
    this.log(p.id, "links");
    return { ok: true };
  }

  async saveWatchlist(date: string, entries: WatchlistEntryInput[]): Promise<ActionResult> {
    if (!isSocialRole(this.me)) return { ok: false, error: "forbidden" };
    const valid = validateWatchlistEntries(entries);
    if (!valid) return { ok: false, error: "invalid_entries" };
    const byUrl = (url: string) => [...this.s.stories.values()].find((s) => s.url === url);

    const items: WatchlistItem[] = [];
    for (const e of valid) {
      let story: Story | undefined;
      if ("storyId" in e) {
        story = this.s.stories.get(e.storyId);
        if (!story) return { ok: false, error: "not_found" };
        if (e.title !== undefined && story.source === "watchlist") {
          story.title = e.title;
          if (e.url && !byUrl(e.url)) story.url = e.url;
        }
      } else {
        story = e.url ? byUrl(e.url) : undefined;
        if (!story) {
          story = {
            id: uuid(),
            source: "watchlist",
            url: e.url,
            title: e.title,
            sections: [],
            concurrents: 0,
            capturedAt: nowIso(),
            tone: e.tone,
            toneSource: e.tone ? "manual" : null,
          };
          this.s.stories.set(story.id, story);
        }
      }
      if (e.tone) {
        story.tone = e.tone;
        story.toneSource = "manual";
      }
      items.push({ id: uuid(), date, rank: e.rank, storyId: story.id, angle: e.angle });
    }
    this.s.watchlist = [...this.s.watchlist.filter((w) => w.date !== date), ...items];
    return { ok: true };
  }

  async saveRankingSettings(input: RankingSettingsInput): Promise<ActionResult> {
    if (!isSocialRole(this.me)) return { ok: false, error: "forbidden" };
    if (!validateRankingSettings(input)) return { ok: false, error: "invalid_input" };
    this.s.ranking.push({ ...input, effectiveAt: nowIso() });
    return { ok: true };
  }

  async importStories(stories: IncomingStory[]): Promise<ActionResult<{ count: number }>> {
    if (!isSocialRole(this.me)) return { ok: false, error: "forbidden" };
    if (stories.length > 500) return { ok: false, error: "invalid_input" };
    const count = await new MemoryServiceRepo(this.s).ingestChartbeat(stories);
    return { ok: true, data: { count } };
  }

  async setStoryTone(storyId: string, tone: Tone): Promise<ActionResult> {
    if (!isSocialRole(this.me)) return { ok: false, error: "forbidden" };
    const s = this.s.stories.get(storyId);
    if (!s) return { ok: false, error: "not_found" };
    s.tone = tone;
    s.toneSource = "manual";
    return { ok: true };
  }

  async listBrollFlags() {
    const social = isSocialRole(this.me);
    return this.s.brollFlags
      .filter((f) => f.resolvedAt === null && (social || f.msjId === this.viewer.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((f) => ({ ...f, msjName: this.s.profiles.get(f.msjId)?.name ?? "" }));
  }

  async flagBroll(storyId: string, message: string): Promise<ActionResult> {
    if (!this.me) return { ok: false, error: "not_authenticated" };
    if (!this.s.stories.has(storyId)) return { ok: false, error: "not_found" };
    const text = message.trim();
    if (!text || text.length > MAX_BROLL_CHARS) return { ok: false, error: "invalid_input" };
    this.s.brollFlags.push({ id: uuid(), storyId, msjId: this.viewer.id, message: text, createdAt: nowIso(), resolvedAt: null });
    return { ok: true };
  }

  async resolveBrollFlag(flagId: string): Promise<ActionResult> {
    if (!isSocialRole(this.me)) return { ok: false, error: "forbidden" };
    const f = this.s.brollFlags.find((x) => x.id === flagId && x.resolvedAt === null);
    if (!f) return { ok: false, error: "not_found" };
    f.resolvedAt = nowIso();
    return { ok: true };
  }

  async listRemovedWriteIns(date: string): Promise<RemovedWriteIn[]> {
    if (!isSocialRole(this.me)) return [];
    return this.s.removedWriteIns
      .filter((r) => r.date === date)
      .sort((a, b) => b.removedAt.localeCompare(a.removedAt))
      .map(({ storyId, angle, removedAt }) => ({ storyId, angle, removedAt }));
  }

  async rememberRemovedWriteIn(date: string, storyId: string, angle: string): Promise<ActionResult> {
    if (!isSocialRole(this.me)) return { ok: false, error: "forbidden" };
    if (!this.s.stories.has(storyId)) return { ok: false, error: "not_found" };
    this.s.removedWriteIns = [...this.s.removedWriteIns.filter((r) => !(r.date === date && r.storyId === storyId)), { date, storyId, angle, removedAt: nowIso() }];
    return { ok: true };
  }

  async forgetRemovedWriteIn(date: string, storyId: string): Promise<ActionResult> {
    if (!isSocialRole(this.me)) return { ok: false, error: "forbidden" };
    this.s.removedWriteIns = this.s.removedWriteIns.filter((r) => !(r.date === date && r.storyId === storyId));
    return { ok: true };
  }

  async bumpChatUsage(limit: number) {
    const key = `${this.viewer.id}:${stationDate()}`;
    const count = this.s.chatUsage.get(key) ?? 0;
    if (count >= limit) return -1;
    this.s.chatUsage.set(key, count + 1);
    return count + 1;
  }

  async logChat(question: string, citedPage: string | null) {
    this.s.chatLog.push({ question: question.slice(0, 2000), citedPage, at: nowIso() });
  }
}

export class MemoryServiceRepo implements ServiceRepo {
  constructor(private readonly s: MemoryState = memoryState()) {}

  async ingestChartbeat(stories: IncomingStory[]) {
    const seen = new Set<string>();
    let count = 0;
    for (const inc of stories) {
      if (!/^https:\/\//.test(inc.url) || !inc.title.trim() || seen.has(inc.url)) continue;
      seen.add(inc.url);
      const existing = [...this.s.stories.values()].find((s) => s.url === inc.url);
      if (existing) {
        Object.assign(existing, { title: inc.title, sections: inc.sections, prevConcurrents: existing.concurrents, concurrents: Math.max(0, inc.concurrents), capturedAt: nowIso(), ...(inc.signals ? { signals: inc.signals } : {}) });
      } else {
        const id = chartbeatStoryId(inc.url);
        const fixture = FIXTURE_STORIES.find((f) => f.url === inc.url);
        this.s.stories.set(id, {
          id,
          source: "chartbeat",
          url: inc.url,
          title: inc.title,
          sections: inc.sections,
          concurrents: Math.max(0, inc.concurrents),
          capturedAt: nowIso(),
          tone: fixture?.tone ?? null,
          toneSource: fixture ? "ai" : null,
          ...(inc.signals ? { signals: inc.signals } : {}),
        });
      }
      count++;
    }
    return count;
  }

  async listUntaggedChartbeat(limit: number) {
    return [...this.s.stories.values()].filter((s) => s.source === "chartbeat" && s.tone === null).slice(0, limit);
  }

  async setAiTones(tones: { id: string; tone: Tone }[]) {
    let n = 0;
    for (const t of tones) {
      const s = this.s.stories.get(t.id);
      if (s && s.source === "chartbeat" && s.toneSource !== "manual") {
        s.tone = t.tone;
        s.toneSource = "ai";
        n++;
      }
    }
    return n;
  }

  async purgeChatLog(olderThan: Date) {
    const before = this.s.chatLog.length;
    this.s.chatLog = this.s.chatLog.filter((c) => new Date(c.at) >= olderThan);
    return before - this.s.chatLog.length;
  }
}

