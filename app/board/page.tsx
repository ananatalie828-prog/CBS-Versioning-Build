import { Suspense } from "react";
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
      <h1 className="mb-4 text-xl font-semibold">Who&apos;s on what</h1>
      <Board view={view} heading="Today" />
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
