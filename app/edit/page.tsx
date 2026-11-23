import { Suspense } from "react";
import { EditRoute } from "@/components/edit/EditRoute";
import { Loading } from "@/components/Loading";
import { CHAT_DAILY_LIMIT } from "@/lib/config";
import { visitorId } from "@/lib/hub";
import { aiConfigured } from "@/lib/llm";
import { usedToday } from "@/lib/usage";

async function Edit() {
  const used = usedToday(await visitorId());
  return <EditRoute view={{ enabled: aiConfigured(), limit: CHAT_DAILY_LIMIT, usedToday: used }} />;
}

export default function EditPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Edit />
    </Suspense>
  );
}

// The plan itself is drafted by /api/edit/plan, which streams its progress.
