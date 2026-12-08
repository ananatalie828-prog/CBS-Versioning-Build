// FAKE view states for every screen, so the design can be checked without a
// database. tests/fixtures-render.test.ts renders each one.
import { GUIDE_PAGES } from "../guide.generated";
import { LESSONS } from "../lessons";
import { newStoryInput } from "../story-input";
import { TOOL_LINKS } from "./reference";
import { FIXTURE_STORIES } from "./stories";
import type { ChartbeatStoryVM, ChatMessageVM, ChatView, EditView, GuideArticleView, GuideIndexView, HomeView, LearnView, PieceView, PlatformDraftVM, ToolsView, WriteView } from "../view-models";

const NOW = "2026-10-07T14:00:00.000Z";
const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;

// --- Home ------------------------------------------------------------------------
const chartbeat: ChartbeatStoryVM[] = FIXTURE_STORIES.slice(0, 8).map((s, n) => ({
  id: id(n + 1),
  title: s.title,
  url: s.url,
  tone: s.tone,
  concurrents: s.concurrents,
  sections: s.sections,
  rank: n + 1,
  priority: 90 - n * 8,
  why: n === 0 ? ["Rising: 40 → 120 readers", "45% came from social", "Readers stay 1:05"] : n === 1 ? ["Most readers from Google Discover"] : [],
  postTo: [
    ...(n === 0 ? [{ platform: "instagram", label: "Instagram", reason: "It's spreading on social" }, { platform: "tiktok", label: "TikTok", reason: "It's spreading on social" }] : []),
    { platform: "facebook", label: "Facebook", reason: "Pays on every video" },
    { platform: "youtube_shorts", label: "YouTube Shorts", reason: "Pays on every video" },
  ],
  make: n === 0 ? "Explainer: a carousel of the key facts, or a 60 to 90 s video" : "Short vertical video, 30 to 60 s, leading with the key fact",
}));
export const homeOk: HomeView = { chartbeat, state: "ok", updatedAt: NOW };
export const homeStale: HomeView = { ...homeOk, state: "stale" };
export const homeNoData: HomeView = { chartbeat: [], state: "no_data", updatedAt: null };

// --- The story being versioned -----------------------------------------------------
export const storyChartbeat = newStoryInput({ id: "cb-1", source: "chartbeat", chartbeatId: id(1), url: chartbeat[0].url, title: chartbeat[0].title, tone: "light", topics: ["weather"] });
export const storyOwnFull = newStoryInput({
  id: "own-1",
  title: "Neighbors push back on a proposed cell tower",
  tone: "serious",
  script: "A Dorchester neighborhood group is pushing back on a proposed 120-foot cell tower. About 60 residents packed a meeting Tuesday night.",
  topics: ["politics"],
  longMaterial: true,
  onCamera: true,
  strongVisuals: true,
});

// --- One piece of media --------------------------------------------------------
export const pieceVertical: PieceView = {
  storyTitle: storyOwnFull.title,
  backHref: "/version",
  initialInput: "",
  tone: "serious",
  hookStyles: ["Result first", "Soundbite first", "A real question"],
  piece: {
    id: "vertical_video",
    kind: "film",
    label: "Vertical video",
    summary: "9:16 cut, 30–60 seconds, captions burned in",
    platforms: ["facebook", "tiktok"],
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
  initialInput: storyOwnFull.script,
  piece: { ...pieceVertical.piece, id: "captions", kind: "write", label: "Captions", summary: "Post text for each platform", filmSteps: [], tools: [], inputHint: "Paste your approved script" },
  aiEnabled: false,
};
export const pieceSampleDraft = { text: "Fire crews battled flames overnight on [CHECK: street name not in script].\nFull story at 5.", checks: ["[CHECK: street name not in script]"] };

// --- Ask -----------------------------------------------------------------------
const examples = ["How long should a Reel be?", "How do I get vertical video from a horizontal shoot?"];
export const chatReady: ChatView = { enabled: true, limit: 30, usedToday: 4, examples };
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

// --- Guide, tools -----------------------------------------------
export const guideIndex: GuideIndexView = { pages: GUIDE_PAGES.map(({ slug, title, summary }) => ({ slug, title, summary })) };
export const guideArticle: GuideArticleView = {
  slug: GUIDE_PAGES[1].slug,
  title: GUIDE_PAGES[1].title,
  markdown: GUIDE_PAGES[1].markdown,
  prev: { slug: GUIDE_PAGES[0].slug, title: GUIDE_PAGES[0].title },
  next: { slug: GUIDE_PAGES[2].slug, title: GUIDE_PAGES[2].title },
};
export const tools: ToolsView = { tools: TOOL_LINKS.map(({ name, description, webUrl, appUrl }) => ({ name, description, webUrl, appUrl })) };
// Write (versioning skill) and Learn (prompting lessons)
export const writeReady: WriteView = { enabled: true, limit: 30, usedToday: 4, maxChars: 6000, defaultPlatforms: ["facebook", "youtube_shorts", "instagram"] };
export const writeDisabled: WriteView = { ...writeReady, enabled: false };

export const editReady: EditView = { enabled: true, limit: 30, usedToday: 4 };
export const editDisabled: EditView = { ...editReady, enabled: false };
export const writeSampleDrafts: PlatformDraftVM[] = [
  {
    platform: "instagram",
    hooks: [
      { text: "This is what's left of the Elm Street footbridge.", framework: "Result first" },
      { text: "Is the Elm Street footbridge coming back?", framework: "A real question" },
      { text: "6 a.m. Tuesday: the storm hits Elm Street.", framework: "Specific number" },
    ],
    script: "This is what's left of the Elm Street footbridge.\nTuesday's storm brought it down just after 6 a.m.\nThe town says no one was hurt.",
    caption: "Tuesday's storm took out the Elm Street footbridge in Riverton. Town officials say no one was hurt. #Riverton #storm",
    notes: "[CHECK: reopening date not in script]",
  },
];
export const learn: LearnView = { lessons: LESSONS };
