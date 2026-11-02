import { serviceRepo } from "@/lib/auth";
import { TAG_BATCH_SIZE, claudeConfigured, tagTones } from "@/lib/claude";
import { isAuthorizedCron } from "@/lib/cron";
import { activeSource } from "@/lib/sources";

/** Every 10 minutes: pull top pages, upsert them, tag new headlines light/serious. */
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

  let tagged = 0;
  if (claudeConfigured()) {
    try {
      const untagged = await repo.listUntaggedChartbeat(TAG_BATCH_SIZE);
      tagged = await repo.setAiTones(await tagTones(untagged));
    } catch (err) {
      // Tagging is best-effort; untagged stories count as serious until the next run.
      console.error("tone tagging failed", err);
    }
  }
  return Response.json({ source: source.name, ingested, tagged });
}
