import { z } from "zod";
import type { IncomingStory } from "../types";
import { normalizeUrl } from "../url";
import type { StorySource } from "./types";

const ENDPOINT = "https://api.chartbeat.com/live/toppages/v3/";

// Only the fields we use; everything else in the response is ignored.
const PageSchema = z.object({
  path: z.string(),
  title: z.string().optional().default(""),
  sections: z.array(z.string()).optional().default([]),
  stats: z
    .object({
      people: z.number().optional().default(0),
      type: z.string().optional(),
    })
    .optional()
    .default({ people: 0 }),
});
const ResponseSchema = z.object({ pages: z.array(z.unknown()).default([]) });

/** Maps a Top Pages response to stories: articles only, URLs normalized, bad rows skipped. */
export function parseTopPages(json: unknown, host: string): IncomingStory[] {
  const { pages } = ResponseSchema.parse(json);
  const out: IncomingStory[] = [];
  for (const raw of pages) {
    const page = PageSchema.safeParse(raw);
    if (!page.success) continue;
    const { path, title, sections, stats } = page.data;
    if (stats.type && !/article/i.test(stats.type)) continue; // landing pages, section fronts
    const url = normalizeUrl(path, host);
    if (!url || !title.trim()) continue;
    out.push({
      url,
      title: title.trim().slice(0, 300),
      sections: sections.map((s) => s.trim().toLowerCase()).filter(Boolean),
      concurrents: Math.max(0, Math.round(stats.people)),
    });
  }
  return out;
}

export function chartbeatSource(opts: { apiKey: string; host: string; limit?: number; fetchImpl?: typeof fetch }): StorySource {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    name: "chartbeat",
    async fetchStories() {
      const params = new URLSearchParams({ host: opts.host, limit: String(opts.limit ?? 50), types: "1" });
      const res = await doFetch(`${ENDPOINT}?${params}`, {
        headers: { "X-CB-AK": opts.apiKey },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`Chartbeat Top Pages returned ${res.status}`);
      return parseTopPages(await res.json(), opts.host);
    },
  };
}
