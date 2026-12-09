import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { WriteRoute } from "@/components/WriteRoute";
import { MAX_SCRIPT_CHARS, aiConfigured } from "@/lib/ai";
import { visitorId } from "@/lib/hub";
import { usedToday } from "@/lib/usage";
import { CHAT_DAILY_LIMIT } from "@/lib/config";
import { versionAction } from "./actions";

async function Write() {
  const used = usedToday(await visitorId());
  return (
    <WriteRoute
      view={{ enabled: aiConfigured(), limit: CHAT_DAILY_LIMIT, usedToday: used, maxChars: MAX_SCRIPT_CHARS, defaultPlatforms: ["facebook", "youtube_shorts", "instagram"] }}
      onVersion={versionAction}
    />
  );
}

export default function WritePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Write />
    </Suspense>
  );
}

// AI drafts can take ~35s on long scripts, and an unreadable reply is asked for once more: allow 5 minutes.
export const maxDuration = 300;
