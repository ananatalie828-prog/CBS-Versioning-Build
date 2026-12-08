import "server-only";
import { cbsProxySource, chartbeatSource } from "./chartbeat";
import { fixtureSource } from "./fixture";
import type { StorySource } from "./types";

/**
 * Where trending stories come from, first match wins:
 * 1. Chartbeat's own API, with a key and site ID (CHARTBEAT_API_KEY + CHARTBEAT_HOST).
 * 2. CBS's Chartbeat proxy (CHARTBEAT_PARTNER, the X-Partner value CBS issued;
 *    CHARTBEAT_SECTION picks the edition, default edition-boston).
 * 3. Fake stories.
 */
export function activeSource(): StorySource {
  const limit = Number(process.env.CHARTBEAT_LIMIT ?? 50);
  const apiKey = process.env.CHARTBEAT_API_KEY;
  const host = process.env.CHARTBEAT_HOST;
  if (apiKey && host) return chartbeatSource({ apiKey, host, limit });
  const partner = process.env.CHARTBEAT_PARTNER;
  if (partner) return cbsProxySource({ partner, section: process.env.CHARTBEAT_SECTION || "edition-boston", limit });
  return fixtureSource();
}

/** True when the feed shows real Chartbeat data rather than fake stories. */
export function isLiveSource(): boolean {
  return activeSource().name === "chartbeat";
}

export function chartbeatHost(): string | undefined {
  return process.env.CHARTBEAT_HOST || undefined;
}
