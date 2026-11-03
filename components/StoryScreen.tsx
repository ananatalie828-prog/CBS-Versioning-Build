"use client";
import { ArrowLeft, Check, ChevronRight, ExternalLink, PenLine, Video } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PLATFORM_LABEL, STATUS_LABEL } from "@/lib/messages";
import { PICKUP_STATUSES, PLATFORMS, type PlatformLinks } from "@/lib/types";
import type { StoryActions, StoryView } from "@/lib/view-models";
import { ActionButton } from "./ActionButton";
import { PLATFORM_URL } from "@/lib/destinations";
import { BrollButton } from "./BrollButton";
import { DestinationLink } from "./LinkedText";
import { ReminderToast } from "./ReminderToast";
import { usePieceProgress } from "./usePieceProgress";
import { Avatar, field, Kicker, Pill } from "./ui";

export function StoryScreen({ view, actions }: { view: StoryView; actions: StoryActions }) {
  const { card, pickup, can } = view;
  const [links, setLinks] = useState<PlatformLinks>(pickup?.platformLinks ?? {});
  const [assignTo, setAssignTo] = useState("");
  const working = Boolean(pickup?.isMine && pickup.status !== "posted");
  const pieces = usePieceProgress(pickup?.isMine ? pickup.id : null);
  const platforms = [...new Set(view.suggested.map((a) => a.platform))];
  // An MSJ fills in links for the story's platforms; anyone else sees whatever was saved.
  const linkPlatforms = can.editLinks && platforms.length ? PLATFORMS.filter((p) => platforms.includes(p)) : PLATFORMS;
  const doneCount = view.pieces.filter((p) => pieces.done.includes(p.id)).length;

  return (
    <div className="flex flex-col gap-7">
      <Link href="/today" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink">
        <ArrowLeft aria-hidden size={16} />
        Today
      </Link>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5">
          {pickup?.isMine && <Pill tone="dark">Your story</Pill>}
          <Pill tone={card.watchRank !== null ? "green" : "neutral"}>{card.watchRank !== null ? "Editorial meeting" : "Chartbeat"}</Pill>
          <Pill tone={card.tone === "light" ? "amber" : "neutral"}>{card.tone ? `${card.tone === "light" ? "Light" : "Serious"} story` : "Tone not tagged yet"}</Pill>
          {card.concurrents !== null && card.concurrents > 0 && <Pill>{card.concurrents.toLocaleString()} reading now</Pill>}
        </div>
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight text-balance">{card.title}</h1>
        {card.angle && <p className="text-ink-2">Angle: {card.angle}</p>}
        <p data-testid="owner" className="flex items-center gap-2 text-sm text-ink-2">
          {pickup ? (
            <>
              <Avatar name={pickup.isMine ? view.viewer.name : pickup.ownerName} size={24} />
              <span>
                Assigned to <span className="font-semibold text-ink">{pickup.isMine ? "you" : pickup.ownerName}</span> · {STATUS_LABEL[pickup.status]}
              </span>
            </>
          ) : (
            "Not assigned yet"
          )}
        </p>
        {card.url && (
          <a href={card.url} target="_blank" rel="noreferrer" data-testid="story-url" className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-full bg-surface-2 px-4 text-sm font-semibold hover:bg-line">
            Published story <ExternalLink aria-hidden size={14} />
          </a>
        )}
      </header>

      {working && <ReminderToast storyId={card.storyId} title="Record a vertical shot" body="Hold the phone upright: 10–15 seconds on location, a quick stand-up, and a 20-second selfie debrief." />}

      {platforms.length > 0 && (
        <section aria-labelledby="where" className="flex flex-col gap-3" data-testid="suggested-accounts">
          <div>
            <Kicker tone="blue">Step 1</Kicker>
            <h2 id="where" className="text-lg font-semibold tracking-tight">
              Where this story goes
            </h2>
            <p className="text-sm text-ink-2">From the station&apos;s posting rules for this kind of story.</p>
          </div>
          <ul className="overflow-hidden rounded-2xl bg-surface">
            {view.suggested.map((a, i) => {
              const url = pickup?.platformLinks[a.platform];
              return (
                <li key={a.id} className={`flex items-start gap-3 px-4 py-3 ${i > 0 ? "border-t border-line" : ""}`}>
                  {url ? <Check aria-hidden size={20} className="mt-0.5 shrink-0 text-green" /> : <span aria-hidden className="mt-0.5 size-5 shrink-0 rounded-full border-2 border-line-strong" />}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <DestinationLink dest={{ href: PLATFORM_URL[a.platform], external: true }} className="text-ink">
                        {a.label}
                      </DestinationLink>
                      <Pill tone={a.owner === "station" ? "neutral" : "green"}>{a.owner === "station" ? "Producer looks first" : "Your account"}</Pill>
                      {a.collab && <Pill tone="blue">Collab post</Pill>}
                    </div>
                    {a.collab && <span className="text-sm text-ink">One post for both profiles: the station posts it and adds you as a collaborator. Accept the invite on your phone.</span>}
                    <span className="text-sm text-ink-2">{a.why}</span>
                  </div>
                  {url && (
                    <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-10 shrink-0 items-center gap-1 text-sm font-semibold text-blue-ink hover:underline">
                      View <ExternalLink aria-hidden size={13} />
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {view.pieces.length > 0 && (
        <section aria-labelledby="make" className="flex flex-col gap-3" data-testid="pieces">
          <div className="flex items-end justify-between gap-2">
            <div>
              <Kicker tone="blue">Step 2</Kicker>
              <h2 id="make" className="text-lg font-semibold tracking-tight">
                What to make
              </h2>
              <p className="text-sm text-ink-2">Tap a piece for best practices and a prompt that writes it from your script.</p>
            </div>
            {pickup?.isMine && (
              <span className="shrink-0 text-sm font-semibold text-ink-2 tabular-nums">
                {doneCount}/{view.pieces.length} done
              </span>
            )}
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {view.pieces.map((p) => {
              const done = pieces.done.includes(p.id);
              const Icon = p.kind === "film" ? Video : PenLine;
              return (
                <li key={p.id}>
                  <Link
                    href={`/story/${card.storyId}/make/${p.id}`}
                    data-testid={`piece-${p.id}`}
                    className={`group flex h-full items-start gap-3 rounded-2xl p-4 transition-colors duration-200 ${done ? "bg-green-soft" : "bg-surface hover:bg-surface-2"}`}
                  >
                    <span className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full ${done ? "bg-green text-white" : p.kind === "film" ? "bg-red-soft text-red" : "bg-blue-soft text-blue-ink"}`}>
                      {done ? <Check aria-hidden size={20} strokeWidth={2.5} /> : <Icon aria-hidden size={20} />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="font-semibold">
                        {p.label}
                        {done && <span className="sr-only"> (done)</span>}
                      </span>
                      <span className="text-sm text-ink-2">{p.summary}</span>
                      <span className="text-xs text-ink-3">{p.platforms.map((x) => PLATFORM_LABEL[x]).join(" · ")}</span>
                    </span>
                    <ChevronRight aria-hidden size={18} className="mt-2.5 shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {can.editStatus && pickup && (
        <section aria-labelledby="progress" className="flex flex-col gap-3">
          <div>
            <Kicker tone="blue">Step 3</Kicker>
            <h2 id="progress" className="text-lg font-semibold tracking-tight">
              Status
            </h2>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Status">
            {PICKUP_STATUSES.map((s) => (
              <ActionButton
                key={s}
                testId={`status-${s}`}
                onAction={() => actions.setStatus(pickup.id, s)}
                confirm={s === "posted" ? "Mark as posted? Posted stories can't be changed." : undefined}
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
          <div>
            <h2 id="links" className="text-lg font-semibold tracking-tight">
              Posted links
            </h2>
            {can.editLinks && <p className="text-sm text-ink-2">Optional. Paste a link once it&apos;s live so the social team can see it.</p>}
          </div>
          {linkPlatforms.map((p) =>
            can.editLinks ? (
              <label key={p} className="flex flex-col gap-1 text-sm font-medium">
                {PLATFORM_LABEL[p]}
                <input type="url" inputMode="url" placeholder="https://" data-testid={`link-${p}`} value={links[p] ?? ""} onChange={(e) => setLinks({ ...links, [p]: e.target.value })} className={field} />
              </label>
            ) : (
              pickup.platformLinks[p] && (
                <a key={p} href={pickup.platformLinks[p]} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-medium text-blue-ink hover:underline">
                  {PLATFORM_LABEL[p]} <ExternalLink aria-hidden size={13} />
                </a>
              )
            ),
          )}
          {can.editLinks && (
            <ActionButton testId="save-links" variant="primary" onAction={() => actions.setLinks(pickup.id, links)} className="self-start">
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
          {can.reassign && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-medium">
                {pickup ? "Reassign to" : "Assign to"}
                <select data-testid="reassign-select" value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className={field}>
                  <option value="">Choose an MSJ</option>
                  {view.reassignOptions.map((o) => (
                    <option key={o.id} value={o.id} disabled={o.full}>
                      {o.name}
                      {o.full ? " (has 2 today)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <ActionButton testId="reassign" variant="primary" onAction={async () => (assignTo ? actions.reassign(card.storyId, assignTo) : { ok: false, error: "invalid_input" })}>
                {pickup ? "Reassign" : "Assign"}
              </ActionButton>
              {can.release && pickup && (
                <ActionButton testId="release" variant="ghost" onAction={() => actions.release(pickup.id)} confirm="Unassign this story?">
                  Unassign
                </ActionButton>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <ActionButton testId="tone-light" onAction={() => actions.setTone(card.storyId, "light")}>
              Mark light
            </ActionButton>
            <ActionButton testId="tone-serious" onAction={() => actions.setTone(card.storyId, "serious")}>
              Mark serious
            </ActionButton>
          </div>
        </section>
      )}

      {view.guideLinks.length > 0 && (
        <section aria-labelledby="guide" className="flex flex-col gap-1">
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

      {view.viewer.role === "msj" && (
        <div className="flex flex-col gap-2 border-t border-line pt-6">
          <BrollButton storyId={card.storyId} storyTitle={card.title} onSend={actions.flagBroll} />
        </div>
      )}
    </div>
  );
}
