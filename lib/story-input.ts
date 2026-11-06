import { piecesFor, type StoryPiece } from "./pieces";
import { POSTING_RULES, suggestAccounts, type StoryFacts, type Suggestion } from "./posting-rules";
import type { Tone } from "./types";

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
}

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
  { key: "longMaterial", label: "Do you have a long interview or extra footage (5+ minutes)?", hint: "Enough for a longer YouTube video." },
  { key: "onCamera", label: "Will you be on camera, in a stand-up or a selfie video?", hint: "Your own account and a selfie video only make sense if you are." },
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
  });
}
