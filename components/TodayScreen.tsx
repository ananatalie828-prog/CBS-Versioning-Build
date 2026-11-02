import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { STATUS_LABEL } from "@/lib/messages";
import type { TodayActions, TodayView } from "@/lib/view-models";
import { PlatformChips, ProgressBar } from "./Progress";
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
        subtitle={`Hi ${view.viewer.name.split(" ")[0]}. Every story you cover gets a social version. Open an assignment and the hub walks you through each account.`}
      />

      <section aria-labelledby="mine" data-testid="my-stories" className="flex flex-col gap-3">
        <SectionTitle id="mine" count={myStories.length ? `${myStories.filter((s) => s.status !== "posted").length} to do` : undefined}>
          Your assignments
        </SectionTitle>
        {myStories.length === 0 && <EmptyState title="No assignments yet">The social team assigns stories after the morning meeting. You can also take one below.</EmptyState>}
        {myStories.map((s) => (
          <Link
            key={s.pickupId}
            href={`/story/${s.storyId}`}
            className={`group flex flex-col gap-3 rounded-2xl p-4 transition-colors duration-200 ${s.status === "posted" ? "bg-surface hover:bg-surface-2" : "bg-blue-soft/60 ring-1 ring-blue/20 hover:bg-blue-soft"}`}
          >
            <div className="flex items-start gap-3">
              {s.watchRank !== null && (
                <span aria-label={`Watch list number ${s.watchRank}`} className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-green text-sm font-bold text-white">
                  {s.watchRank}
                </span>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[1.0625rem] leading-snug font-semibold text-pretty">{s.title}</span>
                {s.angle && <span className="text-sm text-ink-2">Angle: {s.angle}</span>}
              </div>
              <Pill tone={s.status === "posted" ? "green" : s.status === "editing" ? "amber" : "blue"}>{STATUS_LABEL[s.status]}</Pill>
            </div>
            <ProgressBar progress={s.progress} />
            <PlatformChips progress={s.progress} />
            {s.status !== "posted" && (
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-blue-ink">
                {s.status === "picked_up" ? "Start step-by-step" : "Continue"}
                <ChevronRight aria-hidden size={16} className="transition-transform duration-200 group-hover:translate-x-0.5" />
              </span>
            )}
          </Link>
        ))}
      </section>

      <section aria-labelledby="watchlist" data-testid="watchlist" data-state={watchlist.state} className="flex flex-col gap-3">
        <SectionTitle id="watchlist" count={watchlist.state === "empty" ? undefined : `${watchlist.items.length} of 5`}>
          Today&apos;s Watch List
        </SectionTitle>
        <p className="-mt-2 text-sm text-ink-2">The social team&apos;s picks from the morning meeting, and who has each one.</p>
        {watchlist.state === "empty" && <EmptyState title="No watch list yet">The social team posts it after the morning meeting.</EmptyState>}
        {watchlist.state === "partial" && <p className="text-sm text-ink-2">{watchlist.items.length} of 5 posted so far.</p>}
        {watchlist.items.map((card) => (
          <StoryCard key={card.storyId} card={card} actions={actions} />
        ))}
      </section>

      <section aria-labelledby="recs" data-testid="recommendations" data-state={recommendations.state} className="flex flex-col gap-3">
        <SectionTitle id="recs">Want another? Also worth a post</SectionTitle>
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
