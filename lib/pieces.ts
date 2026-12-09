import { hookBlock, toneRule } from "./hooks";
import { PLATFORM_LABEL } from "./messages";
import { REACH_ORDER } from "./posting-rules";
import { stationName, writerStyleLines, type StationTaste } from "./station-taste";
import { PLATFORMS, type Platform, type Tone } from "./types";

/**
 * The pieces of media a story needs, worked out from the platforms it should
 * post to. Each piece has field-ready best practices (from the team's Drive
 * skills and platform guides, content/guide/02, 08, 09) and either a prompt
 * that turns the approved script into text, or broad-strokes filming steps.
 *
 * Plain content, no AI decides which pieces a story needs.
 */
export type PieceId = "hooks" | "vertical_video" | "selfie_video" | "youtube_video" | "carousel" | "captions" | "x_post";
export type PieceKind = "film" | "write";

export interface PieceDef {
  id: PieceId;
  kind: PieceKind;
  label: string;
  /** One line under the label on the story page. */
  summary: string;
  /** Platforms this piece serves; it's needed when the story goes to any of them. */
  serves: Platform[];
  /** Only for stories that post to a reporter's own account. */
  reporterOnly?: boolean;
  /** Only when the story has strong photos or several key facts. */
  visualsOnly?: boolean;
  bestPractices: string[];
  /** Film pieces: how to shoot it, in broad strokes. */
  filmSteps?: string[];
  /** Tools to open, linked from the Tools page. */
  tools?: string[];
  /** Who the AI plays, e.g. "a vertical-video producer" (prompt coach step 1). */
  role: string;
  /** What the AI returns for this piece, written into the prompt. */
  ask: string;
  /** How many hook options the draft starts with (0 = none). */
  hookCount: number;
  /** What comes back, in order (prompt coach step 8). */
  output: string;
  inputHint: string;
}

export const PIECES: PieceDef[] = [
  {
    id: "hooks",
    kind: "write",
    label: "Hook options",
    summary: "10 openings to pick from, matched to the story's tone",
    serves: ["facebook", "youtube", "youtube_shorts", "instagram", "tiktok", "x"],
    bestPractices: [
      "The hook decides whether people keep watching: put the value in the first 1–3 seconds.",
      "Use two layers at once: the strongest image, a spoken line, and big on-screen text.",
      "Specific beats generic. If a hook could fit any story, rewrite it.",
      "Deliver on the promise. If the video doesn't pay off, viewers leave and the platform learns from it.",
      "Never invent facts: numbers, quotes and names come from the script only.",
      "Keep hooks under 100 characters when you can.",
      "Pick 2–3 that pull different levers and try them on different platforms.",
    ],
    role: "a social media producer who writes news openings",
    ask: "10 hook options for this story, using at least 5 different frameworks, mixing short punchy ones with longer descriptive ones",
    hookCount: 10,
    output: "A numbered list: 1. [hook] (Framework) · [character count]. Then \"Top 3 to test\" with one line each on why, then \"Placeholders to fill\" listing any [CHECK] items (leave that out if there are none).",
    inputHint: "Paste your approved script, or the key facts and best quote",
  },
  {
    id: "vertical_video",
    kind: "film",
    label: "Vertical video",
    summary: "9:16 cut, 30–60 seconds, captions burned in",
    serves: ["facebook", "youtube_shorts", "instagram", "tiktok", "x"],
    bestPractices: [
      "9:16 at 1080×1920, 30–60 seconds. One idea per video.",
      "Hook in the first 1–3 seconds: open on the strongest moment, not the anchor intro.",
      "Change the picture every 2–4 seconds.",
      "Burn in captions. Most people watch with the sound off.",
      "Text cards: 6 words a line at most, 2 lines. Keep text off the bottom third and right edge.",
      "End by teasing the newscast (\"Full story at 5\") or looping back to the start.",
      "Export a clean file per platform: no TikTok watermark on Instagram or YouTube.",
    ],
    filmSteps: [
      "Before you leave the scene, hold the phone upright and shoot 10–15 seconds of something moving.",
      "Record a 3–5 second stand-up with your opening line, looking at the lens.",
      "Grab 4–6 short cutaways (2–4 seconds each): faces, hands, signs, the detail that tells the story.",
      "Back at the station, open the package in Mimir Editor and reframe to 9:16 with speaker tracking on.",
      "Trim to 30–60 seconds in Premiere, put your hook first, and burn in captions.",
      "Export one clean file for each platform you're posting to.",
    ],
    tools: ["Mimir", "Premiere"],
    role: "a vertical-video producer",
    ask: "a shot-by-shot plan for a 30–60 second vertical video: the opening hook shot, 4–6 shots in order with roughly how long each runs, the on-screen text card for each (6 words a line at most, 2 lines), and the closing line",
    hookCount: 3,
    output: "Your 3 hook options (labelled), then the shot plan using the first hook, then the closing line.",
    inputHint: "Paste your approved script, or the soundbites and what you shot",
  },
  {
    id: "selfie_video",
    kind: "film",
    label: "Selfie video",
    summary: "You on location, first person, 20–45 seconds",
    serves: ["instagram", "tiktok"],
    reporterOnly: true,
    bestPractices: [
      "First person, on location, with the scene behind you. Your voice is the point.",
      "Phone at eye level, arm's length, upright. Look at the lens, not the screen.",
      "Face the light. Get close to the mic or use a clip-on in wind or crowds.",
      "Say the hook in the first 3 seconds. Start mid-action, skip \"Hi, I'm…\".",
      "20–45 seconds: what happened, why it matters, what's next.",
      "End with one thing: a follow, a question, or \"Part 2\".",
      "Your own account: you're the final check, so keep it on brand.",
    ],
    filmSteps: [
      "Find a spot where the story is visible behind you and the light is on your face.",
      "Say your hook line first: the most surprising true thing from your script.",
      "Then three beats: what happened, why it matters to people watching, what happens next.",
      "Close with one ask or a \"Part 2\" tease.",
      "Do one take, then a backup take. Don't aim for perfect; aim for clear.",
    ],
    tools: ["Premiere"],
    role: "a social video producer coaching a reporter on camera",
    ask: "a first-person selfie-video script of 20–45 seconds to say on location: a hook line, three short beats (what happened, why it matters, what's next), and one closing ask. Write it the way a reporter talks, in short spoken sentences",
    hookCount: 3,
    output: "Your 3 hook lines (labelled), then the full script using the first one, in short spoken lines.",
    inputHint: "Paste your approved script or the key facts you can say on camera",
  },
  {
    id: "youtube_video",
    kind: "film",
    label: "YouTube video (16:9)",
    summary: "The aired package for the station channel, cleaned up for the feed",
    serves: ["youtube"],
    bestPractices: [
      "Post the package that aired. The YouTube feed is close to broadcast, so no long-form cut is needed.",
      "Make it look right on social: no TV banners, tickers or lower thirds, and no faces cut off.",
      "Title under 70 characters that people would actually search for.",
      "A 1280×720 thumbnail with one face and 3 words at most.",
      "Two or three sentences of description, with where to watch the newscast.",
    ],
    filmSteps: [
      "Start from your TV package in Mimir; it's already 16:9.",
      "Export a clean version without the TV banners, tickers and lower thirds.",
      "Check the framing: nobody's face cut off at the edges.",
      "Make the thumbnail from your best frame.",
    ],
    tools: ["Mimir", "Premiere"],
    role: "a YouTube producer",
    ask: "the YouTube text for an aired news package: a searchable title under 70 characters, a 2–3 sentence description that ends with where to watch the newscast, and 3 thumbnail-text options of 3 words at most",
    hookCount: 3,
    output: "3 title options (labelled by hook framework), the description, then the thumbnail-text options.",
    inputHint: "Paste your approved script",
  },
  {
    id: "carousel",
    kind: "write",
    label: "Carousel",
    summary: "6–8 slides: photos or frames with short text",
    serves: ["instagram"],
    visualsOnly: true,
    bestPractices: [
      "On Instagram, carousels beat video on engagement and retention.",
      "Slide 1 is the hook: the strongest photo and the one fact people need.",
      "One idea per slide, 12 words at most. Keep text off the edges.",
      "\"What we know\" works for hard news: one confirmed fact per slide.",
      "Use stills from your own footage or photos the station has rights to.",
      "Last slide: where to watch the full story.",
    ],
    tools: ["Mimir"],
    role: "an Instagram producer",
    ask: "a 6–8 slide Instagram carousel: for each slide, the on-slide text (12 words at most) and which photo or frame from the story to use. Slide 1 is the hook; the last slide says where to watch the full story",
    hookCount: 3,
    output: "3 options for slide 1 (labelled), then every slide in order: on-slide text, then the photo or frame to use.",
    inputHint: "Paste your approved script and list the photos or frames you have",
  },
  {
    id: "captions",
    kind: "write",
    label: "Captions",
    summary: "Post text for each platform",
    serves: ["facebook", "youtube_shorts", "instagram", "tiktok"],
    bestPractices: [
      "News first. The caption has to make sense without the video.",
      "Facebook: under 150 characters, then the newscast tease.",
      "Instagram: keep the context the video can't carry, one specific ask (\"send this to someone who commutes on 93\"), 3–5 relevant hashtags.",
      "Instagram: one post for both profiles. The station posts it and adds you as a collaborator, so write one caption that works on both.",
      "TikTok: under 150 characters, conversational.",
      "YouTube Shorts: a title under 60 characters.",
      "No emoji or wording the story doesn't support.",
    ],
    role: "a social media editor",
    ask: "one caption for each of these platforms, following each platform's rules",
    hookCount: 3,
    output: "For each platform: 3 opening-line options (labelled), then the full caption using the first.",
    inputHint: "Paste your approved script",
  },
  {
    id: "x_post",
    kind: "write",
    label: "X post",
    summary: "The news in one plain post",
    serves: ["x"],
    bestPractices: [
      "One post under 257 characters (a link uses 23) that states the confirmed news and who confirmed it.",
      "It must work with nobody clicking: the news is in the text, a link is only an extra.",
      "Attach the vertical or 16:9 cut directly, with captions. Alt text on photos, a content warning on anything graphic.",
      "One or two hashtags at most.",
      "New confirmed facts go as replies in one thread, not as separate posts.",
      "No clickbait, outrage or \"you won't believe\". Errors: correct in a new post, then delete the original.",
    ],
    role: "a breaking-news social editor at a station held to broadcast standards",
    ask: "one X post under 257 characters that states the confirmed news plainly with its attribution (\"police say\", \"according to court records\") and makes sense without clicking any link, at most two hashtags, ending with a newscast tease if it fits; plus an optional 2–3 reply thread, one confirmed fact per reply, only if the script has more confirmed detail",
    hookCount: 3,
    output: "3 options for the post (labelled), then the optional thread.",
    inputHint: "Paste your approved script",
  },
];

const PLATFORM_CAPTION_RULES: Partial<Record<Platform, string>> = {
  facebook: "Facebook: news first, under 150 characters, then a newscast tease",
  youtube_shorts: "YouTube Shorts: a title under 60 characters",
  instagram: "Instagram: keep the context the video can't carry, one specific ask, 3–5 relevant hashtags",
  tiktok: "TikTok: under 150 characters, conversational",
};

export const pieceById = (id: string) => PIECES.find((p) => p.id === id);

/** Pieces that can be cut from the aired package with Edit. Edit is offered on these pieces only, not in the nav. */
export const EDIT_PIECES: ReadonlySet<string> = new Set<PieceId>(["vertical_video"]);

export interface StoryPiece {
  def: PieceDef;
  /** The story's platforms this piece serves, in priority order. */
  platforms: Platform[];
}

/** Pieces a story needs, given where it posts, whether a reporter account is in the mix, and whether it has carousel material. */
export function piecesFor(platforms: Platform[], hasReporterAccount: boolean, strongVisuals = false): StoryPiece[] {
  return PIECES.flatMap((def) => {
    if (def.reporterOnly && !hasReporterAccount) return [];
    if (def.visualsOnly && !strongVisuals) return [];
    const served = REACH_ORDER.filter((p) => platforms.includes(p) && def.serves.includes(p));
    return served.length ? [{ def, platforms: served }] : [];
  });
}

/** A piece's best practices, minus lines aimed at platforms this story doesn't post to. */
export function practicesFor(def: PieceDef, platforms: Platform[]): string[] {
  return def.bestPractices.filter((b) => !PLATFORMS.some((p) => !platforms.includes(p) && b.startsWith(`${PLATFORM_LABEL[p]}:`)));
}

export const SCRIPT_PLACEHOLDER = "[PASTE YOUR APPROVED SCRIPT HERE]";

/** Rules every vertical video prompt carries (prompt coach: all vertical video). */
const VERTICAL_RULES = [
  "Say the topic (place + what happened) in the first sentence and show it as on-screen text.",
  "Shape: hook, one line of context, 2–3 beats, payoff, one ask.",
  "Write it fresh for the platform: a trimmed TV package performs badly.",
  "Exactly one call to action.",
];
const VERTICAL_PIECES = new Set<PieceId>(["vertical_video", "selfie_video"]);

export const REVIEW_LINE = "This is a draft. I will review and edit it before anything is published.";

/**
 * The prompt for a piece, exactly as the hub sends it and as the MSJ can copy it
 * into Claude or Scout. Built in the prompt coach's order: role, context,
 * source, task, best practices, must-keep, fact rule, output, review line.
 * It carries the story's tone, the station's style from its TASTE.md (its
 * name, market and guardrails, whatever it filled in) and what the MSJ pastes,
 * nothing else from the hub (Chartbeat data can't go to an outside AI, and
 * titles may be unaired).
 */
export function buildPiecePrompt(def: PieceDef, platforms: Platform[], input: string, tone: Tone | null = null, station: StationTaste | null = null): string {
  const names = platforms.map((p) => PLATFORM_LABEL[p]).join(", ");
  const name = stationName(station);
  const style = writerStyleLines(station);
  const styleBlock = style.length ? `\nMy station's style (from its TASTE.md). Follow it for voice and what to leave out; it never adds facts:\n${style.map((l) => `- ${l}`).join("\n")}\n` : "";
  const practices = [
    ...practicesFor(def, platforms),
    ...(def.id === "captions" ? platforms.map((p) => PLATFORM_CAPTION_RULES[p]).filter((r): r is string => Boolean(r)) : []),
    ...(VERTICAL_PIECES.has(def.id) ? VERTICAL_RULES : []),
  ];
  const toneWord = tone === "light" ? "a light story" : tone === "serious" ? "a serious story" : "a story (tone not given)";
  return `You are ${def.role} for ${name ? `${name}, a local CBS station` : "a local CBS station"}.

Context: ${toneWord}, versioned for ${names}. ${toneRule(tone)}
${styleBlock}
Here is my material:
${input.trim() || SCRIPT_PLACEHOLDER}

Task: write ${def.ask}.

Best practices:
${practices.map((b) => `- ${b}`).join("\n")}
${def.hookCount > 0 ? `\n${hookBlock(tone, def.hookCount)}\n` : ""}
Must keep: the strongest soundbite word for word and attributed, names and titles as written, and a push to the newscast written as "Full story at [TIME] on ${name || "[STATION]"}".

Use only facts, names, numbers and quotes from my material. Do not add or guess anything. Write [CHECK: what's missing] where information is missing. Plain, conversational, on-brand for ${name || "a local CBS station"}.

Output: ${def.output}

${REVIEW_LINE}`;
}
