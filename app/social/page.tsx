import { Suspense } from "react";
import { reassignAction, releaseAction, resolveBrollAction } from "@/app/actions";
import { Loading } from "@/components/Loading";
import { SocialScreen } from "@/components/SocialScreen";
import { requireSession } from "@/lib/auth";
import { buildSocialView } from "@/lib/feed";
import { LiveRefresh } from "@/lib/live/LiveRefresh";
import { chartbeatHost } from "@/lib/sources";
import { addWriteInAction, importCsvAction, previewCsvAction, removeWriteInAction, restoreWriteInAction, saveRankingAction } from "./actions";

async function Social() {
  const { repo } = await requireSession(["social", "admin"]);
  const view = await buildSocialView(repo, chartbeatHost() ?? null);
  return (
    <>
      <SocialScreen
        view={view}
        actions={{
          assign: reassignAction,
          unassign: releaseAction,
          addWriteIn: addWriteInAction,
          removeWriteIn: removeWriteInAction,
          restoreWriteIn: restoreWriteInAction,
          saveRanking: saveRankingAction,
          previewCsv: previewCsvAction,
          importCsv: importCsvAction,
          resolveBroll: resolveBrollAction,
        }}
      />
      <LiveRefresh />
    </>
  );
}

export default function SocialPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Social />
    </Suspense>
  );
}
