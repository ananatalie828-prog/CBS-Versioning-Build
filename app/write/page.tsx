import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { WriteScreen } from "@/components/WriteScreen";
import { MAX_SCRIPT_CHARS, aiConfigured } from "@/lib/ai";
import { requireSession } from "@/lib/auth";
import { CHAT_DAILY_LIMIT } from "@/lib/config";
import { versionAction } from "./actions";

async function Write() {
  const { repo } = await requireSession();
  const usedToday = await repo.chatUsageToday();
  return (
    <WriteScreen
      view={{ enabled: aiConfigured(), limit: CHAT_DAILY_LIMIT, usedToday, maxChars: MAX_SCRIPT_CHARS, defaultPlatforms: ["facebook", "youtube_shorts", "instagram"] }}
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
