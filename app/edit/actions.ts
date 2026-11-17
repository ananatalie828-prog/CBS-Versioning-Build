"use server";
import { z } from "zod";
import { LlmTooLongError, aiConfigured } from "@/lib/llm";
import { draftPlan, MAX_SHOTS, MAX_SOURCES, MAX_WORDS, revisePlan } from "@/lib/edit/plan";
import type { Plan } from "@/lib/edit/types";
import { visitorId } from "@/lib/hub";
import { takeAiRequest } from "@/lib/usage";
import type { ActionResult } from "@/lib/types";

/**
 * Edit's two AI calls: a first plan, and a revision from the reviewer's notes.
 * The browser sends only text and small frames; footage never reaches the
 * server. Nothing is stored. Both share the daily AI limit with Write and Ask.
 */

const Word = z.object({ t: z.number(), w: z.string().max(60) });
const Source = z.object({
  id: z.string().max(8),
  role: z.enum(["package", "clip", "recap", "voiceover"]),
  originalName: z.string().max(300),
  originalFolder: z.string().max(500),
  width: z.number().positive(),
  height: z.number().positive(),
  fps: z.number().positive(),
  duration: z.number().positive(),
  hasVideo: z.boolean(),
  audioRate: z.number().positive(),
  audioChannels: z.number().int().positive(),
});
const Shot = z.object({ id: z.string().max(16), sourceId: z.string().max(8), start: z.number(), end: z.number(), frame: z.string().max(80_000).startsWith("data:image/jpeg;base64,").optional() });
const Brief = z.object({
  slug: z.string().max(120),
  lengthS: z.number().int().min(10).max(120),
  source: z.enum(["package", "clips"]),
  reporter: z.enum(["none", "voiceover", "recap_video"]),
  reporterName: z.string().max(120),
  reporterWords: z.string().max(6000),
  mustInclude: z.string().max(2000),
  mustAvoid: z.string().max(2000),
  direction: z.string().max(2000),
});
const Input = z.object({
  brief: Brief,
  sources: z.array(Source).min(1).max(MAX_SOURCES),
  words: z.record(z.string(), z.array(Word).max(MAX_WORDS)),
  shots: z.array(Shot).max(MAX_SHOTS),
});
const Feedback = z.object({
  overall: z.string().max(3000),
  beats: z.array(z.object({ n: z.number().int(), comment: z.string().max(2000) })).max(60),
  names: z.array(z.object({ name: z.string().max(120), corrected: z.string().max(120) })).max(60),
});

type Result = ActionResult<{ plan: Plan; remaining: number }>;

async function run(fn: () => Promise<Plan>): Promise<Result> {
  if (!aiConfigured()) return { ok: false, error: "not_configured" };
  const remaining = takeAiRequest(await visitorId());
  if (remaining < 0) return { ok: false, error: "rate_limited" };
  try {
    return { ok: true, data: { plan: await fn(), remaining } };
  } catch (err) {
    console.error("edit plan failed", err);
    return { ok: false, error: err instanceof LlmTooLongError ? "too_long" : "server_error" };
  }
}

export async function planAction(input: unknown): Promise<Result> {
  const parsed = Input.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid_input" };
  return run(() => draftPlan(parsed.data));
}

export async function reviseAction(input: unknown, previous: Plan, feedback: unknown): Promise<Result> {
  const parsed = Input.safeParse(input);
  const fb = Feedback.safeParse(feedback);
  if (!parsed.success || !fb.success || !previous || !Array.isArray(previous.beats)) return { ok: false, error: "invalid_input" };
  return run(() => revisePlan({ ...parsed.data, previous, feedback: fb.data }));
}
