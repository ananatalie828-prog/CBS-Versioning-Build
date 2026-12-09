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
  /** Ideas path, asked with the platforms: whether the MSJ already has a script. Yes goes straight to Write and skips the Materials questions; null = not answered. */
  hasScript: boolean | null;
  /** Target length of the short video in seconds, set on Write's slider (a Chartbeat pick starts it at the platforms' shortest); null = not set. */
  lengthS: number | null;
  /** Optional: shots, soundbites or facts that have to be in, and what to keep out. */
  mustInclude: string;
  mustAvoid: string;
  /**
   * Ideas / outline path: the Materials questions. Write gets them; the Editor
   * doesn't use them. The outline and key facts are `script`, the one required
   * answer.
   */
  whereWhen: string;
  /** Quotes the MSJ will use, word for word with who said them. Typed or pasted only: no dictation, so nothing is misheard into a misquote. */
  quotes: string;
  assets: AssetId[];
  assetsNote: string;
  /** Who delivers the script: the MSJ on camera, a voiceover, or text on screen only; null = the draft decides. The Materials page's "You on camera" chip is the camera choice. */
  toldBy: ToldBy | null;
  /** What the script opens on: the first of the quotes, or the clearest fact; null = the draft decides. Set on Write's brief card. */
  leadWith: LeadWith | null;
  ideaTone: IdeaTone | null;
  /** Additional notes: direction for the draft (a call to action, what to lead with, what to leave out), never stated as fact. */
  notes: string;
  /** No longer asked: the story in one sentence (the step 1 headline does that job), the hook, who it's for, key facts (now part of the outline) and the call to action (now in the notes). Kept so older stories don't lose them; key facts from before are still drafted from. */
  oneLine: string;
  hook: string;
  audience: string;
  keyFacts: string;
  cta: string;
}

/** What an MSJ with ideas or an outline has to show the story with. Whether they're on camera is `toldBy`. */
export const ASSETS = [
  { id: "footage", label: "Footage" },
  { id: "sound", label: "Interviews / sound" },
  { id: "graphics", label: "Graphics" },
  { id: "photos", label: "Photos" },
] as const;
export type AssetId = (typeof ASSETS)[number]["id"];

/** Who delivers the script. It decides whether it's written to say to camera, to read over video, or as on-screen text. */
export const TOLD_BY = [
  { id: "camera", label: "You on camera", direction: "you on camera: write it for them to say to camera." },
  { id: "voiceover", label: "Voiceover", direction: "voiceover: write it to be read over video." },
  { id: "text", label: "Text on screen", direction: "text on screen only: no voice; the script is the on-screen text, in short cards, and the word budget counts it." },
] as const;
export type ToldBy = (typeof TOLD_BY)[number]["id"];

/** What the script opens on. Hook guide: on social the soundbite often comes first; serious stories open on the clearest fact or the strongest quote. */
export const LEAD_WITH = [
  { id: "quote", label: "A quote", direction: "open on the first quote given, word for word and attributed." },
  { id: "fact", label: "The clearest fact", direction: "open on the clearest fact, not a quote." },
] as const;
export type LeadWith = (typeof LEAD_WITH)[number]["id"];

/**
 * Spoken words a second, to turn a target length into a word budget. 2.5 (150
 * a minute) is a common broadcast pace; it's an assumption, not from the Hub's
 * guides or a measurement, so check it against real drafts.
 */
export const SPOKEN_WORDS_PER_SECOND = 2.5;

/** The tone of an ideas story. Breaking and explainer are serious, so Write offers only the plain, fact-first hooks. */
export const IDEA_TONES = [
  { id: "breaking", label: "Breaking", body: "News as it happens: the clearest fact first.", tone: "serious" },
  { id: "explainer", label: "Explainer", body: "What it means and what happens next.", tone: "serious" },
  { id: "light", label: "Light / feature", body: "A people or feel-good story. Lighter hooks allowed.", tone: "light" },
] as const satisfies readonly { id: string; label: string; body: string; tone: Tone }[];
export type IdeaTone = (typeof IDEA_TONES)[number]["id"];
export const MAX_IDEA_LINE = 300;
/** Quotes word for word: room for a few soundbites. */
export const MAX_QUOTES = 2000;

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
/** A target length is set on a slider, Write's and the Editor's alike: 15 seconds to 3 minutes, in 5-second steps. */
export const LENGTH_MIN_S = 15;
export const LENGTH_MAX_S = 180;
export const LENGTH_STEP_S = 5;
/** Whether a number is a length the sliders can be set to. */
export const isTargetLength = (s: unknown): s is number => typeof s === "number" && Number.isInteger(s) && s >= LENGTH_MIN_S && s <= LENGTH_MAX_S && s % LENGTH_STEP_S === 0;

/**
 * The lengths the platform step used to offer, 00:15 to 01:45. The Editor
 * still shares only these with the story (components/edit/EditRoute.tsx).
 */
export const LENGTH_OPTIONS = [15, 30, 45, 60, 75, 90, 105] as const;
export const MAX_MUST = 1000;

/** The range of lengths, in seconds, that suits every picked platform with a known range; null if nothing's known or they don't overlap. */
export function recommendedRange(platforms: readonly Platform[]): [number, number] | null {
  const ranges = SHORT_VIDEO_PLATFORMS.filter((p) => platforms.includes(p.id)).flatMap((p) => (p.range ? [p.range] : []));
  if (!ranges.length) return null;
  const lo = Math.max(...ranges.map((r) => r[0]));
  const hi = Math.min(...ranges.map((r) => r[1]));
  return lo <= hi ? [lo, hi] : null;
}

type NoteFields = "mustInclude" | "mustAvoid" | "material" | "assets" | "assetsNote" | "toldBy" | "leadWith" | "ideaTone" | "notes";

/**
 * Direction for the AI drafts, as one block: must include and leave out, and
 * on the ideas path what to open on, who tells it, what the MSJ is working
 * with, the tone and their additional notes. None of it is a fact; facts go in `storyFacts`. The
 * target length goes on its own, from Write's slider.
 */
export function draftingNotes(s: Pick<StoryInput, NoteFields>): string {
  const ideas = s.material === "ideas";
  const assets = ASSETS.filter((a) => s.assets.includes(a.id)).map((a) => a.label.toLowerCase());
  const working = [assets.join(", "), s.assetsNote.trim()].filter(Boolean).join(". ");
  return [
    // Must include and leave out are the full package's questions; ideas put them in the outline and notes instead.
    !ideas && s.mustInclude.trim() ? `Must include: ${s.mustInclude.trim()}` : "",
    !ideas && s.mustAvoid.trim() ? `Must leave out: ${s.mustAvoid.trim()}` : "",
    ideas && s.leadWith ? `Lead with: ${LEAD_WITH.find((l) => l.id === s.leadWith)!.direction}` : "",
    ideas && s.toldBy ? `Told by: ${TOLD_BY.find((t) => t.id === s.toldBy)!.direction}` : "",
    ideas && working ? `Working with: ${working}` : "",
    ideas && s.ideaTone ? `Tone: ${IDEA_TONES.find((t) => t.id === s.ideaTone)!.label.toLowerCase()}.` : "",
    ideas && s.notes.trim() ? `Additional notes: ${s.notes.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * On the ideas path, what the drafts may state besides the outline: the
 * story's headline (its name from step 1), where and when, and the quotes,
 * word for word. They go with the outline rather than the directions (which
 * never add facts). Key facts from a story made before they joined the
 * outline still go too. Empty on the package path.
 */
export function storyFacts(s: Pick<StoryInput, "material" | "title" | "whereWhen" | "quotes" | "keyFacts">): string {
  if (s.material !== "ideas") return "";
  return [
    s.title.trim() ? `Headline: ${s.title.trim()}` : "",
    s.whereWhen.trim() ? `Where and when: ${s.whereWhen.trim()}` : "",
    s.quotes.trim() ? `Quotes, word for word:\n${s.quotes.trim()}` : "",
    s.keyFacts.trim() ? `Key facts:\n${s.keyFacts.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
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
    hasScript: seed.hasScript ?? null,
    lengthS: seed.lengthS ?? null,
    mustInclude: seed.mustInclude ?? "",
    mustAvoid: seed.mustAvoid ?? "",
    whereWhen: seed.whereWhen ?? "",
    quotes: seed.quotes ?? "",
    audience: seed.audience ?? "",
    assets: seed.assets ?? [],
    assetsNote: seed.assetsNote ?? "",
    toldBy: seed.toldBy ?? null,
    leadWith: seed.leadWith ?? null,
    ideaTone: seed.ideaTone ?? null,
    notes: seed.notes ?? "",
    oneLine: seed.oneLine ?? "",
    hook: seed.hook ?? "",
    keyFacts: seed.keyFacts ?? "",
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
    hasScript: bool(r.hasScript),
    lengthS: isTargetLength(r.lengthS) ? r.lengthS : null,
    mustInclude: typeof r.mustInclude === "string" ? r.mustInclude.slice(0, MAX_MUST) : "",
    mustAvoid: typeof r.mustAvoid === "string" ? r.mustAvoid.slice(0, MAX_MUST) : "",
    whereWhen: line(r.whereWhen),
    quotes: typeof r.quotes === "string" ? r.quotes.slice(0, MAX_QUOTES) : "",
    audience: line(r.audience),
    assets: Array.isArray(r.assets) ? ASSETS.filter((a) => (r.assets as unknown[]).includes(a.id)).map((a) => a.id) : [],
    assetsNote: line(r.assetsNote),
    toldBy: TOLD_BY.find((t) => t.id === r.toldBy)?.id ?? null,
    leadWith: LEAD_WITH.find((l) => l.id === r.leadWith)?.id ?? null,
    ideaTone: IDEA_TONES.find((t) => t.id === r.ideaTone)?.id ?? null,
    notes: typeof r.notes === "string" ? r.notes.slice(0, MAX_DIRECTIONS) : "",
    oneLine: line(r.oneLine),
    hook: line(r.hook),
    keyFacts: typeof r.keyFacts === "string" ? r.keyFacts.slice(0, MAX_MUST) : "",
    cta: line(r.cta),
  });
}
