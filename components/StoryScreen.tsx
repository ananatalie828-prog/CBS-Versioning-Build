"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PLATFORM_LABEL, STATUS_LABEL } from "@/lib/messages";
import { buildSteps } from "@/lib/posting-steps";
import { PICKUP_STATUSES, PLATFORMS, type ActionResult, type Platform, type PlatformLinks } from "@/lib/types";
import type { PlatformDraftVM, StoryActions, StoryView } from "@/lib/view-models";
import { ArrowLeft, Check, ExternalLink, ListChecks, PenLine } from "lucide-react";
import { ActionButton } from "./ActionButton";
import { ReminderToast } from "./ReminderToast";
import { StepGuide, useStepProgress } from "./StepGuide";
import { Avatar, btn, field, Kicker, Pill } from "./ui";

type Version = (script: string, platforms: Platform[]) => Promise<ActionResult<{ drafts: PlatformDraftVM[]; remaining: number }>>;
const SEEN = (id: string) => `msjhub:guide-opened:${id}`;

export function StoryScreen({ view, actions, onVersion }: { view: StoryView; actions: StoryActions; onVersion?: Version }) {
  const { card, pickup, can } = view;
  const [links, setLinks] = useState<PlatformLinks>(pickup?.platformLinks ?? {});
  const [reassignTo, setReassignTo] = useState("");
  const working = Boolean(pickup?.isMine && pickup.status !== "posted");
  const [guideOpen, setGuideOpen] = useState(false);
  const totalSteps = buildSteps(view.suggested).length;
  const stepProgress = useStepProgress(pickup?.id ?? "none", totalSteps);
  const stepState = stepProgress.state;

  // The step-by-step pops up the first time an MSJ opens their assignment.
  useEffect(() => {
    if (!working || !pickup) return;
    let seen = false;
    try {
      seen = localStorage.getItem(SEEN(pickup.id)) === "1";
    } catch {
      /* storage blocked: still open it */
    }
    if (seen) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(SEEN(pickup.id), "1");
      } catch {
        /* ignore */
      }
      setGuideOpen(true);
    }, 1200);
    return () => clearTimeout(t);
  }, [working, pickup]);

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
            <Link href="/write" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface-2 px-4 text-sm font-semibold hover:bg-line">
              <PenLine aria-hidden size={16} /> Open Write
            </Link>
          )}
        </div>
      </header>

      {working && pickup && (
        <>
          <ReminderToast storyId={card.storyId} title="Record a vertical shot" body="Hold the phone upright: 10–15 seconds on location, a quick stand-up, and a 20-second selfie debrief." />
          <section aria-labelledby="assignment" className="flex flex-col gap-3 rounded-2xl bg-blue-soft/60 p-4 ring-1 ring-blue/20" data-testid="assignment">
            <div className="flex items-center justify-between gap-2">
              <h2 id="assignment" className="text-lg font-semibold tracking-tight">
                Your assignment
              </h2>
              <Pill tone="blue">{STATUS_LABEL[pickup.status]}</Pill>
            </div>
            <p className="text-sm text-ink-2">
              Social is part of the story, not an extra. The hub walks you through it: shoot, script, drafts, vertical cut, then each account below.
            </p>
            <div className="flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-bg" aria-hidden>
                <div className="h-full rounded-full bg-blue transition-[width] duration-300" style={{ width: `${Math.round((stepState.done.length / totalSteps) * 100)}%` }} />
              </div>
              <span className="text-xs font-semibold text-ink-2 tabular-nums">
                {stepState.done.length}/{totalSteps} steps
              </span>
            </div>
            <button type="button" onClick={() => setGuideOpen(true)} className={`${btn.base} ${btn.primary} self-start`} data-testid="open-guide">
              <ListChecks aria-hidden size={18} />
              {stepState.done.length === 0 ? "Start step-by-step" : `Continue: step ${stepState.current + 1} of ${totalSteps}`}
            </button>
          </section>
          <StepGuide
            open={guideOpen}
            onClose={() => setGuideOpen(false)}
            storyTitle={card.title}
            pickup={pickup}
            suggested={view.suggested}
            aiEnabled={view.aiEnabled}
            onVersion={onVersion}
            setLinks={actions.setLinks}
            setStatus={actions.setStatus}
            progress={stepProgress}
          />
        </>
      )}

      {view.suggested.length > 0 && (
        <section aria-labelledby="accounts" className="flex flex-col gap-3" data-testid="suggested-accounts">
          <div>
            <h2 id="accounts" className="text-lg font-semibold tracking-tight">
              Post to these accounts
            </h2>
            <p className="text-sm text-ink-2">Suggested by the station&apos;s posting rules for this kind of story.</p>
          </div>
          <ul className="overflow-hidden rounded-2xl bg-surface">
            {view.suggested.map((a, i) => {
              const url = pickup?.platformLinks[a.platform];
              return (
                <li key={a.id} className={`flex items-start gap-3 px-4 py-3 ${i > 0 ? "border-t border-line" : ""}`}>
                  {url ? (
                    <Check aria-hidden size={20} className="mt-0.5 shrink-0 text-green" />
                  ) : (
                    <span aria-hidden className="mt-0.5 size-5 shrink-0 rounded-full border-2 border-line-strong" />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{a.label}</span>
                      <Pill tone={a.owner === "station" ? "neutral" : "green"}>{a.owner === "station" ? "Producer looks first" : "Yours"}</Pill>
                    </div>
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

      <section aria-labelledby="who" className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
        <h2 id="who" className="text-lg font-semibold tracking-tight">
          Assigned to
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
