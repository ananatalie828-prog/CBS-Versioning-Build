import type {
  ActionResult,
  BeatSectionMap,
  BrollFlag,
  RemovedWriteIn,
  IncomingStory,
  Pickup,
  PickupStatus,
  PlatformLinks,
  Profile,
  RankingSettings,
  Story,
  Tone,
  ToolLink,
  WatchlistItem,
} from "../types";

/**
 * One watch-list slot as the social team submits it. A slot that already has a
 * story keeps it (so MSJ claims survive edits); `title`/`url` on a kept story
 * rename it, and only apply to typed-in (watchlist-source) stories.
 */
export type WatchlistEntryInput =
  | { rank: number; storyId: string; angle: string; tone: Tone | null; title?: string; url?: string | null }
  | { rank: number; title: string; url: string | null; angle: string; tone: Tone | null };

export type RankingSettingsInput = Omit<RankingSettings, "effectiveAt">;

/**
 * Everything the app reads and writes, scoped to the signed-in user.
 * Implementations enforce the same rules: Supabase through RLS and SQL
 * functions, the memory store in TypeScript (tests/memory-repo.test.ts keeps
 * the two honest).
 */
export interface Repo {
  readonly viewer: Profile;

  listProfiles(): Promise<Profile[]>;
  getStory(id: string): Promise<Story | null>;
  getStoriesByIds(ids: string[]): Promise<Story[]>;
  listRecentChartbeat(sinceIso: string): Promise<Story[]>;
  latestChartbeatCapture(): Promise<string | null>;
  getWatchlist(date: string): Promise<WatchlistItem[]>;
  listActivePickups(): Promise<Pickup[]>;
  getRankingSettings(): Promise<RankingSettings>;
  getBeatMap(): Promise<BeatSectionMap>;
  listToolLinks(): Promise<ToolLink[]>;
  chatUsageToday(): Promise<number>;
  /** Open b-roll notes for the social team; an MSJ sees only their own. */
  listBrollFlags(): Promise<BrollFlag[]>;

  updateMyProfile(input: { name: string; beats: string[] }): Promise<ActionResult>;
  claim(storyId: string): Promise<ActionResult<{ pickupId: string }>>;
  release(pickupId: string): Promise<ActionResult>;
  /** Social team assigns a story; fails with msj_full past MAX_ASSIGNMENTS for the day. */
  reassign(storyId: string, msjId: string): Promise<ActionResult>;
  flagBroll(storyId: string, message: string): Promise<ActionResult>;
  resolveBrollFlag(flagId: string): Promise<ActionResult>;
  setStatus(pickupId: string, status: PickupStatus): Promise<ActionResult>;
  setLinks(pickupId: string, links: PlatformLinks): Promise<ActionResult>;
  saveWatchlist(date: string, entries: WatchlistEntryInput[]): Promise<ActionResult>;
  /** Social team only: editorial stories taken off a day's list, newest first. */
  listRemovedWriteIns(date: string): Promise<RemovedWriteIn[]>;
  /** Social team only: remember a removed story so it can be recovered. */
  rememberRemovedWriteIn(date: string, storyId: string, angle: string): Promise<ActionResult>;
  /** Social team only: forget a removed story (after it's put back). */
  forgetRemovedWriteIn(date: string, storyId: string): Promise<ActionResult>;
  saveRankingSettings(input: RankingSettingsInput): Promise<ActionResult>;
  importStories(stories: IncomingStory[]): Promise<ActionResult<{ count: number }>>;
  setStoryTone(storyId: string, tone: Tone): Promise<ActionResult>;
  /** Counts one question; returns the new count, or -1 if the limit was reached. */
  bumpChatUsage(limit: number): Promise<number>;
  logChat(question: string, citedPage: string | null): Promise<void>;
}

/** Privileged operations for cron jobs. Never reachable from a user request. */
export interface ServiceRepo {
  ingestChartbeat(stories: IncomingStory[]): Promise<number>;
  listUntaggedChartbeat(limit: number): Promise<Story[]>;
  setAiTones(tones: { id: string; tone: Tone }[]): Promise<number>;
  purgeChatLog(olderThan: Date): Promise<number>;
}
