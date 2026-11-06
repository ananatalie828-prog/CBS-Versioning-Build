import { Suspense } from "react";
import { GuideIndex } from "@/components/Guide";
import { Loading } from "@/components/Loading";
import { GUIDE_PAGES } from "@/lib/guide.generated";

async function Index() {
  return <GuideIndex view={{ pages: GUIDE_PAGES.map(({ slug, title, summary }) => ({ slug, title, summary })) }} />;
}

export default function GuidePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Index />
    </Suspense>
  );
}
