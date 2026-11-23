import "server-only";
import type { z } from "zod";

/**
 * One place every AI feature goes through. The pilot runs on MIT's Parley API
 * (https://parley.mit.edu → "Parley API" → generate a key; docs at
 * parley-docs.mit.edu). Parley serves Claude, Gemini and GPT models behind one
 * OpenAI-compatible endpoint, so the team can compare models without a code
 * change. At handoff CBS points the same three variables at its own gateway.
 *
 *   PARLEY_API_KEY   the key (blank until uploaded; AI features show "not set up")
 *   PARLEY_BASE_URL  the API root from parley-docs, e.g. https://…/v1
 *   PARLEY_MODEL     a model name from Parley's model list
 *
 * Parley is approved for low/medium-risk data only: published stories and
 * approved scripts are fine; unaired plans and sources are not.
 */

export const aiConfigured = () => Boolean(process.env.PARLEY_API_KEY?.trim() && process.env.PARLEY_BASE_URL?.trim());

const DEFAULT_MODEL = "claude-haiku-4-5";
export const aiModel = () => process.env.PARLEY_MODEL?.trim() || DEFAULT_MODEL;
/** Edit's planner can run on a stronger model than Write and Ask (PARLEY_EDIT_MODEL); otherwise it uses PARLEY_MODEL. */
export const editModel = () => process.env.PARLEY_EDIT_MODEL?.trim() || aiModel();

/** OpenAI-style content parts, for messages that carry images (Edit sends one small frame per shot). */
export type LlmPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export interface LlmMessage {
  role: "user" | "assistant";
  content: string | LlmPart[];
}

export class LlmError extends Error {}
/** The model used its whole token allowance (mostly thinking) before writing a reply. */
export class LlmTooLongError extends LlmError {}

interface ChatCompletion {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
}

/** Sends a system prompt plus messages and returns the reply as plain text. */
export async function completeText(opts: { system: string; messages: LlmMessage[]; maxTokens?: number; fetchImpl?: typeof fetch }): Promise<string> {
  return (await chat({ ...opts, json: false })).trim();
}

/**
 * Sends a system prompt plus messages and parses the reply as JSON against
 * `schema`. The prompt must ask for JSON; we also set response_format, which
 * Parley passes through to models that support it.
 */
export async function completeJson<T extends z.ZodType>(opts: {
  system: string;
  messages: LlmMessage[];
  schema: T;
  maxTokens?: number;
  model?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<z.infer<T>> {
  return opts.schema.parse(extractJson(await chat({ ...opts, json: true })));
}

async function chat(opts: { system: string; messages: LlmMessage[]; maxTokens?: number; model?: string; timeoutMs?: number; fetchImpl?: typeof fetch; json: boolean }): Promise<string> {
  if (!aiConfigured()) throw new LlmError("Parley is not configured");
  const base = process.env.PARLEY_BASE_URL!.trim().replace(/\/+$/, "");
  const res = await (opts.fetchImpl ?? fetch)(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.PARLEY_API_KEY!.trim()}` },
    body: JSON.stringify({
      model: opts.model ?? aiModel(),
      max_tokens: opts.maxTokens ?? 1500,
      temperature: 0.3,
      ...(opts.json ? { response_format: { type: "json_object" } } : {}),
      messages: [{ role: "system", content: opts.system }, ...opts.messages],
    }),
    // Long scripts with many hooks take up to ~35s; leave headroom. Edit plans with frames take longer.
    signal: AbortSignal.timeout(opts.timeoutMs ?? 90_000),
  });
  if (!res.ok) throw new LlmError(`Parley returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = (await res.json()) as ChatCompletion;
  const choice = body.choices?.[0];
  const content = choice?.message?.content ?? "";
  if (!content.trim() && choice?.finish_reason === "length") throw new LlmTooLongError("ran out of tokens before replying");
  return content;
}

/**
 * Streams a plain-text reply as it's written. The model thinks first (nothing
 * arrives for ~20s on a long draft), then the text comes in pieces. Throws
 * LlmTooLongError if it ran out of tokens before writing anything.
 */
export async function* streamText(opts: { system: string; messages: LlmMessage[]; maxTokens?: number; model?: string; timeoutMs?: number; json?: boolean; fetchImpl?: typeof fetch }): AsyncGenerator<string> {
  if (!aiConfigured()) throw new LlmError("Parley is not configured");
  const base = process.env.PARLEY_BASE_URL!.trim().replace(/\/+$/, "");
  const res = await (opts.fetchImpl ?? fetch)(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.PARLEY_API_KEY!.trim()}` },
    body: JSON.stringify({
      model: opts.model ?? aiModel(),
      max_tokens: opts.maxTokens ?? 1500,
      temperature: 0.3,
      stream: true,
      ...(opts.json ? { response_format: { type: "json_object" } } : {}),
      messages: [{ role: "system", content: opts.system }, ...opts.messages],
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 110_000),
  });
  if (!res.ok || !res.body) throw new LlmError(`Parley returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let wrote = false;
  let finish: string | undefined;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const data = line.replace(/^data:\s*/, "").trim();
      if (!data || data === "[DONE]" || !line.startsWith("data:")) continue;
      let chunk: { choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[] };
      try {
        chunk = JSON.parse(data);
      } catch {
        continue;
      }
      const c = chunk.choices?.[0];
      if (c?.finish_reason) finish = c.finish_reason;
      const text = c?.delta?.content;
      if (text) {
        wrote = true;
        yield text;
      }
    }
  }
  if (!wrote) throw finish === "length" ? new LlmTooLongError("ran out of tokens before replying") : new LlmError("empty reply");
}

/** Pulls the first JSON object out of a reply, tolerating code fences or a stray sentence. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new LlmError("model reply was not JSON");
  }
}
