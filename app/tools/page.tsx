import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { ToolsScreen } from "@/components/ToolsScreen";
import { requireSession } from "@/lib/auth";

async function Tools() {
  const { repo } = await requireSession();
  const tools = await repo.listToolLinks();
  return <ToolsScreen view={{ tools: tools.map(({ name, description, webUrl, appUrl }) => ({ name, description, webUrl, appUrl })) }} />;
}

export default function ToolsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Tools />
    </Suspense>
  );
}
