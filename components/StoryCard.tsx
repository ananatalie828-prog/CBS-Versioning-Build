"use client";
import Link from "next/link";
import { STATUS_LABEL } from "@/lib/messages";
import type { StoryCardVM, TodayActions } from "@/lib/view-models";
import { ActionButton } from "./ActionButton";

const REASON_LABEL = { social_pick: "Social team pick", trending: "Trending", your_beat: "Your beat" } as const;

export function StoryCard({ card, actions }: { card: StoryCardVM; actions: TodayActions }) {
  const { claim } = card;
  return (
    <article data-testid="story-card" data-story-id={card.storyId} data-claim={claim.kind} className="flex flex-col gap-2 rounded border p-3">
      <div className="flex flex-wrap gap-2 text-xs">
        {card.watchRank !== null && <span data-testid="watch-rank">#{card.watchRank}</span>}
        {card.reasons.map((r) => (
          <span key={r} data-testid={`reason-${r}`}>
            {REASON_LABEL[r]}
          </span>
        ))}
        {card.tone && <span data-testid="tone">{card.tone === "light" ? "Light" : "Serious"}</span>}
        {card.concurrents !== null && card.concurrents > 0 && <span>{card.concurrents.toLocaleString()} reading now</span>}
      </div>

      <h3 className="font-semibold">
        <Link href={`/story/${card.storyId}`} data-testid="story-link">
          {card.title}
        </Link>
      </h3>
      {card.angle && <p className="text-sm">Angle: {card.angle}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {claim.kind === "open" && (
          <ActionButton testId="claim" onAction={() => actions.claim(card.storyId)} pendingLabel="Claiming…">
            I&apos;ll take it
          </ActionButton>
        )}
        {claim.kind === "mine" && (
          <>
            <span data-testid="claim-mine">You&apos;re on it · {STATUS_LABEL[claim.status]}</span>
            {claim.status !== "posted" && (
              <ActionButton testId="release" onAction={() => actions.release(claim.pickupId)} confirm="Release this story so someone else can take it?">
                Release
              </ActionButton>
            )}
          </>
        )}
        {claim.kind === "taken" && (
          <span data-testid="claim-taken">
            On it: {claim.ownerName} · {STATUS_LABEL[claim.status]}
          </span>
        )}
      </div>
    </article>
  );
}
