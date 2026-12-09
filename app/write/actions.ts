"use server";
import { LlmTooLongError, MAX_SCRIPT_CHARS, aiConfigured, versionScript } from "@/lib/ai";
import { visitorId } from "@/lib/hub";
import { tasteFrom } from "@/lib/station-taste";
import { isTargetLength, MAX_DIRECTIONS, MAX_IDEA_LINE, MAX_MUST } from "@/lib/story-input";
import { takeAiRequest } from "@/lib/usage";
import { PLATFORMS, type ActionResult, type Platform, type Tone } from "@/lib/types";
import type { PlatformDraftVM } from "@/lib/view-models";

const cleanTone = (t: unknown): Tone | null => (t === "light" || t === "serious" ? t : null);
const cleanPlatforms = (platforms: unknown): Platform[] => (Array.isArray(platforms) ? PLATFORMS.filter((p) => platforms.includes(p)) : []);
const cleanDirections = (d: unknown): string => (typeof d === "string" ? d.trim().slice(0, MAX_DIRECTIONS + 2 * MAX_MUST + 5 * MAX_IDEA_LINE + 300) /* directions plus must include and leave out, or the ideas answers and notes */ : "");

/**
 * Drafts per-platform versions of an approved script, following the
 * journalist's optional editorial directions, the target length from Write's
 * slider (15 seconds to 3 minutes; anything else is ignored) and the station's
 * style from its TASTE.md (checked and capped by its schema). Shares the daily AI limit with
 * Ask and piece drafts. Nothing is stored: not the script, not the drafts.
 */
export async function versionAction(
  script: string,
  platforms: Platform[],
  tone: Tone | null,
  directions?: string,
  station?: unknown,
  lengthS?: unknown,
): Promise<ActionResult<{ drafts: PlatformDraftVM[]; remaining: number }>> {
  const text = typeof script === "string" ? script.trim() : "";
  const wanted = cleanPlatforms(platforms);
  if (text.length < 40 || text.length > MAX_SCRIPT_CHARS || wanted.length === 0) return { ok: false, error: "invalid_input" };
  if (!aiConfigured()) return { ok: false, error: "not_configured" };
  const remaining = takeAiRequest(await visitorId());
  if (remaining < 0) return { ok: false, error: "rate_limited" };
  try {
    return { ok: true, data: { drafts: await versionScript(text, wanted, cleanTone(tone), cleanDirections(directions), tasteFrom(station), isTargetLength(lengthS) ? lengthS : null), remaining } };
  } catch (err) {
    console.error("versioning failed", err);
    return { ok: false, error: err instanceof LlmTooLongError ? "too_long" : "server_error" };
  }
}
