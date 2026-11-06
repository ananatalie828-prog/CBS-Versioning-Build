import { Suspense } from "react";
import { LearnScreen } from "@/components/LearnScreen";
import { Loading } from "@/components/Loading";
import { LESSONS } from "@/lib/lessons";

async function Learn() {
  return <LearnScreen view={{ lessons: LESSONS }} />;
}

export default function LearnPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Learn />
    </Suspense>
  );
}
