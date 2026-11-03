"use server";
import { refresh } from "next/cache";
import { getSession, isSocial } from "@/lib/auth";
import { validateStoryCsv, type CsvReport } from "@/lib/csv";
import type { RankingSettingsInput, WatchlistEntryInput } from "@/lib/data/repo";
import { chartbeatHost } from "@/lib/sources";
import { stationDate } from "@/lib/time";
import type { ActionResult } from "@/lib/types";
import type { WriteInInput } from "@/lib/view-models";

type Denied = { ok: false; error: "not_authenticated" | "forbidden" };

async function socialSession(): Promise<{ repo: NonNullable<Awaited<ReturnType<typeof getSession>>>["repo"] } | { denied: Denied }> {
  const session = await getSession();
  if (!session) return { denied: { ok: false, error: "not_authenticated" } };
  if (!isSocial(session.viewer)) return { denied: { ok: false, error: "forbidden" } };
  return { repo: session.repo };
}

const asEntry = (w: { rank: number; storyId: string; angle: string }): WatchlistEntryInput => ({ rank: w.rank, storyId: w.storyId, angle: w.angle, tone: null });

/**
 * Adds a story from the editorial meeting to the end of today's list, and
 * assigns it straight away when the social team picked an MSJ.
 */
export async function addWriteInAction(input: WriteInInput): Promise<ActionResult<{ storyId: string }>> {
  const s = await socialSession();
  if ("denied" in s) return s.denied;
  const title = typeof input?.title === "string" ? input.title.trim() : "";
  if (!title) return { ok: false, error: "invalid_input" };
  const tone = input.tone === "light" || input.tone === "serious" ? input.tone : null;
  const date = stationDate();
  const list = await s.repo.getWatchlist(date);
  const entries: WatchlistEntryInput[] = [
    ...list.map(asEntry),
    { rank: list.length + 1, title, url: typeof input.url === "string" && input.url.trim() ? input.url.trim() : null, angle: typeof input.angle === "string" ? input.angle : "", tone },
  ];
  const saved = await s.repo.saveWatchlist(date, entries);
  if (!saved.ok) return saved;
  const added = (await s.repo.getWatchlist(date)).find((w) => w.rank === list.length + 1);
  refresh();
  if (!added) return { ok: false, error: "server_error" };
  if (typeof input.msjId === "string" && input.msjId) {
    const assigned = await s.repo.reassign(added.storyId, input.msjId);
    if (!assigned.ok) return assigned;
  }
  return { ok: true, data: { storyId: added.storyId } };
}

/**
 * Takes a story off today's editorial list, unassigning it first unless it's
 * posted. The story is kept in "recently deleted" so it can be put back.
 */
export async function removeWriteInAction(storyId: string): Promise<ActionResult> {
  const s = await socialSession();
  if ("denied" in s) return s.denied;
  const date = stationDate();
  const list = await s.repo.getWatchlist(date);
  const entry = list.find((w) => w.storyId === storyId);
  if (!entry) return { ok: false, error: "not_found" };
  const pickup = (await s.repo.listActivePickups()).find((p) => p.storyId === storyId);
  if (pickup?.status === "posted") return { ok: false, error: "posted_locked" };
  if (pickup) {
    const released = await s.repo.release(pickup.id);
    if (!released.ok) return released;
  }
  const kept = list.filter((w) => w.storyId !== storyId).map((w, i) => asEntry({ ...w, rank: i + 1 }));
  const result = await s.repo.saveWatchlist(date, kept);
  if (!result.ok) return result;
  await s.repo.rememberRemovedWriteIn(date, storyId, entry.angle);
  refresh();
  return result;
}

/** Puts a deleted editorial story back at the end of today's list (unassigned). */
export async function restoreWriteInAction(storyId: string): Promise<ActionResult> {
  const s = await socialSession();
  if ("denied" in s) return s.denied;
  const date = stationDate();
  const removed = (await s.repo.listRemovedWriteIns(date)).find((r) => r.storyId === storyId);
  if (!removed) return { ok: false, error: "not_found" };
  const list = await s.repo.getWatchlist(date);
  if (!list.some((w) => w.storyId === storyId)) {
    const result = await s.repo.saveWatchlist(date, [...list.map(asEntry), asEntry({ rank: list.length + 1, storyId, angle: removed.angle })]);
    if (!result.ok) return result;
  }
  await s.repo.forgetRemovedWriteIn(date, storyId);
  refresh();
  return { ok: true };
}

export async function saveRankingAction(input: RankingSettingsInput): Promise<ActionResult> {
  const s = await socialSession();
  if ("denied" in s) return s.denied;
  const clean = {
    wChartbeat: Number(input?.wChartbeat),
    wFit: Number(input?.wFit),
    lightCount: Number(input?.lightCount),
    seriousCount: Number(input?.seriousCount),
    feedSize: Number(input?.feedSize),
  };
  const result = await s.repo.saveRankingSettings(clean);
  if (result.ok) refresh();
  return result;
}

const MAX_CSV_BYTES = 1_000_000;

/** Validates a CSV without writing anything, so the social team sees problems first. */
export async function previewCsvAction(text: string): Promise<ActionResult<{ report: CsvReport }>> {
  const s = await socialSession();
  if ("denied" in s) return s.denied;
  if (typeof text !== "string" || text.length > MAX_CSV_BYTES) return { ok: false, error: "invalid_input" };
  return { ok: true, data: { report: validateStoryCsv(text, chartbeatHost()) } };
}

/** Re-validates on the server and imports only the accepted rows. */
export async function importCsvAction(text: string): Promise<ActionResult<{ count: number; report: CsvReport }>> {
  const s = await socialSession();
  if ("denied" in s) return s.denied;
  if (typeof text !== "string" || text.length > MAX_CSV_BYTES) return { ok: false, error: "invalid_input" };
  const report = validateStoryCsv(text, chartbeatHost());
  if (report.missingColumns.length || report.accepted.length === 0) return { ok: false, error: "invalid_input" };
  const result = await s.repo.importStories(report.accepted.map(({ line: _line, ...story }) => story));
  if (!result.ok) return result;
  refresh();
  return { ok: true, data: { count: result.data.count, report } };
}
