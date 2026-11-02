import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { MoreScreen } from "@/components/MoreScreen";
import { requireSession } from "@/lib/auth";
import { toViewer } from "@/lib/feed";

async function More() {
  const { viewer } = await requireSession();
  return <MoreScreen viewer={toViewer(viewer)} />;
}

export default function MorePage() {
  return (
    <Suspense fallback={<Loading />}>
      <More />
    </Suspense>
  );
}
