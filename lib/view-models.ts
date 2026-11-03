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
  /** Station posts and adds the reporter as a collaborator: one post on both profiles. */
  collab?: boolean;
}

export type RecommendationsState = "ok" | "stale" | "expired" | "no_data" | "none";

/**
 * One story on the day's shared list: written in from the editorial meeting or
 * recommended by Chartbeat. Everyone sees the same list; an MSJ's own stories
 * are flagged so they float to the top.
 */
export interface StoryListItemVM {
  storyId: string;
  title: string;
  url: string | null;
  origin: "editorial" | "chartbeat";
  /** Order on the editorial list; null for Chartbeat stories. */
  rank: number | null;
  angle: string | null;
  tone: Tone | null;
  concurrents: number | null;
  assignee: { id: string; name: string } | null;
  pickupId: string | null;
  status: PickupStatus | "open";
  isMine: boolean;
  progress: ProgressVM;
}

export interface StoryListState {
  chartbeat: RecommendationsState;
  chartbeatUpdated: string | null;
}

export interface TodayView {
  viewer: ViewerVM;
  date: string;
  /** The viewer's assigned stories, newest first (MSJs only). */
  mine: StoryListItemVM[];
  /** Everything else on today's list. */
  others: StoryListItemVM[];
  list: StoryListState;
  /** The viewer's open b-roll notes, or every open note for the social team. */
  brollCount: number;
  /** Social team only: what they need to add, delete and recover editorial stories. */
  edit: EditorialEditVM | null;
}

export interface GuideLinkVM {
  slug: string;
  title: string;
}

export interface PieceVM {
  id: string;
  kind: "film" | "write";
  label: string;
  summary: string;
  platforms: Platform[];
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
  reassignOptions: { id: string; name: string; full: boolean }[];
  suggested: SuggestedAccountVM[];
  /** What to make for this story, from the platforms it posts to. */
  pieces: PieceVM[];
  aiEnabled: boolean;
}

/** One piece of media for one story: /story/[id]/make/[piece]. */
export interface PieceView {
  viewer: ViewerVM;
  storyId: string;
  storyTitle: string;
  angle: string | null;
  isMine: boolean;
  pickupId: string | null;
  piece: PieceVM & {
    bestPractices: string[];
    filmSteps: string[];
    tools: string[];
    inputHint: string;
    /** Prompt with the script placeholder; the screen fills in what the MSJ pastes. */
    promptTemplate: string;
  };
  aiEnabled: boolean;
  maxChars: number;
}

export interface BrollFlagVM {
  id: string;
  storyId: string;
  storyTitle: string;
  msjName: string;
  message: string;
  createdAt: string;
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

export interface RosterMsjVM {
  id: string;
  name: string;
  /** Stories assigned today, out of max. */
  load: number;
  max: number;
}

export interface AssignView {
  date: string;
  roster: RosterMsjVM[];
  editorial: StoryListItemVM[];
  chartbeat: StoryListItemVM[];
  list: StoryListState;
  maxEditorial: number;
  removed: RemovedStoryVM[];
}

export interface SocialView {
  viewer: ViewerVM;
  assign: AssignView;
  flags: BrollFlagVM[];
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

export interface StoryActions {
  claim: Act<[storyId: string]>;
  release: Act<[pickupId: string]>;
  setStatus: Act<[pickupId: string, status: PickupStatus]>;
  setLinks: Act<[pickupId: string, links: PlatformLinks]>;
  reassign: Act<[storyId: string, msjId: string]>;
  setTone: Act<[storyId: string, tone: Tone]>;
  flagBroll: Act<[storyId: string, message: string]>;
}

export interface WriteInInput {
  title: string;
  url: string;
  angle: string;
  tone: Tone | null;
  /** Assign it to this MSJ right away; null to decide later. */
  msjId?: string | null;
}

/** An editorial story deleted today, offered back under "Recover deleted". */
export interface RemovedStoryVM {
  storyId: string;
  title: string;
  removedAt: string;
}

/** What the social team needs to edit today's editorial list. */
export interface EditorialEditVM {
  roster: RosterMsjVM[];
  removed: RemovedStoryVM[];
  maxEditorial: number;
}

export interface AssignActions {
  assign: Act<[storyId: string, msjId: string]>;
  unassign: Act<[pickupId: string]>;
  addWriteIn: (input: WriteInInput) => Promise<ActionResult<{ storyId: string }>>;
  removeWriteIn: Act<[storyId: string]>;
  restoreWriteIn: Act<[storyId: string]>;
}
