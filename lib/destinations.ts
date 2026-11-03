import { TOOL_LINKS } from "./fixtures/reference";
import type { Platform } from "./types";

/**
 * Where an MSJ goes to do each step: the posting page for each platform, and
 * each tool CBS already owns. Tools without a known address (Mimir, WolfTech,
 * iNews: CBS hasn't shared them yet) point at their entry on the Tools page.
 */
export interface Destination {
  href: string;
  external: boolean;
}

export const PLATFORM_URL: Record<Platform, string> = {
  facebook: "https://business.facebook.com/latest/home", // Meta Business Suite: where station pages post
  youtube: "https://studio.youtube.com/",
  youtube_shorts: "https://studio.youtube.com/",
  instagram: "https://www.instagram.com/", // opens the app on a phone; Reels post from the phone
  tiktok: "https://www.tiktok.com/upload",
  x: "https://x.com/compose/post",
};

export const toolAnchor = (name: string) => `tool-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

function tool(name: string): Destination {
  const t = TOOL_LINKS.find((x) => x.name === name);
  const url = t?.webUrl ?? null;
  return url ? { href: url, external: true } : { href: `/tools#${toolAnchor(name)}`, external: false };
}

const platform = (p: Platform): Destination => ({ href: PLATFORM_URL[p], external: true });

/** Names to turn into links in guidance text, longest first so "YouTube Shorts" wins over "YouTube". */
export const LINKED_TERMS: [RegExp, Destination][] = (
  [
    ["Meta Business Suite", platform("facebook")],
    ["Mimir Editor", tool("Mimir")],
    ["Mimir", tool("Mimir")],
    ["Premiere", tool("Premiere Pro")],
    ["WolfTech", tool("WolfTech")],
    ["iNews", tool("iNews")],
    ["Chartbeat", tool("Chartbeat")],
    ["Slack", tool("Slack")],
    ["YouTube Shorts", platform("youtube_shorts")],
    ["YouTube", platform("youtube")],
    ["Instagram", platform("instagram")],
    ["TikTok", platform("tiktok")],
    ["Facebook", platform("facebook")],
  ] as [string, Destination][]
).map(([term, dest]) => [new RegExp(`\\b${term.replace(/ /g, "\\s")}\\b`), dest]);

/** Tool names used on piece pages ("Mimir", "Premiere") to where they open. */
export const toolDestination = (name: string): Destination => (name === "Premiere" ? tool("Premiere Pro") : tool(name));
