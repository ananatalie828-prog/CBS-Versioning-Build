import "server-only";
import type { Repo } from "./data/repo";
import { MAX_LIST } from "./data/validate";
import { GUIDE_PAGES } from "./guide.generated";
import { aiConfigured } from "./llm";
import { MAX_SCRIPT_CHARS } from "./ai";
import { buildPiecePrompt, pieceById, piecesFor, practicesFor, type StoryPiece } from "./pieces";
import { POSTING_RULES, suggestAccounts, suggestedPlatforms, type StoryFacts } from "./posting-rules";
import { rankRecommendations } from "./ranking";
import { BEATS, MAX_ASSIGNMENTS } from "./types";
import type { Pickup, PlatformLinks, Profile, Story } from "./types";
import { CANDIDATE_WINDOW_MS, chartbeatFreshness, stationDate } from "./time";
import type {
  AssignView,
  BoardRowVM,
  EditorialEditVM,
  BoardView,
  ClaimState,
  PieceView,
  PieceVM,
  ProgressVM,
  RecommendationsState,
  SocialView,
  StoryListItemVM,
  StoryListState,
  StoryView,
  SuggestedAccountVM,
  TodayView,
  ViewerVM,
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

const factsOf = (s: Story, editorial: boolean): StoryFacts => ({ tone: s.tone, sections: s.sections, onWatchlist: editorial });

/** Assignments that count toward an MSJ's daily cap: active and made today. */
const assignedToday = (p: Pickup, today: string) => stationDate(new Date(p.claimedAt)) === today;

/** Today's assignments plus unfinished ones from earlier days stay on the list. */
const onTodaysList = (p: Pickup, today: string) => assignedToday(p, today) || p.status !== "posted";

interface StoryList {
  editorial: StoryListItemVM[];
  chartbeat: StoryListItemVM[];
  state: StoryListState;
  pickups: Pickup[];
}

/**
 * The day's shared list: stories written in from the editorial meeting, then
 * Chartbeat's top stories, plus anything already assigned. Same for every
 * account; only `isMine` changes with the viewer.
 */
async function buildStoryList(repo: Repo, now: Date): Promise<StoryList> {
  const viewerId = repo.viewer.id;
  const today = stationDate(now);
  const [watchlist, pickups, latest, settings, beatMap, candidates] = await Promise.all([
    repo.getWatchlist(today),
    repo.listActivePickups(),
    repo.latestChartbeatCapture(),
    repo.getRankingSettings(),
    repo.getBeatMap(),
    repo.listRecentChartbeat(new Date(now.getTime() - CANDIDATE_WINDOW_MS).toISOString()),
  ]);
  const byStory = new Map(pickups.map((p) => [p.storyId, p]));
  const editorialIds = new Set(watchlist.map((w) => w.storyId));
  const assigned = pickups.filter((p) => onTodaysList(p, today));
  const stories = new Map((await repo.getStoriesByIds([...editorialIds, ...assigned.map((p) => p.storyId)])).map((s) => [s.id, s]));
  for (const c of candidates) stories.set(c.id, c);

  const item = (s: Story, origin: "editorial" | "chartbeat", rank: number | null, angle: string | null): StoryListItemVM => {
    const p = byStory.get(s.id);
    return {
      storyId: s.id,
      title: s.title,
      url: s.url,
      origin,
      rank,
      angle,
      tone: s.tone,
      concurrents: s.source === "chartbeat" ? s.concurrents : null,
      assignee: p ? { id: p.msjId, name: p.msjName } : null,
      pickupId: p?.id ?? null,
      status: p?.status ?? "open",
      isMine: p?.msjId === viewerId,
      progress: progressFor(factsOf(s, origin === "editorial"), p?.platformLinks ?? {}),
    };
  };

  const editorial = watchlist.filter((w) => stories.has(w.storyId)).map((w) => item(stories.get(w.storyId)!, "editorial", w.rank, w.angle || null));

  const freshness = chartbeatFreshness(latest, now);
  const ranked =
    freshness === "fresh" || freshness === "stale"
      ? rankRecommendations({ candidates, watchlistStoryIds: editorialIds, claimedStoryIds: new Set(), beats: [], beatMap, settings, now }).map((r) => r.story)
      : [];
  const shown = new Set([...editorialIds, ...ranked.map((s) => s.id)]);
  // Assigned stories stay on the list even after they drop out of Chartbeat's top.
  const carried = assigned.map((p) => stories.get(p.storyId)).filter((s): s is Story => Boolean(s) && !shown.has(s!.id));
  const chartbeat = [...ranked, ...carried].map((s) => item(s, s.source === "chartbeat" ? "chartbeat" : "editorial", null, null));

  const chartbeatState: RecommendationsState =
    freshness === "no_data" ? "no_data" : freshness === "expired" ? "expired" : ranked.length === 0 ? "none" : freshness === "stale" ? "stale" : "ok";
  return { editorial, chartbeat, state: { chartbeat: chartbeatState, chartbeatUpdated: latest }, pickups };
}

/** Roster and recently deleted stories, for the social team's editorial controls. */
async function buildEditorialEdit(repo: Repo, list: StoryList, now: Date): Promise<EditorialEditVM> {
  const today = stationDate(now);
  const [profiles, removed] = await Promise.all([repo.listProfiles(), repo.listRemovedWriteIns(today)]);
  const titles = new Map((await repo.getStoriesByIds(removed.map((r) => r.storyId))).map((s) => [s.id, s.title]));
  return {
    roster: profiles
      .filter((p) => p.role === "msj")
      .map((p) => ({ id: p.id, name: p.name || p.email, load: list.pickups.filter((x) => x.msjId === p.id && assignedToday(x, today)).length, max: MAX_ASSIGNMENTS })),
    removed: removed.filter((r) => titles.has(r.storyId)).map((r) => ({ storyId: r.storyId, title: titles.get(r.storyId)!, removedAt: r.removedAt })),
    maxEditorial: MAX_LIST,
  };
}

export async function buildTodayView(repo: Repo, now = new Date()): Promise<TodayView> {
  const [list, flags] = await Promise.all([buildStoryList(repo, now), repo.listBrollFlags()]);
  const edit = repo.viewer.role === "social" || repo.viewer.role === "admin" ? await buildEditorialEdit(repo, list, now) : null;
  const all = [...list.editorial, ...list.chartbeat];
  const mine = all.filter((s) => s.isMine).sort((a, b) => Number(a.status === "posted") - Number(b.status === "posted"));
  return {
    viewer: toViewer(repo.viewer),
    date: stationDate(now),
    mine,
    others: all.filter((s) => !s.isMine),
    list: list.state,
    brollCount: flags.length,
    edit,
  };
}

/** Guide pages worth opening for a story. Serious stories get the guardrails first. */
function guideLinksFor(story: Story) {
  const wanted = story.tone === "serious" ? ["guardrails", "platform-best-practices", "field-card"] : ["field-card", "platform-best-practices", "hook-examples"];
  return wanted.map((slug) => GUIDE_PAGES.find((p) => p.slug === slug)).filter((p) => p !== undefined).map((p) => ({ slug: p.slug, title: p.title }));
}

const toPieceVM = ({ def, platforms }: StoryPiece): PieceVM => ({ id: def.id, kind: def.kind, label: def.label, summary: def.summary, platforms });

function suggestionsFor(story: Story, editorial: boolean): { suggested: SuggestedAccountVM[]; pieces: StoryPiece[] } {
  const suggested = suggestAccounts(factsOf(story, editorial)).map(({ id, platform, owner, label, why, collab }) => ({ id, platform, owner, label, why, collab: collab ?? false }));
  const platforms = [...new Set(suggested.map((a) => a.platform))];
  return { suggested, pieces: piecesFor(platforms, suggested.some((a) => a.owner === "reporter" || a.collab)) };
}

export async function buildStoryView(repo: Repo, storyId: string, now = new Date()): Promise<StoryView | null> {
  const viewer = toViewer(repo.viewer);
  const story = await repo.getStory(storyId);
  if (!story) return null;
  const today = stationDate(now);
  const [pickups, watchlist, profiles] = await Promise.all([
    repo.listActivePickups(),
    repo.getWatchlist(today),
    viewer.isSocial ? repo.listProfiles() : Promise.resolve([]),
  ]);
  const pickup = pickups.find((p) => p.storyId === storyId);
  const wl = watchlist.find((w) => w.storyId === storyId);
  const isMine = pickup?.msjId === viewer.id;
  const posted = pickup?.status === "posted";
  const { suggested, pieces } = suggestionsFor(story, Boolean(wl));
  const load = (msjId: string) => pickups.filter((p) => p.msjId === msjId && assignedToday(p, today)).length;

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
      // The social team assigns; MSJs don't pick stories for themselves.
      claim: false,
      release: Boolean(pickup && !posted && viewer.isSocial),
      editStatus: Boolean(isMine && !posted),
      editLinks: Boolean(isMine),
      reassign: viewer.isSocial && !posted,
    },
    reassignOptions: profiles
      .filter((p) => p.id !== pickup?.msjId && p.role === "msj")
      .map((p) => ({ id: p.id, name: p.name || p.email, full: load(p.id) >= MAX_ASSIGNMENTS })),
    suggested,
    pieces: pieces.map(toPieceVM),
    aiEnabled: aiConfigured(),
  };
}

export async function buildPieceView(repo: Repo, storyId: string, pieceId: string, now = new Date()): Promise<PieceView | null> {
  const def = pieceById(pieceId);
  const story = await repo.getStory(storyId);
  if (!def || !story) return null;
  const [pickups, watchlist] = await Promise.all([repo.listActivePickups(), repo.getWatchlist(stationDate(now))]);
  const wl = watchlist.find((w) => w.storyId === storyId);
  const piece = suggestionsFor(story, Boolean(wl)).pieces.find((p) => p.def.id === def.id);
  if (!piece) return null;
  const pickup = pickups.find((p) => p.storyId === storyId);
  return {
    viewer: toViewer(repo.viewer),
    storyId,
    storyTitle: story.title,
    angle: wl?.angle || null,
    isMine: pickup?.msjId === repo.viewer.id,
    pickupId: pickup?.id ?? null,
    piece: {
      ...toPieceVM(piece),
      bestPractices: practicesFor(def, piece.platforms),
      filmSteps: def.filmSteps ?? [],
      tools: def.tools ?? [],
      inputHint: def.inputHint,
      promptTemplate: buildPiecePrompt(def, piece.platforms, ""),
    },
    aiEnabled: aiConfigured(),
    maxChars: MAX_SCRIPT_CHARS,
  };
}

export async function buildBoardView(repo: Repo, now = new Date()): Promise<BoardView> {
  const isSocialViewer = repo.viewer.role === "social" || repo.viewer.role === "admin";
  const [list, profiles] = await Promise.all([buildStoryList(repo, now), isSocialViewer ? repo.listProfiles() : Promise.resolve([])]);
  const rows: BoardRowVM[] = [...list.editorial, ...list.chartbeat.filter((s) => s.assignee)].map((s) => ({
    storyId: s.storyId,
    title: s.title,
    watchRank: s.rank,
    tone: s.tone,
    ownerName: s.assignee?.name ?? null,
    status: s.status,
    claimedAt: null,
    platformLinks: list.pickups.find((p) => p.id === s.pickupId)?.platformLinks ?? {},
    ownerId: s.assignee?.id ?? null,
    progress: s.progress,
  }));
  const summary = { open: 0, picked_up: 0, editing: 0, posted: 0 };
  for (const r of rows) summary[r.status]++;
  const assignOptions = profiles.filter((p) => p.role === "msj").map((p) => ({ id: p.id, name: p.name || p.email }));
  return { viewer: toViewer(repo.viewer), date: stationDate(now), rows, summary, assignOptions };
}

export async function buildSocialView(repo: Repo, csvHost: string | null, now = new Date()): Promise<SocialView> {
  const today = stationDate(now);
  const [list, board, profiles, flags, latest, settings, beatMap, candidates] = await Promise.all([
    buildStoryList(repo, now),
    buildBoardView(repo, now),
    repo.listProfiles(),
    repo.listBrollFlags(),
    repo.latestChartbeatCapture(),
    repo.getRankingSettings(),
    repo.getBeatMap(),
    repo.listRecentChartbeat(new Date(now.getTime() - CANDIDATE_WINDOW_MS).toISOString()),
  ]);
  const flagStories = new Map((await repo.getStoriesByIds([...new Set(flags.map((f) => f.storyId))])).map((s) => [s.id, s.title]));
  const edit = await buildEditorialEdit(repo, list, now);
  const assign: AssignView = {
    date: today,
    roster: edit.roster,
    editorial: list.editorial,
    chartbeat: list.chartbeat,
    list: list.state,
    maxEditorial: edit.maxEditorial,
    removed: edit.removed,
  };

  return {
    viewer: toViewer(repo.viewer),
    assign,
    flags: flags.map((f) => ({ id: f.id, storyId: f.storyId, storyTitle: flagStories.get(f.storyId) ?? "A story", msjName: f.msjName, message: f.message, createdAt: f.createdAt })),
    board,
    ranking: {
      settings,
      candidates,
      watchlistStoryIds: list.editorial.map((s) => s.storyId),
      claimedStoryIds: list.pickups.map((p) => p.storyId),
      beatMap,
      beats: BEATS,
      freshness: chartbeatFreshness(latest, now),
      now: now.toISOString(),
    },
    csvHost,
    rules: { updated: POSTING_RULES.updated, rules: POSTING_RULES.rules.map(({ id, label, accounts, why }) => ({ id, label, why, accounts: accounts.map((a) => POSTING_RULES.accounts.find((x) => x.id === a)?.label ?? a) })) },
  };
}
