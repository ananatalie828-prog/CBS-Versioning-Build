// Input validation shared by both data stores and the server actions.
// The SQL functions re-check the same rules; this is what produces friendly errors.
import { normalizeUrl } from "../url";
import { PLATFORMS, type PlatformLinks } from "../types";
import type { RankingSettingsInput, WatchlistEntryInput } from "./repo";

/** Stories the social team can write in from the editorial meeting per day. */
export const MAX_LIST = 20;
export const MAX_BROLL_CHARS = 1000;

/** Keeps non-empty https links for known platforms; null if any link is bad. */
export function validateLinks(links: PlatformLinks): PlatformLinks | null {
  const out: PlatformLinks = {};
  for (const [key, raw] of Object.entries(links)) {
    if (!(PLATFORMS as readonly string[]).includes(key)) return null;
    const value = (raw ?? "").trim();
    if (!value) continue;
    if (!/^https:\/\/\S+$/.test(value) || value.length > 500) return null;
    try {
      new URL(value);
    } catch {
      return null;
    }
    out[key as keyof PlatformLinks] = value;
  }
  return out;
}

/** Up to MAX_LIST stories, distinct ranks, each an existing story or a typed title. */
export function validateWatchlistEntries(entries: WatchlistEntryInput[]): WatchlistEntryInput[] | null {
  if (!Array.isArray(entries) || entries.length > MAX_LIST) return null;
  const ranks = new Set<number>();
  const storyIds = new Set<string>();
  const out: WatchlistEntryInput[] = [];
  for (const e of entries) {
    if (!Number.isInteger(e.rank) || e.rank < 1 || e.rank > MAX_LIST || ranks.has(e.rank)) return null;
    ranks.add(e.rank);
    const angle = (e.angle ?? "").trim();
    if (angle.length > 500) return null;
    if (e.tone !== null && e.tone !== "light" && e.tone !== "serious") return null;
    if ("storyId" in e) {
      if (!e.storyId || storyIds.has(e.storyId)) return null;
      storyIds.add(e.storyId);
      const entry: WatchlistEntryInput = { rank: e.rank, storyId: e.storyId, angle, tone: e.tone };
      if (e.title !== undefined) {
        const title = e.title.trim();
        if (!title || title.length > 300) return null;
        let url: string | null = null;
        if (e.url && e.url.trim()) {
          url = normalizeUrl(e.url);
          if (!url) return null;
        }
        Object.assign(entry, { title, url });
      }
      out.push(entry);
    } else {
      const title = (e.title ?? "").trim();
      if (!title || title.length > 300) return null;
      let url: string | null = null;
      if (e.url && e.url.trim()) {
        url = normalizeUrl(e.url);
        if (!url) return null;
      }
      out.push({ rank: e.rank, title, url, angle, tone: e.tone });
    }
  }
  return out;
}

export function validateRankingSettings(s: RankingSettingsInput): boolean {
  const weight = (w: number) => Number.isFinite(w) && w >= 0 && w <= 1;
  const count = (c: number) => Number.isInteger(c) && c >= 0;
  return (
    weight(s.wChartbeat) &&
    weight(s.wFit) &&
    s.wChartbeat + s.wFit > 0 &&
    count(s.lightCount) &&
    count(s.seriousCount) &&
    Number.isInteger(s.feedSize) &&
    s.feedSize >= 1 &&
    s.feedSize <= 30 &&
    s.lightCount + s.seriousCount <= s.feedSize
  );
}
