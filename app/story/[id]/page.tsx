import { notFound } from "next/navigation";
import { Suspense } from "react";
import { claimAction, reassignAction, releaseAction, setLinksAction, setStatusAction, setToneAction } from "@/app/actions";
import { versionAction } from "@/app/write/actions";
import { Loading } from "@/components/Loading";
import { StoryScreen } from "@/components/StoryScreen";
import { requireSession } from "@/lib/auth";
import { buildStoryView } from "@/lib/feed";
import { LiveRefresh } from "@/lib/live/LiveRefresh";

async function Story({ params }: { params: Promise<{ id: string }> }) {
  const { repo } = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const view = await buildStoryView(repo, id);
  if (!view) notFound();
  return (
    <>
      <StoryScreen
        key={`${view.pickup?.id ?? "none"}`}
        view={view}
        actions={{ claim: claimAction, release: releaseAction, setStatus: setStatusAction, setLinks: setLinksAction, reassign: reassignAction, setTone: setToneAction }}
        onVersion={versionAction}
      />
      <LiveRefresh />
    </>
  );
}

export default function StoryPage({ params }: PageProps<"/story/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Story params={params} />
    </Suspense>
  );
}
