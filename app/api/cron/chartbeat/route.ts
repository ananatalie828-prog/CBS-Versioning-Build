import { serviceRepo } from "@/lib/auth";
import { isAuthorizedCron } from "@/lib/cron";
import { activeSource } from "@/lib/sources";
import { mapTones } from "@/lib/tone-map";

/** Pull top pages, upsert them, and tag new ones light/serious from their sections (no AI). */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return Response.json({ error: "unauthorized" }, { status: 401 });

  const source = activeSource();
  const repo = serviceRepo();
  let ingested = 0;
  try {
    ingested = await repo.ingestChartbeat(await source.fetchStories());
  } catch (err) {
    console.error("chartbeat ingest failed", err);
    return Response.json({ error: "ingest_failed", source: source.name }, { status: 502 });
  }
  const tagged = await repo.setAiTones(mapTones(await repo.listUntaggedChartbeat(200)));
  return Response.json({ source: source.name, ingested, tagged });
}
