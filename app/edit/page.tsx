import { Suspense } from "react";
import { EditScreen } from "@/components/edit/EditScreen";
import { Loading } from "@/components/Loading";
import { CHAT_DAILY_LIMIT } from "@/lib/config";
import { visitorId } from "@/lib/hub";
import { aiConfigured } from "@/lib/llm";
import { usedToday } from "@/lib/usage";
import { planAction, reviseAction } from "./actions";

async function Edit() {
  const used = usedToday(await visitorId());
  return <EditScreen view={{ enabled: aiConfigured(), limit: CHAT_DAILY_LIMIT, usedToday: used }} onPlan={planAction} onRevise={reviseAction} />;
}

export default function EditPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Edit />
    </Suspense>
  );
}

// Plans with frames can take a couple of minutes on a long package.
export const maxDuration = 300;
