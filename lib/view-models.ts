// What each screen receives. Components in components/ render these and call
// the callbacks they're given; they never fetch data themselves. A redesign can
// replace components/ freely as long as it consumes these shapes.
import type { RankingSettingsInput } from "./data/repo";
import type { Freshness } from "./time";
import type { ActionResult, BeatSectionMap, PickupStatus, Platform, PlatformLinks, Role, Story, Tone, ToneSource } from "./types";

export interface ViewerVM {
  id: string;
  name: string;
  role: Role;
  isSocial: boolean;
}

export type ClaimState =
  | { kind: "open" }
  | { kind: "mine"; pickupId: string; status: PickupStatus }
  | { kind: "taken"; ownerName: string; status: PickupStatus };

export type CardReason = "social_pick" | "trending" | "your_beat";

export interface StoryCardVM {
  storyId: string;
  title: string;
  url: string | null;
  sections: string[];
  tone: Tone | null;
  toneSource: ToneSource | null;
  origin: "watchlist" | "recommended";
  watchRank: number | null;
  angle: string | null;
  reasons: CardReason[];
  concurrents: number | null; // null for typed-in watch-list stories
  claim: ClaimState;
}

/** Posting progress: suggested platforms with a saved link, out of all suggested. */
export interface ProgressVM {
  done: number;
  total: number;
  platforms: { platform: Platform; posted: boolean }[];
}

export interface MyStoryVM {
  pickupId: string;
  storyId: string;
  title: string;
  status: PickupStatus;
  platformLinks: PlatformLinks;
  claimedAt: string;
  watchRank: number | null;
  angle: string | null;
  progress: ProgressVM;
}

export interface SuggestedAccountVM {
  id: string;
  platform: Platform;
  owner: "station" | "reporter";
  label: string;
  why: string;
}

export type WatchlistState = "empty" | "partial" | "full";
export type RecommendationsState = "ok" | "stale" | "expired" | "no_data" | "none";

export interface TodayView {
  viewer: ViewerVM;
  date: string;
  watchlist: { state: WatchlistState; items: StoryCardVM[] };
  recommendations: { state: RecommendationsState; items: StoryCardVM[]; lastUpdated: string | null };
  myStories: MyStoryVM[];
}

export interface GuideLinkVM {
  slug: string;
  title: string;
}

export interface StoryView {
  viewer: ViewerVM;
  card: StoryCardVM;
  guideLinks: GuideLinkVM[];
  pickup: {
    id: string;
    status: PickupStatus;
    platformLinks: PlatformLinks;
    ownerName: string;
    isMine: boolean;
    claimedAt: string;
  } | null;
  can: { claim: boolean; release: boolean; editStatus: boolean; editLinks: boolean; reassign: boolean };
  reassignOptions: { id: string; name: string }[];
  suggested: SuggestedAccountVM[];
  aiEnabled: boolean;
}

export interface BoardRowVM {
  storyId: string;
  title: string;
  watchRank: number | null;
  tone: Tone | null;
  ownerName: string | null;
  status: PickupStatus | "open";
  claimedAt: string | null;
  platformLinks: PlatformLinks;
  ownerId: string | null;
  progress: ProgressVM;
}

export interface BoardView {
  viewer: ViewerVM;
  date: string;
  rows: BoardRowVM[];
  summary: { open: number; picked_up: number; editing: number; posted: number };
  /** MSJs the social team can assign to; empty for MSJs. */
  assignOptions: { id: string; name: string }[];
}

export interface WatchlistSlotVM {
  rank: number;
  mode: "empty" | "picked" | "typed";
  storyId: string | null;
  title: string;
  url: string;
  angle: string;
  tone: Tone | null;
}

export interface WatchlistEditorView {
  date: string;
  slots: WatchlistSlotVM[]; // always 5
  options: { storyId: string; title: string; concurrents: number; tone: Tone | null }[];
}

export interface RankingView {
  settings: RankingSettingsInput & { effectiveAt: string };
  candidates: Story[]; // for the live preview, computed client-side with lib/ranking
  watchlistStoryIds: string[];
  claimedStoryIds: string[];
  beatMap: BeatSectionMap;
  beats: readonly string[];
  freshness: Freshness;
  now: string;
}

export interface SocialView {
  viewer: ViewerVM;
  editor: WatchlistEditorView;
  board: BoardView;
  ranking: RankingView;
  csvHost: string | null;
  rules: {
    updated: string;
    rules: { id: string; label: string; accounts: string[]; why: string }[];
  };
}

export interface ChatMessageVM {
  role: "user" | "assistant";
  text: string;
  citedPage: GuideLinkVM | null;
  declined: boolean;
}

export interface ChatView {
  viewer: ViewerVM;
  enabled: boolean; // false when no Claude key is configured
  limit: number;
  usedToday: number;
  examples: string[];
}

export interface GuideIndexView {
  pages: { slug: string; title: string; summary: string }[];
}

export interface GuideArticleView {
  slug: string;
  title: string;
  markdown: string;
  prev: GuideLinkVM | null;
  next: GuideLinkVM | null;
}

export interface ToolsView {
  tools: { name: string; description: string; webUrl: string | null; appUrl: string | null }[];
}

export interface ProfileView {
  viewer: ViewerVM;
  email: string;
  name: string;
  beats: string[];
  allBeats: readonly string[];
}

export interface LoginView {
  mode: "email" | "demo";
  demoPeople: { id: string; name: string; role: Role }[];
  error: string | null;
}

// Callbacks the screens receive (server actions in app/**/actions.ts).
export interface PlatformDraftVM {
  platform: Platform;
  hook: string;
  script: string;
  caption: string;
  notes: string;
}

export interface WriteView {
  enabled: boolean;
  limit: number;
  usedToday: number;
  maxChars: number;
  defaultPlatforms: Platform[];
}

export interface LessonVM {
  slug: string;
  module: string;
  title: string;
  why: string;
  weakPrompt: string;
  weakScore: number;
  /** Improved prompt as segments; `tag` marks the part this lesson adds. */
  improved: { text: string; tag?: string }[];
  improvedScore: number;
  tips: string[];
}

export interface LearnView {
  lessons: LessonVM[];
}

export type Act<Args extends unknown[], R = ActionResult> = (...args: Args) => Promise<R>;

export interface TodayActions {
  claim: Act<[storyId: string]>;
  release: Act<[pickupId: string]>;
}
export interface StoryActions extends TodayActions {
  setStatus: Act<[pickupId: string, status: PickupStatus]>;
  setLinks: Act<[pickupId: string, links: PlatformLinks]>;
  reassign: Act<[storyId: string, msjId: string]>;
  setTone: Act<[storyId: string, tone: Tone]>;
}
