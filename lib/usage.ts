import "server-only";
import { CHAT_DAILY_LIMIT } from "./config";
import { stationDate } from "./time";

/**
 * Daily AI requests per browser, so a busy day can't run up the bill. Counted
 * in server memory: it resets when the server restarts, which is fine for a
 * cost guard. Ask, Write and piece drafts share one limit.
 */
const store = globalThis as unknown as { __msjUsage?: Map<string, number> };
const counts = () => (store.__msjUsage ??= new Map());
const key = (visitor: string) => `${stationDate()}:${visitor}`;

export function usedToday(visitor: string): number {
  return counts().get(key(visitor)) ?? 0;
}

/** Counts one request. Returns requests left today, or -1 if the limit was already reached. */
export function takeAiRequest(visitor: string, limit = CHAT_DAILY_LIMIT): number {
  const k = key(visitor);
  const n = counts().get(k) ?? 0;
  if (n >= limit) return -1;
  counts().set(k, n + 1);
  // Drop earlier days so the map doesn't grow.
  for (const old of counts().keys()) if (!old.startsWith(stationDate())) counts().delete(old);
  return limit - n - 1;
}
