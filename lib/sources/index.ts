import "server-only";
import { chartbeatSource } from "./chartbeat";
import { fixtureSource } from "./fixture";
import type { StorySource } from "./types";

/** Chartbeat when CBS's key and site ID are configured, otherwise fake data. */
export function activeSource(): StorySource {
  const apiKey = process.env.CHARTBEAT_API_KEY;
  const host = process.env.CHARTBEAT_HOST;
  if (apiKey && host) return chartbeatSource({ apiKey, host, limit: Number(process.env.CHARTBEAT_LIMIT ?? 50) });
  return fixtureSource();
}

export function chartbeatHost(): string | undefined {
  return process.env.CHARTBEAT_HOST || undefined;
}
