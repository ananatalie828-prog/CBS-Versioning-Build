"use server";
import { hubRepo, visitorId } from "@/lib/hub";
import { takeAiRequest } from "@/lib/usage";
import { MAX_QUESTION_CHARS, aiConfigured, askGuide, type ChatTurn } from "@/lib/ai";
import { GUIDE_PAGES } from "@/lib/guide.generated";
import type { ActionResult } from "@/lib/types";
import type { ChatMessageVM } from "@/lib/view-models";

/**
 * One question to the guide assistant. Counts against the daily limit, logs
 * only the question text and cited page (no user id, no answer), and keeps no
 * conversation on the server: the client sends recent turns for context.
 */
export async function askAction(question: string, history: ChatTurn[]): Promise<ActionResult<{ message: ChatMessageVM; remaining: number }>> {
  const q = typeof question === "string" ? question.trim() : "";
  if (!q || q.length > MAX_QUESTION_CHARS) return { ok: false, error: "invalid_input" };
  if (!aiConfigured()) return { ok: false, error: "not_configured" };

  const turns: ChatTurn[] = Array.isArray(history)
    ? history.filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.text === "string").slice(-6)
    : [];

  const remaining = takeAiRequest(await visitorId());
  if (remaining < 0) return { ok: false, error: "rate_limited" };

  try {
    const answer = await askGuide(q, turns);
    const page = answer.citedSlug ? GUIDE_PAGES.find((p) => p.slug === answer.citedSlug) : undefined;
    await (await hubRepo()).logChat(q, page?.slug ?? null);
    return {
      ok: true,
      data: {
        message: { role: "assistant", text: answer.answer, citedPage: page ? { slug: page.slug, title: page.title } : null, declined: answer.declined },
        remaining,
      },
    };
  } catch (err) {
    console.error("assistant failed", err);
    return { ok: false, error: "server_error" };
  }
}
