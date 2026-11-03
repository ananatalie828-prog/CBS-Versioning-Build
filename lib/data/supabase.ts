import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ActionError,
  ActionResult,
  BeatSectionMap,
  BrollFlag,
  RemovedWriteIn,
  IncomingStory,
  Pickup,
  PickupStatus,
  PlatformLinks,
  Profile,
  RankingSettings,
  Story,
  Tone,
  ToolLink,
  WatchlistItem,
} from "../types";
import type { RankingSettingsInput, Repo, ServiceRepo, WatchlistEntryInput } from "./repo";
import { MAX_BROLL_CHARS, validateLinks, validateRankingSettings, validateWatchlistEntries } from "./validate";

// Row shapes as Supabase returns them.
interface StoryRow {
  id: string;
  source: Story["source"];
  normalized_url: string | null;
  title: string;
  sections: string[];
  concurrents: number;
  captured_at: string;
  tone: Tone | null;
  tone_source: Story["toneSource"];
}
interface ProfileRow {
  id: string;
  email: string;
  name: string;
  role: Profile["role"];
  beats: string[];
}
interface PickupRow {
  id: string;
  story_id: string;
  msj_id: string;
  status: PickupStatus;
  platform_links: PlatformLinks;
  claimed_at: string;
  released_at: string | null;
  profiles: { name: string } | null;
}
type RpcResult = { ok: boolean; error?: ActionError; owner_name?: string; pickup_id?: string; count?: number };

const STORY_COLUMNS = "id, source, normalized_url, title, sections, concurrents, captured_at, tone, tone_source";

export const toStory = (r: StoryRow): Story => ({
  id: r.id,
  source: r.source,
  url: r.normalized_url,
  title: r.title,
  sections: r.sections ?? [],
  concurrents: r.concurrents,
  capturedAt: r.captured_at,
  tone: r.tone,
  toneSource: r.tone_source,
});
export const toProfile = (r: ProfileRow): Profile => ({ id: r.id, email: r.email, name: r.name, role: r.role, beats: r.beats ?? [] });

function fail(error: unknown): never {
  const message = error && typeof error === "object" && "message" in error ? String(error.message) : String(error);
  throw new Error(`Supabase: ${message}`);
}

function fromRpc(r: RpcResult | null): ActionResult {
  if (!r) return { ok: false, error: "server_error" };
  return r.ok ? { ok: true } : { ok: false, error: r.error ?? "server_error", ownerName: r.owner_name };
}

export class SupabaseRepo implements Repo {
  constructor(
    readonly viewer: Profile,
    private readonly db: SupabaseClient,
  ) {}

  private async rpc(fn: string, args: Record<string, unknown>): Promise<RpcResult | null> {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) {
      console.error(`rpc ${fn} failed`, error.message);
      return { ok: false, error: "server_error" };
    }
    return data as RpcResult;
  }

  async listProfiles() {
    const { data, error } = await this.db.from("profiles").select("id, email, name, role, beats").order("name");
    if (error) fail(error);
    return (data as ProfileRow[]).map(toProfile);
  }

  async getStory(id: string) {
    const { data, error } = await this.db.from("stories").select(STORY_COLUMNS).eq("id", id).maybeSingle();
    if (error) fail(error);
    return data ? toStory(data as StoryRow) : null;
  }

  async getStoriesByIds(ids: string[]) {
    if (ids.length === 0) return [];
    const { data, error } = await this.db.from("stories").select(STORY_COLUMNS).in("id", ids);
    if (error) fail(error);
    return (data as StoryRow[]).map(toStory);
  }

  async listRecentChartbeat(sinceIso: string) {
    const { data, error } = await this.db
      .from("stories")
      .select(STORY_COLUMNS)
      .eq("source", "chartbeat")
      .gte("captured_at", sinceIso)
      .order("concurrents", { ascending: false })
      .limit(300);
    if (error) fail(error);
    return (data as StoryRow[]).map(toStory);
  }

  async latestChartbeatCapture() {
    const { data, error } = await this.db
      .from("stories")
      .select("captured_at")
      .eq("source", "chartbeat")
      .order("captured_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) fail(error);
    return (data as { captured_at: string } | null)?.captured_at ?? null;
  }

  async getWatchlist(date: string) {
    const { data, error } = await this.db.from("watchlist_items").select("id, date, rank, story_id, angle").eq("date", date).order("rank");
    if (error) fail(error);
    return (data as { id: string; date: string; rank: number; story_id: string; angle: string }[]).map(
      (r): WatchlistItem => ({ id: r.id, date: r.date, rank: r.rank, storyId: r.story_id, angle: r.angle }),
    );
  }

  async listActivePickups() {
    const { data, error } = await this.db
      .from("pickups")
      .select("id, story_id, msj_id, status, platform_links, claimed_at, released_at, profiles!pickups_msj_id_fkey(name)")
      .is("released_at", null);
    if (error) fail(error);
    return (data as unknown as PickupRow[]).map(
      (r): Pickup => ({
        id: r.id,
        storyId: r.story_id,
        msjId: r.msj_id,
        msjName: r.profiles?.name ?? "",
        status: r.status,
        platformLinks: r.platform_links ?? {},
        claimedAt: r.claimed_at,
        releasedAt: r.released_at,
      }),
    );
  }

  async getRankingSettings(): Promise<RankingSettings> {
    const { data, error } = await this.db
      .from("ranking_settings")
      .select("w_chartbeat, w_fit, light_count, serious_count, feed_size, effective_at")
      .order("effective_at", { ascending: false })
      .limit(1)
      .single();
    if (error) fail(error);
    const r = data as { w_chartbeat: string; w_fit: string; light_count: number; serious_count: number; feed_size: number; effective_at: string };
    return {
      wChartbeat: Number(r.w_chartbeat),
      wFit: Number(r.w_fit),
      lightCount: r.light_count,
      seriousCount: r.serious_count,
      feedSize: r.feed_size,
      effectiveAt: r.effective_at,
    };
  }

  async getBeatMap() {
    const { data, error } = await this.db.from("beat_section_map").select("beat, chartbeat_section");
    if (error) fail(error);
    const map: BeatSectionMap = {};
    for (const r of data as { beat: string; chartbeat_section: string }[]) (map[r.beat] ??= []).push(r.chartbeat_section);
    return map;
  }

  async listToolLinks() {
    const { data, error } = await this.db.from("tool_links").select("id, name, description, web_url, app_url, sort").order("sort");
    if (error) fail(error);
    return (data as { id: string; name: string; description: string; web_url: string | null; app_url: string | null; sort: number }[]).map(
      (r): ToolLink => ({ id: r.id, name: r.name, description: r.description, webUrl: r.web_url, appUrl: r.app_url, sort: r.sort }),
    );
  }

  async chatUsageToday() {
    const { data, error } = await this.db.rpc("chat_usage_today");
    if (error) fail(error);
    return Number(data ?? 0);
  }

  async listBrollFlags(): Promise<BrollFlag[]> {
    // RLS: the social team reads every note, an MSJ reads their own.
    const { data, error } = await this.db
      .from("broll_flags")
      .select("id, story_id, msj_id, message, created_at, resolved_at, profiles!broll_flags_msj_id_fkey(name)")
      .is("resolved_at", null)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) fail(error);
    type Row = { id: string; story_id: string; msj_id: string; message: string; created_at: string; resolved_at: string | null; profiles: { name: string } | null };
    return (data as unknown as Row[]).map((r) => ({
      id: r.id,
      storyId: r.story_id,
      msjId: r.msj_id,
      msjName: r.profiles?.name ?? "",
      message: r.message,
      createdAt: r.created_at,
      resolvedAt: r.resolved_at,
    }));
  }

  async flagBroll(storyId: string, message: string): Promise<ActionResult> {
    const text = message.trim();
    if (!text || text.length > MAX_BROLL_CHARS) return { ok: false, error: "invalid_input" };
    const { error } = await this.db.from("broll_flags").insert({ story_id: storyId, msj_id: this.viewer.id, message: text });
    if (error) {
      console.error("b-roll flag failed", error.message);
      return { ok: false, error: error.code === "23503" ? "not_found" : "server_error" };
    }
    return { ok: true };
  }

  async listRemovedWriteIns(date: string): Promise<RemovedWriteIn[]> {
    // RLS: social team only; everyone else reads nothing.
    const { data, error } = await this.db.from("watchlist_removed").select("story_id, angle, removed_at").eq("date", date).order("removed_at", { ascending: false });
    if (error) fail(error);
    return (data ?? []).map((r) => ({ storyId: r.story_id as string, angle: (r.angle as string) ?? "", removedAt: r.removed_at as string }));
  }

  async rememberRemovedWriteIn(date: string, storyId: string, angle: string): Promise<ActionResult> {
    const { error } = await this.db
      .from("watchlist_removed")
      .upsert({ date, story_id: storyId, angle, removed_by: this.viewer.id, removed_at: new Date().toISOString() }, { onConflict: "date,story_id" });
    if (error) {
      console.error("remember removed write-in failed", error.message);
      return { ok: false, error: error.code === "42501" ? "forbidden" : error.code === "23503" ? "not_found" : "server_error" };
    }
    return { ok: true };
  }

  async forgetRemovedWriteIn(date: string, storyId: string): Promise<ActionResult> {
    const { error } = await this.db.from("watchlist_removed").delete().eq("date", date).eq("story_id", storyId);
    if (error) {
      console.error("forget removed write-in failed", error.message);
      return { ok: false, error: "server_error" };
    }
    return { ok: true };
  }

  async resolveBrollFlag(flagId: string): Promise<ActionResult> {
    const { data, error } = await this.db
      .from("broll_flags")
      .update({ resolved_at: new Date().toISOString(), resolved_by: this.viewer.id })
      .eq("id", flagId)
      .is("resolved_at", null)
      .select("id");
    if (error) {
      console.error("b-roll resolve failed", error.message);
      return { ok: false, error: "server_error" };
    }
    return (data ?? []).length ? { ok: true } : { ok: false, error: "not_found" };
  }

  async updateMyProfile(input: { name: string; beats: string[] }): Promise<ActionResult> {
    const { error } = await this.db.from("profiles").update({ name: input.name.slice(0, 80), beats: input.beats }).eq("id", this.viewer.id);
    if (error) {
      console.error("profile update failed", error.message);
      return { ok: false, error: "server_error" };
    }
    return { ok: true };
  }

  async claim(storyId: string): Promise<ActionResult<{ pickupId: string }>> {
    const r = await this.rpc("claim_story", { p_story_id: storyId });
    if (r?.ok && r.pickup_id) return { ok: true, data: { pickupId: r.pickup_id } };
    return fromRpc(r) as ActionResult<{ pickupId: string }>;
  }

  async release(pickupId: string) {
    return fromRpc(await this.rpc("release_pickup", { p_pickup_id: pickupId }));
  }

  async reassign(storyId: string, msjId: string) {
    return fromRpc(await this.rpc("reassign_story", { p_story_id: storyId, p_new_msj: msjId }));
  }

  async setStatus(pickupId: string, status: PickupStatus) {
    return fromRpc(await this.rpc("set_pickup_status", { p_pickup_id: pickupId, p_status: status }));
  }

  async setLinks(pickupId: string, links: PlatformLinks): Promise<ActionResult> {
    const clean = validateLinks(links);
    if (!clean) return { ok: false, error: "invalid_links" };
    return fromRpc(await this.rpc("set_platform_links", { p_pickup_id: pickupId, p_links: clean }));
  }

  async saveWatchlist(date: string, entries: WatchlistEntryInput[]): Promise<ActionResult> {
    const valid = validateWatchlistEntries(entries);
    if (!valid) return { ok: false, error: "invalid_entries" };
    const payload = valid.map((e) =>
      "storyId" in e
        ? { rank: e.rank, story_id: e.storyId, angle: e.angle, tone: e.tone, title: e.title, url: e.url }
        : { rank: e.rank, title: e.title, url: e.url, angle: e.angle, tone: e.tone },
    );
    return fromRpc(await this.rpc("save_watchlist", { p_date: date, p_entries: payload }));
  }

  async saveRankingSettings(input: RankingSettingsInput): Promise<ActionResult> {
    if (!validateRankingSettings(input)) return { ok: false, error: "invalid_input" };
    const { error } = await this.db.from("ranking_settings").insert({
      w_chartbeat: input.wChartbeat,
      w_fit: input.wFit,
      light_count: input.lightCount,
      serious_count: input.seriousCount,
      feed_size: input.feedSize,
      updated_by: this.viewer.id,
    });
    if (error) {
      console.error("ranking insert failed", error.message);
      return { ok: false, error: error.code === "42501" ? "forbidden" : "server_error" };
    }
    return { ok: true };
  }

  async importStories(stories: IncomingStory[]): Promise<ActionResult<{ count: number }>> {
    const r = await this.rpc("import_stories", { p_rows: stories });
    if (r?.ok) return { ok: true, data: { count: r.count ?? 0 } };
    return fromRpc(r) as ActionResult<{ count: number }>;
  }

  async setStoryTone(storyId: string, tone: Tone) {
    return fromRpc(await this.rpc("set_story_tone", { p_story_id: storyId, p_tone: tone }));
  }

  async bumpChatUsage(limit: number) {
    const { data, error } = await this.db.rpc("bump_chat_usage", { p_limit: limit });
    if (error) fail(error);
    return Number(data);
  }

  async logChat(question: string, citedPage: string | null) {
    const { error } = await this.db.rpc("log_chat", { p_question: question, p_cited_page: citedPage });
    if (error) console.error("chat log failed", error.message);
  }
}

export class SupabaseServiceRepo implements ServiceRepo {
  constructor(private readonly db: SupabaseClient) {}

  async ingestChartbeat(stories: IncomingStory[]) {
    const { data, error } = await this.db.rpc("ingest_chartbeat", { p_rows: stories });
    if (error) fail(error);
    return Number(data);
  }

  async listUntaggedChartbeat(limit: number) {
    const { data, error } = await this.db
      .from("stories")
      .select(STORY_COLUMNS)
      .eq("source", "chartbeat")
      .is("tone", null)
      .order("captured_at", { ascending: false })
      .limit(limit);
    if (error) fail(error);
    return (data as StoryRow[]).map(toStory);
  }

  async setAiTones(tones: { id: string; tone: Tone }[]) {
    if (tones.length === 0) return 0;
    const { data, error } = await this.db.rpc("set_ai_tones", { p_tones: tones });
    if (error) fail(error);
    return Number(data);
  }

  async purgeChatLog(olderThan: Date) {
    const { count, error } = await this.db.from("chat_log").delete({ count: "exact" }).lt("created_at", olderThan.toISOString());
    if (error) fail(error);
    return count ?? 0;
  }
}
