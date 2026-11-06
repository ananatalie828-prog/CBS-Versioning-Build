import { Suspense } from "react";
import { HomeScreen } from "@/components/HomeScreen";
import { Loading } from "@/components/Loading";
import { buildHomeView } from "@/lib/feed";
import { hubRepo } from "@/lib/hub";

async function Home() {
  return <HomeScreen view={await buildHomeView(await hubRepo())} />;
}

export default function HomePage() {
  return (
    <Suspense fallback={<Loading label="Loading today's stories…" />}>
      <Home />
    </Suspense>
  );
}
