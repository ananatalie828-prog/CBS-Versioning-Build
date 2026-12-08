import { z } from "zod";
import type { IncomingStory, StorySignals } from "../types";
import { normalizeUrl } from "../url";

/** "Headline - CBS Boston" → "Headline". */
const stripSite = (t: string) => t.replace(/\s+[-|–]\s+CBS\b[\w .]*$/, "");
import type { StorySource } from "./types";

const ENDPOINT = "https://api.chartbeat.com/live/toppages/v3/";
/** CBS's server-side proxy to Chartbeat Live Top Pages v3 (Amy Badore, Dec 2026). No Chartbeat key; CBS's CDN checks the X-Partner header. */
export const CBS_PROXY_ENDPOINT = "https://www.cbsnews.com/trending-api/toppages/";
/** The proxy is locked to cbsnews.com; links are served from www. */
const CBS_HOST = "www.cbsnews.com";

/**
 * CBS's site sections that describe the page, not the story (edition, page
 * template, syndication, the catch-all "local news", town pages such as
 * "bos-lynn-news"). They match "news" and would tag every story serious, so
 * tone and topics ignore them.
 */
const STRUCTURAL = [/^edition-/, /^page-/, /^novideo$/, /syndicated/, /^[a-z]{2,4}-local$/, /^[a-z]{2,4}-local-news(-news)?$/, /^[a-z]{2,4}-[a-z-]+-news$/, /^[a-z]{2,4}-video/];
/** Section fronts and players, which the API sometimes types as articles. */
const NOT_A_STORY = /^page-(front-door|topic-door|live-streaming-player)$/;

// Only the fields we use; everything else in the response is ignored.
const PageSchema = z.object({
  path: z.string(),
  title: z.string().optional().default(""),
  sections: z.array(z.string()).optional().default([]),
  stats: z
    .object({
      people: z.number().optional().default(0),
      type: z.string().optional(),
      social: z.number().optional(),
      search: z.number().optional(),
      direct: z.number().optional(),
      internal: z.number().optional(),
      new: z.number().optional(),
      engaged_time: z.object({ median: z.number().optional() }).partial().optional(),
      toprefs: z.array(z.object({ domain: z.string(), visitors: z.number() })).optional(),
    })
    .passthrough()
    .optional()
    .default({ people: 0 }),
});

type Stats = z.infer<typeof PageSchema>["stats"];

/** Reader detail when the response carries it (CBS's proxy does; a bare Top Pages call may not). */
function signalsOf(stats: Stats, sections: string[]): StorySignals | undefined {
  if (stats.social == null && stats.search == null) return undefined;
  const n = (x: number | undefined) => Math.max(0, Math.round(x ?? 0));
  return {
    social: n(stats.social),
    search: n(stats.search),
    direct: n(stats.direct),
    internal: n(stats.internal),
    newReaders: n(stats.new),
    engagedSeconds: n(stats.engaged_time?.median),
    referrers: (stats.toprefs ?? []).slice(0, 5).map((r) => ({ domain: r.domain.slice(0, 60), visitors: n(r.visitors) })),
    video: sections.includes("page-video"),
  };
}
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
    const lower = sections.map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (lower.some((s) => NOT_A_STORY.test(s))) continue;
    const url = normalizeUrl(path, host);
    if (!url || !title.trim()) continue;
    out.push({
      url,
      title: stripSite(title.trim()).slice(0, 300),
      sections: lower.filter((s) => !STRUCTURAL.some((re) => re.test(s))),
      concurrents: Math.max(0, Math.round(stats.people)),
      ...(signalsOf(stats, lower) ? { signals: signalsOf(stats, lower) } : {}),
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

/**
 * Top pages for one CBS edition (e.g. "edition-boston") through CBS's proxy.
 * Server-side only: the browser can't send the X-Partner header past CORS.
 * Chartbeat data never goes to the AI (hub guardrails).
 */
export function cbsProxySource(opts: { partner: string; section: string; limit?: number; fetchImpl?: typeof fetch }): StorySource {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    name: "chartbeat",
    async fetchStories() {
      const params = new URLSearchParams({ section: opts.section, limit: String(opts.limit ?? 50), types: "1" });
      const res = await doFetch(`${CBS_PROXY_ENDPOINT}?${params}`, {
        headers: { "X-Partner": opts.partner },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`CBS trending proxy returned ${res.status}`);
      return parseTopPages(await res.json(), CBS_HOST);
    },
  };
}
