import { BellRing, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { TodayView } from "@/lib/view-models";
import { EditorialSection, type EditorialActions } from "./EditorialEditor";
import { StoryRow } from "./StoryRow";
import { EmptyState, Notice, PageHeader, SectionTitle } from "./ui";

const CHARTBEAT_NOTE = {
  ok: null,
  stale: { tone: "amber", text: "Chartbeat data is more than 30 minutes old." },
  expired: { tone: "amber", text: "Chartbeat data is more than 2 hours old, so its picks are hidden until it refreshes." },
  no_data: { tone: "neutral", text: "No Chartbeat data yet." },
  none: { tone: "neutral", text: "No trending stories right now." },
} as const;

/** Today's shared list. Everyone sees every story; an MSJ's own are highlighted on top. */
export function TodayScreen({ view, actions }: { view: TodayView; actions?: EditorialActions }) {
  const { mine, others, viewer } = view;
  const date = new Date(`${view.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const editorial = others.filter((s) => s.origin === "editorial");
  const chartbeat = others.filter((s) => s.origin === "chartbeat");
  const note = CHARTBEAT_NOTE[view.list.chartbeat];
  const isMsj = viewer.role === "msj";
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={date}
        title="Today"
        subtitle={
          isMsj
            ? `Hi ${viewer.name.split(" ")[0]}. Your stories are at the top. Open one to see where it posts and what to make.`
            : "Every story on today's list, who has it, and how far it's gotten."
        }
      />

      {viewer.isSocial && view.brollCount > 0 && (
        <Link href="/social#broll" data-testid="broll-banner" className="flex min-h-14 items-center gap-3 rounded-2xl bg-amber-soft px-4 py-3 text-amber-ink transition-opacity duration-200 hover:opacity-90">
          <BellRing aria-hidden size={20} className="shrink-0" />
          <span className="flex-1 font-semibold">
            {`${view.brollCount} b-roll ${view.brollCount === 1 ? "note" : "notes"} from MSJs`}
          </span>
          <ChevronRight aria-hidden size={18} />
        </Link>
      )}

      {isMsj && (
        <section aria-labelledby="mine" data-testid="my-stories" className="flex flex-col gap-3">
          <SectionTitle id="mine" count={mine.length ? `${mine.length} of 2` : undefined}>
            Your stories
          </SectionTitle>
          {mine.length === 0 ? (
            <EmptyState title="Nothing assigned yet">The social team assigns stories after the morning meeting. They show up here.</EmptyState>
          ) : (
            <ul className="flex flex-col gap-3">
              {mine.map((s) => (
                <StoryRow key={s.storyId} story={s} />
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="editorial" data-testid="editorial-list" className="flex flex-col gap-3">
        <SectionTitle id="editorial" count={editorial.length ? editorial.length : undefined}>
          From the editorial meeting
        </SectionTitle>
        {view.edit && actions ? (
          <EditorialSection stories={editorial} roster={view.edit.roster} removed={view.edit.removed} max={view.edit.maxEditorial} actions={actions} />
        ) : editorial.length === 0 ? (
          <EmptyState title="Nothing written in yet">The social team adds stories from the morning meeting.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-2">
            {editorial.map((s) => (
              <StoryRow key={s.storyId} story={s} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="chartbeat" data-testid="chartbeat-list" data-state={view.list.chartbeat} className="flex flex-col gap-3">
        <SectionTitle id="chartbeat" count={chartbeat.length ? chartbeat.length : undefined}>
          Trending on Chartbeat
        </SectionTitle>
        {note && (
          <Notice tone={note.tone} role={view.list.chartbeat === "stale" || view.list.chartbeat === "expired" ? "status" : undefined}>
            {note.text}
          </Notice>
        )}
        <ul className="flex flex-col gap-2">
          {chartbeat.map((s) => (
            <StoryRow key={s.storyId} story={s} />
          ))}
        </ul>
      </section>
    </div>
  );
}
