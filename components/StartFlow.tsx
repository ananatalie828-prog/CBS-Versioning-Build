"use client";
import { ArrowLeft, ArrowRight, Check, Clapperboard, Lightbulb, PenLine, Video } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { DEFAULT_PROJECT_NAME } from "@/lib/projects";
import {
  ASSETS,
  IDEA_TONES,
  MAX_DIRECTIONS,
  MAX_IDEA_LINE,
  MAX_MUST,
  MAX_STORY_SCRIPT,
  recommendedLengths,
  SHORT_VIDEO_PLATFORMS,
  storyFacts,
  timecode,
  type StoryInput,
  type StoryMaterial,
} from "@/lib/story-input";
import type { Platform } from "@/lib/types";
import type { HomeView } from "@/lib/view-models";
import { ChartbeatPicks } from "./ChartbeatPicks";
import { LengthOptions } from "./LengthOptions";
import { Loading } from "./Loading";
import { NoProject, useOpenProject, useProjects } from "./ProjectProvider";
import { btn, field, Pill } from "./ui";
import { useCurrentStory } from "./useCurrentStory";

/** Nothing beyond a name yet: a Chartbeat pick may still fill the story in. */
const onlyNamed = (s: StoryInput) => s.source === "own" && !s.script.trim() && s.material === null && s.platforms.length === 0;

/**
 * A project's guided questions, one at a time: the story (which is also the
 * project's name), what you have, the platform and length, and your materials.
 * The last step is the tool itself: Edit for a full package, Write for ideas
 * or an outline. Every answer is saved to the project's story as it's given,
 * so Back, Next and jumping to an earlier step never lose anything, and Write
 * and Edit open with it filled in.
 */
export function StartFlow({ seed, chartbeat = null }: { seed: StoryInput | null; chartbeat?: HomeView | null }) {
  const { project } = useOpenProject();
  const { rename } = useProjects();
  // A Chartbeat pick fills a story that has nothing but a name; it never overwrites work.
  // A project from before the story was its name brings that name along.
  const { story, ready, missing, update } = useCurrentStory((saved) => {
    if (seed && onlyNamed(saved)) return { ...seed, id: saved.id };
    if (!saved.title.trim() && project && project.name !== DEFAULT_PROJECT_NAME) return { ...saved, title: project.name };
    return saved;
  });
  const projectId = project?.id ?? null;
  const title = story?.title ?? null;
  // The project is named after its story: one name, asked once.
  useEffect(() => {
    if (projectId && title !== null && title.trim() && title.trim() !== project?.name) rename(projectId, title);
  }, [projectId, title, project?.name, rename]);
  // Once a Chartbeat pick is applied, drop it from the address so a reload doesn't offer it again.
  useEffect(() => {
    if (seed && ready) window.history.replaceState(null, "", "/start");
  }, [seed, ready]);
  if (missing) return <NoProject />;
  if (!ready || !story || !project) return <Loading />;
  // A Chartbeat pick opens on the first question, so the MSJ reviews what was filled in.
  return <Flow story={story} onChange={update} chartbeat={chartbeat} initialStep={seed ? "story" : undefined} />;
}

const STEPS = [
  { id: "story", label: "Story" },
  { id: "have", label: "What you have" },
  { id: "platform", label: "Platform" },
  { id: "material", label: "Materials" },
] as const;
type StepId = (typeof STEPS)[number]["id"];

const SHORT = SHORT_VIDEO_PLATFORMS.map((p) => p.id);
/** The story's platforms that the flow offers (a story from before may also list long-form YouTube). */
const shortPicks = (s: StoryInput) => SHORT.filter((p) => s.platforms.includes(p));
const shortLabel = (p: Platform) => SHORT_VIDEO_PLATFORMS.find((x) => x.id === p)?.label ?? p;

/** Whether a step has what it needs to move on. Length is optional; on the ideas path, the story in one sentence is required. */
function answered(step: StepId, s: StoryInput): boolean {
  if (step === "story") return s.title.trim().length > 0;
  if (step === "have") return s.material !== null;
  if (step === "platform") return shortPicks(s).length > 0;
  if (step === "material") return s.material !== "ideas" || s.oneLine.trim().length > 0;
  return true;
}

/** Where to pick up: the first question still open, or the materials if all are answered. */
function firstOpen(s: StoryInput): number {
  const i = STEPS.findIndex((st) => !answered(st.id, s));
  return i >= 0 ? i : STEPS.length - 1;
}

/** Where the flow ends: Edit for a full package (no plan step), Write for ideas or an outline. */
const destination = (s: StoryInput) =>
  s.material === "package" ? { href: "/edit", label: "Edit", icon: Clapperboard, testId: "go-edit" } : { href: "/write", label: "Write", icon: PenLine, testId: "go-write" };

export function Flow({ story, onChange, chartbeat = null, initialStep }: { story: StoryInput; onChange: (s: StoryInput) => void; chartbeat?: HomeView | null; initialStep?: StepId }) {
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
  const last = at === STEPS.length - 1;
  const dest = destination(story);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6" data-testid="start-flow" data-step={step}>
      <Stepper story={story} at={at} canOpen={canOpen} onOpen={go} />

      <section aria-labelledby="q" className="flex flex-col gap-5">
        {step === "story" && (
          <>
            <Question title="What's the story?" hint="A short headline is enough. It's also the project's name, so it shows in your project list and the sidebar." htmlFor="story-title">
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
              {story.source === "chartbeat" && (
                <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2" data-testid="from-chartbeat">
                  <Pill tone="blue">From Chartbeat</Pill>
                  Named from the published story. Change it if you like.
                </p>
              )}
            </Question>
            {chartbeat && onlyNamed(story) && (
              <div className="border-t border-line pt-5">
                <ChartbeatPicks view={chartbeat} />
              </div>
            )}
          </>
        )}

        {step === "have" && (
          <Question title="What do you have?" hint="This decides where you end up: a full package goes to the Editor, ideas or an outline go to Write.">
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
            title="What platform are you versioning for?"
            hint={
              story.source === "chartbeat" && story.platforms.length > 0
                ? "Recommended platforms and a length are pre-picked from what Chartbeat shows for this story, plus the station's Facebook and YouTube Shorts baseline. Change any."
                : "Pick one or more; nothing is picked for you."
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

        {step === "material" && story.material === "package" && (
          <Question
            title="Add the transcript or script"
            hint="Paste the transcript or approved script, including soundbites. You add the video itself in the Editor."
            htmlFor="story-script"
          >
            <textarea
              id="story-script"
              data-testid="story-script"
              rows={8}
              maxLength={MAX_STORY_SCRIPT}
              value={story.script}
              onChange={(e) => set({ script: e.target.value })}
              placeholder="Paste the script as it aired, including soundbites."
              className={`${field} py-2`}
            />
            <PrefilledNote story={story} />
            <p className="text-xs text-ink-3">Approved or aired material only. No unaired plans or source names.</p>

            <fieldset className="flex flex-col gap-4 rounded-2xl bg-surface p-4" data-testid="editorial">
              <legend className="sr-only">Editorial notes</legend>
              <div>
                <p className="font-semibold">Editorial notes <span className="font-normal text-ink-2">(all optional)</span></p>
                <p className="text-sm text-ink-2">The Editor gets these.</p>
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

        {step === "material" && story.material === "ideas" && <IdeasMaterials story={story} set={set} />}
      </section>

      <nav aria-label="Steps" className="flex items-center justify-between gap-3 border-t border-line pt-5">
        {at > 0 ? (
          <button type="button" onClick={() => go(at - 1)} className={`${btn.base} ${btn.secondary}`} data-testid="flow-back">
            <ArrowLeft aria-hidden size={18} />
            Back
          </button>
        ) : (
          <Link href="/projects" className={`${btn.base} ${btn.secondary}`}>
            <ArrowLeft aria-hidden size={18} />
            All projects
          </Link>
        )}
        <div className="flex items-center gap-3">
          {!ok && <span className="hidden text-sm text-ink-3 sm:inline">{step === "story" ? "Name the story to go on" : step === "have" ? "Pick one to go on" : step === "platform" ? "Pick at least one" : "Add the story in one sentence to go on"}</span>}
          {last && ok ? (
            <Link href={dest.href} className={`${btn.base} ${btn.primary}`} data-testid={dest.testId}>
              {`Go to ${dest.label}`}
              <ArrowRight aria-hidden size={18} />
            </Link>
          ) : (
            <button type="button" onClick={() => go(at + 1)} disabled={!ok} className={`${btn.base} ${btn.primary}`} data-testid={last ? dest.testId : "flow-next"}>
              {last ? `Go to ${dest.label}` : "Next"}
              <ArrowRight aria-hidden size={18} />
            </button>
          )}
        </div>
      </nav>
    </div>
  );
}

/** The four questions, then the tool they lead to as the last step. */
function Stepper({ story, at, canOpen, onOpen }: { story: StoryInput; at: number; canOpen: (i: number) => boolean; onOpen: (i: number) => void }) {
  const total = STEPS.length + 1;
  const dest = story.material ? destination(story) : null;
  const ready = canOpen(STEPS.length);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-semibold text-blue" data-testid="flow-progress">
        {`Step ${at + 1} of ${total} · ${STEPS[at].label}`}
      </p>
      <ol className="flex flex-wrap gap-1.5 text-xs font-semibold">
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
        <li>
          {dest && ready ? (
            <Link href={dest.href} data-testid="step-go" className="inline-flex min-h-8 items-center gap-1 rounded-full bg-surface px-3 text-ink transition-colors duration-200 hover:bg-surface-2">
              {dest.label}
              <ArrowRight aria-hidden size={12} />
            </Link>
          ) : (
            <span data-testid="step-go" className="inline-flex min-h-8 items-center rounded-full bg-surface px-3 text-ink-3">
              {dest ? dest.label : "Write or Edit"}
            </span>
          )}
        </li>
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
      <LengthOptions value={story.lengthS} recommended={good} onPick={(l) => onPick(story.lengthS === l ? null : l)} />
      <p className="text-sm text-ink-2" data-testid="length-advice">
        {picks.length === 0
          ? "Pick a platform to see the lengths that work there."
          : good.length
            ? `Recommended for ${picks.length === 1 ? shortLabel(picks[0]) : "your platforms"}: ${good.map(timecode).join(", ")} (green). If you were asked for a set length, use it. Otherwise use the shortest version that fully tells the story; don't pad.`
            : "No length guidance for the platform you picked yet; see the notes below. Use the shortest version that fully tells the story; don't pad."}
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

function PrefilledNote({ story }: { story: StoryInput }) {
  if (story.source !== "chartbeat" || !story.url) return null;
  return (
    <p className="rounded-xl bg-blue-soft px-3 py-2 text-sm text-blue-ink" data-testid="prefilled-note">
      Filled in from the{" "}
      <a href={story.url} target="_blank" rel="noreferrer" className="underline">
        published story
      </a>
      . Swap in your own notes, or edit and delete anything that doesn&apos;t match what you reported.
    </p>
  );
}

/** One short answer on a line of its own. */
function Line({ id, label, hint, value, onChange, placeholder, optional = true }: { id: string; label: string; hint?: string; value: string; onChange: (v: string) => void; placeholder: string; optional?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label} {optional ? <span className="font-normal text-ink-2">(optional)</span> : <span className="font-normal text-ink-2">(required)</span>}
      </label>
      {hint && <p className="-mt-1 text-sm text-ink-2">{hint}</p>}
      <input id={id} data-testid={id} maxLength={MAX_IDEA_LINE} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={field} />
    </div>
  );
}

/**
 * Materials for ideas or an outline: what the story is, how to open it, who
 * it's for, the facts, what there is to show, the tone and the ask. Write
 * gets all of it: the one-sentence story and key facts as material, the rest
 * as direction.
 */
function IdeasMaterials({ story, set }: { story: StoryInput; set: (patch: Partial<StoryInput>) => void }) {
  const facts = storyFacts(story);
  const thin = (facts + story.script).trim().length > 0 && (facts + "\n\n" + story.script).trim().length < 40;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 id="q" className="text-[1.75rem] leading-tight font-bold tracking-tight text-balance">
          Tell us about the story
        </h1>
        <p className="text-ink-2 text-pretty">Only the first question is required. Write uses the rest to shape the hook, the script and the caption.</p>
      </div>

      <div className="flex flex-col gap-5" data-testid="ideas-materials">
        <Line
          id="story-one-line"
          label="What's the story in one sentence?"
          optional={false}
          value={story.oneLine}
          onChange={(oneLine) => set({ oneLine })}
          placeholder="e.g. Neighbors want the town to stop a 120-foot cell tower next to the elementary school."
        />
        <Line
          id="story-hook"
          label="What's the hook for this platform?"
          hint="The first line or image that stops the scroll. Any fact in it should also be in your key facts or outline."
          value={story.hook}
          onChange={(hook) => set({ hook })}
          placeholder="e.g. 60 neighbors. One 120-foot tower."
        />
        <Line id="story-audience" label="Who's it for?" value={story.audience} onChange={(audience) => set({ audience })} placeholder="e.g. Parents in the district, commuters on Route 9" />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="story-facts" className="font-semibold">
            Key facts and must-include points <span className="font-normal text-ink-2">(optional)</span>
          </label>
          <p className="-mt-1 text-sm text-ink-2">Names, numbers, dates and quotes, confirmed only. The drafts won&apos;t state anything that isn&apos;t here or in your outline.</p>
          <textarea
            id="story-facts"
            data-testid="story-facts"
            rows={4}
            maxLength={MAX_MUST}
            value={story.keyFacts}
            onChange={(e) => set({ keyFacts: e.target.value })}
            placeholder={"e.g. Zoning board votes Nov. 18 at 7 p.m.\n“We weren't asked,” said parent Dana Ortiz."}
            className={`${field} py-2`}
          />
        </div>

        <fieldset className="flex flex-col gap-2" data-testid="story-assets">
          <legend className="mb-1 font-semibold">
            What do you have to show it? <span className="font-normal text-ink-2">(optional)</span>
          </legend>
          <p className="-mt-1 text-sm text-ink-2">This decides whether it can be a video, or text and graphics only.</p>
          <div className="flex flex-wrap gap-2">
            {ASSETS.map((a) => {
              const on = story.assets.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => set({ assets: on ? story.assets.filter((x) => x !== a.id) : ASSETS.map((x) => x.id).filter((x) => x === a.id || story.assets.includes(x)) })}
                  data-testid={`asset-${a.id}`}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors duration-200 ${on ? "border-blue bg-blue-soft text-blue-ink" : "border-line-strong text-ink hover:bg-surface"}`}
                >
                  {on && <Check aria-hidden size={14} />}
                  {a.label}
                </button>
              );
            })}
          </div>
          <input
            aria-label="More about what you have"
            data-testid="story-assets-note"
            maxLength={MAX_IDEA_LINE}
            autoComplete="off"
            value={story.assetsNote}
            onChange={(e) => set({ assetsNote: e.target.value })}
            placeholder="e.g. Drone shot of the site, sit-down with the principal"
            className={field}
          />
        </fieldset>

        <fieldset className="flex flex-col gap-2" data-testid="story-tone">
          <legend className="mb-1 font-semibold">
            Tone <span className="font-normal text-ink-2">(optional)</span>
          </legend>
          <div role="radiogroup" aria-label="Tone" className="grid gap-2 sm:grid-cols-3">
            {IDEA_TONES.map((t) => {
              const on = story.ideaTone === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  // The tone also sets serious or light, which decides the hooks Write offers.
                  onClick={() => set(on ? { ideaTone: null, tone: null } : { ideaTone: t.id, tone: t.tone })}
                  data-testid={`tone-${t.id}`}
                  className={`flex flex-col gap-0.5 rounded-2xl border-2 p-3 text-left transition-colors duration-200 ${on ? "border-blue bg-blue-soft" : "border-line bg-bg hover:border-blue/50"}`}
                >
                  <span className="text-sm font-semibold">{t.label}</span>
                  <span className="text-xs text-ink-2">{t.body}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <Line id="story-cta" label="Any call to action or follow-up?" value={story.cta} onChange={(cta) => set({ cta })} placeholder={'e.g. "Follow for the vote results", "Full story at 6"'} />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="story-script" className="font-semibold">
            Your outline or notes <span className="font-normal text-ink-2">(optional)</span>
          </label>
          <p className="-mt-1 text-sm text-ink-2">Anything else: what happened, who said what, what&apos;s next.</p>
          <textarea
            id="story-script"
            data-testid="story-script"
            rows={5}
            maxLength={MAX_STORY_SCRIPT}
            value={story.script}
            onChange={(e) => set({ script: e.target.value })}
            placeholder="e.g. Town council votes tonight on the cell tower. Neighbors worried about property values…"
            className={`${field} py-2`}
          />
          <PrefilledNote story={story} />
        </div>

        <p className="text-xs text-ink-3">Approved or confirmed material only. No unaired plans or source names.</p>
        {thin && <p className="text-sm text-amber-ink">Write needs a bit more to work from: add a key fact or a line of outline.</p>}
      </div>
    </>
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
