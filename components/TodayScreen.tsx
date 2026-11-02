import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { STATUS_LABEL } from "@/lib/messages";
import type { TodayActions, TodayView } from "@/lib/view-models";
import { StoryCard } from "./StoryCard";
import { EmptyState, Notice, PageHeader, Pill, SectionTitle } from "./ui";

const REC_MESSAGE = {
  ok: null,
  stale: { tone: "amber", text: "Trending data is more than 30 minutes old." },
  expired: { tone: "amber", text: "Trending data is more than 2 hours old, so picks are hidden until it refreshes." },
  no_data: { tone: "neutral", text: "No trending data yet." },
  none: { tone: "neutral", text: "No trending stories right now." },
} as const;

export function TodayScreen({ view, actions }: { view: TodayView; actions: TodayActions }) {
  const { watchlist, recommendations, myStories } = view;
  const date = new Date(`${view.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const rec = REC_MESSAGE[recommendations.state];
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={date}
        title="Today"
        subtitle={`Hi ${view.viewer.name.split(" ")[0]}. Every story gets a social version; pick yours and the hub walks you through each platform.`}
      />

      {myStories.length > 0 && (
        <section aria-labelledby="mine" data-testid="my-stories" className="flex flex-col gap-3">
          <SectionTitle id="mine">My stories</SectionTitle>
          <ul className="overflow-hidden rounded-2xl bg-surface">
            {myStories.map((s, i) => (
              <li key={s.pickupId} className={i > 0 ? "border-t border-line" : ""}>
                <Link href={`/story/${s.storyId}`} className="flex min-h-14 items-center gap-3 px-4 py-2 transition-colors duration-200 hover:bg-surface-2">
                  <span className="min-w-0 flex-1 font-medium text-pretty">{s.title}</span>
                  <Pill tone={s.status === "posted" ? "green" : "blue"}>{STATUS_LABEL[s.status]}</Pill>
                  <ChevronRight aria-hidden size={18} className="text-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="watchlist" data-testid="watchlist" data-state={watchlist.state} className="flex flex-col gap-3">
        <SectionTitle id="watchlist" count={watchlist.state === "empty" ? undefined : `${watchlist.items.length} of 5`}>
          Social team watch list
        </SectionTitle>
        {watchlist.state === "empty" && <EmptyState title="No watch list yet">The social team posts it after the morning meeting.</EmptyState>}
        {watchlist.state === "partial" && <p className="text-sm text-ink-2">{watchlist.items.length} of 5 posted so far.</p>}
        {watchlist.items.map((card) => (
          <StoryCard key={card.storyId} card={card} actions={actions} />
        ))}
      </section>

      <section aria-labelledby="recs" data-testid="recommendations" data-state={recommendations.state} className="flex flex-col gap-3">
        <SectionTitle id="recs">Also worth a post</SectionTitle>
        <p className="-mt-2 text-sm text-ink-2">Chartbeat picks, weighted toward your beats.</p>
        {rec && (
          <Notice tone={rec.tone} role={recommendations.state === "stale" || recommendations.state === "expired" ? "status" : undefined}>
            {rec.text}
          </Notice>
        )}
        {recommendations.items.map((card) => (
          <StoryCard key={card.storyId} card={card} actions={actions} />
        ))}
      </section>
    </div>
  );
}
