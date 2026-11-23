import { cookies } from "next/headers";
import { aiConfigured, LlmTooLongError } from "@/lib/llm";
import { draftPlan, revisePlan } from "@/lib/edit/plan";
import { FeedbackRequest, PlanRequest } from "@/lib/edit/request";
import type { Plan } from "@/lib/edit/types";
import { VISITOR_COOKIE } from "@/lib/hub";
import type { ActionError } from "@/lib/types";
import { takeAiRequest } from "@/lib/usage";

// A plan with frames thinks for a minute or more before writing.
export const maxDuration = 300;

/** One line of the reply stream. */
export type PlanEvent =
  | { t: "wait" } // still thinking; also keeps the connection from going idle
  | { t: "beats"; n: number } // beats written so far
  | { t: "done"; plan: Plan; remaining: number }
  | { t: "error"; error: ActionError };

const fail = (error: ActionError, status: number) => new Response(JSON.stringify({ t: "error", error }) + "\n", { status, headers: { "content-type": "application/x-ndjson" } });

/**
 * Edit's two AI calls: a first plan, and a revision from the reviewer's notes.
 * The browser sends only text and small frames; footage never reaches the
 * server. Nothing is stored. Both share the daily AI limit with Write and Ask.
 * The reply streams as JSON lines so the page can show progress.
 */
export async function POST(request: Request) {
  let body: { input?: unknown; previous?: unknown; feedback?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail("invalid_input", 400);
  }
  const input = PlanRequest.safeParse(body.input);
  if (!input.success) return fail("invalid_input", 400);
  const revising = body.previous !== undefined;
  const feedback = revising ? FeedbackRequest.safeParse(body.feedback) : null;
  const previous = body.previous as Plan | undefined;
  if (revising && (!feedback?.success || !previous || !Array.isArray(previous.beats))) return fail("invalid_input", 400);
  if (!aiConfigured()) return fail("not_configured", 503);

  const visitor = (await cookies()).get(VISITOR_COOKIE)?.value ?? "unknown";
  const remaining = takeAiRequest(visitor);
  if (remaining < 0) return fail("rate_limited", 429);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: PlanEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      const beat = setInterval(() => send({ t: "wait" }), 10_000);
      send({ t: "wait" });
      try {
        const onProgress = (n: number) => send({ t: "beats", n });
        const plan = revising ? await revisePlan({ ...input.data, previous: previous!, feedback: feedback!.data! }, onProgress) : await draftPlan(input.data, onProgress);
        send({ t: "done", plan, remaining });
      } catch (err) {
        console.error("edit plan failed", err);
        send({ t: "error", error: err instanceof LlmTooLongError ? "too_long" : "server_error" });
      } finally {
        clearInterval(beat);
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
}
