import { Suspense } from "react";
import { HomeScreen } from "@/components/HomeScreen";
import { Loading } from "@/components/Loading";
import { buildHomeView } from "@/lib/feed";
import { hubRepo } from "@/lib/hub";

async function Home({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { new: fresh } = await searchParams;
  return <HomeScreen view={await buildHomeView(await hubRepo())} fresh={fresh === "1"} />;
}

/** The open project's home: its story, what's been made, and Chartbeat picks to start from. */
export default function HomePage({ searchParams }: PageProps<"/home">) {
  return (
    <Suspense fallback={<Loading label="Opening your project…" />}>
      <Home searchParams={searchParams} />
    </Suspense>
  );
}
