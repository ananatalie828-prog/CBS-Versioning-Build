import type { Platform } from "./types";
import type { SuggestedAccountVM } from "./view-models";

/**
 * The step-by-step flow an MSJ follows for one assigned story. Plain content:
 * the hub's guide pages hold the long versions; these are the field-ready cuts.
 */
export type StepKind = "shoot" | "script" | "draft" | "video" | "post" | "wrap";

export interface PostingStep {
  id: string;
  kind: StepKind;
  title: string;
  lead: string;
  bullets: string[];
  guideSlug?: string;
  tool?: { name: string; note: string };
  account?: SuggestedAccountVM;
}

// From the team's Drive skills and platform guides (content/guide/02, 08, 09).
const HOW_TO_POST: Record<Platform, string[]> = {
  facebook: ["Upload the vertical cut natively (not a link): it pays and autoplays.", "Hook in the first 1–3 seconds; captions burned in.", "End with the newscast tease (\"Full story at 5\").", "Post text: news first, under 150 characters."],
  youtube: ["This one needs more than the package: 8+ minutes in 16:9, 1080p.", "First 30 seconds: 10s of proof, 10s of why it matters, 10s of what's coming.", "Add a 1280×720 thumbnail and a searchable title under 70 characters."],
  youtube_shorts: ["Upload the 9:16 cut, 30–60 seconds.", "Hook in the first 1–3 seconds; end by looping to the start or teasing the newscast.", "Title under 60 characters (Shorts don't take a custom thumbnail)."],
  instagram: ["Post as a Reel from your phone (desktop can't publish Reels): 9:16, 30–60 seconds.", "Use a clean export: no TikTok watermark, music from the Meta Sound Collection.", "Close with one specific ask, like \"send this to someone who commutes on 93\"."],
  tiktok: ["Upload the 9:16 cut (1080×1920), 30–60 seconds, your voice on location.", "Hook in the first 3 seconds; keep text off the bottom third and right edge.", "Station account: Commercial Music Library only. End with a follow, a question or \"Part 2\"."],
  x: ["One post under 260 characters that states the news plainly.", "Attach the vertical or square cut.", "Add a 2–3 post thread only if there's more confirmed detail."],
};

export function buildSteps(accounts: SuggestedAccountVM[]): PostingStep[] {
  const platforms = [...new Set(accounts.map((a) => a.platform))];
  const needs169 = platforms.includes("youtube");
  return [
    {
      id: "shoot",
      kind: "shoot",
      title: "Record a vertical shot",
      lead: "Before you leave the scene, shoot for social. You can't get this later.",
      bullets: [
        "Hold the phone upright (9:16) and shoot 10–15 seconds of something moving on location.",
        "Record a 3–5 second stand-up with your opening line.",
        "Do a 20-second selfie debrief: what happened and why it matters.",
        needs169 ? "Your TV package covers the 16:9 YouTube version." : "Grab one extra wide shot for a thumbnail.",
      ],
      guideSlug: "field-card",
    },
    {
      id: "script",
      kind: "script",
      title: "Get your approved script",
      lead: "Versions start from what's approved for air, never from notes.",
      bullets: [
        "Once your producer approves the script in iNews or WolfTech, copy it.",
        "Include the soundbites as they aired.",
        "Leave out unaired notes and source names. They don't go into AI.",
      ],
      guideSlug: "guardrails",
    },
    {
      id: "draft",
      kind: "draft",
      title: "Draft the versions",
      lead: `Paste the script and the hub drafts a hook, script and caption for each platform. You edit every word.`,
      bullets: ["Check every name, number and quote against your script.", "Anything marked [CHECK] is missing from the script: fill it in or cut it."],
      guideSlug: "ai-prompt-templates",
    },
    {
      id: "video",
      kind: "video",
      title: "Make the vertical cut",
      lead: "Mimir Editor reframes your package in one click.",
      bullets: [
        "Open the package in Mimir Editor and tap 9:16 (and 1:1 for Facebook if you like).",
        "Turn on speaker tracking so the subject stays centered.",
        "Burn in captions. Most viewers watch muted.",
        "Finish in Premiere on your phone or laptop if it needs a trim.",
        "Change the picture every 2–4 seconds; text cards max 6 words a line, 2 lines.",
        "Export a clean file per platform.",
      ],
      guideSlug: "versioning-step-by-step",
      tool: { name: "Mimir", note: "Mimir Editor: 9:16 and 1:1 reframing" },
    },
    ...accounts.map(
      (a): PostingStep => ({
        id: `post-${a.id}`,
        kind: "post",
        title: `Post to ${a.label}`,
        lead: a.why,
        bullets: [
          ...HOW_TO_POST[a.platform],
          a.owner === "station"
            ? "Station account: send it to the social or digital producer for a second look before it goes live."
            : "Your own account: you're the final check. Keep it on brand.",
        ],
        account: a,
        guideSlug: "platform-best-practices",
      }),
    ),
    {
      id: "wrap",
      kind: "wrap",
      title: "Wrap up",
      lead: "Paste any missing links, then mark the story posted so the social team sees it's done.",
      bullets: ["Posted stories are locked, so check the links first."],
    },
  ];
}
