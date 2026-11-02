import { Suspense } from "react";
import { LearnScreen } from "@/components/LearnScreen";
import { Loading } from "@/components/Loading";
import { requireSession } from "@/lib/auth";
import { LESSONS } from "@/lib/lessons";

async function Learn() {
  await requireSession();
  return <LearnScreen view={{ lessons: LESSONS }} />;
}

export default function LearnPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Learn />
    </Suspense>
  );
}
