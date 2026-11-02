/**
 * Normalizes a story URL so the same article from Chartbeat, a CSV, or a
 * hand-typed watch-list entry dedupes to one key:
 * https, lowercase host, no query or fragment, no trailing slash ("www." is
 * kept, so www.cbsnews.com and cbsnews.com stay distinct). Accepts Chartbeat-style paths without a scheme
 * ("cbsnews.com/boston/news/x") and bare paths ("/boston/news/x") when a host
 * is given. Returns null for anything that isn't a usable http(s) URL.
 */
export function normalizeUrl(input: string, defaultHost?: string): string | null {
  let raw = input.trim();
  if (!raw) return null;

  if (raw.startsWith("/")) {
    if (!defaultHost) return null;
    raw = `https://${defaultHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}${raw}`;
  } else if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    raw = `https://${raw}`;
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!url.hostname.includes(".")) return null;

  const path = url.pathname.replace(/\/+$/, "");
  return `https://${url.hostname.toLowerCase()}${path}`;
}
