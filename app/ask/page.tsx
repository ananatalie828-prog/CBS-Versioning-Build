import { Suspense } from "react";
import { ChatScreen } from "@/components/ChatScreen";
import { Loading } from "@/components/Loading";
import { visitorId } from "@/lib/hub";
import { usedToday } from "@/lib/usage";
import { aiConfigured } from "@/lib/ai";
import { CHAT_DAILY_LIMIT } from "@/lib/config";
import { askAction } from "./actions";

const EXAMPLES = ["How long should a Reel be?", "How do I get vertical video from a horizontal shoot?", "What should I check before posting something AI helped with?"];

async function Ask() {
  const used = usedToday(await visitorId());
  return <ChatScreen view={{ enabled: aiConfigured(), limit: CHAT_DAILY_LIMIT, usedToday: used, examples: EXAMPLES }} onAsk={askAction} />;
}

export default function AskPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Ask />
    </Suspense>
  );
}

// AI drafts can take ~35s on long scripts; allow up to 2 minutes.
export const maxDuration = 120;
