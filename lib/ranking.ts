import type { BeatSectionMap, RankingSettings, Story, Tone } from "./types";
import { CANDIDATE_WINDOW_MS } from "./time";

export type RecommendationReason = "trending" | "your_beat";

export interface RankedStory {
  story: Story;
  tone: Tone; // untagged stories count as serious
  popularity: number; // P, 0..1
  fit: number; // F, 0 or 1
  score: number;
  reasons: RecommendationReason[];
  claimed: boolean;
}

export interface RankInput {
  candidates: Story[];
  watchlistStoryIds: ReadonlySet<string>;
  claimedStoryIds: ReadonlySet<string>;
  beats: readonly string[];
  beatMap: BeatSectionMap;
  settings: Pick<RankingSettings, "wChartbeat" | "wFit" | "lightCount" | "seriousCount" | "feedSize">;
  now: Date;
}

/**
 * Chartbeat recommendations shown under the Watch List.
 *
 *   score = wChartbeat × P + wFit × F
 *   P = log(1 + concurrents), min-max normalized across candidates
 *       (zero concurrents → 0; all equal or a single candidate → 1)
 *   F = 1 if any story section maps to one of the MSJ's beats, else 0
 *
 * Tone quotas fill lightCount light and seriousCount serious stories by score,
 * backfilling from the other tone when one runs short; any slots left up to
 * feedSize go to the best remaining stories. Open stories come before claimed
 * ones; ties break on concurrents, then recency, then id.
 */
export function rankRecommendations(input: RankInput): RankedStory[] {
  const { settings, now } = input;
  const cutoff = now.getTime() - CANDIDATE_WINDOW_MS;

  const pool = input.candidates.filter(
    (s) =>
      s.source === "chartbeat" &&
      !input.watchlistStoryIds.has(s.id) &&
      new Date(s.capturedAt).getTime() >= cutoff,
  );
  if (pool.length === 0 || settings.feedSize <= 0) return [];

  const beatSections = new Set(input.beats.flatMap((b) => input.beatMap[b] ?? []));
  const logs = pool.map((s) => Math.log1p(Math.max(0, s.concurrents)));
  const min = Math.min(...logs);
  const max = Math.max(...logs);

  const scored: RankedStory[] = pool.map((story, i) => {
    const popularity = story.concurrents <= 0 ? 0 : max === min ? 1 : (logs[i] - min) / (max - min);
    const fit = story.sections.some((sec) => beatSections.has(sec)) ? 1 : 0;
    const reasons: RecommendationReason[] = [];
    if (story.concurrents > 0) reasons.push("trending");
    if (fit) reasons.push("your_beat");
    return {
      story,
      tone: story.tone ?? "serious",
      popularity,
      fit,
      score: settings.wChartbeat * popularity + settings.wFit * fit,
      reasons,
      claimed: input.claimedStoryIds.has(story.id),
    };
  });

  const byScore = (a: RankedStory, b: RankedStory) =>
    b.score - a.score ||
    b.story.concurrents - a.story.concurrents ||
    b.story.capturedAt.localeCompare(a.story.capturedAt) ||
    a.story.id.localeCompare(b.story.id);
  scored.sort(byScore);

  const total = Math.min(settings.feedSize, scored.length);
  const picked = new Set<RankedStory>();
  const take = (tone: Tone, n: number) => {
    for (const s of scored) {
      if (n <= 0) break;
      if (s.tone === tone && !picked.has(s)) {
        picked.add(s);
        n--;
      }
    }
  };

  take("light", Math.min(settings.lightCount, total));
  take("serious", Math.min(settings.seriousCount, total - picked.size));
  // Backfill a tone's shortfall, and any slots the quotas left open, with the best remaining.
  for (const s of scored) {
    if (picked.size >= total) break;
    picked.add(s);
  }

  return [...picked].sort((a, b) => Number(a.claimed) - Number(b.claimed) || byScore(a, b));
}

/** Watch list stays in rank order, open before claimed. */
export function orderWatchlist<T extends { rank: number; claimed: boolean }>(items: T[]): T[] {
  return [...items].sort((a, b) => Number(a.claimed) - Number(b.claimed) || a.rank - b.rank);
}
