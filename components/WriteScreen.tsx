"use client";
import { Check, Copy, LoaderCircle, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { errorMessage, PLATFORM_LABEL } from "@/lib/messages";
import { PLATFORMS, type ActionResult, type Platform, type Tone } from "@/lib/types";
import type { PlatformDraftVM, WriteView } from "@/lib/view-models";
import { btn, EmptyState, Notice, PageHeader, Pill } from "./ui";

type Version = (script: string, platforms: Platform[], tone: Tone | null) => Promise<ActionResult<{ drafts: PlatformDraftVM[]; remaining: number }>>;

const MONETIZED: Platform[] = ["facebook", "youtube"];

export interface WriteState {
  script: string;
  platforms: Platform[];
  tone: Tone | null;
  drafts: PlatformDraftVM[];
}

/**
 * Approved script in, per-platform drafts out. The server stores nothing; the
 * open project keeps the script and drafts on this device (`onSave`), and the
 * journalist edits and posts.
 */
export function WriteScreen({
  view,
  onVersion,
  initialDrafts = [],
  initial,
  onSave,
}: {
  view: WriteView;
  onVersion: Version;
  initialDrafts?: PlatformDraftVM[];
  initial?: Partial<WriteState>;
  onSave?: (s: WriteState) => void;
}) {
  const [script, setScript] = useState(initial?.script ?? "");
  const [platforms, setPlatforms] = useState<Platform[]>(initial?.platforms ?? view.defaultPlatforms);
  const [tone, setTone] = useState<Tone | null>(initial?.tone ?? null);
  const [drafts, setDrafts] = useState<PlatformDraftVM[]>(initial?.drafts ?? initialDrafts);
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });
  // Saved only once something changes, so just opening Write doesn't pin today's script to it.
  const last = useRef(JSON.stringify({ script, platforms, tone, drafts }));
  useEffect(() => {
    const json = JSON.stringify({ script, platforms, tone, drafts });
    if (json === last.current) return;
    last.current = json;
    save.current?.({ script, platforms, tone, drafts });
  }, [script, platforms, tone, drafts]);
  const [remaining, setRemaining] = useState(Math.max(0, view.limit - view.usedToday));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const toggle = (p: Platform) => setPlatforms((all) => (all.includes(p) ? all.filter((x) => x !== p) : [...all, p]));
  const tooShort = script.trim().length < 40;

  const header = (
    <PageHeader
      eyebrow="Versioning skill"
      title="Write"
      subtitle="Paste the approved TV script. Get three hook options, a script and a caption for each platform. You keep the words: edit, check, then post."
    />
  );

  if (!view.enabled) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <div data-testid="write-disabled">
          <EmptyState title="Write isn't set up yet">It turns on once the Parley API key is added.</EmptyState>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {header}

      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (tooShort || platforms.length === 0 || pending) return;
          setError(null);
          start(async () => {
            const r = await onVersion(script, platforms, tone);
            if (r.ok) {
              setDrafts(r.data.drafts);
              setRemaining(r.data.remaining);
            } else {
              setError(errorMessage(r));
              if (r.error === "rate_limited") setRemaining(0);
            }
          });
        }}
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="script" className="text-sm font-semibold">
            Approved script or transcript
          </label>
          <textarea
            id="script"
            data-testid="write-script"
            value={script}
            maxLength={view.maxChars}
            rows={8}
            onChange={(e) => setScript(e.target.value)}
            placeholder="Paste the script as it aired, including soundbites."
            aria-describedby="script-help"
            className="w-full min-w-0 rounded-2xl border border-line-strong bg-bg px-4 py-3 text-base leading-relaxed text-ink transition-colors duration-200 placeholder:text-ink-3 focus:border-blue focus:outline-none"
          />
          <p id="script-help" className="flex justify-between gap-2 text-xs text-ink-2">
            <span>Aired or approved material only. No unaired plans or source names.</span>
            <span className="tabular-nums">
              {script.length.toLocaleString()}/{view.maxChars.toLocaleString()}
            </span>
          </p>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">Is it serious or light?</legend>
          <div role="radiogroup" aria-label="Tone" className="flex flex-wrap gap-2">
            {(["serious", "light"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={tone === t}
                data-testid={`write-tone-${t}`}
                onClick={() => setTone(t)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors duration-200 ${
                  tone === t ? "border-blue bg-blue-soft text-blue-ink" : "border-line-strong text-ink hover:bg-surface"
                }`}
              >
                {tone === t && <Check aria-hidden size={16} />}
                {t === "serious" ? "Serious" : "Light"}
              </button>
            ))}
          </div>
          <p className="text-xs text-ink-2">Serious stories get plain, fact-first hooks only. Light stories can also use curiosity, contrarian and playful openings.</p>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">Platforms</legend>
          <div className="flex flex-wrap gap-2">
            {PLATFORMS.map((p) => {
              const on = platforms.includes(p);
              return (
                <label
                  key={p}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors duration-200 ${
                    on ? "border-blue bg-blue-soft text-blue-ink" : "border-line-strong text-ink hover:bg-surface"
                  }`}
                >
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(p)} data-testid={`platform-${p}`} />
                  {on && <Check aria-hidden size={16} />}
                  {PLATFORM_LABEL[p]}
                  {MONETIZED.includes(p) && <span className="text-[0.6875rem] font-bold text-green">$</span>}
                </label>
              );
            })}
          </div>
          <p className="text-xs text-ink-2">
            <span className="font-bold text-green">$</span> = pays on every video. Start there.
          </p>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" data-testid="write-go" disabled={tooShort || platforms.length === 0 || pending || remaining === 0} className={`${btn.base} ${btn.primary}`}>
            {pending ? <LoaderCircle aria-hidden size={18} className="animate-spin" /> : <Sparkles aria-hidden size={18} />}
            {pending ? "Drafting…" : `Draft ${platforms.length} version${platforms.length === 1 ? "" : "s"}`}
          </button>
          <span className="text-xs text-ink-2">{remaining} AI requests left today</span>
        </div>
      </form>

      {error && (
        <Notice tone="red" role="alert">
          {error}
        </Notice>
      )}

      {drafts.length > 0 && (
        <section aria-labelledby="drafts" className="flex flex-col gap-3" data-testid="write-drafts">
          <div className="flex items-center justify-between gap-2">
            <h2 id="drafts" className="text-lg font-semibold tracking-tight">
              Drafts
            </h2>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-green">
              <ShieldCheck aria-hidden size={14} /> You approve every version before it posts
            </span>
          </div>
          {drafts.map((d) => (
            <DraftCard key={d.platform} draft={d} />
          ))}
        </section>
      )}
    </div>
  );
}

export function DraftCard({ draft }: { draft: PlatformDraftVM }) {
  const parts = [
    { label: draft.platform === "x" ? "Post" : "Script", text: draft.script },
    { label: "Caption", text: draft.caption },
  ].filter((p) => p.text);
  return (
    <article className="flex flex-col gap-3 rounded-2xl bg-surface p-4" data-testid={`draft-${draft.platform}`}>
      <div className="flex items-center gap-2">
        <h3 className="font-semibold">{PLATFORM_LABEL[draft.platform]}</h3>
        <Pill tone="amber">Draft</Pill>
      </div>
      {draft.hooks.length > 0 && (
        <div className="flex flex-col gap-1.5" data-testid="hook-options">
          <p className="text-[0.6875rem] font-bold tracking-[0.08em] text-ink-3 uppercase">Hook options</p>
          <ol className="flex flex-col gap-1.5">
            {draft.hooks.map((h, i) => (
              <li key={h.text} className="flex items-start gap-2 rounded-xl bg-bg px-3 py-2">
                <span className="pt-0.5 text-sm font-semibold text-ink-3 tabular-nums">{i + 1}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span>{h.text}</span>
                  {h.framework && <span className="text-xs text-ink-3">{h.framework}{i === 0 ? " · used in the script below" : ""}</span>}
                </span>
                <CopyButton text={h.text} label={`Copy hook ${i + 1}`} />
              </li>
            ))}
          </ol>
        </div>
      )}
      {parts.map((p) => (
        <div key={p.label} className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[0.6875rem] font-bold tracking-[0.08em] text-ink-3 uppercase">{p.label}</p>
            <CopyButton text={p.text} label={`Copy ${PLATFORM_LABEL[draft.platform]} ${p.label.toLowerCase()}`} />
          </div>
          <p className="rounded-xl bg-bg px-3 py-2 whitespace-pre-wrap">{p.text}</p>
        </div>
      ))}
      {draft.notes && (
        <p className="flex gap-2 rounded-xl bg-amber-soft px-3 py-2 text-sm text-amber-ink">
          <TriangleAlert aria-hidden size={16} className="mt-0.5 shrink-0" />
          {draft.notes}
        </p>
      )}
    </article>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard blocked: the text is still selectable */
        }
      }}
      className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold text-blue-ink transition-colors duration-200 hover:bg-blue-soft"
    >
      {copied ? <Check aria-hidden size={14} /> : <Copy aria-hidden size={14} />}
      <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}
