import { Suspense } from "react";
import { ChatScreen } from "@/components/ChatScreen";
import { Loading } from "@/components/Loading";
import { requireSession } from "@/lib/auth";
import { claudeConfigured } from "@/lib/claude";
import { CHAT_DAILY_LIMIT } from "@/lib/config";
import { toViewer } from "@/lib/feed";
import { askAction } from "./actions";

const EXAMPLES = ["How long should a Reel be?", "How do I get vertical video from a horizontal shoot?", "What should I check before posting something AI helped with?"];

async function Ask() {
  const { viewer, repo } = await requireSession();
  const usedToday = await repo.chatUsageToday();
  return <ChatScreen view={{ viewer: toViewer(viewer), enabled: claudeConfigured(), limit: CHAT_DAILY_LIMIT, usedToday, examples: EXAMPLES }} onAsk={askAction} />;
}

export default function AskPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Ask />
    </Suspense>
  );
}
