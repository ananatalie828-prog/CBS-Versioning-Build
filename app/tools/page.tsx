import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { ToolsScreen } from "@/components/ToolsScreen";
import { hubRepo } from "@/lib/hub";

async function Tools() {
  const tools = await (await hubRepo()).listToolLinks();
  return <ToolsScreen view={{ tools: tools.map(({ name, description, webUrl, appUrl }) => ({ name, description, webUrl, appUrl })) }} />;
}

export default function ToolsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Tools />
    </Suspense>
  );
}
