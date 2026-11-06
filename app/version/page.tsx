import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { VersionScreen } from "@/components/VersionScreen";
import { chartbeatSeed } from "@/lib/feed";
import { hubRepo } from "@/lib/hub";

async function Version({ searchParams }: { searchParams: Promise<{ from?: string; new?: string }> }) {
  const { from, new: fresh } = await searchParams;
  const seed = typeof from === "string" ? await chartbeatSeed(await hubRepo(), from) : null;
  return <VersionScreen seed={seed} fresh={fresh === "1"} />;
}

export default function VersionPage({ searchParams }: PageProps<"/version">) {
  return (
    <Suspense fallback={<Loading />}>
      <Version searchParams={searchParams} />
    </Suspense>
  );
}
