/** All "day" logic uses CBS Boston's operating timezone. */
export const STATION_TZ = "America/New_York";

/** YYYY-MM-DD for the given instant in America/New_York. */
export function stationDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: STATION_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parts; // en-CA formats as YYYY-MM-DD
}

export const STALE_AFTER_MS = 30 * 60 * 1000; // banner
export const EXPIRED_AFTER_MS = 2 * 60 * 60 * 1000; // hide recommendations
export const CANDIDATE_WINDOW_MS = 12 * 60 * 60 * 1000; // stories older than this aren't candidates

export type Freshness = "fresh" | "stale" | "expired" | "no_data";

/** How current the Chartbeat data is, from the newest capture time. */
export function chartbeatFreshness(latestCapturedAt: string | null, now: Date = new Date()): Freshness {
  if (!latestCapturedAt) return "no_data";
  const age = now.getTime() - new Date(latestCapturedAt).getTime();
  if (age > EXPIRED_AFTER_MS) return "expired";
  if (age > STALE_AFTER_MS) return "stale";
  return "fresh";
}
