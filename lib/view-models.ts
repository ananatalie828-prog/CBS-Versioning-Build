// What each screen receives. Components in components/ render these and call
// the callbacks they're given; they never fetch data themselves. A redesign can
// replace components/ freely as long as it consumes these shapes.
import type { Platform, Tone } from "./types";
import type { PieceKind } from "./pieces";

export type RecommendationsState = "ok" | "stale" | "expired" | "no_data" | "none";

export interface GuideLinkVM {
  slug: string;
  title: string;
}

/** One of Chartbeat's top stories on the home page. */
export interface ChartbeatStoryVM {
  id: string;
  title: string;
  url: string | null;
  tone: Tone | null;
  concurrents: number;
  sections: string[];
  /** 1 = post first. */
  rank: number;
  /** Chartbeat-based advice: how much it matters now, why, where and what to post. */
  priority: number;
  why: string[];
  postTo: { platform: string; label: string; reason: string }[];
  make: string;
}

export interface HomeView {
  chartbeat: ChartbeatStoryVM[];
  state: RecommendationsState;
  updatedAt: string | null;
}

/** One piece to make for a story, with everything its page needs. */
export interface PieceView {
  storyTitle: string;
  /** Where "Back" goes. */
  backHref: string;
  /** The MSJ's script from the story questions, pre-filled into the paste box. */
  initialInput: string;
  /** The story's tone; decides which hook frameworks the draft may use. */
  tone: Tone | null;
  /** Hook frameworks this story's tone allows (empty for pieces without hooks). */
  hookStyles: string[];
  piece: {
    id: string;
    kind: PieceKind;
    label: string;
    summary: string;
    platforms: Platform[];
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

export interface ChatMessageVM {
  role: "user" | "assistant";
  text: string;
  citedPage: GuideLinkVM | null;
  declined: boolean;
}

export interface ChatView {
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

// Callbacks the screens receive (server actions in app/**/actions.ts).
export interface PlatformDraftVM {
  platform: Platform;
  /** Three hook options, best first, each labelled with its framework. */
  hooks: { text: string; framework: string }[];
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

/** Edit: footage is read in the browser; only the plan step uses AI. */
export interface EditView {
  enabled: boolean;
  limit: number;
  usedToday: number;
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
