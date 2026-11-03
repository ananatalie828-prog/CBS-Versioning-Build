import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { PLATFORM_LABEL, STATUS_LABEL } from "@/lib/messages";
import type { Platform } from "@/lib/types";
import type { ActionResult } from "@/lib/types";
import type { BoardView } from "@/lib/view-models";
import { AssignSelect } from "./AssignSelect";
import { PlatformChips, ProgressBar } from "./Progress";
import { Avatar, EmptyState, PageHeader, Pill, SectionTitle } from "./ui";

const STAGES = [
  { key: "open", label: "Open" },
  { key: "picked_up", label: "Picked up" },
  { key: "editing", label: "Editing" },
  { key: "posted", label: "Posted" },
] as const;

const STATUS_TONE = { open: "neutral", picked_up: "blue", editing: "amber", posted: "green" } as const;

export function Board({ view, heading = "Board", onAssign }: { view: BoardView; heading?: string; onAssign?: (storyId: string, msjId: string) => Promise<ActionResult> }) {
  const canAssign = Boolean(onAssign && view.assignOptions.length);
  const { summary } = view;
  const asPage = heading === "Board";
  return (
    <section aria-labelledby="board" data-testid="board" className="flex flex-col gap-4">
      {asPage ? (
        <div id="board">
          <PageHeader eyebrow="Live" title="Board" subtitle="Every story today, who has it, and which accounts it has reached." />
        </div>
      ) : (
        <SectionTitle id="board">{heading}</SectionTitle>
      )}

      <dl data-testid="board-summary" className="grid grid-cols-4 gap-2">
        {STAGES.map((s) => (
          <div key={s.key} className="rounded-2xl bg-surface px-3 py-3">
            <dt className="text-xs text-ink-2">{s.label}</dt>
            <dd className="text-2xl font-bold tabular-nums">{summary[s.key]}</dd>
          </div>
        ))}
      </dl>
      <p className="sr-only">
        {summary.open} open · {summary.picked_up} picked up · {summary.editing} editing · {summary.posted} posted
      </p>

      {view.rows.length === 0 && <EmptyState title="Nothing on the board yet today">Stories show up here once the social team writes them in or assigns them.</EmptyState>}
      <ul className="flex flex-col gap-2">
        {view.rows.map((r) => (
          <li key={r.storyId} data-testid="board-row" data-status={r.status} className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
            <div className="flex items-center gap-2 text-xs text-ink-2">
              {r.watchRank !== null ? <Pill tone="green">Editorial meeting</Pill> : <Pill>Chartbeat</Pill>}
              <Pill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Pill>
            </div>
            <Link href={`/story/${r.storyId}`} className="font-semibold text-pretty hover:text-blue-ink">
              {r.title}
            </Link>
            <ProgressBar progress={r.progress} />
            <PlatformChips progress={r.progress} />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              {canAssign && r.status !== "posted" ? (
                <AssignSelect storyId={r.storyId} currentId={r.ownerId} options={view.assignOptions} onAssign={onAssign!} />
              ) : r.ownerName ? (
                <span className="inline-flex items-center gap-2 text-ink-2">
                  <Avatar name={r.ownerName} size={24} />
                  {r.ownerName}
                </span>
              ) : (
                <span className="text-ink-3">Not assigned yet</span>
              )}
              {(Object.keys(r.platformLinks) as Platform[]).map((p) => (
                <a key={p} href={r.platformLinks[p]} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center gap-1 font-medium text-blue-ink hover:underline">
                  {PLATFORM_LABEL[p]}
                  <ExternalLink aria-hidden size={13} />
                </a>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
