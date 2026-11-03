"use server";
import { MAX_SCRIPT_CHARS, aiConfigured, versionScript, writePiece, type PieceDraft } from "@/lib/ai";
import { buildPieceView } from "@/lib/feed";
import { buildPiecePrompt, pieceById } from "@/lib/pieces";
import { getSession } from "@/lib/auth";
import { CHAT_DAILY_LIMIT } from "@/lib/config";
import { PLATFORMS, type ActionResult, type Platform } from "@/lib/types";
import type { PlatformDraftVM } from "@/lib/view-models";

/**
 * Drafts per-platform versions of an approved script. Shares the daily AI limit
 * with Ask. Nothing is stored: not the script, not the drafts.
 */
export async function versionAction(script: string, platforms: Platform[]): Promise<ActionResult<{ drafts: PlatformDraftVM[]; remaining: number }>> {
  const session = await getSession();
  if (!session) return { ok: false, error: "not_authenticated" };
  const text = typeof script === "string" ? script.trim() : "";
  const wanted = Array.isArray(platforms) ? PLATFORMS.filter((p) => platforms.includes(p)) : [];
  if (text.length < 40 || text.length > MAX_SCRIPT_CHARS || wanted.length === 0) return { ok: false, error: "invalid_input" };
  if (!aiConfigured()) return { ok: false, error: "not_configured" };

  const count = await session.repo.bumpChatUsage(CHAT_DAILY_LIMIT);
  if (count < 0) return { ok: false, error: "rate_limited" };
  try {
    const drafts = await versionScript(text, wanted);
    return { ok: true, data: { drafts, remaining: Math.max(0, CHAT_DAILY_LIMIT - count) } };
  } catch (err) {
    console.error("versioning failed", err);
    return { ok: false, error: "server_error" };
  }
}

/**
 * Drafts one piece of media for a story from what the MSJ pastes. The prompt is
 * rebuilt here from lib/pieces.ts, never taken from the browser, and contains
 * only the pasted text (no unaired story data). Nothing is stored.
 */
export async function pieceAction(storyId: string, pieceId: string, input: string): Promise<ActionResult<{ draft: PieceDraft; remaining: number }>> {
  const session = await getSession();
  if (!session) return { ok: false, error: "not_authenticated" };
  const text = typeof input === "string" ? input.trim() : "";
  if (typeof storyId !== "string" || !/^[0-9a-f-]{36}$/i.test(storyId) || text.length < 40 || text.length > MAX_SCRIPT_CHARS) return { ok: false, error: "invalid_input" };
  const def = pieceById(pieceId);
  const view = def ? await buildPieceView(session.repo, storyId, pieceId) : null;
  if (!def || !view) return { ok: false, error: "not_found" };
  if (!aiConfigured()) return { ok: false, error: "not_configured" };

  const count = await session.repo.bumpChatUsage(CHAT_DAILY_LIMIT);
  if (count < 0) return { ok: false, error: "rate_limited" };
  try {
    const draft = await writePiece(buildPiecePrompt(def, view.piece.platforms, text));
    return { ok: true, data: { draft, remaining: Math.max(0, CHAT_DAILY_LIMIT - count) } };
  } catch (err) {
    console.error("piece draft failed", err);
    return { ok: false, error: "server_error" };
  }
}
