import { Suspense } from "react";
import { reassignAction } from "@/app/actions";
import { Loading } from "@/components/Loading";
import { SocialScreen } from "@/components/SocialScreen";
import { requireSession } from "@/lib/auth";
import { buildSocialView } from "@/lib/feed";
import { LiveRefresh } from "@/lib/live/LiveRefresh";
import { chartbeatHost } from "@/lib/sources";
import { importCsvAction, previewCsvAction, saveRankingAction, saveWatchlistAction } from "./actions";

async function Social() {
  const { repo } = await requireSession(["social", "admin"]);
  const view = await buildSocialView(repo, chartbeatHost() ?? null);
  return (
    <>
      <SocialScreen
        view={view}
        actions={{ saveWatchlist: saveWatchlistAction, saveRanking: saveRankingAction, previewCsv: previewCsvAction, importCsv: importCsvAction, assign: reassignAction }}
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
