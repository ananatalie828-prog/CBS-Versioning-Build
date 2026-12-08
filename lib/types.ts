// Domain types shared by the data layer, ranking, and view models.

export type Role = "msj" | "social" | "admin";
export type Tone = "light" | "serious";
export type ToneSource = "ai" | "manual";
export type StorySource = "chartbeat" | "watchlist";
export type PickupStatus = "picked_up" | "editing" | "posted";
// Facebook and YouTube pay on every video (Christina, Oct 16), so they lead; X greenlit Oct 30.
export type Platform = "facebook" | "youtube" | "youtube_shorts" | "instagram" | "tiktok" | "x";

export const PLATFORMS: readonly Platform[] = ["facebook", "youtube", "youtube_shorts", "instagram", "tiktok", "x"];
export const PICKUP_STATUSES: readonly PickupStatus[] = ["picked_up", "editing", "posted"];

/** The beats an MSJ can pick on their profile (fixed list; see beat_section_map). */
export const BEATS = [
  "crime",
  "courts",
  "politics",
  "weather",
  "health",
  "education",
  "transportation",
  "business",
  "sports",
  "features",
  "community",
] as const;
export type Beat = (typeof BEATS)[number];

export interface Profile {
  id: string;
  email: string;
  name: string;
  role: Role;
  beats: string[];
}

export interface Story {
  id: string;
  source: StorySource;
  url: string | null;
  title: string;
  sections: string[];
  concurrents: number;
  capturedAt: string; // ISO
  tone: Tone | null;
  toneSource: ToneSource | null;
  /** What Chartbeat says about the readers right now (CBS proxy only). Shown to people, never sent to the AI. */
  signals?: StorySignals;
  /** Readers at the capture before this one, to tell a rising story. */
  prevConcurrents?: number;
}

/** Chartbeat's reader detail for one story at one capture. Counts are people on the page now. */
export interface StorySignals {
  /** Arrived from a social site, a search engine (incl. Google Discover), typed in, or another CBS page. */
  social: number;
  search: number;
  direct: number;
  internal: number;
  /** First visit to the site. */
  newReaders: number;
  /** Median seconds actually reading. */
  engagedSeconds: number;
  /** Named top referrers, e.g. "Facebook", "Google Discover". */
  referrers: { domain: string; visitors: number }[];
  /** The page is a video page. */
  video: boolean;
}

export interface WatchlistItem {
  id: string;
  date: string; // YYYY-MM-DD, America/New_York
  rank: number; // 1-5
  storyId: string;
  angle: string;
}

export type PlatformLinks = Partial<Record<Platform, string>>;

export interface Pickup {
  id: string;
  storyId: string;
  msjId: string;
  msjName: string;
  status: PickupStatus;
  platformLinks: PlatformLinks;
  claimedAt: string;
  releasedAt: string | null;
}

/** An MSJ's note that their b-roll has more social material. */
export interface BrollFlag {
  id: string;
  storyId: string;
  msjId: string;
  msjName: string;
  message: string;
  createdAt: string;
  resolvedAt: string | null;
}

/** An editorial-meeting story the social team took off today's list, kept so it can be put back. */
export interface RemovedWriteIn {
  storyId: string;
  angle: string;
  removedAt: string;
}

/** Most stories an MSJ can be assigned in one day. */
export const MAX_ASSIGNMENTS = 2;

export interface RankingSettings {
  wChartbeat: number;
  wFit: number;
  lightCount: number;
  seriousCount: number;
  feedSize: number;
  effectiveAt: string;
}

/** beat -> Chartbeat sections that count as that beat. */
export type BeatSectionMap = Record<string, string[]>;

export interface ToolLink {
  id: string;
  name: string;
  description: string;
  webUrl: string | null;
  appUrl: string | null;
  sort: number;
}

/** A story as it arrives from Chartbeat, the fixture, or a CSV row. */
export interface IncomingStory {
  url: string; // normalized
  title: string;
  sections: string[];
  concurrents: number;
  signals?: StorySignals;
}

/** Result of a write. Errors carry a code the UI maps to copy. */
export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { data: T }))
  | { ok: false; error: ActionError; ownerName?: string };

export type ActionError =
  | "not_authenticated"
  | "forbidden"
  | "not_found"
  | "already_claimed"
  | "already_yours"
  | "posted_locked"
  | "invalid_links"
  | "invalid_entries"
  | "invalid_input"
  | "unknown_user"
  | "msj_full"
  | "rate_limited"
  | "too_long"
  | "not_configured"
  | "server_error";
