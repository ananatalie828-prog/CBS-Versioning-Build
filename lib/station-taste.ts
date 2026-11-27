import { z } from "zod";

/**
 * A station's style profile: the editing choices that are a matter of taste
 * rather than CBS policy. Modeled on the TASTE.md file in b-roll-finder by
 * Louise de Sadeleer (MIT License, see skills/vendor/louisedesadeleer/): the
 * method stays fixed in code, a short profile holds the taste, and nothing
 * counts as the station's profile until someone confirms it.
 *
 * The defaults are b-roll-finder's general rules (beats of about 2 to 4
 * seconds, nothing under about 1.2 seconds, land just after the word, bridge a
 * face that would flash for under about 2 seconds between cutaways). The
 * station's social lead fills in the rest on the /login page.
 *
 * Demo scope: kept on this device (localStorage), like projects. A real
 * deployment would keep one profile per station in CBS's own database.
 */

export const BROLL_TYPES = {
  nat: "Natural-sound action shots",
  establishing: "Establishing shots of the place",
  faces: "Faces and interview cutaways",
  graphics: "Full-screen graphics and maps",
  stills: "Photos and stills",
  documents: "Documents, posts or headlines on screen",
  archive: "File and archive video",
} as const;
export type BrollType = keyof typeof BROLL_TYPES;

export const PACES = {
  quick: { label: "Quick", low: 1.5, high: 2.5, hint: "1.5 to 2.5 seconds a shot. Fast, social-first." },
  standard: { label: "Standard", low: 2, high: 4, hint: "2 to 4 seconds a shot. Reads cleanly on a phone." },
  unhurried: { label: "Unhurried", low: 3, high: 6, hint: "3 to 6 seconds a shot. Lets pictures breathe." },
} as const;
export type PaceKey = keyof typeof PACES;

export const COVERAGE = {
  light: { label: "Light", range: "5 to 10%", hint: "Soundbites carry the reel; b-roll marks names, places and claims." },
  medium: { label: "Medium", range: "20 to 30%", hint: "Soundbites with b-roll bursts on the key facts." },
  heavy: { label: "Heavy", range: "40 to 60%", hint: "Pictures carry the reel; faces mostly when a soundbite starts." },
} as const;
export type CoverageKey = keyof typeof COVERAGE;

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

export const NAT_SOUND = { up: "Up full in the gaps", under: "Low under the voice", muted: "Muted" } as const;
export const STILLS = { push: "Slow push-in", static: "Static" } as const;

/** CBS policy. Shown on the setup page and in TASTE.md, never set by a station. */
export const FIXED_RULES = [
  "Footage comes only from the station's own material that aired or was approved. No outside clips.",
  "No AI-generated footage.",
  "No unaired or cutting-room-floor material on social.",
  "Every line is copied word for word from what was said, and a journalist approves every cut before it posts.",
];

/** b-roll-finder's readability floor: anything shorter can't be read, except inside one quick montage. */
export const MIN_SHOT = 1.2;

const text = (max: number) => z.string().max(max).catch("").default("");

export const StationTaste = z.object({
  version: z.literal(1).catch(1).default(1),
  station: text(80),
  market: text(80),
  confirmedBy: text(80),
  role: text(80),
  confirmedAt: text(10), // YYYY-MM-DD; empty = not confirmed
  brollTypes: z.array(z.enum(Object.keys(BROLL_TYPES) as [BrollType, ...BrollType[]])).max(10).catch([]).default([]),
  coverage: z.enum(["light", "medium", "heavy"]).catch("medium").default("medium"),
  pace: z.enum(["quick", "standard", "unhurried"]).catch("standard").default("standard"),
  montage: z.enum(["once", "never"]).catch("once").default("once"),
  longHold: z.enum(["once", "never"]).catch("once").default("once"),
  cueLead: z.number().min(0).max(1).catch(0.2).default(0.2),
  bridgeGap: z.number().min(0).max(5).catch(2).default(2),
  natSound: z.enum(["up", "under", "muted"]).catch("under").default("under"),
  stills: z.enum(["push", "static"]).catch("push").default("push"),
  credits: z.boolean().catch(true).default(true),
  offLimits: text(1000),
  onBrand: text(1000),
});
export type StationTaste = z.infer<typeof StationTaste>;

export const DEFAULT_TASTE: StationTaste = StationTaste.parse({});

export const isConfirmed = (t: StationTaste | null | undefined): t is StationTaste => Boolean(t && t.confirmedAt && t.confirmedBy.trim() && t.station.trim());

/** What the cutter enforces. With no profile, b-roll-finder's defaults. */
export interface Pace {
  /** Shortest shot, seconds. */
  minShot: number;
  /** Seconds after a cue word's start that its shot begins. */
  cueLead: number;
  /** A face showing for less than this between two cutaways is covered by the first cutaway. 0 = never. */
  bridgeGap: number;
  /** One quick montage per reel may go under minShot. */
  montage: boolean;
}

export function paceOf(t?: StationTaste | null): Pace {
  const s = t ?? DEFAULT_TASTE;
  return { minShot: MIN_SHOT, cueLead: s.cueLead, bridgeGap: s.bridgeGap, montage: s.montage === "once" };
}

const cueLabel = (v: number) => CUE_LEADS.find((c) => c.value === v)?.label ?? `${v} s after the word`;
const bridgeLabel = (v: number) => (v === 0 ? "never: always cut back to the face" : `a face showing for under ${v} second${v === 1 ? "" : "s"} between two cutaways`);

/** The station's style as the Edit planner reads it. */
export function tastePromptBlock(t: StationTaste): string {
  const p = PACES[t.pace];
  const c = COVERAGE[t.coverage];
  const lines = [
    `Station: ${t.station || "not given"}${t.market ? `, ${t.market}` : ""}`,
    `B-roll this station uses: ${t.brollTypes.length ? t.brollTypes.map((b) => BROLL_TYPES[b]).join("; ") : "not given"}`,
    `B-roll coverage: ${c.label.toLowerCase()}, about ${c.range} of the reel`,
    `Pace: b-roll shots about ${p.low} to ${p.high} seconds; nothing under ${MIN_SHOT} seconds`,
    `Quick montage: ${t.montage === "once" ? "at most one per reel" : "none"}`,
    `Long hold over 5 seconds: ${t.longHold === "once" ? "at most one per reel, only on an explainer shot" : "none"}`,
    `Cut timing: ${cueLabel(t.cueLead).toLowerCase()} (${t.cueLead} s after the cue word starts)`,
    `Gaps between cutaways: bridge ${bridgeLabel(t.bridgeGap)}`,
    t.offLimits.trim() ? `Off-limits: ${t.offLimits.trim()}` : "",
    t.onBrand.trim() ? `On-brand: ${t.onBrand.trim()}` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

/** The profile written out as a TASTE.md, the file the station keeps and edits. */
export function tasteMarkdown(t: StationTaste): string {
  const p = PACES[t.pace];
  const c = COVERAGE[t.coverage];
  const confirmed = isConfirmed(t) ? `Confirmed-by: ${t.confirmedBy.trim()}${t.role.trim() ? `, ${t.role.trim()}` : ""} (${t.confirmedAt})` : "Confirmed-by: (not confirmed yet: answer the setup questions)";
  const blank = "_(fill in)_";
  return `# TASTE.md: ${t.station.trim() || "Station"} style profile

${confirmed}

> The editing choices that are a matter of taste at ${t.station.trim() || "this station"}${t.market.trim() ? ` (${t.market.trim()})` : ""}. The versioning tool's Editor reads this before it plans a reel. CBS policy is fixed and listed at the bottom; nothing here overrides it. Format adapted from b-roll-finder by Louise de Sadeleer (MIT).

## The fingerprint

**B-roll we use:** ${t.brollTypes.length ? "\n" + t.brollTypes.map((b, i) => `${i + 1}. ${BROLL_TYPES[b]}`).join("\n") : blank}

**Coverage:** ${c.label}, about ${c.range} of the reel. ${c.hint}

## Pace

- **Shot length:** ${p.label}, ${p.low} to ${p.high} seconds a b-roll shot.
- **Shortest shot:** ${MIN_SHOT} seconds. Anything shorter can't be read.
- **Quick montages** (3 to 4 fast shots on a list): ${t.montage === "once" ? "at most one per reel" : "never"}.
- **Long holds** over 5 seconds: ${t.longHold === "once" ? "at most one per reel, only on an explainer shot" : "never"}.
- When in doubt: fewer, real, obvious. One clearly right shot per idea.

## Cut timing

- **B-roll lands:** ${cueLabel(t.cueLead).toLowerCase()} (${t.cueLead} s after the word it illustrates starts). Never before the word.
- **Gaps between cutaways:** ${t.bridgeGap === 0 ? "never bridged; the face always comes back" : `when the face would show for under ${t.bridgeGap} s between two cutaways, the first cutaway keeps running to the second`}. A soundbite still opens on the person talking.

## Look and sound

- **Natural sound under b-roll:** ${NAT_SOUND[t.natSound]}
- **Photos and stills:** ${STILLS[t.stills]}
- **Courtesy credits** ("Courtesy: family"): ${t.credits ? "on" : "off"}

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

export function saveTaste(t: StationTaste) {
  try {
    localStorage.setItem(TASTE_KEY, JSON.stringify(t));
  } catch {
    /* storage blocked: the page still works, it just won't remember */
  }
}
