// Reference data. Mirrors supabase/migrations/0002_reference_data.sql
// (tests/reference.test.ts fails if they drift).
import type { BeatSectionMap, RankingSettings, ToolLink } from "../types";

export const DEFAULT_RANKING: Omit<RankingSettings, "effectiveAt"> = {
  wChartbeat: 0.7,
  wFit: 0.3,
  lightCount: 2,
  seriousCount: 4,
  feedSize: 8,
};

export const BEAT_SECTION_MAP: BeatSectionMap = {
  crime: ["crime", "local-news"],
  courts: ["courts", "crime"],
  politics: ["politics", "elections"],
  weather: ["weather", "climate"],
  health: ["health"],
  education: ["education"],
  transportation: ["transportation", "traffic"],
  business: ["business", "money"],
  sports: ["sports"],
  features: ["lifestyle", "entertainment", "food"],
  community: ["community", "local-news"],
};

export const TOOL_LINKS: Omit<ToolLink, "id">[] = [
  { name: "Chartbeat", description: "What readers are on right now", webUrl: "https://chartbeat.com/publishing/dashboard/", appUrl: null, sort: 10 },
  { name: "WolfTech", description: "Pitches, story homepage, source notes", webUrl: null, appUrl: null, sort: 20 },
  { name: "iNews", description: "Rundowns and scripts", webUrl: null, appUrl: null, sort: 30 },
  { name: "Mimir", description: "Footage, transcripts, sharing with social", webUrl: null, appUrl: null, sort: 40 },
  { name: "Stratus EDIUS", description: "Station edit and video server", webUrl: null, appUrl: null, sort: 50 },
  { name: "Premiere Pro", description: "Edit on laptop or iPhone", webUrl: "https://www.adobe.com/products/premiere.html", appUrl: null, sort: 60 },
  { name: "Prism", description: "Web CMS", webUrl: null, appUrl: null, sort: 70 },
  { name: "Slack", description: "Message the social team", webUrl: "https://slack.com/signin", appUrl: "slack://open", sort: 80 },
];
