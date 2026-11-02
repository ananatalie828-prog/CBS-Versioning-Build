import { ArrowLeft, ArrowRight, ChevronRight, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { GuideArticleView, GuideIndexView } from "@/lib/view-models";
import { PageHeader } from "./ui";

export function GuideIndex({ view }: { view: GuideIndexView }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="Content best practices" title="Guides" subtitle="A guide per platform and a field card for shooting on location." />
      <ul className="flex flex-col gap-2" data-testid="guide-index">
        {view.pages.map((p) => (
          <li key={p.slug}>
            <Link href={`/guide/${p.slug}`} className="flex min-h-16 items-center gap-3 rounded-2xl bg-surface px-4 py-3 transition-colors duration-200 hover:bg-surface-2">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-semibold">{p.title}</span>
                <span className="text-sm text-ink-2">{p.summary}</span>
              </span>
              <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-3" />
            </Link>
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
    <article className="flex flex-col gap-6" data-testid="guide-article">
      <Link href="/guide" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink">
        <ArrowLeft aria-hidden size={16} />
        Guides
      </Link>
      {/* Tables scroll inside their own box so the page never scrolls sideways. */}
      <div className="prose-hub flex flex-col gap-3">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            table: ({ children }) => (
              <div className="overflow-x-auto rounded-xl border border-line">
                <table>{children}</table>
              </div>
            ),
          }}
        >
          {view.markdown}
        </ReactMarkdown>
      </div>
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
