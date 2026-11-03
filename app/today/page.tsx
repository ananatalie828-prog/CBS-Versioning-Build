import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { TodayScreen } from "@/components/TodayScreen";
import { requireSession } from "@/lib/auth";
import { buildTodayView } from "@/lib/feed";
import { LiveRefresh } from "@/lib/live/LiveRefresh";
import { addWriteInAction, removeWriteInAction, restoreWriteInAction } from "../social/actions";

async function Today() {
  const { repo } = await requireSession();
  const view = await buildTodayView(repo);
  return (
    <>
      <TodayScreen view={view} actions={view.edit ? { addWriteIn: addWriteInAction, removeWriteIn: removeWriteInAction, restoreWriteIn: restoreWriteInAction } : undefined} />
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
