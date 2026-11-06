import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { VersionScreen } from "@/components/VersionScreen";
import { chartbeatSeed } from "@/lib/feed";
import { hubRepo } from "@/lib/hub";

async function Version({ searchParams }: { searchParams: Promise<{ from?: string; new?: string; id?: string }> }) {
  const { from, new: fresh, id } = await searchParams;
  const seed = typeof from === "string" ? await chartbeatSeed(await hubRepo(), from) : null;
  // Keyed by the URL so opening another story from Home starts fresh on the client.
  return <VersionScreen key={`${from ?? ""}|${fresh ?? ""}|${id ?? ""}`} seed={seed} fresh={fresh === "1"} openId={typeof id === "string" ? id : null} />;
}

export default function VersionPage({ searchParams }: PageProps<"/version">) {
  return (
    <Suspense fallback={<Loading />}>
      <Version searchParams={searchParams} />
    </Suspense>
  );
}
