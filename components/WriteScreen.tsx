"use client";
import { Check, Copy, LoaderCircle, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import { AccountabilityCheck, AccountabilityProvider, useAccountable } from "./Accountability";
import { useEffect, useRef, useState, useTransition } from "react";
import { errorMessage, PLATFORM_LABEL } from "@/lib/messages";
import { loadTaste, type StationTaste } from "@/lib/station-taste";
import { MAX_DIRECTIONS, MAX_WRITE_DIRECTIONS, recommendedRange, SPOKEN_WORDS_PER_SECOND, staleBoxes, type MaterialsBoxes, type StoryInput } from "@/lib/story-input";
import { PLATFORMS, type ActionResult, type Platform, type Tone } from "@/lib/types";
import type { PlatformDraftVM, WriteView } from "@/lib/view-models";
import { LengthSlider } from "./LengthSlider";
import { btn, EmptyState, Notice, PageHeader, Pill } from "./ui";

type Version = (
  script: string,
  platforms: Platform[],
  tone: Tone | null,
  directions?: string,
  station?: StationTaste | null,
  lengthS?: number,
) => Promise<ActionResult<{ drafts: PlatformDraftVM[]; remaining: number }>>;

/** With no length saved: the shortest that suits the picked platforms, or 30 seconds (the Editor's default too). */
const startLength = (platforms: readonly Platform[]) => recommendedRange(platforms)?.[0] ?? 30;

export interface WriteState {
  script: string;
  platforms: Platform[];
  /** Not asked here any more; kept for stories that already have one (a Chartbeat pick). No tone = the careful, serious hook rules. */
  tone: Tone | null;
  directions: string;
  /** Target length of the video scripts, in seconds, from the slider. */
  lengthS: number;
  drafts: PlatformDraftVM[];
  /** Ideas path: what the story and directions boxes were last filled with from the story answers, to tell an edited box from one that follows the answers. */
  from?: MaterialsBoxes;
}

/**
 * Approved script in, per-platform drafts out. The server stores nothing; the
 * open project keeps the script and drafts on this device (`onSave`), and the
 * journalist edits and posts. A story from the Ideas path without a script
 * arrives with its answers written out (`built`) in the two boxes, editable:
 * the story the drafts may state, and the editorial directions. When the
 * answers change after a box was edited, it offers to rebuild that box.
 */
export function WriteScreen({
  view,
  onVersion,
  initialDrafts = [],
  initial,
  onSave,
  storyNotes = "",
  story,
  built,
}: {
  view: WriteView;
  onVersion: Version;
  initialDrafts?: PlatformDraftVM[];
  initial?: Partial<WriteState>;
  onSave?: (s: WriteState) => void;
  /** A full package's must include and leave out, from the guided flow; sent along with the directions. */
  storyNotes?: string;
  /** The open project's story: whether it started from ideas, with a script or not, its tone and who tells it. */
  story?: StoryInput;
  /** Ideas path without a script: the story answers written out now, for the two boxes and the rebuild offer. */
  built?: MaterialsBoxes;
}) {
  // The story started from ideas or an outline, not a broadcast script; with a script in hand they paste it here rather than an outline.
  const ideas = story?.material === "ideas";
  const hasScript = ideas && story?.hasScript === true;
  const answers = ideas && !!built;
  const [script, setScript] = useState(initial?.script ?? "");
  const [platforms, setPlatforms] = useState<Platform[]>(initial?.platforms ?? view.defaultPlatforms);
  // On the Ideas path the tone is the Materials answer; otherwise it's kept from the story (a Chartbeat pick). No tone = the careful, serious hook rules.
  const tone = ideas ? story.tone : (initial?.tone ?? null);
  const [directions, setDirections] = useState(initial?.directions ?? "");
  const [lengthS, setLengthS] = useState(() => initial?.lengthS ?? startLength(initial?.platforms ?? view.defaultPlatforms));
  const [drafts, setDrafts] = useState<PlatformDraftVM[]>(initial?.drafts ?? initialDrafts);
  const [from, setFrom] = useState(initial?.from);
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });
  // Saved only once something changes, so just opening Write doesn't pin today's script to it.
  const last = useRef(JSON.stringify({ script, platforms, directions, lengthS, drafts, from }));
  useEffect(() => {
    const json = JSON.stringify({ script, platforms, directions, lengthS, drafts, from });
    if (json === last.current) return;
    last.current = json;
    save.current?.({ script, platforms, tone, directions, lengthS, drafts, from });
  }, [script, platforms, tone, directions, lengthS, drafts, from]);
  const [remaining, setRemaining] = useState(Math.max(0, view.limit - view.usedToday));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const toggle = (p: Platform) => setPlatforms((all) => (all.includes(p) ? all.filter((x) => x !== p) : [...all, p]));
  // The story box goes to the AI as the material; the directions box (and a package's must include and leave out) as direction.
  const material = script.trim();
  const tooShort = material.length < 40;
  const tooLong = material.length > view.maxChars;
  // Boxes edited since they were filled whose answers have changed since: offered a rebuild, never overwritten unasked.
  const stale = built && from ? staleBoxes(built, { story: script, directions }, from) : [];
  const rebuild = () => {
    if (!built || !from) return;
    if (stale.includes("story")) setScript(built.story);
    if (stale.includes("directions")) setDirections(built.directions);
    setFrom({ story: stale.includes("story") ? built.story : from.story, directions: stale.includes("directions") ? built.directions : from.directions });
  };
  const words = Math.round(lengthS * SPOKEN_WORDS_PER_SECOND);

  const header = (
    <PageHeader
      eyebrow="Versioning skill"
      title="Write"
      subtitle={`${ideas ? (hasScript ? "Paste your script below." : "Your story answers are written out below. Edit anything first.") : "Paste the script from broadcast."} Get three hook options, a script and a caption for each platform. You keep the words: edit, check, then post.`}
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
          if (tooShort || tooLong || platforms.length === 0 || pending) return;
          setError(null);
          start(async () => {
            // A dropped connection (in the field, or an old tab after an update) is an error to show, not a crash.
            const r = await onVersion(material, platforms, tone, [directions.trim(), storyNotes].filter(Boolean).join("\n"), loadTaste(), lengthS).catch(() => ({ ok: false as const, error: "server_error" as const }));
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
        {stale.length > 0 && (
          <Notice tone="amber">
            <span data-testid="write-stale">
              Your story answers have changed since you edited {stale.length === 2 ? "both boxes" : stale[0] === "story" ? "Your story" : "Editorial directions"}. Rebuilding replaces those edits.{" "}
            </span>
            <button type="button" onClick={rebuild} data-testid="write-rebuild" className="font-semibold underline underline-offset-2">
              Rebuild from your story answers
            </button>
          </Notice>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="script" className="text-sm font-semibold">
            {ideas ? (hasScript ? "Your script" : "Your story") : "Script from broadcast"}
          </label>
          {answers && <p className="text-xs text-ink-2">Written out from your story answers. Edit anything: the drafts state only what&apos;s here.</p>}
          <textarea
            id="script"
            data-testid="write-script"
            value={script}
            maxLength={view.maxChars}
            rows={answers ? 14 : 8}
            onChange={(e) => setScript(e.target.value)}
            placeholder={ideas ? (hasScript ? "Paste your script, including soundbites." : "What happened, names, numbers, dates, and anything that has to be in.") : "Paste the script from broadcast, as it aired, including soundbites."}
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

        {tooLong && (
          <Notice tone="amber">
            This is over {view.maxChars.toLocaleString()} characters. Shorten {answers ? "the outline or the quotes" : "it"} before you draft.
          </Notice>
        )}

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
                </label>
              );
            })}
          </div>
        </fieldset>

        <LengthSlider
          value={lengthS}
          onChange={setLengthS}
          platforms={platforms}
          note={
            ideas ? (
              <span data-testid="write-words">
                About {words} {story.toldBy === "text" ? "words of on-screen text" : "spoken words"}, at about {SPOKEN_WORDS_PER_SECOND} words a second.
              </span>
            ) : undefined
          }
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="write-directions" className="text-sm font-semibold">
            Editorial directions <span className="font-normal text-ink-2">(optional)</span>
          </label>
          <textarea
            id="write-directions"
            data-testid="write-directions"
            value={directions}
            maxLength={answers ? MAX_WRITE_DIRECTIONS : MAX_DIRECTIONS}
            rows={answers ? 7 : 2}
            onChange={(e) => setDirections(e.target.value)}
            placeholder="e.g. Keep it measured, lead with the neighbors' concerns, don't name the street."
            className="w-full min-w-0 rounded-2xl border border-line-strong bg-bg px-4 py-3 text-base leading-relaxed text-ink transition-colors duration-200 placeholder:text-ink-3 focus:border-blue focus:outline-none"
          />
          <p className="text-xs text-ink-2">
            {answers ? "How to tell it, from your story answers: who tells it, what to show, the tone, the ending and your notes." : "Tone, emphasis, what to lead with or leave out."} It never adds facts.
          </p>
          {storyNotes && (
            <p className="whitespace-pre-line rounded-xl bg-surface px-3 py-2 text-xs text-ink-2" data-testid="write-story-notes">
              <span className="font-semibold text-ink">Also from your story: </span>
              {storyNotes}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" data-testid="write-go" disabled={tooShort || tooLong || platforms.length === 0 || pending || remaining === 0} className={`${btn.base} ${btn.primary}`}>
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
        <AccountabilityProvider key={drafts.map((d) => d.script.length).join(".")}>
        <section aria-labelledby="drafts" className="flex flex-col gap-3" data-testid="write-drafts">
          <div className="flex items-center justify-between gap-2">
            <h2 id="drafts" className="text-lg font-semibold tracking-tight">
              Drafts
            </h2>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-green">
              <ShieldCheck aria-hidden size={14} /> You approve every version before it posts
            </span>
          </div>
          <AccountabilityCheck testId="write-accountability" />
          {drafts.map((d) => (
            <DraftCard key={d.platform} draft={d} />
          ))}
        </section>
        </AccountabilityProvider>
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
  const accountable = useAccountable();
  return (
    <button
      type="button"
      aria-label={label}
      disabled={!accountable}
      title={accountable ? undefined : "Tick the box above first"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard blocked: the text is still selectable */
        }
      }}
      className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold text-blue-ink transition-colors duration-200 hover:bg-blue-soft disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
    >
      {copied ? <Check aria-hidden size={14} /> : <Copy aria-hidden size={14} />}
      <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}
