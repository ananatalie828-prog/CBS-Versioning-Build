import { describe, expect, it } from "vitest";
import { freshDb } from "./sql/db";
import { BEAT_SECTION_MAP, DEFAULT_RANKING, TOOL_LINKS } from "@/lib/fixtures/reference";
import { BEATS } from "@/lib/types";

describe("reference data", () => {
  it("matches the SQL migration", async () => {
    const db = await freshDb();
    const map = await db.query<{ beat: string; chartbeat_section: string }>(`select beat, chartbeat_section from beat_section_map`);
    const fromSql: Record<string, string[]> = {};
    for (const r of map.rows) (fromSql[r.beat] ??= []).push(r.chartbeat_section);
    for (const k of Object.keys(fromSql)) fromSql[k].sort();
    const fromTs = Object.fromEntries(Object.entries(BEAT_SECTION_MAP).map(([k, v]) => [k, [...v].sort()]));
    expect(fromSql).toEqual(fromTs);

    const tools = await db.query<{ name: string; web_url: string | null; app_url: string | null; sort: number }>(`select name, web_url, app_url, sort from tool_links order by sort`);
    expect(tools.rows).toEqual(TOOL_LINKS.map((t) => ({ name: t.name, web_url: t.webUrl, app_url: t.appUrl, sort: t.sort })));

    const rs = await db.query<{ w_chartbeat: string; w_fit: string; light_count: number; serious_count: number; feed_size: number }>(`select * from ranking_settings`);
    expect(rs.rows[0]).toMatchObject({ light_count: DEFAULT_RANKING.lightCount, serious_count: DEFAULT_RANKING.seriousCount, feed_size: DEFAULT_RANKING.feedSize });
    expect(Number(rs.rows[0].w_chartbeat)).toBe(DEFAULT_RANKING.wChartbeat);
  });

  it("maps every beat", () => {
    expect(Object.keys(BEAT_SECTION_MAP).sort()).toEqual([...BEATS].sort());
  });
});
