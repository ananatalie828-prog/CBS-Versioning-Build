import "server-only";
import type { Repo } from "./data/repo";
import { rankRecommendations } from "./ranking";
import { newStoryInput, topicsFromSections, type StoryInput } from "./story-input";
import { CANDIDATE_WINDOW_MS, chartbeatFreshness } from "./time";
import type { ChartbeatStoryVM, HomeView, RecommendationsState } from "./view-models";

/** Chartbeat's top stories right now, ranked by the station's settings. Same for everyone. */
export async function buildHomeView(repo: Repo, now = new Date()): Promise<HomeView> {
  const [latest, settings, beatMap, candidates] = await Promise.all([
    repo.latestChartbeatCapture(),
    repo.getRankingSettings(),
    repo.getBeatMap(),
    repo.listRecentChartbeat(new Date(now.getTime() - CANDIDATE_WINDOW_MS).toISOString()),
  ]);
  const freshness = chartbeatFreshness(latest, now);
  const ranked =
    freshness === "fresh" || freshness === "stale"
      ? rankRecommendations({ candidates, watchlistStoryIds: new Set(), claimedStoryIds: new Set(), beats: [], beatMap, settings, now }).map((r) => r.story)
      : [];
  const chartbeat: ChartbeatStoryVM[] = ranked.map((s) => ({ id: s.id, title: s.title, url: s.url, tone: s.tone, concurrents: s.concurrents, sections: s.sections }));
  const state: RecommendationsState =
    freshness === "no_data" ? "no_data" : freshness === "expired" ? "expired" : ranked.length === 0 ? "none" : freshness === "stale" ? "stale" : "ok";
  return { chartbeat, state, updatedAt: latest };
}

/** A Chartbeat story as a starting point for the versioning questions. */
export async function chartbeatSeed(repo: Repo, storyId: string): Promise<StoryInput | null> {
  if (!/^[0-9a-f-]{36}$/i.test(storyId)) return null;
  const s = await repo.getStory(storyId);
  if (!s || s.source !== "chartbeat") return null;
  return newStoryInput({ id: `cb-${s.id}`, source: "chartbeat", chartbeatId: s.id, url: s.url, title: s.title, tone: s.tone, topics: topicsFromSections(s.sections) });
}
