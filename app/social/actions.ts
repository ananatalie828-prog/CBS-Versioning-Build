"use server";
import { refresh } from "next/cache";
import { getSession, isSocial } from "@/lib/auth";
import { validateStoryCsv, type CsvReport } from "@/lib/csv";
import type { RankingSettingsInput, WatchlistEntryInput } from "@/lib/data/repo";
import { chartbeatHost } from "@/lib/sources";
import { stationDate } from "@/lib/time";
import type { ActionResult } from "@/lib/types";

type Denied = { ok: false; error: "not_authenticated" | "forbidden" };

async function socialSession(): Promise<{ repo: NonNullable<Awaited<ReturnType<typeof getSession>>>["repo"] } | { denied: Denied }> {
  const session = await getSession();
  if (!session) return { denied: { ok: false, error: "not_authenticated" } };
  if (!isSocial(session.viewer)) return { denied: { ok: false, error: "forbidden" } };
  return { repo: session.repo };
}

/** Saves today's watch list (America/New_York day). Entries are validated in the data layer. */
export async function saveWatchlistAction(entries: WatchlistEntryInput[]): Promise<ActionResult> {
  const s = await socialSession();
  if ("denied" in s) return s.denied;
  if (!Array.isArray(entries)) return { ok: false, error: "invalid_entries" };
  const result = await s.repo.saveWatchlist(stationDate(), entries);
  if (result.ok) refresh();
  return result;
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
