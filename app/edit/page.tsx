import { ArrowLeft } from "lucide-react";
import Link from "next/link";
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
  return (
    <div className="flex flex-col gap-4">
      {/* Edit isn't in the nav: it opens from the Vertical video piece, so it links back there. */}
      <Link href="/version/make/vertical_video" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink">
        <ArrowLeft aria-hidden size={16} />
        Back to Vertical video
      </Link>
      <EditScreen view={{ enabled: aiConfigured(), limit: CHAT_DAILY_LIMIT, usedToday: used }} onPlan={planAction} onRevise={reviseAction} />
    </div>
  );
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
