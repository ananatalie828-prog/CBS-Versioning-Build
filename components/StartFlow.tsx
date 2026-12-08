"use client";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Clapperboard, FileText, Lightbulb, PenLine, Video } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { storyStarted } from "@/lib/projects";
import {
  LENGTH_OPTIONS,
  MAX_DIRECTIONS,
  MAX_MUST,
  MAX_STORY_SCRIPT,
  recommendedLengths,
  SHORT_VIDEO_PLATFORMS,
  storyPieces,
  type StoryInput,
  type StoryMaterial,
} from "@/lib/story-input";
import type { Platform } from "@/lib/types";
import { Loading } from "./Loading";
import { NoProject, useOpenProject } from "./ProjectProvider";
import { btn, field, Pill } from "./ui";
import { useCurrentStory } from "./useCurrentStory";

/**
 * The guided path for a short video version, one question at a time: the
 * story, the platform(s) and length, what you have, your material and
 * editorial notes, then where to go next. Every answer is
 * saved to the project's story as it's given, so Back, Next and jumping to an
 * earlier step never lose anything, and Write and Edit open with it filled in.
 */
export function StartFlow({ seed }: { seed: StoryInput | null }) {
  // A Chartbeat pick fills the project's story if nothing's been entered yet; it never overwrites one.
  const { story, ready, missing, update } = useCurrentStory((saved) => (seed && !storyStarted(saved) ? { ...seed, id: saved.id } : saved));
  const { project } = useOpenProject();
  if (missing) return <NoProject />;
  if (!ready || !story || !project) return <Loading />;
  // A Chartbeat pick opens on the first question, so the MSJ reviews what was filled in.
  return <Flow story={story} projectName={project.name} onChange={update} initialStep={seed ? "story" : undefined} />;
}

const STEPS = [
  { id: "story", label: "Story" },
  { id: "platform", label: "Platform" },
  { id: "have", label: "What you have" },
  { id: "material", label: "Material" },
  { id: "next", label: "Next step" },
] as const;
type StepId = (typeof STEPS)[number]["id"];

const SHORT = SHORT_VIDEO_PLATFORMS.map((p) => p.id);
/** The story's platforms that the flow offers (a story from before may also list long-form YouTube). */
const shortPicks = (s: StoryInput) => SHORT.filter((p) => s.platforms.includes(p));
const shortLabel = (p: Platform) => SHORT_VIDEO_PLATFORMS.find((x) => x.id === p)?.label ?? p;

/** Whether a step has what it needs to move on. Length, material and the editorial boxes are optional. */
function answered(step: StepId, s: StoryInput): boolean {
  if (step === "story") return s.title.trim().length > 0;
  if (step === "have") return s.material !== null;
  if (step === "platform") return shortPicks(s).length > 0;
  return true;
}

/** Where to pick up: the first question still open, or the last step if all are answered. */
function firstOpen(s: StoryInput): number {
  const i = STEPS.findIndex((st) => !answered(st.id, s));
  if (i >= 0) return i;
  return s.script.trim() ? STEPS.length - 1 : STEPS.findIndex((st) => st.id === "material");
}

export function Flow({ story, projectName, onChange, initialStep }: { story: StoryInput; projectName: string; onChange: (s: StoryInput) => void; initialStep?: StepId }) {
  const [at, setAt] = useState(() => (initialStep ? STEPS.findIndex((s) => s.id === initialStep) : firstOpen(story)));
  const set = (patch: Partial<StoryInput>) => onChange({ ...story, ...patch });
  const step = STEPS[at].id;
  // A step can be opened once every step before it is answered.
  const canOpen = (i: number) => STEPS.slice(0, i).every((s) => answered(s.id, story));
  const go = (i: number) => {
    setAt(i);
    window.scrollTo?.({ top: 0 });
  };
  const ok = answered(step, story);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6" data-testid="start-flow" data-step={step}>
      <Stepper projectName={projectName} at={at} canOpen={canOpen} onOpen={go} />

      <section aria-labelledby="q" className="flex flex-col gap-5">
        {step === "story" && (
          <Question title="What's the story?" hint="A short headline is enough. It names the story everywhere in this project." htmlFor="story-title">
            <input
              id="story-title"
              data-testid="story-title"
              maxLength={300}
              autoComplete="off"
              autoFocus
              value={story.title}
              onChange={(e) => set({ title: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && ok && go(at + 1)}
              placeholder="e.g. Neighbors push back on a proposed cell tower"
              className={`${field} min-h-12 text-lg`}
            />
            {story.source === "chartbeat" && <Pill tone="blue">From Chartbeat</Pill>}
          </Question>
        )}

        {step === "have" && (
          <Question title="What do you have?" hint="This decides which tools you can use next.">
            <div role="radiogroup" aria-labelledby="q" className="grid gap-3 sm:grid-cols-2">
              <OptionCard
                on={story.material === "package"}
                onClick={() => set({ material: "package" as StoryMaterial })}
                icon={Video}
                title="Full package"
                body="The aired package: the video, its transcript or the approved script."
                testId="have-package"
              />
              <OptionCard
                on={story.material === "ideas"}
                onClick={() => set({ material: "ideas" as StoryMaterial })}
                icon={Lightbulb}
                title="Ideas / story outline"
                body="Notes, an outline or a few lines on the story. Text only."
                testId="have-ideas"
              />
            </div>
          </Question>
        )}

        {step === "platform" && (
          <Question
            title="What platform is this for?"
            hint={
              story.source === "chartbeat" && story.platforms.length > 0
                ? "The short video version. Recommended platforms and a length are pre-picked from what Chartbeat shows for this story, plus the station's Facebook and YouTube Shorts baseline. Change any."
                : "The short video version. Pick one or more; nothing is picked for you."
            }
          >
            <div role="group" aria-labelledby="q" className="grid gap-3 sm:grid-cols-2">
              {SHORT_VIDEO_PLATFORMS.map((p) => {
                const on = story.platforms.includes(p.id);
                return (
                  <OptionCard
                    key={p.id}
                    on={on}
                    multi
                    badge={story.suggestedPlatforms.includes(p.id) ? "Recommended" : undefined}
                    onClick={() => set({ platforms: on ? story.platforms.filter((x) => x !== p.id) : SHORT.filter((x) => x === p.id || story.platforms.includes(x)) })}
                    title={p.label}
                    body={p.body}
                    testId={`pick-${p.id}`}
                  />
                );
              })}
            </div>
            <LengthPicker story={story} onPick={(lengthS) => set({ lengthS })} />
          </Question>
        )}

        {step === "material" && (
          <Question
            title={story.material === "package" ? "Add the transcript or script" : "Add your ideas or outline"}
            hint={
              story.material === "package"
                ? "Paste the transcript or approved script, including soundbites. You add the video itself in the Editor."
                : "A few lines on what happened, who said what and what's next, or your outline."
            }
            htmlFor="story-script"
          >
            <textarea
              id="story-script"
              data-testid="story-script"
              rows={8}
              maxLength={MAX_STORY_SCRIPT}
              value={story.script}
              onChange={(e) => set({ script: e.target.value })}
              placeholder={story.material === "package" ? "Paste the script as it aired, including soundbites." : "e.g. Town council votes tonight on the cell tower. Neighbors worried about property values…"}
              className={`${field} py-2`}
            />
            {story.source === "chartbeat" && story.url && (
              <p className="rounded-xl bg-blue-soft px-3 py-2 text-sm text-blue-ink" data-testid="prefilled-note">
                Filled in from the{" "}
                <a href={story.url} target="_blank" rel="noreferrer" className="underline">
                  published story
                </a>
                . Swap in your aired script, or edit and delete anything that doesn&apos;t match what you reported.
              </p>
            )}
            <p className="text-xs text-ink-3">Approved or aired material only. No unaired plans or source names.</p>

            <fieldset className="flex flex-col gap-4 rounded-2xl bg-surface p-4" data-testid="editorial">
              <legend className="sr-only">Editorial notes</legend>
              <div>
                <p className="font-semibold">Editorial notes <span className="font-normal text-ink-2">(all optional)</span></p>
                <p className="text-sm text-ink-2">Write and the Editor both get these.</p>
              </div>
              <TextBox
                id="story-include"
                label="Must include"
                value={story.mustInclude}
                max={MAX_MUST}
                onChange={(mustInclude) => set({ mustInclude })}
                placeholder="Shots, soundbites or facts that have to be in. Add timecodes if you know them."
              />
              <TextBox id="story-avoid" label="Must leave out" value={story.mustAvoid} max={MAX_MUST} onChange={(mustAvoid) => set({ mustAvoid })} placeholder="Shots, soundbites or topics to keep out." />
              <TextBox
                id="story-directions"
                label="Editorial directions"
                value={story.directions}
                max={MAX_DIRECTIONS}
                onChange={(directions) => set({ directions })}
                placeholder="e.g. Keep it measured, lead with the neighbors' concerns."
              />
            </fieldset>
          </Question>
        )}

        {step === "next" && <NextStep story={story} onEdit={(i) => go(i)} />}
      </section>

      <nav aria-label="Steps" className="flex items-center justify-between gap-3 border-t border-line pt-5">
        {at > 0 ? (
          <button type="button" onClick={() => go(at - 1)} className={`${btn.base} ${btn.secondary}`} data-testid="flow-back">
            <ArrowLeft aria-hidden size={18} />
            Back
          </button>
        ) : (
          <Link href="/home" className={`${btn.base} ${btn.secondary}`}>
            <ArrowLeft aria-hidden size={18} />
            Project home
          </Link>
        )}
        {step !== "next" && (
          <div className="flex items-center gap-3">
            {!ok && <span className="hidden text-sm text-ink-3 sm:inline">{step === "story" ? "Add a headline to go on" : step === "have" ? "Pick one to go on" : "Pick at least one"}</span>}
            <button type="button" onClick={() => go(at + 1)} disabled={!ok} className={`${btn.base} ${btn.primary}`} data-testid="flow-next">
              {step === "material" && !story.script.trim() ? "Skip for now" : "Next"}
              <ArrowRight aria-hidden size={18} />
            </button>
          </div>
        )}
      </nav>
    </div>
  );
}

function Stepper({ projectName, at, canOpen, onOpen }: { projectName: string; at: number; canOpen: (i: number) => boolean; onOpen: (i: number) => void }) {
  const total = STEPS.length + 1; // the project counts as step 1
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-semibold text-blue" data-testid="flow-progress">
        {`Step ${at + 2} of ${total} · ${STEPS[at].label}`}
      </p>
      <ol className="flex flex-wrap gap-1.5 text-xs font-semibold">
        <li>
          <Link href="/" title="Switch project" className="inline-flex min-h-8 max-w-[14rem] items-center gap-1 rounded-full bg-green-soft px-3 text-green">
            <Check aria-hidden size={12} />
            <span className="truncate">{`Project: ${projectName}`}</span>
          </Link>
        </li>
        {STEPS.map((s, i) => {
          const current = i === at;
          const open = canOpen(i);
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onOpen(i)}
                disabled={!open || current}
                aria-current={current ? "step" : undefined}
                data-testid={`step-${s.id}`}
                className={`inline-flex min-h-8 items-center gap-1 rounded-full px-3 transition-colors duration-200 ${
                  current ? "bg-blue text-white" : open ? "bg-surface text-ink hover:bg-surface-2" : "bg-surface text-ink-3"
                }`}
              >
                {!current && open && i < at && <Check aria-hidden size={12} />}
                {s.label}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function TextBox({ id, label, value, max, onChange, placeholder }: { id: string; label: string; value: string; max: number; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <textarea id={id} data-testid={id} rows={2} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={`${field} bg-bg py-2`} />
    </div>
  );
}

/** Target length, with the lengths that suit every picked platform marked. Optional. */
function LengthPicker({ story, onPick }: { story: StoryInput; onPick: (s: number | null) => void }) {
  const picks = shortPicks(story);
  const good = recommendedLengths(picks);
  return (
    <fieldset className="flex flex-col gap-2 pt-2" data-testid="length-picker">
      <legend className="mb-1 font-semibold">
        How long should the video be? <span className="font-normal text-ink-2">(optional)</span>
      </legend>
      <div role="radiogroup" aria-label="Target length" className="flex flex-wrap gap-2">
        {LENGTH_OPTIONS.map((l) => {
          const on = story.lengthS === l;
          const rec = good.includes(l);
          return (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(on ? null : l)}
              data-testid={`length-${l}`}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors duration-200 ${
                on ? "border-blue bg-blue-soft text-blue-ink" : rec ? "border-green text-ink hover:bg-surface" : "border-line-strong text-ink hover:bg-surface"
              }`}
            >
              {on && <Check aria-hidden size={14} />}
              {l} s
            </button>
          );
        })}
      </div>
      <p className="text-sm text-ink-2" data-testid="length-advice">
        {picks.length === 0
          ? "Pick a platform to see the lengths that work there."
          : good.length
            ? `Recommended for ${picks.length === 1 ? shortLabel(picks[0]) : "all your platforms"}: ${good[0]} to ${good.at(-1)} s (green). If you were asked for a set length, use it. Otherwise use the shortest version that fully tells the story; don't pad.`
            : "No one length suits every platform you picked; see the notes below. Use the shortest version that fully tells the story; don't pad."}
      </p>
      {picks.length > 0 && (
        <ul className="flex flex-col gap-2" data-testid="platform-notes">
          {SHORT_VIDEO_PLATFORMS.filter((p) => picks.includes(p.id)).map((p) => (
            <li key={p.id} className="rounded-xl bg-surface px-3.5 py-2.5 text-sm">
              <p className="font-semibold">{p.label}</p>
              <ul className="mt-1 flex flex-col gap-0.5 text-ink-2">
                <li>
                  <span className="font-semibold text-ink">Length:</span> {p.length}
                </li>
                <li>
                  <span className="font-semibold text-ink">Hook:</span> {p.hook}
                </li>
                <li>
                  <span className="font-semibold text-ink">End with:</span> {p.ending}
                </li>
                <li>{p.tip}</li>
              </ul>
            </li>
          ))}
          <li className="px-1 text-xs text-ink-3">
            From the{" "}
            <Link href="/guide/platform-specs" className="font-semibold text-blue-ink underline">
              platform specs guide
            </Link>
            . Limits change, so confirm numbers in the app or with the social team.
          </li>
        </ul>
      )}
    </fieldset>
  );
}

function Question({ title, hint, htmlFor, children }: { title: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  const Title = htmlFor ? "label" : "h1";
  return (
    <>
      <div className="flex flex-col gap-1">
        <Title id="q" htmlFor={htmlFor} className="text-[1.75rem] leading-tight font-bold tracking-tight text-balance">
          {title}
        </Title>
        {hint && <p className="text-ink-2 text-pretty">{hint}</p>}
      </div>
      {children}
    </>
  );
}

function OptionCard({
  on,
  onClick,
  icon: Icon,
  title,
  body,
  testId,
  note,
  badge,
  multi = false,
}: {
  on: boolean;
  onClick: () => void;
  icon?: typeof Video;
  title: string;
  body: string;
  testId: string;
  note?: string;
  badge?: string;
  multi?: boolean;
}) {
  return (
    <button
      type="button"
      role={multi ? "checkbox" : "radio"}
      aria-checked={on}
      onClick={onClick}
      data-testid={testId}
      className={`flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition-colors duration-200 ${on ? "border-blue bg-blue-soft" : "border-line bg-bg hover:border-blue/50"}`}
    >
      {Icon && (
        <span className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full ${on ? "bg-blue text-white" : "bg-surface text-blue-ink"}`}>
          <Icon aria-hidden size={20} />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{title}</span>
          {badge && <Pill tone="blue">{badge}</Pill>}
        </span>
        <span className="text-sm text-ink-2">{body}</span>
        {note && <span className="pt-1 text-xs text-ink-3">{note}</span>}
      </span>
      <span
        aria-hidden
        className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center border-2 ${multi ? "rounded-md" : "rounded-full"} ${on ? "border-blue bg-blue text-white" : "border-line-strong"}`}
      >
        {on && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  );
}

/** The answers so far, then where to go: Edit video only for a full package. */
function NextStep({ story, onEdit }: { story: StoryInput; onEdit: (step: number) => void }) {
  const idx = (id: StepId) => STEPS.findIndex((s) => s.id === id);
  const pkg = story.material === "package";
  const words = story.script.trim() ? story.script.trim().split(/\s+/).length : 0;
  const pieces = storyPieces(story);
  const none = <span className="text-ink-3">None</span>;
  const rows: [string, ReactNode, StepId][] = [
    ["Story", story.title.trim(), "story"],
    ["Platform", shortPicks(story).map(shortLabel).join(", "), "platform"],
    ["Length", story.lengthS ? `${story.lengthS} s` : <span className="text-ink-3">Not set</span>, "platform"],
    ["You have", pkg ? "Full package" : "Ideas / story outline", "have"],
    [
      pkg ? "Transcript" : "Outline",
      words ? `${words.toLocaleString()} word${words === 1 ? "" : "s"}` : <span className="text-amber-ink">Not added yet</span>,
      "material",
    ],
    ["Include", story.mustInclude.trim() || none, "material"],
    ["Leave out", story.mustAvoid.trim() || none, "material"],
    ["Directions", story.directions.trim() || none, "material"],
  ];

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 id="q" className="text-[1.75rem] leading-tight font-bold tracking-tight">
          {pkg ? "What do you want to do first?" : "Next: write and plan"}
        </h1>
        <p className="text-ink-2">Your answers go with you. Come back here any time to change them.</p>
      </div>

      <div className={`grid gap-3 ${pkg ? "sm:grid-cols-2" : ""}`} data-testid="flow-destinations">
        {pkg && (
          <Destination
            href="/edit"
            icon={Clapperboard}
            title="Edit video"
            body="Cut the aired package into a vertical video. Your headline, length and editorial notes come with it; add the package video there."
            testId="go-edit"
          />
        )}
        <Destination
          href="/write"
          icon={PenLine}
          title="Write / plan"
          body={`Hooks, a script and a caption for ${shortPicks(story).length === 1 ? shortLabel(shortPicks(story)[0]) : `each of your ${shortPicks(story).length} platforms`}, drafted from your ${pkg ? "transcript" : "outline"}.`}
          testId="go-write"
          primary={!pkg}
        />
      </div>
      {words > 0 && words < 8 && <p className="text-sm text-amber-ink">Write needs a few sentences to work from. Go back to Material to add more.</p>}

      <dl className="flex flex-col divide-y divide-line overflow-hidden rounded-2xl bg-surface text-sm" data-testid="flow-summary">
        {rows.map(([k, v, id]) => (
          <div key={k} className="flex items-start gap-3 px-4 py-2.5">
            <dt className="w-24 shrink-0 font-semibold text-ink-2">{k}</dt>
            <dd className="min-w-0 flex-1 break-words">{v}</dd>
            <button type="button" onClick={() => onEdit(idx(id))} className="shrink-0 text-xs font-semibold text-blue-ink" aria-label={`Change ${k.toLowerCase()}`}>
              Change
            </button>
          </div>
        ))}
      </dl>

      {pieces.length > 0 && (
        <details className="rounded-2xl bg-surface p-4" data-testid="flow-pieces">
          <summary className="cursor-pointer text-sm font-semibold">Or make one piece at a time ({pieces.length})</summary>
          <ul className="mt-3 flex flex-col gap-2">
            {pieces.map(({ def, platforms }) => (
                <li key={def.id}>
                  <Link href={`/version/make/${def.id}`} className="group flex items-center gap-3 rounded-xl bg-bg px-3.5 py-2.5 transition-colors duration-200 hover:bg-surface-2">
                    <FileText aria-hidden size={18} className="shrink-0 text-blue" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold">{def.label}</span>
                      <span className="text-xs text-ink-2">{platforms.map((p) => shortLabel(p)).join(" · ")}</span>
                    </span>
                    <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-3" />
                  </Link>
                </li>
              ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Destination({ href, icon: Icon, title, body, testId, primary = true }: { href: string; icon: typeof Video; title: string; body: string; testId: string; primary?: boolean }) {
  return (
    <Link
      href={href}
      data-testid={testId}
      className={`group flex flex-col gap-3 rounded-2xl p-5 ring-1 transition-colors duration-200 ${primary ? "bg-blue-soft/60 ring-blue/20 hover:bg-blue-soft" : "bg-surface ring-line hover:bg-surface-2"}`}
    >
      <span className="inline-flex size-11 items-center justify-center rounded-full bg-blue text-white">
        <Icon aria-hidden size={20} />
      </span>
      <span className="flex flex-col gap-1">
        <span className="inline-flex items-center gap-1.5 text-lg font-bold tracking-tight">
          {title}
          <ArrowRight aria-hidden size={18} className="transition-transform duration-200 group-hover:translate-x-0.5" />
        </span>
        <span className="text-sm text-ink-2">{body}</span>
      </span>
    </Link>
  );
}
