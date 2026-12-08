import { z } from "zod";
import { Logo, logoLines } from "./station-logo";

/**
 * A station's style profile: the editing choices that are a matter of taste
 * rather than CBS policy. Modeled on the TASTE.md file in b-roll-finder by
 * Louise de Sadeleer (MIT License, see skills/vendor/louisedesadeleer/): the
 * method stays fixed in code and a short profile holds the taste. Every
 * question is optional: the profile counts as soon as it's saved, and the
 * defaults stand in for anything left alone.
 *
 * The defaults are b-roll-finder's general rules (beats of about 2 to 4
 * seconds, nothing under about 1.2 seconds, land just after the word, bridge a
 * face that would flash for under about 2 seconds between cutaways). The
 * station sets its pace, captions and guardrails on the Station style page
 * (/login); the Writer follows its name and guardrails, the Editor all of it.
 * Cut timing and look and sound are optional per-reel choices in the Editor's
 * brief (ReelStyle below).
 *
 * Demo scope: kept on this device (localStorage), like projects. A real
 * deployment would keep one profile per station in CBS's own database.
 */

export const PACES = {
  quick: { label: "Quick", low: 1.5, high: 2.5, hint: "1.5 to 2.5 seconds a shot. Fast, social-first." },
  standard: { label: "Standard", low: 2, high: 4, hint: "2 to 4 seconds a shot. Reads cleanly on a phone." },
  unhurried: { label: "Unhurried", low: 3, high: 6, hint: "3 to 6 seconds a shot. Lets pictures breathe." },
} as const;
export type PaceKey = keyof typeof PACES;

export const CUE_LEADS = [
  { value: 0, label: "On the word", hint: "The shot changes as the word is said." },
  { value: 0.2, label: "Just after the word", hint: "A beat later. Reads as intentional." },
  { value: 0.5, label: "After the phrase", hint: "Lets the word land first." },
] as const;

export const BRIDGE_GAPS = [
  { value: 1, label: "Under 1 second" },
  { value: 2, label: "Under 2 seconds" },
  { value: 3, label: "Under 3 seconds" },
  { value: 0, label: "Never", hint: "Always cut back to the face, however briefly." },
] as const;

/**
 * What happens to the comma or period that ends a caption card. Keeping it is
 * the default, because that is what this newsroom asked for; taking it off is a
 * real broadcast convention, so a station that follows it can say so.
 */
export const CAPTION_PUNCTUATION = {
  keep: { label: "Keep it", hint: "Captions read as written: \"his three children.\"" },
  strip: { label: "Take it off", hint: "A card never ends on a comma or period: \"his three children\". Question marks and exclamation marks stay." },
} as const;
export type CaptionPunctuation = keyof typeof CAPTION_PUNCTUATION;

export const NAT_SOUND = { up: "Up full in the gaps", under: "Low under the voice", muted: "Muted" } as const;
export const STILLS = { push: "Slow push-in", static: "Static" } as const;

/** CBS policy. Shown on the setup page and in TASTE.md, never set by a station. */
export const FIXED_RULES = [
  "Footage comes only from the station's own material that aired or was approved. No outside clips.",
  "No AI-generated footage.",
  "Every line is copied word for word from what was said, and a journalist approves every cut before it posts.",
];

/** b-roll-finder's readability floor: anything shorter can't be read, except inside a quick montage. */
export const MIN_SHOT = 1.2;

const text = (max: number) => z.string().max(max).catch("").default("");

export const StationTaste = z.object({
  version: z.literal(1).catch(1).default(1),
  station: text(80),
  market: text(80),
  /** Who last saved the profile, if they gave a name. The key is from when the page asked someone to confirm it, kept so saved profiles still load. */
  confirmedBy: text(80),
  role: text(80),
  /** When it was last saved, YYYY-MM-DD. */
  confirmedAt: text(10),
  pace: z.enum(["quick", "standard", "unhurried"]).catch("standard").default("standard"),
  captionPunctuation: z.enum(["keep", "strip"]).catch("keep").default("keep"),
  /** The logo on every reel: where, how big, how faint. The image is kept apart (loadStationLogo). */
  logo: Logo.nullable().catch(null).default(null),
  offLimits: text(1000),
  onBrand: text(1000),
});
export type StationTaste = z.infer<typeof StationTaste>;

export const DEFAULT_TASTE: StationTaste = StationTaste.parse({});

/**
 * Optional choices for one reel, set in the Editor's brief. Anything left
 * unset uses the default below. Look and sound (natSound, stills, credits) is
 * kept with the reel but not yet used by the cutter.
 */
export const ReelStyle = z.object({
  cueLead: z.number().min(0).max(1).optional().catch(undefined),
  bridgeGap: z.number().min(0).max(5).optional().catch(undefined),
  natSound: z.enum(["up", "under", "muted"]).optional().catch(undefined),
  stills: z.enum(["push", "static"]).optional().catch(undefined),
  credits: z.boolean().optional().catch(undefined),
  /** false hides the station's logo on this reel. Unset: shown whenever the station has one. */
  logo: z.boolean().optional().catch(undefined),
  /** One of CAPTION_FONTS, by name. Anything else draws in the first of them. */
  captionFont: z.string().max(80).optional().catch(undefined),
});
export type ReelStyle = z.infer<typeof ReelStyle>;

export const DEFAULT_REEL_STYLE: Required<ReelStyle> = { cueLead: 0.2, bridgeGap: 2, natSound: "under", stills: "push", credits: true, logo: true, captionFont: "Arial" };

/**
 * The fonts a reel's captions can be set in. The name is written into the
 * Premiere XML, so the font has to be installed on the computer that opens it
 * there, not just in this browser; Premiere puts a font of its own in place of
 * one it doesn't have.
 *
 * Every font here ships with both macOS and Windows, so any edit bay has it
 * without an install. Each was measured against the 26-character card limit
 * (CAPTION_STYLE.maxChars) at the 64 px caption size: a long real line sets at
 * about 720 px in Impact, 850 in Arial Bold and Trebuchet MS Bold, and 920 in
 * Georgia Bold, inside the 1080 px frame. Arial Black and Verdana Bold run past
 * 1000 px and are left out. Impact has no bold face, so it is set plain
 * (`bold: false`): asking for Bold would make Premiere and the browser fake one.
 */
export const CAPTION_FONTS: readonly { value: string; label: string; hint?: string; bold?: false }[] = [
  { value: "Arial", label: "Arial", hint: "Clean and plain. The default." },
  { value: "Trebuchet MS", label: "Trebuchet MS", hint: "Rounder and friendlier." },
  { value: "Georgia", label: "Georgia", hint: "A serif, closer to print." },
  { value: "Impact", label: "Impact", hint: "Tall and heavy, the social-video look.", bold: false },
];

/** The reel's caption font: its choice when that is on the list, otherwise the first font. */
export const captionFontOf = (r?: ReelStyle | null): string => (CAPTION_FONTS.find((f) => f.value === r?.captionFont) ?? CAPTION_FONTS[0]).value;

/** Whether a caption font is set bold. Only a font with no bold face of its own (Impact) is set plain. */
export const captionBold = (font: string): boolean => CAPTION_FONTS.find((f) => f.value === font)?.bold !== false;

/** The station's logo for this reel: its settings when it has one and the reel hasn't turned it off, otherwise null. */
export const reelLogo = (t?: StationTaste | null, reel?: ReelStyle | null): Logo | null => (t?.logo && reel?.logo !== false ? t.logo : null);

/** The station's caption punctuation, once a profile is saved; until then captions keep it. */
export const captionPunctuationOf = (t?: StationTaste | null): CaptionPunctuation => t?.captionPunctuation ?? "keep";

/** What the cutter enforces. With no profile, b-roll-finder's defaults. */
export interface Pace {
  /** Shortest shot, seconds. */
  minShot: number;
  /** Seconds after a cue word's start that its shot begins. */
  cueLead: number;
  /** A face showing for less than this between two cutaways is covered by the first cutaway. 0 = never. */
  bridgeGap: number;
}

/** The station's profile doesn't change these yet (its shot length goes to the planner); the reel's own choices do. */
export function paceOf(_t?: StationTaste | null, reel?: ReelStyle | null): Pace {
  return { minShot: MIN_SHOT, cueLead: reel?.cueLead ?? DEFAULT_REEL_STYLE.cueLead, bridgeGap: reel?.bridgeGap ?? DEFAULT_REEL_STYLE.bridgeGap };
}

const cueLabel = (v: number) => CUE_LEADS.find((c) => c.value === v)?.label ?? `${v} s after the word`;
const bridgeLabel = (v: number) => (v === 0 ? "never: always cut back to the face" : `a face showing for under ${v} second${v === 1 ? "" : "s"} between two cutaways`);

const stationLine = (t: StationTaste) => {
  const station = t.station.trim();
  const market = t.market.trim();
  return station ? `Station: ${station}${market ? `, ${market}` : ""}` : market ? `Market: ${market}` : "";
};
const guardrailLines = (t: StationTaste) => [t.offLimits.trim() ? `Off-limits: ${t.offLimits.trim()}` : "", t.onBrand.trim() ? `On-brand: ${t.onBrand.trim()}` : ""];

/** The station's style as the Edit planner reads it. */
export function tastePromptBlock(t: StationTaste): string {
  const p = PACES[t.pace];
  return [stationLine(t), `Pace: b-roll shots about ${p.low} to ${p.high} seconds; nothing under ${MIN_SHOT} seconds`, ...guardrailLines(t)].filter(Boolean).join("\n");
}

/**
 * The station's style as the Writer reads it: who the station is and its
 * guardrails. Pace and captions are the Editor's. Empty when the station has
 * saved nothing, or nothing the Writer uses.
 */
export function writerStyleLines(t?: StationTaste | null): string[] {
  return t ? [stationLine(t), ...guardrailLines(t)].filter(Boolean) : [];
}

/** The station's name for "Full story at [TIME] on [STATION]", when it gave one. */
export const stationName = (t?: StationTaste | null): string => t?.station.trim() ?? "";

/** The reel's own cut timing for the planner: only what the journalist set. */
export function reelStyleLines(r?: ReelStyle | null): string[] {
  if (!r) return [];
  return [
    r.cueLead != null ? `Cut timing for this reel: ${cueLabel(r.cueLead).toLowerCase()} (${r.cueLead} s after the cue word starts)` : "",
    r.bridgeGap != null ? `Gaps between cutaways for this reel: bridge ${bridgeLabel(r.bridgeGap)}` : "",
  ].filter(Boolean);
}

/** The profile written out as a TASTE.md, the file the station keeps and edits. */
export function tasteMarkdown(t: StationTaste): string {
  const p = PACES[t.pace];
  const by = t.confirmedBy.trim() ? `${t.confirmedBy.trim()}${t.role.trim() ? `, ${t.role.trim()}` : ""} ` : "";
  const saved = t.confirmedAt ? `Saved: ${by}(${t.confirmedAt})` : "Not saved yet: the defaults below apply until someone saves the Station style page.";
  const blank = "_(none given)_";
  return `# TASTE.md: ${t.station.trim() || "Station"} style profile

${saved}

> The choices that are a matter of taste at ${t.station.trim() || "this station"}${t.market.trim() ? ` (${t.market.trim()})` : ""}. The versioning tool reads this before it drafts: the Writer follows the station and its guardrails, and the Editor follows all of it. Every answer is optional; the defaults stand in for anything left alone. CBS policy is fixed and listed at the bottom; nothing here overrides it. Format adapted from b-roll-finder by Louise de Sadeleer (MIT).

## Pace

- **Shot length:** ${p.label}, ${p.low} to ${p.high} seconds a b-roll shot.
- **Shortest shot:** ${MIN_SHOT} seconds, except inside a quick montage. Anything shorter can't be read.
- When in doubt: fewer, real, obvious. One clearly right shot per idea.

Cut timing and look and sound are chosen per reel in the Editor.

## Editor

### Captions

- **Punctuation at the end of a caption:** ${t.captionPunctuation === "strip" ? "taken off (commas and periods; question marks and exclamation marks stay)" : "kept, as written"}.

### Logo

${logoLines(t.logo).join("\n")}

## Guardrails

- **Off-limits:** ${t.offLimits.trim() || blank}
- **On-brand:** ${t.onBrand.trim() || blank}

### Fixed by CBS (not a station choice)

${FIXED_RULES.map((r) => `- ${r}`).join("\n")}
`;
}

export const TASTE_KEY = "msjhub:station";

/** The saved profile as stored text, or null. Stable between calls, so React can subscribe to it. */
export function rawTaste(): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(TASTE_KEY);
  } catch {
    return null;
  }
}

export function parseTaste(raw: string | null): StationTaste | null {
  if (!raw) return null;
  try {
    const parsed = StationTaste.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const loadTaste = (): StationTaste | null => parseTaste(rawTaste());

/** The profile as a request carries it from the browser, checked and trimmed to size, or null. */
export function tasteFrom(v: unknown): StationTaste | null {
  const parsed = StationTaste.safeParse(v);
  return parsed.success ? parsed.data : null;
}

export function saveTaste(t: StationTaste) {
  try {
    localStorage.setItem(TASTE_KEY, JSON.stringify(t));
  } catch {
    /* storage blocked: the page still works, it just won't remember */
  }
}
