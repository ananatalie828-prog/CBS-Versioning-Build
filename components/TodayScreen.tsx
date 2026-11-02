import Link from "next/link";
import { STATUS_LABEL } from "@/lib/messages";
import type { TodayActions, TodayView } from "@/lib/view-models";
import { StoryCard } from "./StoryCard";

const REC_MESSAGE = {
  ok: null,
  stale: "Trending data is more than 30 minutes old.",
  expired: "Trending data is more than 2 hours old, so recommendations are hidden until it refreshes.",
  no_data: "No trending data yet.",
  none: "No trending stories right now.",
} as const;

export function TodayScreen({ view, actions }: { view: TodayView; actions: TodayActions }) {
  const { watchlist, recommendations, myStories } = view;
  return (
    <div className="flex flex-col gap-6">
      <header>
        <div className="flex items-baseline justify-between gap-2">
          <h1 className="text-xl font-semibold">Today</h1>
          <Link href="/profile" className="text-sm" data-testid="profile-link">
            {view.viewer.name}
          </Link>
        </div>
        <p className="text-sm">{new Date(`${view.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p>
      </header>

      {myStories.length > 0 && (
        <section aria-labelledby="mine" data-testid="my-stories">
          <h2 id="mine" className="font-semibold">
            My stories
          </h2>
          <ul className="flex flex-col gap-1">
            {myStories.map((s) => (
              <li key={s.pickupId}>
                <Link href={`/story/${s.storyId}`}>{s.title}</Link> · {STATUS_LABEL[s.status]}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="watchlist" data-testid="watchlist" data-state={watchlist.state} className="flex flex-col gap-3">
        <h2 id="watchlist" className="font-semibold">
          Social team watch list
        </h2>
        {watchlist.state === "empty" && <p>The social team hasn&apos;t posted today&apos;s watch list yet.</p>}
        {watchlist.state === "partial" && <p className="text-sm">{watchlist.items.length} of 5 posted so far.</p>}
        {watchlist.items.map((card) => (
          <StoryCard key={card.storyId} card={card} actions={actions} />
        ))}
      </section>

      <section aria-labelledby="recs" data-testid="recommendations" data-state={recommendations.state} className="flex flex-col gap-3">
        <h2 id="recs" className="font-semibold">
          Also worth a post
        </h2>
        {REC_MESSAGE[recommendations.state] && (
          <p role={recommendations.state === "stale" || recommendations.state === "expired" ? "status" : undefined}>{REC_MESSAGE[recommendations.state]}</p>
        )}
        {recommendations.items.map((card) => (
          <StoryCard key={card.storyId} card={card} actions={actions} />
        ))}
      </section>
    </div>
  );
}
