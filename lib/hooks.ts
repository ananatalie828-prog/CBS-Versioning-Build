import type { Tone } from "./types";

/**
 * Hook frameworks for news, merged from the team's two prompting skills:
 * the hook-creator skill (copywriting frameworks, 10 options, top 3 to test)
 * and the MSJ prompt coach (news hook types, honest promise, 3 options).
 *
 * Each framework says which story tones may use it. Serious stories (crime,
 * courts, tragedy, hard news) only get hooks that state facts plainly; the
 * playful and suspense-based frameworks are for light stories only.
 */
export interface HookFramework {
  id: string;
  label: string;
  /** How it works for a news story. */
  how: string;
  /** A generic news example (no real names). */
  example: string;
  tones: Tone[];
}

const BOTH: Tone[] = ["serious", "light"];
const LIGHT: Tone[] = ["light"];

export const HOOK_FRAMEWORKS: HookFramework[] = [
  { id: "result_first", label: "Result first", how: "Open on the most striking image or outcome, then the facts.", example: "[flooded street] Three downtown streets, under water.", tones: BOTH },
  { id: "soundbite", label: "Soundbite first", how: "Open on the strongest quote from the script, word for word and attributed.", example: "\"Nobody asked us,\" says a neighbor who's lived here 22 years.", tones: BOTH },
  { id: "what_youll_learn", label: "What you'll learn", how: "Say exactly what the viewer will find out.", example: "What tonight's water main break means for your commute.", tones: BOTH },
  { id: "what_it_means", label: "What it means for you", how: "Lead with the concrete value or impact for the viewer.", example: "How to get around downtown tomorrow.", tones: BOTH },
  { id: "real_question", label: "A real question", how: "Ask a question the story actually answers.", example: "Is your tap water safe tonight?", tones: BOTH },
  { id: "specific_number", label: "Specific number", how: "Lead with a precise figure, only one that appears in the script.", example: "60 neighbors. One 120-foot tower.", tones: BOTH },
  { id: "named_pain_point", label: "Named local pain point", how: "Name a specific local frustration the story addresses.", example: "If you drive Concord Street, watch this first.", tones: BOTH },
  { id: "real_deadline", label: "Real deadline", how: "Use a date or deadline that's in the script. Never invented urgency.", example: "The zoning board votes November 18.", tones: BOTH },
  { id: "authority", label: "Who says so", how: "Lead with what an official, expert or witness said, attributed by name and role as in the script.", example: "The fire chief says it started in the basement.", tones: BOTH },
  { id: "contrast", label: "Before and after", how: "Show the change: before vs. after, claim vs. fact.", example: "This morning, a normal street. By 2 p.m., a river.", tones: BOTH },
  { id: "listicle", label: "Numbered list", how: "\"3 things to know\": only when the story has that many confirmed points.", example: "3 things to know before tonight's vote.", tones: BOTH },
  { id: "curiosity_gap", label: "Curiosity gap", how: "Hold back one detail the video pays off right away. Never a detail the story doesn't deliver.", example: "This dog walked 40 miles. Here's how it found home.", tones: LIGHT },
  { id: "contrarian", label: "Contrarian", how: "Challenge a common assumption, only when the story backs it up.", example: "The best cannoli in Boston isn't in the North End.", tones: LIGHT },
  { id: "pattern_break", label: "Pattern break ★", how: "An unexpected format or angle that breaks the usual news opening. Still true.", example: "POV: you waited 3 hours for one cannoli.", tones: LIGHT },
];

/** Never allowed, whatever the tone. */
export const HOOK_NEVER = [
  "invented urgency or fear of missing out",
  "clickbait or a promise the video doesn't pay off",
  "engagement bait (\"comment YES to…\", fake giveaways)",
  "facts, numbers or quotes that aren't in the script",
];

const SERIOUS_TONE_RULE = "Serious story: open with the clearest confirmed fact or the strongest quote. No jokes, no suspense teasers, no playful formats, no music that trivializes, no victim footage.";
const LIGHT_TONE_RULE = "Light story: fun openings, reactions and a playful angle are welcome, as long as every hook is true to the story.";
const UNKNOWN_TONE_RULE = "Tone not given: treat it as a serious story.";

export function toneRule(tone: Tone | null): string {
  return tone === "light" ? LIGHT_TONE_RULE : tone === "serious" ? SERIOUS_TONE_RULE : UNKNOWN_TONE_RULE;
}

/** Frameworks a story of this tone may use. No tone counts as serious. */
export function frameworksFor(tone: Tone | null): HookFramework[] {
  const t: Tone = tone ?? "serious";
  return HOOK_FRAMEWORKS.filter((f) => f.tones.includes(t));
}

/** Frameworks the tone rules out, for the prompt's "don't use" list. */
export function excludedFrameworks(tone: Tone | null): HookFramework[] {
  const allowed = new Set(frameworksFor(tone).map((f) => f.id));
  return HOOK_FRAMEWORKS.filter((f) => !allowed.has(f.id));
}

/** The hook section of a prompt: which frameworks to draw from, how many options, and the hard limits. */
export function hookBlock(tone: Tone | null, count: number): string {
  const allowed = frameworksFor(tone);
  const excluded = excludedFrameworks(tone);
  return [
    `Hooks: write ${count} hook options, each from a different framework below, so the reporter can pick. Label each with its framework.`,
    ...allowed.map((f) => `- ${f.label}: ${f.how}`),
    ...(excluded.length ? [`Don't use these for this story's tone: ${excluded.map((f) => f.label).join(", ")}.`] : []),
    `Never: ${HOOK_NEVER.join("; ")}.`,
    "Specific beats generic: a hook that could fit any story needs rewriting.",
  ].join("\n");
}
