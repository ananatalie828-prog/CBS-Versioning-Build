import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { GuideArticleView, GuideIndexView } from "@/lib/view-models";

export function GuideIndex({ view }: { view: GuideIndexView }) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Guide</h1>
      <p className="text-sm">
        Can&apos;t find it? <Link href="/ask">Ask the assistant</Link>.
      </p>
      <ul className="flex flex-col gap-3" data-testid="guide-index">
        {view.pages.map((p) => (
          <li key={p.slug}>
            <Link href={`/guide/${p.slug}`} className="font-medium">
              {p.title}
            </Link>
            <p className="text-sm">{p.summary}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function GuideArticle({ view }: { view: GuideArticleView }) {
  return (
    <article className="flex flex-col gap-4" data-testid="guide-article">
      <Link href="/guide" className="text-sm">
        ← Guide
      </Link>
      {/* Tables scroll inside their own box so the page never scrolls sideways. */}
      <div className="prose-guide flex flex-col gap-3 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mt-2 [&_h2]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:text-sm [&_td]:border [&_td]:p-1 [&_th]:border [&_th]:p-1 [&_ul]:list-disc [&_ul]:pl-5">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{ table: ({ children }) => <div className="overflow-x-auto"><table>{children}</table></div> }}
        >
          {view.markdown}
        </ReactMarkdown>
      </div>
      <nav className="flex justify-between text-sm">
        {view.prev ? <Link href={`/guide/${view.prev.slug}`}>← {view.prev.title}</Link> : <span />}
        {view.next ? <Link href={`/guide/${view.next.slug}`}>{view.next.title} →</Link> : <span />}
      </nav>
    </article>
  );
}
