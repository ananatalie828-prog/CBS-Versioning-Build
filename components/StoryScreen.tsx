"use client";
import Link from "next/link";
import { useState } from "react";
import { PLATFORM_LABEL, STATUS_LABEL } from "@/lib/messages";
import { PICKUP_STATUSES, PLATFORMS, type PlatformLinks } from "@/lib/types";
import type { StoryActions, StoryView } from "@/lib/view-models";
import { ArrowLeft, ExternalLink, PenLine } from "lucide-react";
import { ActionButton } from "./ActionButton";
import { Avatar, field, Kicker, Pill } from "./ui";

export function StoryScreen({ view, actions }: { view: StoryView; actions: StoryActions }) {
  const { card, pickup, can } = view;
  const [links, setLinks] = useState<PlatformLinks>(pickup?.platformLinks ?? {});
  const [reassignTo, setReassignTo] = useState("");

  return (
    <div className="flex flex-col gap-6">
      <Link href="/today" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink">
        <ArrowLeft aria-hidden size={16} />
        Today
      </Link>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5">
          {card.watchRank !== null && <Pill tone="green">Watch list #{card.watchRank}</Pill>}
          <Pill tone={card.tone === "light" ? "amber" : "neutral"}>{card.tone ? `${card.tone === "light" ? "Light" : "Serious"} story` : "Tone not tagged yet"}</Pill>
          {card.concurrents !== null && card.concurrents > 0 && <Pill>{card.concurrents.toLocaleString()} reading now</Pill>}
        </div>
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight text-balance">{card.title}</h1>
        {card.angle && <p className="text-ink-2">Angle: {card.angle}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {card.url && (
            <a href={card.url} target="_blank" rel="noreferrer" data-testid="story-url" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface-2 px-4 text-sm font-semibold hover:bg-line">
              Published story <ExternalLink aria-hidden size={14} />
            </a>
          )}
          {pickup?.isMine && (
            <Link href="/write" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-blue px-4 text-sm font-semibold text-white hover:bg-blue-ink">
              <PenLine aria-hidden size={16} /> Draft versions in Write
            </Link>
          )}
        </div>
      </header>

      <section aria-labelledby="who" className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
        <h2 id="who" className="text-lg font-semibold tracking-tight">
          Who&apos;s on it
        </h2>
        {!pickup && <p className="text-ink-2">Nobody yet.</p>}
        {pickup && (
          <p data-testid="owner" className="flex items-center gap-2 font-medium">
            <Avatar name={pickup.isMine ? view.viewer.name : pickup.ownerName} size={28} />
            {pickup.isMine ? "You" : pickup.ownerName} · {STATUS_LABEL[pickup.status]}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {can.claim && (
            <ActionButton testId="claim" variant="primary" onAction={() => actions.claim(card.storyId)}>
              I&apos;ll take it
            </ActionButton>
          )}
          {can.release && pickup && (
            <ActionButton testId="release" variant="ghost" onAction={() => actions.release(pickup.id)} confirm="Release this story?">
              Release
            </ActionButton>
          )}
        </div>
      </section>

      {can.editStatus && pickup && (
        <section aria-labelledby="progress" className="flex flex-col gap-3">
          <h2 id="progress" className="text-lg font-semibold tracking-tight">
            Progress
          </h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Status">
            {PICKUP_STATUSES.map((s) => (
              <ActionButton
                key={s}
                testId={`status-${s}`}
                onAction={() => actions.setStatus(pickup.id, s)}
                confirm={s === "posted" ? "Mark as posted? Posted stories can't be released or changed." : undefined}
                variant={pickup.status === s ? "primary" : "secondary"}
                pressed={pickup.status === s}
              >
                {STATUS_LABEL[s]}
              </ActionButton>
            ))}
          </div>
        </section>
      )}

      {pickup && (can.editLinks || Object.keys(pickup.platformLinks).length > 0) && (
        <section aria-labelledby="links" className="flex flex-col gap-3">
          <h2 id="links" className="text-lg font-semibold tracking-tight">
            Posted links
          </h2>
          {PLATFORMS.map((p) =>
            can.editLinks ? (
              <label key={p} className="flex flex-col gap-1 text-sm font-medium">
                {PLATFORM_LABEL[p]}
                <input
                  type="url"
                  inputMode="url"
                  placeholder="https://"
                  data-testid={`link-${p}`}
                  value={links[p] ?? ""}
                  onChange={(e) => setLinks({ ...links, [p]: e.target.value })}
                  className={field}
                />
              </label>
            ) : (
              pickup.platformLinks[p] && (
                <a key={p} href={pickup.platformLinks[p]} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-medium text-blue-ink hover:underline">
                  {PLATFORM_LABEL[p]}
                </a>
              )
            ),
          )}
          {can.editLinks && (
            <ActionButton testId="save-links" variant="primary" onAction={() => actions.setLinks(pickup.id, links)}>
              Save links
            </ActionButton>
          )}
        </section>
      )}

      {view.viewer.isSocial && (
        <section aria-labelledby="social-tools" className="flex flex-col gap-3 rounded-2xl border border-line p-4">
          <Kicker>Social team only</Kicker>
          <h2 id="social-tools" className="sr-only">
            Social team
          </h2>
          <div className="flex flex-wrap gap-2">
            <ActionButton testId="tone-light" onAction={() => actions.setTone(card.storyId, "light")}>
              Mark light
            </ActionButton>
            <ActionButton testId="tone-serious" onAction={() => actions.setTone(card.storyId, "serious")}>
              Mark serious
            </ActionButton>
          </div>
          {can.reassign && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-1 flex-col gap-1 text-sm font-medium">
                Reassign to
                <select data-testid="reassign-select" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)} className={field}>
                  <option value="">Choose a person</option>
                  {view.reassignOptions.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
              <ActionButton testId="reassign" onAction={async () => (reassignTo ? actions.reassign(card.storyId, reassignTo) : { ok: false, error: "invalid_input" })}>
                Reassign
              </ActionButton>
            </div>
          )}
        </section>
      )}

      {view.guideLinks.length > 0 && (
        <section aria-labelledby="guide" className="flex flex-col gap-2">
          <h2 id="guide" className="text-lg font-semibold tracking-tight">
            From the guide
          </h2>
          {view.guideLinks.map((g) => (
            <Link key={g.slug} href={`/guide/${g.slug}`} className="inline-flex min-h-11 items-center font-medium text-blue-ink hover:underline">
              {g.title}
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
