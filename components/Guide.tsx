import { ArrowLeft, ArrowRight, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import type { GuideArticleView, GuideIndexView } from "@/lib/view-models";
import { GuideInfographic, guideParts } from "./GuideInfographic";
import { GuidePosterCard, PosterPanel, posterStyle } from "./GuidePoster";
import { PageHeader } from "./ui";

export function GuideIndex({ view }: { view: GuideIndexView }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="Content best practices" title="Guides" subtitle="A guide per platform and a field card for shooting on location." />
      <ul className="grid gap-4 md:grid-cols-2" data-testid="guide-index">
        {view.pages.map((p, i) => (
          <li key={p.slug}>
            <GuidePosterCard slug={p.slug} title={p.title} summary={p.summary} index={i} />
          </li>
        ))}
      </ul>
      <Link href="/ask" className="flex min-h-14 items-center gap-3 rounded-2xl bg-blue-soft px-4 text-blue-ink transition-colors duration-200 hover:bg-blue-soft/70">
        <MessageCircleQuestion aria-hidden size={20} />
        <span className="font-semibold">Can&apos;t find it? Ask the assistant</span>
      </Link>
    </div>
  );
}

export function GuideArticle({ view }: { view: GuideArticleView }) {
  return (
    <article className="flex flex-col gap-6" data-testid="guide-article" style={posterStyle(view.slug)}>
      <Link href="/guide" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink">
        <ArrowLeft aria-hidden size={16} />
        Guides
      </Link>
      <header className="overflow-hidden rounded-3xl border border-line bg-surface">
        <PosterPanel slug={view.slug} className="h-52 sm:h-60" artClassName="sm:scale-125" />
        <div className="flex flex-col gap-2 border-t-4 border-[var(--accent)] px-5 pt-4 pb-5 sm:px-6">
          <h1 className="text-[2rem] leading-[1.1] font-bold text-balance sm:text-[2.5rem]">{view.title}</h1>
          <p className="text-base text-ink-2 text-pretty sm:text-lg">{guideParts(view.markdown).summary}</p>
        </div>
      </header>
      <GuideInfographic markdown={view.markdown} />
      <nav aria-label="More guides" className="grid grid-cols-2 gap-2 border-t border-line pt-4 text-sm">
        {view.prev ? (
          <Link href={`/guide/${view.prev.slug}`} className="flex min-h-14 flex-col justify-center rounded-2xl bg-surface px-4 py-2 hover:bg-surface-2">
            <span className="inline-flex items-center gap-1 text-xs text-ink-2">
              <ArrowLeft aria-hidden size={12} /> Previous
            </span>
            <span className="font-semibold">{view.prev.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {view.next ? (
          <Link href={`/guide/${view.next.slug}`} className="flex min-h-14 flex-col items-end justify-center rounded-2xl bg-surface px-4 py-2 text-right hover:bg-surface-2">
            <span className="inline-flex items-center gap-1 text-xs text-ink-2">
              Next <ArrowRight aria-hidden size={12} />
            </span>
            <span className="font-semibold">{view.next.title}</span>
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </article>
  );
}
