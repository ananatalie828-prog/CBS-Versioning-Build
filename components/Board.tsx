import Link from "next/link";
import { PLATFORM_LABEL, STATUS_LABEL } from "@/lib/messages";
import type { Platform } from "@/lib/types";
import type { BoardView } from "@/lib/view-models";

export function Board({ view, heading = "Board" }: { view: BoardView; heading?: string }) {
  const { summary } = view;
  return (
    <section aria-labelledby="board" data-testid="board" className="flex flex-col gap-3">
      <h2 id="board" className="font-semibold">
        {heading}
      </h2>
      <p className="text-sm" data-testid="board-summary">
        {summary.open} open · {summary.picked_up} picked up · {summary.editing} editing · {summary.posted} posted
      </p>
      {view.rows.length === 0 && <p>Nothing on the board yet today.</p>}
      <ul className="flex flex-col gap-2">
        {view.rows.map((r) => (
          <li key={r.storyId} data-testid="board-row" data-status={r.status} className="rounded border p-2">
            <div className="text-xs">{r.watchRank !== null ? `Watch list #${r.watchRank}` : "Other story"}</div>
            <Link href={`/story/${r.storyId}`} className="font-medium">
              {r.title}
            </Link>
            <div className="text-sm">
              {r.ownerName ? `${r.ownerName} · ${STATUS_LABEL[r.status]}` : STATUS_LABEL.open}
              {(Object.keys(r.platformLinks) as Platform[]).map((p) => (
                <a key={p} href={r.platformLinks[p]} target="_blank" rel="noreferrer" className="ml-2">
                  {PLATFORM_LABEL[p]}
                </a>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
