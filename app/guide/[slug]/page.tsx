import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GuideArticle } from "@/components/Guide";
import { Loading } from "@/components/Loading";
import { requireSession } from "@/lib/auth";
import { GUIDE_PAGES } from "@/lib/guide.generated";

async function Article({ params }: { params: Promise<{ slug: string }> }) {
  await requireSession();
  const { slug } = await params;
  const i = GUIDE_PAGES.findIndex((p) => p.slug === slug);
  if (i < 0) notFound();
  const page = GUIDE_PAGES[i];
  const link = (p: (typeof GUIDE_PAGES)[number] | undefined) => (p ? { slug: p.slug, title: p.title } : null);
  return <GuideArticle view={{ slug: page.slug, title: page.title, markdown: page.markdown, prev: link(GUIDE_PAGES[i - 1]), next: link(GUIDE_PAGES[i + 1]) }} />;
}

export default function GuideArticlePage({ params }: PageProps<"/guide/[slug]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Article params={params} />
    </Suspense>
  );
}
