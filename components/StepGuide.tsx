"use client";
import { ArrowLeft, ArrowRight, BookOpen, Check, Clapperboard, ExternalLink, FileText, LoaderCircle, PartyPopper, Send, Sparkles, Video, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { errorMessage, PLATFORM_LABEL } from "@/lib/messages";
import { buildSteps, type PostingStep, type StepKind } from "@/lib/posting-steps";
import type { ActionResult, PickupStatus, Platform, PlatformLinks } from "@/lib/types";
import type { PlatformDraftVM, SuggestedAccountVM } from "@/lib/view-models";
import { btn, field, Notice, Pill } from "./ui";
import { CopyButton, DraftCard } from "./WriteScreen";

type Version = (script: string, platforms: Platform[]) => Promise<ActionResult<{ drafts: PlatformDraftVM[]; remaining: number }>>;

const ICON: Record<StepKind, LucideIcon> = { shoot: Video, script: FileText, draft: Sparkles, video: Clapperboard, post: Send, wrap: PartyPopper };
const KEY = (pickupId: string) => `msjhub:steps:${pickupId}`;

interface Saved {
  current: number;
  done: string[];
}

export function useStepProgress(pickupId: string, total: number) {
  const [state, setState] = useState<Saved>({ current: 0, done: [] });
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY(pickupId));
      // localStorage only exists after hydration, so this has to run in an effect.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setState(JSON.parse(raw) as Saved);
    } catch {
      /* fresh start */
    }
    setLoaded(true);
  }, [pickupId]);
  const save = (next: Saved) => {
    const clamped = { ...next, current: Math.max(0, Math.min(total - 1, next.current)) };
    setState(clamped);
    try {
      localStorage.setItem(KEY(pickupId), JSON.stringify(clamped));
    } catch {
      /* ignore */
    }
  };
  return { state, save, loaded };
}

export function StepGuide({
  open,
  onClose,
  storyTitle,
  pickup,
  suggested,
  aiEnabled,
  onVersion,
  setLinks,
  setStatus,
  progress,
}: {
  progress: ReturnType<typeof useStepProgress>;
  open: boolean;
  onClose: () => void;
  storyTitle: string;
  pickup: { id: string; status: PickupStatus; platformLinks: PlatformLinks };
  suggested: SuggestedAccountVM[];
  aiEnabled: boolean;
  onVersion?: Version;
  setLinks: (pickupId: string, links: PlatformLinks) => Promise<ActionResult>;
  setStatus: (pickupId: string, status: PickupStatus) => Promise<ActionResult>;
}) {
  const steps = useMemo(() => buildSteps(suggested), [suggested]);
  const { state, save } = progress;
  const ref = useRef<HTMLDialogElement>(null);
  const [drafts, setDrafts] = useState<PlatformDraftVM[]>([]);
  const step = steps[state.current]!;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const go = (i: number) => save({ ...state, current: i });
  const completeAndNext = () => {
    const done = state.done.includes(step.id) ? state.done : [...state.done, step.id];
    save({ current: Math.min(steps.length - 1, state.current + 1), done });
    // Moving past the drafting step means the story is being edited.
    if (step.kind === "draft" && pickup.status === "picked_up") void setStatus(pickup.id, "editing");
  };
  const Icon = ICON[step.kind];
  const pct = Math.round(((state.current + 1) / steps.length) * 100);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="step-title"
      data-testid="step-guide"
      className="sheet m-0 mt-auto w-full max-w-none rounded-t-3xl bg-bg p-0 text-ink shadow-card sm:m-auto sm:max-w-xl sm:rounded-3xl"
    >
      <div className="flex max-h-[88dvh] flex-col">
        <header className="flex flex-col gap-3 border-b border-line px-5 pt-4 pb-3">
          <div aria-hidden className="mx-auto h-1 w-10 rounded-full bg-line-strong sm:hidden" />
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-blue">
                Step {state.current + 1} of {steps.length}
              </p>
              <p className="truncate text-sm text-ink-2">{storyTitle}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close step-by-step" className="-mt-1 -mr-2 inline-flex size-11 items-center justify-center rounded-full text-ink-2 hover:bg-surface">
              <X aria-hidden size={20} />
            </button>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <div className="h-full rounded-full bg-blue transition-[width] duration-300" style={{ width: `${pct}%` }} />
          </div>
          <ol className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Steps">
            {steps.map((s, i) => {
              const done = state.done.includes(s.id);
              const active = i === state.current;
              return (
                <li key={s.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-current={active ? "step" : undefined}
                    aria-label={`${s.title}${done ? " (done)" : ""}`}
                    className={`inline-flex size-9 items-center justify-center rounded-full text-xs font-bold transition-colors duration-200 ${
                      active ? "bg-blue text-white" : done ? "bg-green-soft text-green" : "bg-surface-2 text-ink-2 hover:bg-line"
                    }`}
                  >
                    {done && !active ? <Check aria-hidden size={14} strokeWidth={3} /> : i + 1}
                  </button>
                </li>
              );
            })}
          </ol>
        </header>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-5">
          <div className="flex items-start gap-3">
            <span className={`inline-flex size-11 shrink-0 items-center justify-center rounded-2xl ${step.kind === "shoot" ? "bg-red-soft text-red" : "bg-blue-soft text-blue-ink"}`}>
              <Icon aria-hidden size={22} />
            </span>
            <div className="min-w-0">
              <h2 id="step-title" className="text-xl leading-tight font-bold tracking-tight">
                {step.title}
              </h2>
              {step.account && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <Pill tone="blue">{PLATFORM_LABEL[step.account.platform]}</Pill>
                  <Pill tone={step.account.owner === "station" ? "neutral" : "green"}>{step.account.owner === "station" ? "Station account" : "Your account"}</Pill>
                </div>
              )}
            </div>
          </div>
          <p className="text-ink-2">{step.lead}</p>
          <ol className="flex flex-col gap-2">
            {step.bullets.map((b, i) => (
              <li key={b} className="flex gap-3 rounded-xl bg-surface px-3 py-2.5">
                <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-bg text-xs font-bold text-ink-2">{i + 1}</span>
                <span>{b}</span>
              </li>
            ))}
          </ol>

          {step.kind === "draft" && <DraftStep aiEnabled={aiEnabled} onVersion={onVersion} platforms={[...new Set(suggested.map((a) => a.platform))]} drafts={drafts} setDrafts={setDrafts} />}
          {step.kind === "post" && step.account && (
            <PostStep key={step.id} step={step} pickupId={pickup.id} links={pickup.platformLinks} draft={drafts.find((d) => d.platform === step.account!.platform)} setLinks={setLinks} />
          )}
          {step.kind === "wrap" && <WrapStep suggested={suggested} pickup={pickup} setStatus={setStatus} onClose={onClose} />}

          <div className="flex flex-wrap gap-2 text-sm">
            {step.guideSlug && (
              <Link href={`/guide/${step.guideSlug}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 font-semibold text-blue-ink hover:bg-blue-soft">
                <BookOpen aria-hidden size={15} /> Open the guide
              </Link>
            )}
            {step.tool && (
              <Link href="/tools" className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 font-semibold text-blue-ink hover:bg-blue-soft">
                <ExternalLink aria-hidden size={15} /> {step.tool.note}
              </Link>
            )}
          </div>
        </div>

        <footer className="flex items-center gap-2 border-t border-line px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => go(state.current - 1)} disabled={state.current === 0} className={`${btn.base} ${btn.secondary}`}>
            <ArrowLeft aria-hidden size={18} /> Back
          </button>
          {step.kind !== "wrap" && (
            <button type="button" onClick={completeAndNext} className={`${btn.base} ${btn.primary} ml-auto`} data-testid="step-next">
              {step.kind === "shoot" ? "Shot it" : "Done"} <ArrowRight aria-hidden size={18} />
            </button>
          )}
        </footer>
      </div>
    </dialog>
  );
}

function DraftStep({
  aiEnabled,
  onVersion,
  platforms,
  drafts,
  setDrafts,
}: {
  aiEnabled: boolean;
  onVersion?: Version;
  platforms: Platform[];
  drafts: PlatformDraftVM[];
  setDrafts: (d: PlatformDraftVM[]) => void;
}) {
  const [script, setScript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!aiEnabled || !onVersion) return <Notice>AI drafting isn&apos;t set up yet. Write each version from your script, then continue.</Notice>;
  return (
    <div className="flex flex-col gap-3">
      <label htmlFor="guide-script" className="text-sm font-semibold">
        Approved script
      </label>
      <textarea
        id="guide-script"
        rows={6}
        value={script}
        onChange={(e) => setScript(e.target.value)}
        placeholder="Paste the script as it aired, including soundbites."
        className="w-full min-w-0 rounded-2xl border border-line-strong bg-bg px-4 py-3 text-base leading-relaxed transition-colors duration-200 placeholder:text-ink-3 focus:border-blue focus:outline-none"
      />
      <button
        type="button"
        disabled={script.trim().length < 40 || pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await onVersion(script, platforms);
            if (r.ok) setDrafts(r.data.drafts);
            else setError(errorMessage(r));
          })
        }
        className={`${btn.base} ${btn.primary} self-start`}
      >
        {pending ? <LoaderCircle aria-hidden size={18} className="animate-spin" /> : <Sparkles aria-hidden size={18} />}
        {pending ? "Drafting…" : `Draft for ${platforms.map((p) => PLATFORM_LABEL[p]).join(", ")}`}
      </button>
      {error && (
        <Notice tone="red" role="alert">
          {error}
        </Notice>
      )}
      {drafts.map((d) => (
        <DraftCard key={d.platform} draft={d} />
      ))}
    </div>
  );
}

function PostStep({
  step,
  pickupId,
  links,
  draft,
  setLinks,
}: {
  step: PostingStep;
  pickupId: string;
  links: PlatformLinks;
  draft?: PlatformDraftVM;
  setLinks: (pickupId: string, links: PlatformLinks) => Promise<ActionResult>;
}) {
  const platform = step.account!.platform;
  const [url, setUrl] = useState(links[platform] ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      {draft?.caption && (
        <div className="flex flex-col gap-1 rounded-2xl border border-line p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[0.6875rem] font-bold tracking-[0.08em] text-ink-3 uppercase">Your caption draft</p>
            <CopyButton text={draft.caption} label={`Copy ${PLATFORM_LABEL[platform]} caption`} />
          </div>
          <p className="whitespace-pre-wrap">{draft.caption}</p>
        </div>
      )}
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Paste the {PLATFORM_LABEL[platform]} link once it&apos;s live
        <div className="flex gap-2">
          <input type="url" inputMode="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} className={field} data-testid={`guide-link-${platform}`} />
          <button
            type="button"
            disabled={!url.trim() || pending}
            onClick={() =>
              start(async () => {
                const r = await setLinks(pickupId, { ...links, [platform]: url.trim() });
                setMsg(r.ok ? { ok: true, text: "Saved. The social team can see it." } : { ok: false, text: errorMessage(r) });
              })
            }
            className={`${btn.base} ${btn.secondary} shrink-0`}
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </label>
      {msg && (
        <Notice tone={msg.ok ? "blue" : "red"} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </Notice>
      )}
    </div>
  );
}

function WrapStep({
  suggested,
  pickup,
  setStatus,
  onClose,
}: {
  suggested: SuggestedAccountVM[];
  pickup: { id: string; status: PickupStatus; platformLinks: PlatformLinks };
  setStatus: (pickupId: string, status: PickupStatus) => Promise<ActionResult>;
  onClose: () => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const platforms = [...new Set(suggested.map((a) => a.platform))];
  const missing = platforms.filter((p) => !pickup.platformLinks[p]);
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-1.5">
        {platforms.map((p) => (
          <li key={p} className="flex items-center gap-2">
            {pickup.platformLinks[p] ? <Check aria-hidden size={18} className="text-green" /> : <span aria-hidden className="size-[18px] rounded-full border-2 border-line-strong" />}
            <span className={pickup.platformLinks[p] ? "" : "text-ink-2"}>{PLATFORM_LABEL[p]}</span>
            <span className="sr-only">{pickup.platformLinks[p] ? "posted" : "no link yet"}</span>
          </li>
        ))}
      </ul>
      {pickup.status === "posted" ? (
        <Notice tone="blue">This story is marked posted. Nice work.</Notice>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (missing.length && !window.confirm(`No link yet for ${missing.map((p) => PLATFORM_LABEL[p]).join(", ")}. Mark posted anyway?`)) return;
            start(async () => {
              const r = await setStatus(pickup.id, "posted");
              if (r.ok) onClose();
              else setError(errorMessage(r));
            });
          }}
          className={`${btn.base} ${btn.primary} self-start`}
          data-testid="guide-mark-posted"
        >
          <Check aria-hidden size={18} /> Mark story posted
        </button>
      )}
      {error && (
        <Notice tone="red" role="alert">
          {error}
        </Notice>
      )}
    </div>
  );
}
