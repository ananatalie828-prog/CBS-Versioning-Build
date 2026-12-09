import "server-only";
import type { Repo } from "./data/repo";
import { adviceFor, byPriority, SHORT_LABEL } from "./story-signals";
import { cleanHeadline, fetchPublishedStory } from "./published-story";
import { MAX_STORY_SCRIPT, newStoryInput, recommendedRange, SHORT_VIDEO_PLATFORMS, topicsFromSections, type StoryInput } from "./story-input";
import { CANDIDATE_WINDOW_MS, chartbeatFreshness } from "./time";
import type { ChartbeatStoryVM, HomeView, RecommendationsState } from "./view-models";

/** Chartbeat's top stories right now, ranked by the station's settings. Same for everyone. */
export async function buildHomeView(repo: Repo, now = new Date()): Promise<HomeView> {
  const [latest, settings, candidates] = await Promise.all([
    repo.latestChartbeatCapture(),
    repo.getRankingSettings(),
    repo.listRecentChartbeat(new Date(now.getTime() - CANDIDATE_WINDOW_MS).toISOString()),
  ]);
  const freshness = chartbeatFreshness(latest, now);
  // Most important to post first (lib/story-signals.ts), the station's feed size at most.
  const cutoff = now.getTime() - CANDIDATE_WINDOW_MS;
  const pool = candidates.filter((s) => s.source === "chartbeat" && new Date(s.capturedAt).getTime() >= cutoff);
  const ranked = freshness === "fresh" || freshness === "stale" ? byPriority(pool).slice(0, Math.max(0, settings.feedSize)) : [];
  const chartbeat: ChartbeatStoryVM[] = ranked.map(({ story: s, advice }, i) => ({
    id: s.id,
    title: s.title,
    url: s.url,
    tone: s.tone,
    concurrents: s.concurrents,
    sections: s.sections,
    rank: i + 1,
    priority: advice.priority,
    why: advice.why,
    postTo: advice.postTo.map((p) => ({ platform: p.platform, label: SHORT_LABEL[p.platform], reason: p.reason })),
    make: advice.make,
  }));
  const state: RecommendationsState =
    freshness === "no_data" ? "no_data" : freshness === "expired" ? "expired" : ranked.length === 0 ? "none" : freshness === "stale" ? "stale" : "ok";
  return { chartbeat, state, updatedAt: latest };
}

/** Cuts text to the limit at a paragraph (or sentence) break. */
function fitScript(text: string, max = MAX_STORY_SCRIPT): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const at = Math.max(cut.lastIndexOf("\n\n"), cut.lastIndexOf(". ") + 1);
  return (at > max / 2 ? cut.slice(0, at) : cut).trim();
}

/**
 * A Chartbeat story as a starting point for the versioning questions, filled
 * in as far as we can, all editable: the headline, tone and topics; the short
 * video platforms the station's posting rules give for that tone and those
 * topics; and the published story's text as the material. Chartbeat's own
 * numbers (readers, referrers) stay out, since the material goes to the AI.
 */
export async function chartbeatSeed(repo: Repo, storyId: string, fetchImpl?: typeof fetch): Promise<StoryInput | null> {
  if (!/^[0-9a-f-]{36}$/i.test(storyId)) return null;
  const s = await repo.getStory(storyId);
  if (!s || s.source !== "chartbeat") return null;
  const published = await fetchPublishedStory(s.url, fetchImpl);
  const base = newStoryInput({
    id: `cb-${s.id}`,
    source: "chartbeat",
    chartbeatId: s.id,
    url: s.url,
    title: published?.headline || cleanHeadline(s.title),
    tone: s.tone,
    topics: topicsFromSections(s.sections),
    // Room left for the headline, place, quotes and notes the story questions add on the way to Write's 6,000-character box.
    script: published?.body ? fitScript(published.body, MAX_STORY_SCRIPT - 1500) : published?.description ?? "",
  });
  // Where to post: what Chartbeat shows for this story (lib/story-signals.ts), which
  // always includes the station's Facebook + YouTube Shorts baseline.
  const advice = adviceFor(s, s.concurrents);
  const platforms = SHORT_VIDEO_PLATFORMS.map((p) => p.id).filter((p) => advice.postTo.some((x) => x.platform === p));
  // Length: the shortest that suits every pre-picked platform (the guide's "shortest
  // version that fully tells the story"); the MSJ can change it.
  const lengthS = recommendedRange(platforms)?.[0] ?? null;
  return { ...base, platforms, suggestedPlatforms: platforms, lengthS };
}
