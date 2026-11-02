// FAKE view models covering every screen state, for the design session and
// for rendering components without a database. Each export is one state.
// Shapes come from lib/view-models.ts; tsc fails if a fixture drifts.
import { GUIDE_PAGES } from "../guide.generated";
import type { Platform, Story } from "../types";
import { BEATS } from "../types";
import { DEFAULT_RANKING, BEAT_SECTION_MAP, TOOL_LINKS } from "./reference";
import { FIXTURE_STORIES } from "./stories";
import { LESSONS } from "../lessons";
import type {
  BoardView,
  ChatMessageVM,
  ChatView,
  GuideArticleView,
  GuideIndexView,
  LearnView,
  ProgressVM,
  SuggestedAccountVM,
  PlatformDraftVM,
  WriteView,
  LoginView,
  ProfileView,
  SocialView,
  StoryCardVM,
  StoryView,
  TodayView,
  ToolsView,
  ViewerVM,
} from "../view-models";

const NOW = "2026-10-07T14:00:00.000Z";
const DATE = "2026-10-07";
const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;

export const msjViewer: ViewerVM = { id: id(1), name: "Riley Park", role: "msj", isSocial: false };
export const socialViewer: ViewerVM = { id: id(4), name: "Sam Rivera", role: "social", isSocial: true };

const card = (n: number, over: Partial<StoryCardVM> = {}): StoryCardVM => {
  const f = FIXTURE_STORIES[n];
  return {
    storyId: id(100 + n),
    title: f.title,
    url: f.url,
    sections: f.sections,
    tone: f.tone,
    toneSource: "ai",
    origin: "recommended",
    watchRank: null,
    angle: null,
    reasons: ["trending"],
    concurrents: f.concurrents,
    claim: { kind: "open" },
    ...over,
  };
};
const watch = (n: number, rank: number, angle: string, over: Partial<StoryCardVM> = {}) =>
  card(n, { origin: "watchlist", watchRank: rank, angle, reasons: ["social_pick"], toneSource: "manual", ...over });

// --- Story cards: every claim state -----------------------------------------
export const cardOpen = watch(1, 1, "Explain the delay in one line; show the platform");
export const cardMineEditing = watch(0, 2, "Drone shot first", { claim: { kind: "mine", pickupId: id(500), status: "editing" } });
export const cardMinePosted = card(8, { claim: { kind: "mine", pickupId: id(501), status: "posted" } });
export const cardTaken = watch(4, 3, "Confirmed facts only", { claim: { kind: "taken", ownerName: "Jordan Lee", status: "picked_up" } });
export const cardTypedIn: StoryCardVM = {
  ...watch(0, 4, "Who decides and when"),
  storyId: id(900),
  title: "Neighbors push back on a proposed cell tower",
  url: null,
  sections: [],
  concurrents: null,
  tone: "serious",
};
export const cardYourBeat = card(13, { reasons: ["trending", "your_beat"] });
export const cardUntagged = card(27, { tone: null, toneSource: null, reasons: [], concurrents: 0 });

// --- Today -------------------------------------------------------------------
const recs = [cardYourBeat, card(14), card(3), card(19), card(7)];
const base: TodayView = {
  viewer: msjViewer,
  date: DATE,
  watchlist: { state: "full", items: [cardOpen, cardMineEditing, cardTypedIn, watch(11, 5, "Paddlers in costume"), cardTaken] },
  recommendations: { state: "ok", items: recs, lastUpdated: NOW },
  myStories: [
    { pickupId: id(500), storyId: cardMineEditing.storyId, title: cardMineEditing.title, status: "editing", platformLinks: { facebook: "https://www.facebook.com/EXAMPLE" }, claimedAt: NOW, watchRank: 2, angle: "Before/after drone shot", progress: prog(["facebook", "youtube_shorts", "instagram", "tiktok"], ["facebook"]) },
    { pickupId: id(501), storyId: cardMinePosted.storyId, title: cardMinePosted.title, status: "posted", platformLinks: { instagram: "https://www.instagram.com/p/EXAMPLE" }, claimedAt: NOW, watchRank: null, angle: null, progress: prog(["facebook", "instagram"], ["facebook", "instagram"]) },
  ],
};
export const todayFull = base;
export const todayPartialWatchlist: TodayView = { ...base, watchlist: { state: "partial", items: base.watchlist.items.slice(0, 2) } };
export const todayEmptyWatchlist: TodayView = { ...base, watchlist: { state: "empty", items: [] }, myStories: [] };
export const todayStale: TodayView = { ...base, recommendations: { ...base.recommendations, state: "stale" } };
export const todayExpired: TodayView = { ...base, recommendations: { state: "expired", items: [], lastUpdated: "2026-10-07T10:00:00.000Z" } };
export const todayNoData: TodayView = { ...base, recommendations: { state: "no_data", items: [], lastUpdated: null } };
export const todayNoTrending: TodayView = { ...base, recommendations: { state: "none", items: [], lastUpdated: NOW } };

function prog(all: Platform[], posted: Platform[]): ProgressVM {
  return { done: posted.length, total: all.length, platforms: all.map((platform) => ({ platform, posted: posted.includes(platform) })) };
}
const suggestedFixture: SuggestedAccountVM[] = [
  { id: "station_facebook", platform: "facebook", owner: "station", label: "Station Facebook page", why: "Facebook and YouTube pay on every video." },
  { id: "station_youtube_shorts", platform: "youtube_shorts", owner: "station", label: "Station YouTube Shorts", why: "Facebook and YouTube pay on every video." },
  { id: "reporter_tiktok", platform: "tiktok", owner: "reporter", label: "Your TikTok", why: "Light stories travel on TikTok." },
];

// --- Story page --------------------------------------------------------------
const guideLinks = GUIDE_PAGES.slice(0, 3).map(({ slug, title }) => ({ slug, title }));
const storyBase: StoryView = {
  viewer: msjViewer,
  card: cardOpen,
  guideLinks,
  suggested: suggestedFixture,
  aiEnabled: true,
  pickup: null,
  can: { claim: true, release: false, editStatus: false, editLinks: false, reassign: false },
  reassignOptions: [],
};
export const storyOpen = storyBase;
export const storyMineEditing: StoryView = {
  ...storyBase,
  card: cardMineEditing,
  pickup: { id: id(500), status: "editing", platformLinks: { tiktok: "https://www.tiktok.com/@example/video/1" }, ownerName: "Riley Park", isMine: true, claimedAt: NOW },
  can: { claim: false, release: true, editStatus: true, editLinks: true, reassign: false },
};
export const storyMinePosted: StoryView = {
  ...storyMineEditing,
  card: cardMinePosted,
  pickup: { ...storyMineEditing.pickup!, status: "posted" },
  can: { claim: false, release: false, editStatus: false, editLinks: true, reassign: false },
};
export const storyTaken: StoryView = {
  ...storyBase,
  card: cardTaken,
  pickup: { id: id(502), status: "picked_up", platformLinks: {}, ownerName: "Jordan Lee", isMine: false, claimedAt: NOW },
  can: { claim: false, release: false, editStatus: false, editLinks: false, reassign: false },
};
export const storyAsSocial: StoryView = {
  ...storyTaken,
  viewer: socialViewer,
  can: { ...storyTaken.can, release: true, reassign: true },
  reassignOptions: [
    { id: id(1), name: "Riley Park" },
    { id: id(3), name: "Casey Morgan" },
  ],
};

// --- Board -------------------------------------------------------------------
export const boardBusy: BoardView = {
  viewer: msjViewer,
  date: DATE,
  rows: [
    { storyId: cardOpen.storyId, title: cardOpen.title, watchRank: 1, tone: "serious", ownerName: null, status: "open", claimedAt: null, platformLinks: {}, ownerId: null, progress: prog(["facebook", "youtube_shorts", "youtube", "x"], []) },
    { storyId: cardMineEditing.storyId, title: cardMineEditing.title, watchRank: 2, tone: "light", ownerName: "Riley Park", status: "editing", claimedAt: NOW, platformLinks: {}, ownerId: msjViewer.id, progress: prog(["facebook", "youtube_shorts", "instagram", "tiktok"], []) },
    { storyId: cardTaken.storyId, title: cardTaken.title, watchRank: 3, tone: "serious", ownerName: "Jordan Lee", status: "picked_up", claimedAt: NOW, platformLinks: {}, ownerId: id(902), progress: prog(["facebook", "youtube_shorts", "x"], []) },
    {
      storyId: cardMinePosted.storyId,
      title: cardMinePosted.title,
      watchRank: null,
      tone: "light",
      ownerName: "Casey Morgan",
      status: "posted",
      claimedAt: NOW,
      platformLinks: { instagram: "https://www.instagram.com/p/EXAMPLE", tiktok: "https://www.tiktok.com/@example/video/2" },
      ownerId: id(903),
      progress: prog(["facebook", "youtube_shorts", "instagram", "tiktok"], ["instagram", "tiktok"]),
    },
  ],
  summary: { open: 1, picked_up: 1, editing: 1, posted: 1 },
  assignOptions: [],
};
export const boardEmpty: BoardView = { ...boardBusy, rows: [], summary: { open: 0, picked_up: 0, editing: 0, posted: 0 } };

// --- Social ------------------------------------------------------------------
const candidates: Story[] = FIXTURE_STORIES.map((f, n) => ({
  id: id(100 + n),
  source: "chartbeat",
  url: f.url,
  title: f.title,
  sections: f.sections,
  concurrents: f.concurrents,
  capturedAt: NOW,
  tone: f.tone,
  toneSource: "ai",
}));
export const socialMorning: SocialView = {
  viewer: socialViewer,
  rules: { updated: "2026-11-02", rules: [{ id: "always-monetized", label: "Every story", accounts: ["Station Facebook page", "Station YouTube Shorts"], why: "Facebook and YouTube pay on every video." }] },
  editor: {
    date: DATE,
    slots: [
      { rank: 1, mode: "picked", storyId: cardOpen.storyId, title: cardOpen.title, url: cardOpen.url ?? "", angle: cardOpen.angle ?? "", tone: "serious" },
      { rank: 2, mode: "typed", storyId: cardTypedIn.storyId, title: cardTypedIn.title, url: "", angle: "Who decides and when", tone: "serious" },
      { rank: 3, mode: "empty", storyId: null, title: "", url: "", angle: "", tone: null },
      { rank: 4, mode: "empty", storyId: null, title: "", url: "", angle: "", tone: null },
      { rank: 5, mode: "empty", storyId: null, title: "", url: "", angle: "", tone: null },
    ],
    options: candidates.map((s) => ({ storyId: s.id, title: s.title, concurrents: s.concurrents, tone: s.tone })),
  },
  board: { ...boardBusy, viewer: socialViewer, assignOptions: [{ id: id(1), name: "Riley Park" }, { id: id(902), name: "Jordan Lee" }, { id: id(903), name: "Casey Morgan" }] },
  ranking: {
    settings: { ...DEFAULT_RANKING, effectiveAt: NOW },
    candidates,
    watchlistStoryIds: [cardOpen.storyId],
    claimedStoryIds: [cardMinePosted.storyId],
    beatMap: BEAT_SECTION_MAP,
    beats: BEATS,
    freshness: "fresh",
    now: NOW,
  },
  csvHost: null,
};
export const socialNoChartbeat: SocialView = {
  ...socialMorning,
  editor: { ...socialMorning.editor, options: [] },
  ranking: { ...socialMorning.ranking, candidates: [], freshness: "no_data" },
};

// --- Ask -----------------------------------------------------------------------
const examples = ["How long should a Reel be?", "How do I get vertical video from a horizontal shoot?"];
export const chatReady: ChatView = { viewer: msjViewer, enabled: true, limit: 30, usedToday: 4, examples };
export const chatLimitReached: ChatView = { ...chatReady, usedToday: 30 };
export const chatDisabled: ChatView = { ...chatReady, enabled: false };
export const chatSampleMessages: ChatMessageVM[] = [
  { role: "user", text: "How long should a Reel be?", citedPage: null, declined: false },
  {
    role: "assistant",
    text: "About 1:00 to 1:10, sometimes shorter. Open on the strongest moment or soundbite in the first seconds.",
    citedPage: { slug: "platform-specs", title: "Platform specs" },
    declined: false,
  },
  { role: "user", text: "Pitch me a story for tomorrow.", citedPage: null, declined: false },
  {
    role: "assistant",
    text: "I can't pitch stories. A journalist has to start and approve every story. I can help with versioning one you're already covering.",
    citedPage: { slug: "guardrails", title: "Guardrails" },
    declined: true,
  },
];

// --- Guide, tools, profile, login -----------------------------------------------
export const guideIndex: GuideIndexView = { pages: GUIDE_PAGES.map(({ slug, title, summary }) => ({ slug, title, summary })) };
export const guideArticle: GuideArticleView = {
  slug: GUIDE_PAGES[1].slug,
  title: GUIDE_PAGES[1].title,
  markdown: GUIDE_PAGES[1].markdown,
  prev: { slug: GUIDE_PAGES[0].slug, title: GUIDE_PAGES[0].title },
  next: { slug: GUIDE_PAGES[2].slug, title: GUIDE_PAGES[2].title },
};
export const tools: ToolsView = { tools: TOOL_LINKS.map(({ name, description, webUrl, appUrl }) => ({ name, description, webUrl, appUrl })) };
export const profile: ProfileView = { viewer: msjViewer, email: "riley.msj@example.com", name: "Riley Park", beats: ["crime", "courts"], allBeats: BEATS };
export const loginEmail: LoginView = { mode: "email", demoPeople: [], error: null };
export const loginExpiredLink: LoginView = { ...loginEmail, error: "That sign-in link expired or was already used. Send a new code." };
export const loginDemo: LoginView = {
  mode: "demo",
  demoPeople: [
    { id: id(1), name: "Riley Park", role: "msj" },
    { id: id(4), name: "Sam Rivera", role: "social" },
  ],
  error: null,
};

// Write (versioning skill) and Learn (prompting lessons)
export const writeReady: WriteView = { enabled: true, limit: 30, usedToday: 4, maxChars: 6000, defaultPlatforms: ["facebook", "youtube_shorts", "instagram"] };
export const writeDisabled: WriteView = { ...writeReady, enabled: false };
export const writeSampleDrafts: PlatformDraftVM[] = [
  {
    platform: "instagram",
    hook: "This is what's left of the Elm Street footbridge.",
    script: "This is what's left of the Elm Street footbridge.\nTuesday's storm brought it down just after 6 a.m.\nThe town says no one was hurt.",
    caption: "Tuesday's storm took out the Elm Street footbridge in Riverton. Town officials say no one was hurt. #Riverton #storm",
    notes: "[CHECK: reopening date not in script]",
  },
];
export const learn: LearnView = { lessons: LESSONS };
