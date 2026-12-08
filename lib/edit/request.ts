import { z } from "zod";
import { ReelStyle, StationTaste } from "../station-taste";
import { MAX_SHOTS, MAX_SOURCES, MAX_WORDS } from "./plan";
import { LENGTH_MAX_S } from "./length";

/**
 * What the browser may send to draft or revise an Edit plan: text and small
 * frames only, never footage.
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
const Shot = z.object({ id: z.string().max(16), sourceId: z.string().max(8), start: z.number(), end: z.number(), frame: z.string().max(80_000).startsWith("data:image/jpeg;base64,").optional(), sameAs: z.string().max(16).optional() });
const Brief = z.object({
  slug: z.string().max(120),
  lengthS: z.number().int().min(10).max(LENGTH_MAX_S),
  source: z.enum(["package", "clips"]),
  reporter: z.enum(["none", "voiceover", "recap_video"]),
  reporterName: z.string().max(120),
  reporterWords: z.string().max(6000),
  mustInclude: z.string().max(2000),
  mustAvoid: z.string().max(2000),
  direction: z.string().max(2000),
  style: ReelStyle.optional(),
});
export const PlanRequest = z.object({
  brief: Brief,
  station: StationTaste.optional(),
  sources: z.array(Source).min(1).max(MAX_SOURCES),
  words: z.record(z.string(), z.array(Word).max(MAX_WORDS)),
  shots: z.array(Shot).max(MAX_SHOTS),
});
export const FeedbackRequest = z.object({
  overall: z.string().max(3000),
  beats: z.array(z.object({ n: z.number().int(), comment: z.string().max(2000) })).max(60),
  names: z.array(z.object({ name: z.string().max(120), corrected: z.string().max(120) })).max(60),
});
