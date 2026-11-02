"use client";
import { Check, ChevronRight, Eye } from "lucide-react";
import Link from "next/link";
import { STATUS_LABEL } from "@/lib/messages";
import type { StoryCardVM, TodayActions } from "@/lib/view-models";
import { ActionButton } from "./ActionButton";
import { Pill } from "./ui";

const REASON = {
  social_pick: { label: "Social team pick", tone: "blue" },
  trending: { label: "Trending", tone: "neutral" },
  your_beat: { label: "Your beat", tone: "green" },
} as const;

export function StoryCard({ card, actions }: { card: StoryCardVM; actions: TodayActions }) {
  const { claim } = card;
  return (
    <article
      data-testid="story-card"
      data-story-id={card.storyId}
      data-claim={claim.kind}
      className={`flex flex-col gap-3 rounded-2xl p-4 transition-colors duration-200 ${claim.kind === "mine" ? "bg-blue-soft/60 ring-1 ring-blue/25" : "bg-surface"}`}
    >
      <div className="flex items-start gap-3">
        {card.watchRank !== null && (
          <span data-testid="watch-rank" aria-label={`Watch list number ${card.watchRank}`} className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-green text-sm font-bold text-white">
            {card.watchRank}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h3 className="text-[1.0625rem] leading-snug font-semibold text-pretty">
            <Link href={`/story/${card.storyId}`} data-testid="story-link" className="group inline-flex items-start gap-1 hover:text-blue-ink">
              <span>{card.title}</span>
              <ChevronRight aria-hidden size={18} className="mt-0.5 shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </h3>
          {card.angle && <p className="text-sm text-ink-2">Angle: {card.angle}</p>}
          <div className="flex flex-wrap items-center gap-1.5">
            {card.reasons.map((r) => (
              <Pill key={r} tone={REASON[r].tone} testId={`reason-${r}`}>
                {REASON[r].label}
              </Pill>
            ))}
            {card.tone && (
              <Pill tone={card.tone === "light" ? "amber" : "neutral"} testId="tone">
                {card.tone === "light" ? "Light" : "Serious"}
              </Pill>
            )}
            {card.concurrents !== null && card.concurrents > 0 && (
              <span className="inline-flex items-center gap-1 text-xs text-ink-2">
                <Eye aria-hidden size={14} />
                {card.concurrents.toLocaleString()} reading now
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {claim.kind === "open" && (
          <ActionButton testId="claim" variant="primary" onAction={() => actions.claim(card.storyId)} pendingLabel="Claiming…">
            I&apos;ll take it
          </ActionButton>
        )}
        {claim.kind === "mine" && (
          <>
            <span data-testid="claim-mine" className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-ink">
              <Check aria-hidden size={16} />
              You&apos;re on it · {STATUS_LABEL[claim.status]}
            </span>
            {claim.status !== "posted" && (
              <ActionButton testId="release" variant="ghost" className="ml-auto" onAction={() => actions.release(claim.pickupId)} confirm="Release this story so someone else can take it?">
                Release
              </ActionButton>
            )}
          </>
        )}
        {claim.kind === "taken" && (
          <span data-testid="claim-taken" className="text-sm text-ink-2">
            On it: {claim.ownerName} · {STATUS_LABEL[claim.status]}
          </span>
        )}
      </div>
    </article>
  );
}
