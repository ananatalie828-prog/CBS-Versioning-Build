import { toolAnchor } from "@/lib/destinations";
import { ExternalLink } from "lucide-react";
import type { ToolsView } from "@/lib/view-models";
import { Kicker, PageHeader } from "./ui";

// The deck's "Linked out" column: what each step uses, and which CBS tool does it.
const PURPOSE: Record<string, { step: string; does: string }> = {
  Mimir: { step: "Video + footage", does: "Mimir Editor: one-click 9:16 and 1:1 reframing; ingest, transcripts, search" },
  WolfTech: { step: "Story file + web article", does: "Boards, assignment, facts, scripts; Scout drafts the web article and headlines" },
  "Premiere Pro": { step: "Edit", does: "Full edits on laptop or iPhone" },
  "Stratus EDIUS": { step: "Edit", does: "Station edit and video server" },
  iNews: { step: "Story file", does: "Rundowns and scripts" },
  Chartbeat: { step: "Data", does: "What readers are on right now" },
  Prism: { step: "Web CMS", does: "Publishing to the station site" },
  Slack: { step: "Chat", does: "Message the social team" },
};

export function ToolsScreen({ view }: { view: ToolsView }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="Linked out" title="Tools" subtitle="For anything CBS already owns, the hub links out instead of rebuilding it." />
      <Kicker tone="blue">Where each step happens</Kicker>
      <ul className="-mt-4 flex flex-col gap-2" data-testid="tools">
        {view.tools.map((t) => {
          const href = t.appUrl ?? t.webUrl;
          const p = PURPOSE[t.name];
          const body = (
            <>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                {p && <span className="text-xs font-semibold text-blue-ink">{p.step}</span>}
                <span className="font-semibold">{t.name}</span>
                <span className="text-sm text-ink-2">{p?.does ?? t.description}</span>
                {!href && <span className="text-xs text-ink-3">Link needed from CBS</span>}
              </span>
              {href && <ExternalLink aria-hidden size={18} className="shrink-0 text-blue" />}
            </>
          );
          return (
            <li key={t.name} id={toolAnchor(t.name)} className="scroll-mt-6">
              {href ? (
                <a
                  href={href}
                  target={t.appUrl ? undefined : "_blank"}
                  rel="noreferrer"
                  data-testid="tool-link"
                  className="flex min-h-16 items-center gap-3 rounded-2xl bg-surface px-4 py-3 transition-colors duration-200 hover:bg-surface-2"
                >
                  {body}
                </a>
              ) : (
                <div className="flex min-h-16 items-center gap-3 rounded-2xl bg-surface px-4 py-3">{body}</div>
              )}
              {t.appUrl && t.webUrl && (
                <a href={t.webUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-9 items-center px-4 text-sm text-blue-ink hover:underline">
                  Open on the web instead
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
