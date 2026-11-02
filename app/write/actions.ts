"use server";
import { MAX_SCRIPT_CHARS, aiConfigured, versionScript } from "@/lib/ai";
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
