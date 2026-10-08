"use client";
import Link from "next/link";
import { useState } from "react";
import { PLATFORM_LABEL, STATUS_LABEL } from "@/lib/messages";
import { PICKUP_STATUSES, PLATFORMS, type PlatformLinks } from "@/lib/types";
import type { StoryActions, StoryView } from "@/lib/view-models";
import { ActionButton } from "./ActionButton";

export function StoryScreen({ view, actions }: { view: StoryView; actions: StoryActions }) {
  const { card, pickup, can } = view;
  const [links, setLinks] = useState<PlatformLinks>(pickup?.platformLinks ?? {});
  const [reassignTo, setReassignTo] = useState("");

  return (
    <div className="flex flex-col gap-5">
      <Link href="/today" className="text-sm">
        ← Today
      </Link>
      <header className="flex flex-col gap-1">
        {card.watchRank !== null && <span className="text-sm">Watch list #{card.watchRank}</span>}
        <h1 className="text-xl font-semibold">{card.title}</h1>
        {card.angle && <p>Angle: {card.angle}</p>}
        <p className="text-sm">
          {card.tone ? `${card.tone === "light" ? "Light" : "Serious"} story` : "Tone not tagged yet"}
          {card.concurrents !== null && card.concurrents > 0 && ` · ${card.concurrents.toLocaleString()} reading now`}
        </p>
        {card.url && (
          <a href={card.url} target="_blank" rel="noreferrer" data-testid="story-url">
            Open the published story
          </a>
        )}
      </header>

      <section aria-labelledby="who" className="flex flex-col gap-2">
        <h2 id="who" className="font-semibold">
          Who&apos;s on it
        </h2>
        {!pickup && <p>Nobody yet.</p>}
        {pickup && (
          <p data-testid="owner">
            {pickup.isMine ? "You" : pickup.ownerName} · {STATUS_LABEL[pickup.status]}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {can.claim && (
            <ActionButton testId="claim" onAction={() => actions.claim(card.storyId)}>
              I&apos;ll take it
            </ActionButton>
          )}
          {can.release && pickup && (
            <ActionButton testId="release" onAction={() => actions.release(pickup.id)} confirm="Release this story?">
              Release
            </ActionButton>
          )}
        </div>
      </section>

      {can.editStatus && pickup && (
        <section aria-labelledby="progress" className="flex flex-col gap-2">
          <h2 id="progress" className="font-semibold">
            Progress
          </h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Status">
            {PICKUP_STATUSES.map((s) => (
              <ActionButton
                key={s}
                testId={`status-${s}`}
                onAction={() => actions.setStatus(pickup.id, s)}
                confirm={s === "posted" ? "Mark as posted? Posted stories can't be released or changed." : undefined}
                className={pickup.status === s ? "font-semibold" : ""}
              >
                {STATUS_LABEL[s]}
              </ActionButton>
            ))}
          </div>
        </section>
      )}

      {pickup && (can.editLinks || Object.keys(pickup.platformLinks).length > 0) && (
        <section aria-labelledby="links" className="flex flex-col gap-2">
          <h2 id="links" className="font-semibold">
            Posted links
          </h2>
          {PLATFORMS.map((p) =>
            can.editLinks ? (
              <label key={p} className="flex flex-col text-sm">
                {PLATFORM_LABEL[p]}
                <input
                  type="url"
                  inputMode="url"
                  placeholder="https://"
                  data-testid={`link-${p}`}
                  value={links[p] ?? ""}
                  onChange={(e) => setLinks({ ...links, [p]: e.target.value })}
                  className="min-h-11 w-full min-w-0 rounded border px-2"
                />
              </label>
            ) : (
              pickup.platformLinks[p] && (
                <a key={p} href={pickup.platformLinks[p]} target="_blank" rel="noreferrer">
                  {PLATFORM_LABEL[p]}
                </a>
              )
            ),
          )}
          {can.editLinks && (
            <ActionButton testId="save-links" onAction={() => actions.setLinks(pickup.id, links)}>
              Save links
            </ActionButton>
          )}
        </section>
      )}

      {view.viewer.isSocial && (
        <section aria-labelledby="social-tools" className="flex flex-col gap-2">
          <h2 id="social-tools" className="font-semibold">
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
              <label className="flex flex-col text-sm">
                Reassign to
                <select data-testid="reassign-select" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)} className="min-h-11 w-full min-w-0 rounded border px-2">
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
        <section aria-labelledby="guide" className="flex flex-col gap-1">
          <h2 id="guide" className="font-semibold">
            From the guide
          </h2>
          {view.guideLinks.map((g) => (
            <Link key={g.slug} href={`/guide/${g.slug}`}>
              {g.title}
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
