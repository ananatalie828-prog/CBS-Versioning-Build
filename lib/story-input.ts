import { piecesFor, type StoryPiece } from "./pieces";
import { POSTING_RULES, suggestAccounts, type StoryFacts, type Suggestion } from "./posting-rules";
import { PLATFORMS, type Platform, type Tone } from "./types";

/**
 * The story an MSJ is versioning, as they describe it in the hub. It lives in
 * the browser only (localStorage): scripts may be unaired, so the server never
 * stores them. Pure functions here run on both server and client.
 */
export interface StoryInput {
  id: string;
  /** Where it started: typed in by the MSJ, or picked from Chartbeat. */
  source: "own" | "chartbeat";
  chartbeatId: string | null;
  url: string | null;
  title: string;
  tone: Tone | null;
  /** The approved script, or a description of the story. */
  script: string;
  topics: TopicId[];
  /** Yes/no details that change where it goes and what to make; null = not answered. */
  longMaterial: boolean | null;
  onCamera: boolean | null;
  strongVisuals: boolean | null;
  /** Guided flow: what the MSJ has to start from; null = not answered yet. */
  material: StoryMaterial | null;
  /** Guided flow: the platforms the MSJ picked. Empty = not picked yet. */
  platforms: Platform[];
  /** The platforms Chartbeat recommends for this story, marked in the flow even if unpicked. */
  suggestedPlatforms: Platform[];
  /** Optional editorial directions, free text, passed on to Write and Edit. */
  directions: string;
  /** Guided flow: target length of the short video in seconds; null = not picked. */
  lengthS: number | null;
  /** Optional: shots, soundbites or facts that have to be in, and what to keep out. */
  mustInclude: string;
  mustAvoid: string;
}

/**
 * The short-video platforms the guided flow offers, in the order shown, with
 * the length, hook and ending advice from the platform guide
 * (content/guide/02-platform-specs.md, 09-platform-best-practices.md). X waits
 * until it has its own drafting rules.
 */
export interface ShortVideoPlatform {
  id: Platform;
  label: string;
  body: string;
  length: string;
  /** Seconds that count as recommended, for marking the length choices. */
  range: [number, number];
  hook: string;
  ending: string;
  tip: string;
}
export const SHORT_VIDEO_PLATFORMS: ShortVideoPlatform[] = [
  {
    id: "instagram",
    label: "Instagram Reels",
    body: "Vertical video in the Reels feed",
    length: "30 to 60 s; station practice is about 1:00 to 1:10",
    range: [30, 70],
    hook: "first 1 to 3 seconds",
    ending: "a specific send: \"Send this to someone who drives Route 9\"",
    tip: "Keep text off the bottom 35%.",
  },
  {
    id: "tiktok",
    label: "TikTok",
    body: "Vertical video in the For You feed",
    length: "30 to 60 s for news; station practice is about 1:00 to 1:10",
    range: [30, 70],
    hook: "first 3 seconds",
    ending: "follow for updates, a real opinion question, or \"Part 2\"",
    tip: "Grab attention, then add short, clear text early so viewers know what they're getting.",
  },
  {
    id: "youtube_shorts",
    label: "YouTube Shorts",
    body: "Vertical video in the Shorts feed",
    length: "30 to 60 s; up to 3 minutes still counts as a Short",
    range: [30, 60],
    hook: "first 1 to 3 seconds",
    ending: "a frame that loops back to the start, or a tease of the full story",
    tip: "No custom thumbnail, so the first frames do the work.",
  },
  {
    id: "facebook",
    label: "Facebook Reels",
    body: "The vertical cut on the station's page",
    length: "same as Instagram Reels, 30 to 60 s",
    range: [30, 60],
    hook: "first 1 to 3 seconds",
    ending: "one ask, or \"Full story at 5 on [station]\"",
    tip: "No Facebook-specific rules in the guide yet; check with the social team.",
  },
];
export const LENGTH_OPTIONS = [15, 30, 45, 60, 90] as const;
export const MAX_MUST = 1000;

/** The lengths that suit every picked platform with a known range, or null if none does or nothing's known. */
export function recommendedLengths(platforms: Platform[]): number[] {
  const ranges = SHORT_VIDEO_PLATFORMS.filter((p) => platforms.includes(p.id)).map((p) => p.range);
  if (!ranges.length) return [];
  return LENGTH_OPTIONS.filter((l) => ranges.every(([lo, hi]) => l >= lo && l <= hi));
}

/** Must include, leave out and target length as one block of direction for the AI drafts. */
export function draftingNotes(s: Pick<StoryInput, "lengthS" | "mustInclude" | "mustAvoid">): string {
  return [
    s.lengthS ? `Target length: about ${s.lengthS} seconds.` : "",
    s.mustInclude.trim() ? `Must include: ${s.mustInclude.trim()}` : "",
    s.mustAvoid.trim() ? `Must leave out: ${s.mustAvoid.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** "package": the aired package (video and/or transcript). "ideas": notes or a story outline, text only. */
export type StoryMaterial = "package" | "ideas";
export const MAX_DIRECTIONS = 1000;

/** Story topics, each mapped to the section keywords the posting rules match on. */
export const TOPICS = [
  { id: "crime", label: "Crime & courts", sections: ["crime", "courts"] },
  { id: "weather", label: "Weather & traffic", sections: ["weather", "traffic", "transportation"] },
  { id: "politics", label: "Politics & government", sections: ["politics"] },
  { id: "health", label: "Health", sections: ["health"] },
  { id: "business", label: "Business & money", sections: ["business", "money"] },
  { id: "education", label: "Education", sections: ["education"] },
  { id: "sports", label: "Sports", sections: ["sports"] },
  { id: "community", label: "Community & human interest", sections: ["community"] },
  { id: "lifestyle", label: "Food, arts & lifestyle", sections: ["food", "lifestyle", "entertainment"] },
] as const;
export type TopicId = (typeof TOPICS)[number]["id"];

export const DETAIL_QUESTIONS = [
  { key: "onCamera", label: "Can you do a selfie debrief from the scene?", hint: "It's the default for most stories. Say no if you can't, and the selfie video and your own account drop off." },
  { key: "strongVisuals", label: "Do you have strong photos, or several key facts to walk through?", hint: "That's carousel material for Instagram." },
] as const;
export type DetailKey = (typeof DETAIL_QUESTIONS)[number]["key"];

export const MAX_STORY_SCRIPT = 6000;

export function newStoryInput(seed: Partial<StoryInput> = {}): StoryInput {
  return {
    id: seed.id ?? (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now())),
    source: seed.source ?? "own",
    chartbeatId: seed.chartbeatId ?? null,
    url: seed.url ?? null,
    title: seed.title ?? "",
    tone: seed.tone ?? null,
    script: seed.script ?? "",
    topics: seed.topics ?? [],
    longMaterial: seed.longMaterial ?? null,
    onCamera: seed.onCamera ?? null,
    strongVisuals: seed.strongVisuals ?? null,
    material: seed.material ?? null,
    platforms: seed.platforms ?? [],
    suggestedPlatforms: seed.suggestedPlatforms ?? [],
    directions: seed.directions ?? "",
    lengthS: seed.lengthS ?? null,
    mustInclude: seed.mustInclude ?? "",
    mustAvoid: seed.mustAvoid ?? "",
  };
}

/** Topics for a Chartbeat story, from its section names. */
export function topicsFromSections(sections: string[]): TopicId[] {
  const s = sections.map((x) => x.toLowerCase());
  return TOPICS.filter((t) => t.sections.some((k) => s.some((x) => x.includes(k)))).map((t) => t.id);
}

export function factsOf(input: StoryInput): StoryFacts {
  return {
    tone: input.tone,
    sections: input.topics.flatMap((id) => TOPICS.find((t) => t.id === id)?.sections ?? []),
    onWatchlist: false,
    longMaterial: input.longMaterial,
    onCamera: input.onCamera,
    strongVisuals: input.strongVisuals,
  };
}

export interface StoryPlan {
  accounts: Suggestion[];
  pieces: StoryPiece[];
}

/** The rule file minus tone rules, for a story whose tone hasn't been picked yet. */
const NO_TONE_RULES = { ...POSTING_RULES, rules: POSTING_RULES.rules.filter((r) => !r.when.tone) };

/**
 * Where a story goes and what to make for it, from the station's posting rules.
 * No AI. Until a tone is picked, tone rules wait (rather than assuming serious).
 */
export function planFor(input: StoryInput): StoryPlan {
  const accounts = suggestAccounts(factsOf(input), input.tone ? POSTING_RULES : NO_TONE_RULES);
  const platforms = [...new Set(accounts.map((a) => a.platform))];
  const hasReporter = input.onCamera !== false && accounts.some((a) => a.owner === "reporter" || a.collab);
  return { accounts, pieces: piecesFor(platforms, hasReporter, input.strongVisuals === true) };
}

/**
 * The pieces to make. The platforms the MSJ picked in the guided flow decide
 * it; a story from before the flow (none picked) falls back to the posting
 * rules. The selfie debrief is the default unless the reporter said no;
 * a carousel only when the story has the material.
 */
export function storyPieces(input: StoryInput): StoryPiece[] {
  if (input.platforms.length === 0) return planFor(input).pieces;
  return piecesFor(input.platforms, input.onCamera !== false, input.strongVisuals === true);
}

/** Parses a stored story, dropping anything malformed. */
export function parseStoryInput(raw: unknown): StoryInput | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.title !== "string") return null;
  const bool = (v: unknown) => (v === true || v === false ? v : null);
  return newStoryInput({
    id: r.id,
    source: r.source === "chartbeat" ? "chartbeat" : "own",
    chartbeatId: typeof r.chartbeatId === "string" ? r.chartbeatId : null,
    url: typeof r.url === "string" ? r.url : null,
    title: r.title.slice(0, 300),
    tone: r.tone === "light" || r.tone === "serious" ? r.tone : null,
    script: typeof r.script === "string" ? r.script.slice(0, MAX_STORY_SCRIPT) : "",
    topics: Array.isArray(r.topics) ? (r.topics.filter((t) => TOPICS.some((x) => x.id === t)) as TopicId[]) : [],
    longMaterial: bool(r.longMaterial),
    onCamera: bool(r.onCamera),
    strongVisuals: bool(r.strongVisuals),
    material: r.material === "package" || r.material === "ideas" ? r.material : null,
    platforms: Array.isArray(r.platforms) ? PLATFORMS.filter((p) => (r.platforms as unknown[]).includes(p)) : [],
    suggestedPlatforms: Array.isArray(r.suggestedPlatforms) ? PLATFORMS.filter((p) => (r.suggestedPlatforms as unknown[]).includes(p)) : [],
    directions: typeof r.directions === "string" ? r.directions.slice(0, MAX_DIRECTIONS) : "",
    lengthS: LENGTH_OPTIONS.includes(r.lengthS as (typeof LENGTH_OPTIONS)[number]) ? (r.lengthS as number) : null,
    mustInclude: typeof r.mustInclude === "string" ? r.mustInclude.slice(0, MAX_MUST) : "",
    mustAvoid: typeof r.mustAvoid === "string" ? r.mustAvoid.slice(0, MAX_MUST) : "",
  });
}
