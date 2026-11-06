"use client";
import { ArrowLeft, Check, Clipboard, LoaderCircle, Sparkles, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { errorMessage, PLATFORM_LABEL } from "@/lib/messages";
import { SCRIPT_PLACEHOLDER } from "@/lib/pieces";
import type { ActionResult, Platform, Tone } from "@/lib/types";
import type { PieceView } from "@/lib/view-models";
import { PLATFORM_URL, toolDestination } from "@/lib/destinations";
import { DestinationLink, LinkedText } from "./LinkedText";
import { usePieceProgress } from "./usePieceProgress";
import { btn, field, Kicker, Notice } from "./ui";
import { CopyButton } from "./WriteScreen";

type Draft = { text: string; checks: string[] };
export type PieceAction = (pieceId: string, platforms: Platform[], input: string, tone: Tone | null) => Promise<ActionResult<{ draft: Draft; remaining: number }>>;

/** One piece of media for one story: best practices, how to film it, and a prompt that drafts it. */
export function PieceScreen({ view, onDraft, initialDraft }: { view: PieceView; onDraft: PieceAction; initialDraft?: Draft }) {
  const { piece } = view;
  const [input, setInput] = useState(view.initialInput);
  const [draft, setDraft] = useState<Draft | null>(initialDraft ?? null);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const progress = usePieceProgress(view.progressKey);
  const done = progress.done.includes(piece.id);
  const prompt = piece.promptTemplate.replace(SCRIPT_PLACEHOLDER, input.trim() || SCRIPT_PLACEHOLDER);
  const film = piece.kind === "film";
  const tooShort = input.trim().length < 40;

  return (
    <div className="flex flex-col gap-7">
      <Link href={view.backHref} className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink">
        <ArrowLeft aria-hidden size={16} />
        Back to the story
      </Link>

      <header className="flex flex-col gap-2">
        <Kicker tone="blue">{view.storyTitle}</Kicker>
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">{piece.label}</h1>
        <p className="text-ink-2">{piece.summary}</p>
        <ul className="flex flex-wrap gap-1.5" aria-label="For">
          {piece.platforms.map((p) => (
            <li key={p}>
              <a
                href={PLATFORM_URL[p]}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-8 items-center gap-1 rounded-full bg-surface-2 px-3 text-xs font-semibold text-blue-ink transition-colors duration-200 hover:bg-blue-soft"
              >
                {PLATFORM_LABEL[p]}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      </header>

      <section aria-labelledby="best" className="flex flex-col gap-3">
        <h2 id="best" className="text-lg font-semibold tracking-tight">
          Best practices
        </h2>
        <ul className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
          {piece.bestPractices.map((b) => (
            <li key={b} className="flex gap-2.5 text-[0.9375rem]">
              <Check aria-hidden size={18} className="mt-0.5 shrink-0 text-green" />
              <span>
                <LinkedText text={b} />
              </span>
            </li>
          ))}
        </ul>
        {view.hookStyles.length > 0 && (
          <div className="flex flex-col gap-2" data-testid="hook-styles">
            <p className="text-sm font-semibold">
              Hook styles for a {view.tone === "light" ? "light" : "serious"} story
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {view.hookStyles.map((h) => (
                <li key={h} className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-ink-2">
                  {h}
                </li>
              ))}
            </ul>
            {view.tone !== "light" && <p className="text-xs text-ink-3">Curiosity gaps, contrarian and playful openings are left out for serious stories.</p>}
          </div>
        )}
      </section>

      {film && piece.filmSteps.length > 0 && (
        <section aria-labelledby="film" className="flex flex-col gap-3" data-testid="film-steps">
          <h2 id="film" className="text-lg font-semibold tracking-tight">
            How to film it
          </h2>
          <ol className="flex flex-col gap-3">
            {piece.filmSteps.map((s, i) => (
              <li key={s} className="flex gap-3">
                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-blue text-sm font-bold text-white">{i + 1}</span>
                <span className="pt-0.5">
                  <LinkedText text={s} />
                </span>
              </li>
            ))}
          </ol>
          {piece.tools.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">
              Open:
              {piece.tools.map((t) => (
                <DestinationLink key={t} dest={toolDestination(t)}>
                  {t}
                </DestinationLink>
              ))}
            </p>
          )}
        </section>
      )}

      <section aria-labelledby="draft" className="flex flex-col gap-3 rounded-2xl bg-blue-soft/50 p-4 ring-1 ring-blue/15" data-testid="piece-prompt">
        <div>
          <h2 id="draft" className="text-lg font-semibold tracking-tight">
            {film ? "Plan the shoot from your script" : "Get it written"}
          </h2>
          <p className="text-sm text-ink-2">
            {film ? "Paste your script and the hub turns it into a shot-by-shot plan with on-screen text." : "Paste your script and the hub drafts it. You edit every word before it posts."}
          </p>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {piece.inputHint}
          <textarea data-testid="piece-input" rows={7} maxLength={view.maxChars} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Paste here…" className={`${field} bg-bg py-2`} />
        </label>
        <Notice tone="neutral">Only paste what&apos;s approved for air. No unaired notes or source names. If it involves victims, minors or sealed records, only paste it into a CBS-approved AI tool.</Notice>
        <div className="flex flex-wrap gap-2">
          {view.aiEnabled && (
            <button
              type="button"
              data-testid="piece-write"
              disabled={pending || tooShort}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const r = await onDraft(piece.id, piece.platforms, input, view.tone);
                  if (!r.ok) return setError(errorMessage(r));
                  setDraft(r.data.draft);
                  setRemaining(r.data.remaining);
                })
              }
              className={`${btn.base} ${btn.primary}`}
            >
              {pending ? <LoaderCircle aria-hidden size={16} className="animate-spin" /> : <Sparkles aria-hidden size={16} />}
              {pending ? "Writing…" : film ? "Make my shot plan" : `Write my ${piece.label.toLowerCase()}`}
            </button>
          )}
          <button
            type="button"
            data-testid="piece-copy-prompt"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(prompt);
                setCopiedPrompt(true);
                setTimeout(() => setCopiedPrompt(false), 1500);
              } catch {
                /* clipboard blocked: the prompt below is selectable */
              }
            }}
            className={`${btn.base} ${btn.secondary}`}
          >
            {copiedPrompt ? <Check aria-hidden size={16} /> : <Clipboard aria-hidden size={16} />}
            <span aria-live="polite">{copiedPrompt ? "Copied" : "Copy prompt"}</span>
          </button>
        </div>
        {view.aiEnabled && tooShort && input.length > 0 && <p className="text-xs text-ink-3">Paste a bit more: at least a couple of sentences.</p>}
        {!view.aiEnabled && <p className="text-sm text-ink-2">AI drafting isn&apos;t set up here yet. Copy the prompt into Claude or Scout instead.</p>}
        {error && (
          <p role="alert" className="text-sm text-red">
            {error}
          </p>
        )}
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer content-center font-semibold text-blue-ink">See the prompt</summary>
          <pre className="mt-2 max-h-80 overflow-auto rounded-xl bg-bg p-3 text-xs whitespace-pre-wrap">{prompt}</pre>
        </details>
      </section>

      {draft && (
        <section aria-labelledby="result" className="flex flex-col gap-3" data-testid="piece-result">
          <div className="flex items-center justify-between gap-2">
            <h2 id="result" className="text-lg font-semibold tracking-tight">
              Your draft
            </h2>
            <CopyButton text={draft.text} label={`Copy ${piece.label.toLowerCase()}`} />
          </div>
          <p className="rounded-2xl bg-surface p-4 whitespace-pre-wrap">{draft.text}</p>
          {draft.checks.length > 0 && (
            <div className="flex gap-2 rounded-xl bg-amber-soft px-3 py-2.5 text-sm text-amber-ink">
              <TriangleAlert aria-hidden size={16} className="mt-0.5 shrink-0" />
              <ul className="flex flex-col gap-1">
                {draft.checks.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-ink-3">A draft. Check every name, number and quote against your script.{remaining !== null ? ` ${remaining} AI requests left today.` : ""}</p>
        </section>
      )}

      <button
        type="button"
        data-testid="piece-done"
        aria-pressed={done}
        onClick={() => progress.toggle(piece.id)}
        className={`${btn.base} ${done ? "bg-green text-white hover:opacity-90" : btn.secondary} self-start`}
      >
        <Check aria-hidden size={18} />
        {done ? "Done" : "Mark this piece done"}
      </button>
    </div>
  );
}
