import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { VersionScreen } from "@/components/VersionScreen";
import { chartbeatSeed } from "@/lib/feed";
import { hubRepo } from "@/lib/hub";

async function Version({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const seed = typeof from === "string" ? await chartbeatSeed(await hubRepo(), from) : null;
  // Keyed by the URL so a Chartbeat pick from Home is applied on the client.
  return <VersionScreen key={from ?? ""} seed={seed} />;
}

export default function VersionPage({ searchParams }: PageProps<"/version">) {
  return (
    <Suspense fallback={<Loading />}>
      <Version searchParams={searchParams} />
    </Suspense>
  );
}
