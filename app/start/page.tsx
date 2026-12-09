import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { StartFlow } from "@/components/StartFlow";
import { buildHomeView, chartbeatSeed } from "@/lib/feed";
import { hubRepo } from "@/lib/hub";

async function Start({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const repo = await hubRepo();
  const [seed, chartbeat] = await Promise.all([typeof from === "string" ? chartbeatSeed(repo, from) : null, buildHomeView(repo)]);
  // Keyed by the URL so a Chartbeat pick is applied on the client.
  return <StartFlow key={from ?? ""} seed={seed} chartbeat={chartbeat} />;
}

/** A project's guided questions, one at a time: the story, what you have, the platform, your materials, then Write or Edit. */
export default function StartPage({ searchParams }: PageProps<"/start">) {
  return (
    <Suspense fallback={<Loading />}>
      <Start searchParams={searchParams} />
    </Suspense>
  );
}
