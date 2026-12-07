import "server-only";

/**
 * The published CBS story behind a Chartbeat pick: headline, summary and
 * text, read from the article page's structured data (schema.org
 * NewsArticle). It pre-fills the story questions; the MSJ edits or deletes it.
 * Published copy, not Chartbeat data. Only www.cbsnews.com pages are fetched.
 */
export interface PublishedStory {
  headline: string;
  description: string;
  body: string;
}

const CACHE_MS = 30 * 60 * 1000;
const cache = new Map<string, { at: number; story: PublishedStory | null }>();

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", mdash: "—", ndash: "–", hellip: "…" };
function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

/** The page's articleBody runs paragraphs together ("weekend.The"); split them back out. Leaves "U.S." alone. */
export function paragraphs(body: string): string {
  return decode(body)
    .replace(/<[^>]+>/g, " ")
    .replace(/([a-z0-9%)][.!?]["”’]?)(?=[A-Z“"])/g, "$1\n\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

/** Drops the site name Chartbeat and CBS append to titles: "Headline - CBS Boston" → "Headline". */
export function cleanHeadline(title: string): string {
  return decode(title).replace(/\s+[-|–]\s+CBS\b[\w .]*$/, "").trim();
}

/** The NewsArticle in a page's JSON-LD, or null. */
export function parsePublishedStory(html: string): PublishedStory | null {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1]);
    } catch {
      continue;
    }
    const items = (Array.isArray(data) ? data : [data]) as Record<string, unknown>[];
    const article = items.find((x) => x && typeof x === "object" && /Article$/.test(String(x["@type"] ?? "")));
    if (!article) continue;
    const str = (v: unknown) => (typeof v === "string" ? v : "");
    return {
      headline: cleanHeadline(str(article.headline)),
      description: decode(str(article.description)).trim(),
      body: paragraphs(str(article.articleBody)),
    };
  }
  return null;
}

export async function fetchPublishedStory(url: string | null, fetchImpl: typeof fetch = fetch): Promise<PublishedStory | null> {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "www.cbsnews.com") return null;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.story;
  let story: PublishedStory | null = null;
  try {
    const res = await fetchImpl(url, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(6_000), redirect: "follow" });
    if (res.ok) story = parsePublishedStory(await res.text());
  } catch (err) {
    console.error("published story fetch failed", err);
  }
  if (cache.size > 200) cache.clear();
  cache.set(url, { at: Date.now(), story });
  return story;
}
