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
  // A model asked for JSON now and then wraps it in prose or breaks it off mid-way. One fresh try
  // fixes nearly all of these; a reply cut off at the token limit is reported as too long instead.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const reply = await chat({ ...opts, json: true });
    try {
      return opts.schema.parse(extractJson(reply));
    } catch (err) {
      lastErr = err;
      console.warn(`completeJson: unusable reply (attempt ${attempt + 1}, ${reply.length} chars, starts ${JSON.stringify(reply.slice(0, 80))})`, err instanceof Error ? err.message.slice(0, 200) : err);
    }
  }
  throw lastErr;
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
  const body = (await res.json()) as ChatCompletion & { usage?: unknown };
  const choice = body.choices?.[0];
  const content = choice?.message?.content ?? "";
  if (!content.trim() && choice?.finish_reason === "length") throw new LlmTooLongError("ran out of tokens before replying");
  // JSON cut off at the token limit can't be read, and asking again would hit the same limit.
  if (opts.json && choice?.finish_reason === "length") {
    console.warn("chat: JSON reply cut off at the token limit", JSON.stringify(body.usage ?? null));
    throw new LlmTooLongError("ran out of tokens mid-reply");
  }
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
  if (finish === "length") {
    // Cut-off JSON can't be read; a cut-off draft says so at its end rather than passing as finished.
    if (opts.json) throw new LlmTooLongError("ran out of tokens mid-reply");
    yield "\n\n[CHECK: the draft stopped early. Ask for it again, or draft fewer things at once.]";
  }
}

/**
 * Pulls the first JSON value out of a reply, tolerating code fences, a stray
 * sentence, and anything the model wrote after it.
 *
 * This used to take everything from the first "{" to the last "}", which is not
 * the first value: a reply that held the plan and then a second object, or a
 * closing sentence with a brace in it, swallowed both and failed to parse. That
 * lost a journalist a 54-second revise mid-edit. Now the opening brace is
 * matched to its own closing one, counting only braces outside strings, so a
 * quoted "}" in a caption can't end a plan early either.
 */
export function extractJson(text: string): unknown {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
    .trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    for (const slice of jsonCandidates(trimmed)) {
      try {
        return JSON.parse(slice);
      } catch {
        // Not the value we want (a brace in a sentence, say): try the next opening brace.
      }
    }
    throw new LlmError("model reply was not JSON");
  }
}

/** How many opening braces to try before giving up, so a long reply can't spiral. */
const MAX_JSON_STARTS = 20;

/** Each balanced {...} or [...] in the text, starting at successive opening braces. */
function* jsonCandidates(text: string): Generator<string> {
  let from = 0;
  for (let n = 0; n < MAX_JSON_STARTS; n++) {
    const open = text.slice(from).search(/[{[]/);
    if (open < 0) return;
    const at = from + open;
    const slice = balanced(text, at);
    if (slice) yield slice;
    from = at + 1;
  }
}

/** The balanced value starting at `open`, or null if it never closes. */
function balanced(text: string, open: number): string | null {
  const close = text[open] === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 0) return ch === close ? text.slice(open, i + 1) : null;
    }
  }
  return null;
}
