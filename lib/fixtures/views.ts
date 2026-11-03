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
  PieceView,
  PieceVM,
  StoryCardVM,
  StoryListItemVM,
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
const item = (n: number, over: Partial<StoryListItemVM> = {}): StoryListItemVM => {
  const f = FIXTURE_STORIES[n];
  return {
    storyId: id(100 + n),
    title: f.title,
    url: f.url,
    origin: "chartbeat",
    rank: null,
    angle: null,
    tone: f.tone,
    concurrents: f.concurrents,
    assignee: null,
    pickupId: null,
    status: "open",
    isMine: false,
    progress: prog(["facebook", "youtube_shorts"], []),
    ...over,
  };
};
const editorial = (n: number, rank: number, angle: string, over: Partial<StoryListItemVM> = {}) => item(n, { origin: "editorial", rank, angle, concurrents: null, ...over });
export const listMine = editorial(0, 2, "Before/after drone shot", {
  assignee: { id: msjViewer.id, name: msjViewer.name },
  pickupId: id(500),
  status: "editing",
  isMine: true,
  progress: prog(["facebook", "youtube_shorts", "instagram", "tiktok"], ["facebook"]),
});
export const listTaken = editorial(4, 3, "Confirmed facts only", { assignee: { id: id(902), name: "Jordan Lee" }, pickupId: id(502), status: "picked_up" });
export const listOpen = editorial(1, 1, "Explain the delay in one line");
const listChartbeat = [item(13), item(14, { assignee: { id: id(903), name: "Casey Morgan" }, pickupId: id(503), status: "posted", progress: prog(["facebook", "instagram"], ["facebook", "instagram"]) }), item(3), item(19)];

const base: TodayView = {
  viewer: msjViewer,
  date: DATE,
  mine: [listMine],
  others: [listOpen, listTaken, ...listChartbeat],
  list: { chartbeat: "ok", chartbeatUpdated: NOW },
  brollCount: 0,
  edit: null,
};
export const todayFull = base;
export const todayNothingAssigned: TodayView = { ...base, mine: [] };
export const todayEmptyList: TodayView = { ...base, mine: [], others: [] };
export const todayStale: TodayView = { ...base, list: { ...base.list, chartbeat: "stale" } };
export const todayExpired: TodayView = { ...base, others: [listOpen, listTaken], list: { chartbeat: "expired", chartbeatUpdated: "2026-10-07T10:00:00.000Z" } };
export const todayNoData: TodayView = { ...base, others: [listOpen], list: { chartbeat: "no_data", chartbeatUpdated: null } };
const socialRoster = [
  { id: msjViewer.id, name: "Riley Park", load: 1, max: 2 },
  { id: id(902), name: "Jordan Lee", load: 1, max: 2 },
  { id: id(903), name: "Casey Morgan", load: 2, max: 2 },
  { id: id(904), name: "Taylor Brooks", load: 0, max: 2 },
];
export const todayAsSocial: TodayView = {
  ...base,
  viewer: socialViewer,
  mine: [],
  others: [{ ...listMine, isMine: false }, listOpen, listTaken, ...listChartbeat],
  brollCount: 2,
  edit: { roster: socialRoster, removed: [{ storyId: id(990), title: "Restaurant inspection results for the month", removedAt: NOW }], maxEditorial: 20 },
};
export const todayAsSocialEmpty: TodayView = { ...todayAsSocial, others: [...listChartbeat], edit: { roster: socialRoster, removed: [], maxEditorial: 20 } };

function prog(all: Platform[], posted: Platform[]): ProgressVM {
  return { done: posted.length, total: all.length, platforms: all.map((platform) => ({ platform, posted: posted.includes(platform) })) };
}
const suggestedFixture: SuggestedAccountVM[] = [
  { id: "station_facebook", platform: "facebook", owner: "station", label: "Station Facebook page", why: "Facebook and YouTube pay on every video." },
  { id: "station_youtube_shorts", platform: "youtube_shorts", owner: "station", label: "Station YouTube Shorts", why: "Facebook and YouTube pay on every video." },
  { id: "instagram_collab", platform: "instagram", owner: "station", label: "Station Instagram, with you as collaborator", why: "Light stories travel on Instagram.", collab: true },
  { id: "reporter_tiktok", platform: "tiktok", owner: "reporter", label: "Your TikTok", why: "Light stories travel on TikTok." },
];

const piecesFixture: PieceVM[] = [
  { id: "vertical_video", kind: "film", label: "Vertical video", summary: "9:16 cut, 30–60 seconds, captions burned in", platforms: ["facebook", "youtube_shorts", "tiktok"] },
  { id: "selfie_video", kind: "film", label: "Selfie video", summary: "You on location, first person, 20–45 seconds", platforms: ["tiktok"] },
  { id: "captions", kind: "write", label: "Captions", summary: "Post text for each platform", platforms: ["facebook", "youtube_shorts", "tiktok"] },
];

// --- Story page --------------------------------------------------------------
const guideLinks = GUIDE_PAGES.slice(0, 3).map(({ slug, title }) => ({ slug, title }));
const storyBase: StoryView = {
  viewer: msjViewer,
  card: cardOpen,
  guideLinks,
  suggested: suggestedFixture,
  pieces: piecesFixture,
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
    { id: id(1), name: "Riley Park", full: false },
    { id: id(3), name: "Casey Morgan", full: true },
  ],
};

// --- One piece of media --------------------------------------------------------
export const pieceVertical: PieceView = {
  viewer: msjViewer,
  storyId: cardMineEditing.storyId,
  storyTitle: cardMineEditing.title,
  angle: "Before/after drone shot",
  isMine: true,
  pickupId: id(500),
  piece: {
    ...piecesFixture[0],
    bestPractices: ["9:16 at 1080×1920, 30–60 seconds.", "Hook in the first 1–3 seconds."],
    filmSteps: ["Hold the phone upright and shoot 10–15 seconds of something moving.", "Reframe the package to 9:16 in Mimir Editor."],
    tools: ["Mimir", "Premiere"],
    inputHint: "Paste your approved script, or the soundbites and what you shot",
    promptTemplate: "Write a shot plan.\n\nApproved script:\n[PASTE YOUR APPROVED SCRIPT HERE]",
  },
  aiEnabled: true,
  maxChars: 6000,
};
export const pieceCaptionsNoAi: PieceView = {
  ...pieceVertical,
  isMine: false,
  pickupId: null,
  piece: { ...pieceVertical.piece, ...piecesFixture[2], filmSteps: [], tools: [], inputHint: "Paste your approved script" },
  aiEnabled: false,
};
export const pieceSampleDraft = { text: "Fire crews battled flames overnight.\nFull story at 5.", checks: ["[CHECK: street name not in script]"] };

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
  assign: {
    date: DATE,
    roster: socialRoster,
    removed: [],
    editorial: [listOpen, { ...listMine, isMine: false }, listTaken],
    chartbeat: listChartbeat,
    list: { chartbeat: "ok", chartbeatUpdated: NOW },
    maxEditorial: 20,
  },
  flags: [
    { id: id(700), storyId: listMine.storyId, storyTitle: listMine.title, msjName: "Riley Park", message: "Drone pass at 0:45, kids building a seaweed monster at 2:10 (Mimir: SEAWEED_RAW_02).", createdAt: NOW },
  ],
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
  assign: { ...socialMorning.assign, chartbeat: [], list: { chartbeat: "no_data", chartbeatUpdated: null } },
  flags: [],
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
