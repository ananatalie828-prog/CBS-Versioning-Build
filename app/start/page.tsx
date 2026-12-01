import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { StartFlow } from "@/components/StartFlow";
import { chartbeatSeed } from "@/lib/feed";
import { hubRepo } from "@/lib/hub";

async function Start({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const seed = typeof from === "string" ? await chartbeatSeed(await hubRepo(), from) : null;
  // Keyed by the URL so a Chartbeat pick from Home is applied on the client.
  return <StartFlow key={from ?? ""} seed={seed} />;
}

/** The guided path for a new story: one question at a time, then on to Write or Edit. */
export default function StartPage({ searchParams }: PageProps<"/start">) {
  return (
    <Suspense fallback={<Loading />}>
      <Start searchParams={searchParams} />
    </Suspense>
  );
}
