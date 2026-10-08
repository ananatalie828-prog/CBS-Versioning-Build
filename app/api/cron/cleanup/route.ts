import { serviceRepo } from "@/lib/auth";
import { CHAT_LOG_RETENTION_DAYS } from "@/lib/config";
import { isAuthorizedCron } from "@/lib/cron";

/** Nightly: delete improvement-log questions older than the retention period. */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const cutoff = new Date(Date.now() - CHAT_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const deleted = await serviceRepo().purgeChatLog(cutoff);
  return Response.json({ deleted, olderThan: cutoff.toISOString() });
}
