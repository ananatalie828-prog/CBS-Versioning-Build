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
  /** Ideas / outline path: the Materials questions. Write gets them; the Editor doesn't use them. */
  oneLine: string;
  hook: string;
  audience: string;
  keyFacts: string;
  assets: AssetId[];
  assetsNote: string;
  ideaTone: IdeaTone | null;
  cta: string;
}

/** What an MSJ with ideas or an outline has to show the story with. */
export const ASSETS = [
  { id: "footage", label: "Footage" },
  { id: "sound", label: "Interviews / sound" },
  { id: "graphics", label: "Graphics" },
  { id: "photos", label: "Photos" },
] as const;
export type AssetId = (typeof ASSETS)[number]["id"];

/** The tone of an ideas story. Breaking and explainer are serious, so Write offers only the plain, fact-first hooks. */
export const IDEA_TONES = [
  { id: "breaking", label: "Breaking", body: "News as it happens: the clearest fact first.", tone: "serious" },
  { id: "explainer", label: "Explainer", body: "What it means and what happens next.", tone: "serious" },
  { id: "light", label: "Light / feature", body: "A people or feel-good story. Lighter hooks allowed.", tone: "light" },
] as const satisfies readonly { id: string; label: string; body: string; tone: Tone }[];
export type IdeaTone = (typeof IDEA_TONES)[number]["id"];
export const MAX_IDEA_LINE = 300;

/**
 * The short-video platforms the guided flow offers, in the order shown, with
 * the length, hook and ending advice from the platform guide
 * (content/guide/02-platform-specs.md, 09-platform-best-practices.md). X has
 * no length guidance in the guides yet, so it has no range and never narrows
 * the recommended lengths.
 */
export interface ShortVideoPlatform {
  id: Platform;
  label: string;
  body: string;
  length: string;
  /** Seconds that count as recommended, for marking the length choices; null where the guides give none. */
  range: [number, number] | null;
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
  {
    id: "x",
    label: "X",
    body: "The vertical cut on the station's X account",
    length: "no X length in the guide yet; ask the social team",
    range: null,
    hook: "first 1 to 3 seconds",
    ending: "one ask",
    tip: "Post the vertical cut with one plain line of news, under 260 characters (from the step-by-step guide and the X post piece). Check the format with the social team.",
  },
];
/** The target lengths offered, in seconds: 00:15 to 01:45 in 15-second steps. */
export const LENGTH_OPTIONS = [15, 30, 45, 60, 75, 90, 105] as const;

/** A length as a timecode: 15 → "00:15", 90 → "01:30". */
export function timecode(s: number): string {
  const t = Math.max(0, Math.round(s));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
export const MAX_MUST = 1000;

/** The lengths that suit every picked platform with a known range, or null if none does or nothing's known. */
export function recommendedLengths(platforms: Platform[]): number[] {
  const ranges = SHORT_VIDEO_PLATFORMS.filter((p) => platforms.includes(p.id)).flatMap((p) => (p.range ? [p.range] : []));
  if (!ranges.length) return [];
  return LENGTH_OPTIONS.filter((l) => ranges.every(([lo, hi]) => l >= lo && l <= hi));
}

type NoteFields = "lengthS" | "mustInclude" | "mustAvoid" | "material" | "hook" | "audience" | "assets" | "assetsNote" | "ideaTone" | "cta";

/**
 * Direction for the AI drafts, as one block: target length, must include and
 * leave out, and on the ideas path the hook, audience, what there is to show,
 * tone and call to action. None of it is a fact; facts go in `storyFacts`.
 */
export function draftingNotes(s: Pick<StoryInput, NoteFields>): string {
  const ideas = s.material === "ideas";
  const assets = ASSETS.filter((a) => s.assets.includes(a.id)).map((a) => a.label.toLowerCase());
  const show = [assets.join(", "), s.assetsNote.trim()].filter(Boolean).join(". ");
  return [
    s.lengthS ? `Target length: about ${s.lengthS} seconds.` : "",
    // Must include and leave out are the full package's questions; ideas have key facts instead.
    !ideas && s.mustInclude.trim() ? `Must include: ${s.mustInclude.trim()}` : "",
    !ideas && s.mustAvoid.trim() ? `Must leave out: ${s.mustAvoid.trim()}` : "",
    ideas && s.hook.trim() ? `Hook for this platform: ${s.hook.trim()}` : "",
    ideas && s.audience.trim() ? `Audience: ${s.audience.trim()}` : "",
    ideas && show ? `Available to show: ${show}` : "",
    ideas && s.ideaTone ? `Tone: ${IDEA_TONES.find((t) => t.id === s.ideaTone)!.label.toLowerCase()}.` : "",
    ideas && s.cta.trim() ? `Call to action: ${s.cta.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * On the ideas path, the story in one sentence and its key facts: material the
 * drafts may state, so they go with the outline rather than the directions
 * (which never add facts). Empty on the package path.
 */
export function storyFacts(s: Pick<StoryInput, "material" | "oneLine" | "keyFacts">): string {
  if (s.material !== "ideas") return "";
  return [s.oneLine.trim() ? `The story in one sentence: ${s.oneLine.trim()}` : "", s.keyFacts.trim() ? `Key facts:\n${s.keyFacts.trim()}` : ""].filter(Boolean).join("\n\n");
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
    oneLine: seed.oneLine ?? "",
    hook: seed.hook ?? "",
    audience: seed.audience ?? "",
    keyFacts: seed.keyFacts ?? "",
    assets: seed.assets ?? [],
    assetsNote: seed.assetsNote ?? "",
    ideaTone: seed.ideaTone ?? null,
    cta: seed.cta ?? "",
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
  const line = (v: unknown) => (typeof v === "string" ? v.slice(0, MAX_IDEA_LINE) : "");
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
    oneLine: line(r.oneLine),
    hook: line(r.hook),
    audience: line(r.audience),
    keyFacts: typeof r.keyFacts === "string" ? r.keyFacts.slice(0, MAX_MUST) : "",
    assets: Array.isArray(r.assets) ? ASSETS.filter((a) => (r.assets as unknown[]).includes(a.id)).map((a) => a.id) : [],
    assetsNote: line(r.assetsNote),
    ideaTone: IDEA_TONES.find((t) => t.id === r.ideaTone)?.id ?? null,
    cta: line(r.cta),
  });
}
