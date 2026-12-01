import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/components/Loading";

async function ToStart({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  redirect(typeof from === "string" ? `/start?from=${encodeURIComponent(from)}` : "/start");
  return null;
}

/** The old one-page story form. Its questions now live in the guided flow at /start; old links land there. */
export default function VersionPage({ searchParams }: PageProps<"/version">) {
  return (
    <Suspense fallback={<Loading />}>
      <ToStart searchParams={searchParams} />
    </Suspense>
  );
}
