import { cookies } from "next/headers";
import { LlmTooLongError, MAX_SCRIPT_CHARS, aiConfigured, streamPiece } from "@/lib/ai";
import { VISITOR_COOKIE } from "@/lib/hub";
import { buildPiecePrompt, pieceById } from "@/lib/pieces";
import { tasteFrom } from "@/lib/station-taste";
import { PLATFORMS, type ActionError } from "@/lib/types";
import { takeAiRequest } from "@/lib/usage";

// A long draft thinks for ~20–40s before the first word.
export const maxDuration = 120;

const fail = (error: ActionError, status: number) => Response.json({ error }, { status });

/**
 * Drafts one piece and streams the text as it's written. The prompt is built
 * here from lib/pieces.ts, never taken from the browser, and holds only the
 * pasted text, the platforms, the tone and the station's style (checked and
 * capped by its schema). Nothing is stored.
 */
export async function POST(request: Request) {
  let body: { pieceId?: unknown; platforms?: unknown; input?: unknown; tone?: unknown; station?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail("invalid_input", 400);
  }
  const def = typeof body.pieceId === "string" ? pieceById(body.pieceId) : undefined;
  if (!def) return fail("not_found", 404);
  const platforms = Array.isArray(body.platforms) ? PLATFORMS.filter((p) => (body.platforms as unknown[]).includes(p) && def.serves.includes(p)) : [];
  const text = typeof body.input === "string" ? body.input.trim() : "";
  const tone = body.tone === "light" || body.tone === "serious" ? body.tone : null;
  if (platforms.length === 0 || text.length < 40 || text.length > MAX_SCRIPT_CHARS) return fail("invalid_input", 400);
  if (!aiConfigured()) return fail("not_configured", 503);

  const visitor = (await cookies()).get(VISITOR_COOKIE)?.value ?? "unknown";
  const remaining = takeAiRequest(visitor);
  if (remaining < 0) return fail("rate_limited", 429);

  const chunks = streamPiece(buildPiecePrompt(def, platforms, text, tone, tasteFrom(body.station)));
  // Wait for the first words before answering, so a failure is a clean error, not half a draft.
  let first: IteratorResult<string>;
  try {
    first = await chunks.next();
  } catch (err) {
    console.error("piece draft failed", err);
    return fail(err instanceof LlmTooLongError ? "too_long" : "server_error", 502);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      if (!first.done) controller.enqueue(encoder.encode(first.value));
      try {
        for await (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      } catch (err) {
        console.error("piece draft stopped early", err);
        controller.enqueue(encoder.encode("\n\n[CHECK: the draft stopped early. Try again for the rest.]"));
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-ai-remaining": String(remaining) } });
}
