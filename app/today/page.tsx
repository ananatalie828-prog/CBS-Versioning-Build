import { Suspense } from "react";
import { claimAction, releaseAction } from "@/app/actions";
import { Loading } from "@/components/Loading";
import { TodayScreen } from "@/components/TodayScreen";
import { requireSession } from "@/lib/auth";
import { buildTodayView } from "@/lib/feed";
import { LiveRefresh } from "@/lib/live/LiveRefresh";

async function Today() {
  const { repo } = await requireSession();
  const view = await buildTodayView(repo);
  return (
    <>
      <TodayScreen view={view} actions={{ claim: claimAction, release: releaseAction }} />
      <LiveRefresh />
    </>
  );
}

export default function TodayPage() {
  return (
    <Suspense fallback={<Loading label="Loading today's stories…" />}>
      <Today />
    </Suspense>
  );
}
