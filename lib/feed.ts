import "server-only";
import type { Repo } from "./data/repo";
import { GUIDE_PAGES } from "./guide.generated";
import { aiConfigured } from "./llm";
import { POSTING_RULES, suggestAccounts, suggestedPlatforms, type StoryFacts } from "./posting-rules";
import { orderWatchlist, rankRecommendations } from "./ranking";
import { BEATS } from "./types";
import type { Pickup, PlatformLinks, Profile, Story } from "./types";
import { CANDIDATE_WINDOW_MS, chartbeatFreshness, stationDate } from "./time";
import type {
  BoardRowVM,
  BoardView,
  ClaimState,
  MyStoryVM,
  ProgressVM,
  SocialView,
  StoryCardVM,
  StoryView,
  TodayView,
  ViewerVM,
  WatchlistEditorView,
} from "./view-models";

export function toViewer(p: Profile): ViewerVM {
  return { id: p.id, name: p.name || p.email, role: p.role, isSocial: p.role === "social" || p.role === "admin" };
}

function claimState(pickup: Pickup | undefined, viewerId: string): ClaimState {
  if (!pickup) return { kind: "open" };
  if (pickup.msjId === viewerId) return { kind: "mine", pickupId: pickup.id, status: pickup.status };
  return { kind: "taken", ownerName: pickup.msjName, status: pickup.status };
}

function progressFor(facts: StoryFacts, links: PlatformLinks): ProgressVM {
  const platforms = suggestedPlatforms(facts).map((platform) => ({ platform, posted: Boolean(links[platform]) }));
  return { done: platforms.filter((p) => p.posted).length, total: platforms.length, platforms };
}

const pickupsByStory = (pickups: Pickup[]) => new Map(pickups.map((p) => [p.storyId, p]));
const MY_STORIES_WINDOW_MS = 72 * 60 * 60 * 1000;

export async function buildTodayView(repo: Repo, now = new Date()): Promise<TodayView> {
  const viewer = repo.viewer;
  const date = stationDate(now);
  const [watchlist, pickups, latest, settings, beatMap, candidates] = await Promise.all([
    repo.getWatchlist(date),
    repo.listActivePickups(),
    repo.latestChartbeatCapture(),
    repo.getRankingSettings(),
    repo.getBeatMap(),
    repo.listRecentChartbeat(new Date(now.getTime() - CANDIDATE_WINDOW_MS).toISOString()),
  ]);
  const byStory = pickupsByStory(pickups);
  const wlStories = new Map((await repo.getStoriesByIds(watchlist.map((w) => w.storyId))).map((s) => [s.id, s]));

  const watchCards = orderWatchlist(
    watchlist
      .filter((w) => wlStories.has(w.storyId))
      .map((w) => {
        const s = wlStories.get(w.storyId)!;
        const card: StoryCardVM = {
          storyId: s.id,
          title: s.title,
          url: s.url,
          sections: s.sections,
          tone: s.tone,
          toneSource: s.toneSource,
          origin: "watchlist",
          watchRank: w.rank,
          angle: w.angle || null,
          reasons: ["social_pick"],
          concurrents: s.source === "chartbeat" ? s.concurrents : null,
          claim: claimState(byStory.get(s.id), viewer.id),
        };
        return { ...card, rank: w.rank, claimed: card.claim.kind !== "open" };
      }),
  ).map(({ rank: _rank, claimed: _claimed, ...card }) => card);

  const freshness = chartbeatFreshness(latest, now);
  let recCards: StoryCardVM[] = [];
  if (freshness === "fresh" || freshness === "stale") {
    recCards = rankRecommendations({
      candidates,
      watchlistStoryIds: new Set(watchlist.map((w) => w.storyId)),
      claimedStoryIds: new Set(byStory.keys()),
      beats: viewer.beats,
      beatMap,
      settings,
      now,
    }).map((r) => ({
      storyId: r.story.id,
      title: r.story.title,
      url: r.story.url,
      sections: r.story.sections,
      tone: r.story.tone,
      toneSource: r.story.toneSource,
      origin: "recommended",
      watchRank: null,
      angle: null,
      reasons: r.reasons,
      concurrents: r.story.concurrents,
      claim: claimState(byStory.get(r.story.id), viewer.id),
    }));
  }
  const recState =
    freshness === "no_data" ? "no_data" : freshness === "expired" ? "expired" : recCards.length === 0 ? "none" : freshness === "stale" ? "stale" : "ok";

  const mine = pickups.filter((p) => p.msjId === viewer.id && now.getTime() - new Date(p.claimedAt).getTime() < MY_STORIES_WINDOW_MS);
  const mineStories = new Map((await repo.getStoriesByIds(mine.map((p) => p.storyId))).map((s) => [s.id, s]));
  const myStories: MyStoryVM[] = mine
    .filter((p) => mineStories.has(p.storyId))
    .sort((a, b) => Number(a.status === "posted") - Number(b.status === "posted") || b.claimedAt.localeCompare(a.claimedAt))
    .map((p) => {
      const st = mineStories.get(p.storyId)!;
      const w = watchlist.find((x) => x.storyId === p.storyId);
      return {
        pickupId: p.id,
        storyId: p.storyId,
        title: st.title,
        status: p.status,
        platformLinks: p.platformLinks,
        claimedAt: p.claimedAt,
        watchRank: w?.rank ?? null,
        angle: w?.angle || null,
        progress: progressFor({ tone: st.tone, sections: st.sections, onWatchlist: Boolean(w) }, p.platformLinks),
      };
    });

  return {
    viewer: toViewer(viewer),
    date,
    watchlist: { state: watchCards.length === 0 ? "empty" : watchCards.length < 5 ? "partial" : "full", items: watchCards },
    recommendations: { state: recState, items: recCards, lastUpdated: latest },
    myStories,
  };
}

/** Guide pages worth opening for a story. Serious stories get the guardrails first. */
function guideLinksFor(story: Story) {
  const wanted = story.tone === "serious" ? ["guardrails", "field-card", "platform-specs"] : ["field-card", "hook-examples", "platform-specs"];
  return wanted.map((slug) => GUIDE_PAGES.find((p) => p.slug === slug)).filter((p) => p !== undefined).map((p) => ({ slug: p.slug, title: p.title }));
}

export async function buildStoryView(repo: Repo, storyId: string, now = new Date()): Promise<StoryView | null> {
  const viewer = toViewer(repo.viewer);
  const story = await repo.getStory(storyId);
  if (!story) return null;
  const [pickups, watchlist, profiles] = await Promise.all([
    repo.listActivePickups(),
    repo.getWatchlist(stationDate(now)),
    viewer.isSocial ? repo.listProfiles() : Promise.resolve([]),
  ]);
  const pickup = pickups.find((p) => p.storyId === storyId);
  const wl = watchlist.find((w) => w.storyId === storyId);
  const isMine = pickup?.msjId === viewer.id;
  const posted = pickup?.status === "posted";

  return {
    viewer,
    card: {
      storyId: story.id,
      title: story.title,
      url: story.url,
      sections: story.sections,
      tone: story.tone,
      toneSource: story.toneSource,
      origin: wl ? "watchlist" : "recommended",
      watchRank: wl?.rank ?? null,
      angle: wl?.angle || null,
      reasons: wl ? ["social_pick"] : story.concurrents > 0 ? ["trending"] : [],
      concurrents: story.source === "chartbeat" ? story.concurrents : null,
      claim: claimState(pickup, viewer.id),
    },
    guideLinks: guideLinksFor(story),
    pickup: pickup
      ? { id: pickup.id, status: pickup.status, platformLinks: pickup.platformLinks, ownerName: pickup.msjName, isMine, claimedAt: pickup.claimedAt }
      : null,
    can: {
      claim: !pickup,
      release: Boolean(pickup && !posted && (isMine || viewer.isSocial)),
      editStatus: Boolean(isMine && !posted),
      editLinks: Boolean(isMine),
      reassign: viewer.isSocial && !posted,
    },
    reassignOptions: profiles.filter((p) => p.id !== pickup?.msjId && p.role === "msj").map((p) => ({ id: p.id, name: p.name || p.email })),
    suggested: suggestAccounts({ tone: story.tone, sections: story.sections, onWatchlist: Boolean(wl) }).map(({ id, platform, owner, label, why }) => ({ id, platform, owner, label, why })),
    aiEnabled: aiConfigured(),
  };
}

const BOARD_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function buildBoardView(repo: Repo, now = new Date()): Promise<BoardView> {
  const date = stationDate(now);
  const isSocialViewer = repo.viewer.role === "social" || repo.viewer.role === "admin";
  const [watchlist, pickups, profiles] = await Promise.all([repo.getWatchlist(date), repo.listActivePickups(), isSocialViewer ? repo.listProfiles() : Promise.resolve([])]);
  const byStory = pickupsByStory(pickups);
  const wlIds = new Set(watchlist.map((w) => w.storyId));
  const recent = pickups.filter((p) => !wlIds.has(p.storyId) && (p.status !== "posted" || now.getTime() - new Date(p.claimedAt).getTime() < BOARD_WINDOW_MS));
  const stories = new Map((await repo.getStoriesByIds([...wlIds, ...recent.map((p) => p.storyId)])).map((s) => [s.id, s]));

  const row = (storyId: string, watchRank: number | null): BoardRowVM | null => {
    const s = stories.get(storyId);
    if (!s) return null;
    const p = byStory.get(storyId);
    return {
      storyId,
      title: s.title,
      watchRank,
      tone: s.tone,
      ownerName: p?.msjName ?? null,
      status: p?.status ?? "open",
      claimedAt: p?.claimedAt ?? null,
      platformLinks: p?.platformLinks ?? {},
      ownerId: p?.msjId ?? null,
      progress: progressFor({ tone: s.tone, sections: s.sections, onWatchlist: watchRank !== null }, p?.platformLinks ?? {}),
    };
  };
  const rows = [
    ...watchlist.map((w) => row(w.storyId, w.rank)),
    ...recent.sort((a, b) => b.claimedAt.localeCompare(a.claimedAt)).map((p) => row(p.storyId, null)),
  ].filter((r): r is BoardRowVM => r !== null);

  const summary = { open: 0, picked_up: 0, editing: 0, posted: 0 };
  for (const r of rows) summary[r.status]++;
  const assignOptions = profiles.filter((p) => p.role === "msj").map((p) => ({ id: p.id, name: p.name || p.email }));
  return { viewer: toViewer(repo.viewer), date, rows, summary, assignOptions };
}

export async function buildSocialView(repo: Repo, csvHost: string | null, now = new Date()): Promise<SocialView> {
  const date = stationDate(now);
  const [board, watchlist, pickups, latest, settings, beatMap, candidates] = await Promise.all([
    buildBoardView(repo, now),
    repo.getWatchlist(date),
    repo.listActivePickups(),
    repo.latestChartbeatCapture(),
    repo.getRankingSettings(),
    repo.getBeatMap(),
    repo.listRecentChartbeat(new Date(now.getTime() - CANDIDATE_WINDOW_MS).toISOString()),
  ]);
  const wlStories = new Map((await repo.getStoriesByIds(watchlist.map((w) => w.storyId))).map((s) => [s.id, s]));

  const slots: WatchlistEditorView["slots"] = [1, 2, 3, 4, 5].map((rank) => {
    const w = watchlist.find((x) => x.rank === rank);
    const s = w ? wlStories.get(w.storyId) : undefined;
    if (!w || !s) return { rank, mode: "empty", storyId: null, title: "", url: "", angle: "", tone: null };
    return {
      rank,
      mode: s.source === "chartbeat" ? "picked" : "typed",
      storyId: s.id,
      title: s.title,
      url: s.url ?? "",
      angle: w.angle,
      tone: s.tone,
    };
  });

  return {
    viewer: toViewer(repo.viewer),
    editor: {
      date,
      slots,
      options: [...candidates]
        .sort((a, b) => b.concurrents - a.concurrents)
        .map((s) => ({ storyId: s.id, title: s.title, concurrents: s.concurrents, tone: s.tone })),
    },
    board,
    ranking: {
      settings,
      candidates,
      watchlistStoryIds: watchlist.map((w) => w.storyId),
      claimedStoryIds: pickups.map((p) => p.storyId),
      beatMap,
      beats: BEATS,
      freshness: chartbeatFreshness(latest, now),
      now: now.toISOString(),
    },
    csvHost,
    rules: { updated: POSTING_RULES.updated, rules: POSTING_RULES.rules.map(({ id, label, accounts, why }) => ({ id, label, why, accounts: accounts.map((a) => POSTING_RULES.accounts.find((x) => x.id === a)?.label ?? a) })) },
  };
}
