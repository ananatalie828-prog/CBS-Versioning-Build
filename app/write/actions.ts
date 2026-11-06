"use server";
import { LlmTooLongError, MAX_SCRIPT_CHARS, aiConfigured, versionScript, writePiece, type PieceDraft } from "@/lib/ai";
import { visitorId } from "@/lib/hub";
import { buildPiecePrompt, pieceById } from "@/lib/pieces";
import { takeAiRequest } from "@/lib/usage";
import { PLATFORMS, type ActionResult, type Platform, type Tone } from "@/lib/types";
import type { PlatformDraftVM } from "@/lib/view-models";

const cleanTone = (t: unknown): Tone | null => (t === "light" || t === "serious" ? t : null);
const cleanPlatforms = (platforms: unknown): Platform[] => (Array.isArray(platforms) ? PLATFORMS.filter((p) => platforms.includes(p)) : []);

/**
 * Drafts per-platform versions of an approved script. Shares the daily AI limit
 * with Ask and piece drafts. Nothing is stored: not the script, not the drafts.
 */
export async function versionAction(script: string, platforms: Platform[], tone: Tone | null): Promise<ActionResult<{ drafts: PlatformDraftVM[]; remaining: number }>> {
  const text = typeof script === "string" ? script.trim() : "";
  const wanted = cleanPlatforms(platforms);
  if (text.length < 40 || text.length > MAX_SCRIPT_CHARS || wanted.length === 0) return { ok: false, error: "invalid_input" };
  if (!aiConfigured()) return { ok: false, error: "not_configured" };
  const remaining = takeAiRequest(await visitorId());
  if (remaining < 0) return { ok: false, error: "rate_limited" };
  try {
    return { ok: true, data: { drafts: await versionScript(text, wanted, cleanTone(tone)), remaining } };
  } catch (err) {
    console.error("versioning failed", err);
    return { ok: false, error: err instanceof LlmTooLongError ? "too_long" : "server_error" };
  }
}

/**
 * Drafts one piece of media from what the MSJ pastes. The prompt is rebuilt
 * here from lib/pieces.ts, never taken from the browser, and holds only the
 * pasted text and the platforms it's for. Nothing is stored.
 */
export async function pieceAction(pieceId: string, platforms: Platform[], input: string, tone: Tone | null): Promise<ActionResult<{ draft: PieceDraft; remaining: number }>> {
  const def = pieceById(pieceId);
  const text = typeof input === "string" ? input.trim() : "";
  if (!def) return { ok: false, error: "not_found" };
  const wanted = cleanPlatforms(platforms).filter((p) => def.serves.includes(p));
  if (wanted.length === 0 || text.length < 40 || text.length > MAX_SCRIPT_CHARS) return { ok: false, error: "invalid_input" };
  if (!aiConfigured()) return { ok: false, error: "not_configured" };
  const remaining = takeAiRequest(await visitorId());
  if (remaining < 0) return { ok: false, error: "rate_limited" };
  try {
    return { ok: true, data: { draft: await writePiece(buildPiecePrompt(def, wanted, text, cleanTone(tone))), remaining } };
  } catch (err) {
    console.error("piece draft failed", err);
    return { ok: false, error: err instanceof LlmTooLongError ? "too_long" : "server_error" };
  }
}
