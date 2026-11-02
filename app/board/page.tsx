import { Suspense } from "react";
import { reassignAction } from "@/app/actions";
import { Board } from "@/components/Board";
import { Loading } from "@/components/Loading";
import { requireSession } from "@/lib/auth";
import { buildBoardView } from "@/lib/feed";
import { LiveRefresh } from "@/lib/live/LiveRefresh";

async function BoardContent() {
  const { repo } = await requireSession();
  const view = await buildBoardView(repo);
  return (
    <>
      <Board view={view} onAssign={view.assignOptions.length ? reassignAction : undefined} />
      <LiveRefresh />
    </>
  );
}

export default function BoardPage() {
  return (
    <Suspense fallback={<Loading />}>
      <BoardContent />
    </Suspense>
  );
}
