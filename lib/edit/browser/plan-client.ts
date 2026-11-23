/**
 * Asks the server for a plan (or a revision) and follows its progress. The
 * reply is JSON lines: keep-alives while Claude thinks, a beat count while it
 * writes, then the plan.
 */
import type { PlanEvent } from "@/app/api/edit/plan/route";
import type { ActionError, ActionResult } from "../../types";
import type { Feedback, Plan } from "../types";

export type PlanResult = ActionResult<{ plan: Plan; remaining: number }>;

async function post(body: unknown, onBeats?: (n: number) => void): Promise<PlanResult> {
  let res: Response;
  try {
    res = await fetch("/api/edit/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    return { ok: false, error: "server_error" };
  }
  if (!res.body) return { ok: false, error: "server_error" };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let last: PlanEvent | null = null;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const e = JSON.parse(line) as PlanEvent;
        if (e.t === "beats") onBeats?.(e.n);
        if (e.t === "done" || e.t === "error") last = e;
      }
    }
    if (buffer.trim()) last = JSON.parse(buffer) as PlanEvent;
  } catch {
    // The connection dropped mid-plan (e.g. the server ran out of time).
    return { ok: false, error: "server_error" };
  }
  if (last?.t === "done") return { ok: true, data: { plan: last.plan, remaining: last.remaining } };
  if (last?.t === "error") return { ok: false, error: last.error };
  return { ok: false, error: (res.ok ? "server_error" : res.status === 429 ? "rate_limited" : "server_error") as ActionError };
}

export const requestPlan = (input: unknown, onBeats?: (n: number) => void) => post({ input }, onBeats);

export const requestRevision = (input: unknown, previous: Plan, feedback: Feedback, onBeats?: (n: number) => void) => post({ input, previous, feedback }, onBeats);
