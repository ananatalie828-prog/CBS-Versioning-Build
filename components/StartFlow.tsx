"use client";
import { ArrowLeft, ArrowRight, Check, Clapperboard, Lightbulb, PenLine, Video } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { DEFAULT_PROJECT_NAME, projectProgress } from "@/lib/projects";
import {
  ASSETS,
  IDEA_TONES,
  MAX_DIRECTIONS,
  MAX_IDEA_LINE,
  MAX_MUST,
  MAX_QUOTES,
  MAX_STORY_SCRIPT,
  SHORT_VIDEO_PLATFORMS,
  type StoryInput,
  type StoryMaterial,
} from "@/lib/story-input";
import type { HomeView } from "@/lib/view-models";
import { ChartbeatPicks } from "./ChartbeatPicks";
import { DictationBox } from "./edit/DictationField";
import { Loading } from "./Loading";
import { NoProject, useOpenProject, useProjects } from "./ProjectProvider";
import { btn, ChoiceChip, field, Pill } from "./ui";
import { useCurrentStory } from "./useCurrentStory";

/** Nothing beyond a name yet: a Chartbeat pick may still fill the story in. */
const onlyNamed = (s: StoryInput) => s.source === "own" && !s.script.trim() && s.material === null && s.platforms.length === 0;

/**
 * A project's guided questions, one at a time: the story (which is also the
 * project's name), what you have, the platform, and your materials. The last
 * step is the tool itself: Edit for a full package, Write for ideas or an
 * outline. On the ideas path the platform step also asks whether there's a
 * script: if there is, the Materials questions are skipped and Write is next.
 * The target length is set in Write (or the Editor), not here. Every answer is saved to the project's story as it's given,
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
/** Ideas with a script in hand go straight to Write: the Materials questions are skipped. */
const skipsMaterials = (s: StoryInput) => s.material === "ideas" && s.hasScript === true;
/** The last question before the tool: the platform when Materials is skipped, Materials otherwise. */
const lastStep = (s: StoryInput) => (skipsMaterials(s) ? STEPS.findIndex((st) => st.id === "platform") : STEPS.length - 1);

/** Whether a step has what it needs to move on. On the ideas path, whether there's a script, and without one the outline and key facts, are required. */
function answered(step: StepId, s: StoryInput): boolean {
  if (step === "story") return s.title.trim().length > 0;
  if (step === "have") return s.material !== null;
  if (step === "platform") return shortPicks(s).length > 0 && (s.material !== "ideas" || s.hasScript !== null);
  if (step === "material") return s.material !== "ideas" || s.hasScript === true || s.script.trim().length > 0;
  return true;
}

/** Where to pick up: the first question still open, or the last one if all are answered. */
function firstOpen(s: StoryInput): number {
  const i = STEPS.findIndex((st) => !answered(st.id, s));
  return i >= 0 ? Math.min(i, lastStep(s)) : lastStep(s);
}

/** Where the flow ends: Edit for a full package (no plan step), Write for ideas or an outline. */
const destination = (s: StoryInput) =>
  s.material === "package" ? { href: "/edit", label: "Edit", icon: Clapperboard, testId: "go-edit" } : { href: "/write", label: "Write", icon: PenLine, testId: "go-write" };

type Saved = { href: "/edit" | "/write"; label: string } | null;

/** The tool this project already has work in: the Editor first, then Write. */
function savedWork(id: string): Saved {
  const p = projectProgress(id);
  if (p.edit) return { href: "/edit", label: "Edit" };
  if (p.writeStarted || p.writeDrafts) return { href: "/write", label: "Write" };
  return null;
}

export function Flow({ story, onChange, chartbeat = null, initialStep }: { story: StoryInput; onChange: (s: StoryInput) => void; chartbeat?: HomeView | null; initialStep?: StepId }) {
  const [at, setAt] = useState(() => (initialStep ? STEPS.findIndex((s) => s.id === initialStep) : firstOpen(story)));
  const set = (patch: Partial<StoryInput>) => onChange({ ...story, ...patch });
  const step = STEPS[at].id;
  // A step can be opened once every step before it is answered; Materials stays shut when it's skipped.
  const canOpen = (i: number) => i <= lastStep(story) && STEPS.slice(0, i).every((s) => answered(s.id, story));
  const go = (i: number) => {
    setAt(i);
    window.scrollTo?.({ top: 0 });
  };
  const ok = answered(step, story);
  const last = at >= lastStep(story);
  const dest = destination(story);
  // Work already made in the Editor or Write opens straight from the last step, answered or not.
  // The flow only shows once the story is read from this browser, so this never runs on the server.
  const [saved] = useState(() => savedWork(story.id));

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6" data-testid="start-flow" data-step={step}>
      <Stepper story={story} at={at} canOpen={canOpen} onOpen={go} saved={saved} />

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
                on={story.material === "ideas"}
                onClick={() => set({ material: "ideas" as StoryMaterial })}
                icon={Lightbulb}
                title="Ideas / story outline"
                body="Notes, an outline or a few lines on the story. Text only."
                testId="have-ideas"
              />
              <OptionCard
                on={story.material === "package"}
                onClick={() => set({ material: "package" as StoryMaterial })}
                icon={Video}
                title="Full package"
                body="The aired package: the video, its transcript or the approved script."
                testId="have-package"
              />
            </div>
          </Question>
        )}

        {step === "platform" && (
          <Question
            title="What platform are you versioning for?"
            hint={
              story.source === "chartbeat" && story.platforms.length > 0
                ? "Recommended platforms are pre-picked from what Chartbeat shows for this story, plus the station's Facebook and YouTube Shorts baseline. Change any."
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
            {story.material === "ideas" && <ScriptQuestion story={story} set={set} />}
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
          {!ok && <span className="hidden text-sm text-ink-3 sm:inline">{step === "story" ? "Name the story to go on" : step === "have" ? "Pick one to go on" : step === "platform" ? (shortPicks(story).length ? "Say whether you have a script" : "Pick at least one") : "Add the outline and key facts to go on"}</span>}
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
function Stepper({ story, at, canOpen, onOpen, saved }: { story: StoryInput; at: number; canOpen: (i: number) => boolean; onOpen: (i: number) => void; saved: Saved }) {
  const total = STEPS.length + 1;
  const ready = STEPS.every((s) => answered(s.id, story));
  // With every question answered, the story decides; before that, work already made still opens.
  const dest = story.material && (ready || !saved) ? destination(story) : saved;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-semibold text-blue" data-testid="flow-progress">
        {`Step ${at + 1} of ${total} · ${STEPS[at].label}`}
      </p>
      <ol className="flex flex-wrap gap-1.5 text-xs font-semibold">
        {STEPS.map((s, i) => {
          const current = i === at;
          const open = canOpen(i);
          const skipped = s.id === "material" && skipsMaterials(story);
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onOpen(i)}
                disabled={!open || current}
                aria-current={current ? "step" : undefined}
                data-testid={`step-${s.id}`}
                title={skipped ? "Skipped: you have a script" : undefined}
                className={`inline-flex min-h-8 items-center gap-1 rounded-full px-3 transition-colors duration-200 ${
                  current ? "bg-blue text-white" : open ? "bg-surface text-ink hover:bg-surface-2" : "bg-surface text-ink-3"
                }`}
              >
                {!current && open && i < at && <Check aria-hidden size={12} />}
                {s.label}
                {skipped && <span className="font-normal">· skipped</span>}
              </button>
            </li>
          );
        })}
        <li>
          {dest && (ready || saved) ? (
            <Link href={dest.href} data-testid="step-go" title={ready ? undefined : `Open what you've done in ${dest.label === "Edit" ? "the Editor" : "Write"}`} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-surface px-3 text-ink transition-colors duration-200 hover:bg-surface-2">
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

/**
 * Ideas path only: whether there's already a script. Yes goes straight to
 * Write to paste it; no goes on to the Materials questions, which Write
 * drafts from.
 */
function ScriptQuestion({ story, set }: { story: StoryInput; set: (patch: Partial<StoryInput>) => void }) {
  return (
    <fieldset className="flex flex-col gap-2 pt-2" data-testid="script-question">
      <legend className="mb-1 font-semibold">Do you have a script?</legend>
      <div role="radiogroup" aria-label="Do you have a script?" className="grid gap-3 sm:grid-cols-2">
        <OptionCard on={story.hasScript === true} onClick={() => set({ hasScript: true })} title="Yes" body="Go straight to Write and paste it there." testId="has-script-yes" />
        <OptionCard on={story.hasScript === false} onClick={() => set({ hasScript: false })} title="No" body="Answer a few questions about the story next. Write drafts from your answers." testId="has-script-no" />
      </div>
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
 * Materials for ideas or an outline. Only the outline and key facts are
 * required. Write gets all of it: the outline in its script box; the headline
 * (step 1), where and when, and the quotes as facts it may state; what you're
 * working with, the tone and the notes as direction. The outline
 * and the notes can be dictated; the quotes can't, so a misheard word never
 * becomes a misquote.
 */
function IdeasMaterials({ story, set }: { story: StoryInput; set: (patch: Partial<StoryInput>) => void }) {
  const outline = story.script.trim();
  const thin = outline.length > 0 && outline.length < 40;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 id="q" className="text-[1.75rem] leading-tight font-bold tracking-tight text-balance">
          Tell us about the story
        </h1>
        <p className="text-ink-2 text-pretty">Only the outline and key facts are required. Write uses the rest to shape the script, the hooks and the caption.</p>
      </div>

      <div className="flex flex-col gap-5" data-testid="ideas-materials">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="story-script" className="font-semibold">
            Outline and key facts <span className="font-normal text-ink-2">(required)</span>
          </label>
          <p className="-mt-1 text-sm text-ink-2">
            What happened, names, numbers, dates, and anything that has to be in. Confirmed only: the drafts won&apos;t state anything that isn&apos;t here or below. Type it, or tap the mic and say it.
          </p>
          <DictationBox
            id="story-script"
            testId="story-script"
            rows={6}
            maxLength={MAX_STORY_SCRIPT}
            value={story.script}
            onChange={(script) => set({ script })}
            placeholder={"e.g. Neighbors want the town to stop a 120-foot cell tower next to the elementary school. About 60 people came to Monday's meeting. The zoning board votes Nov. 18."}
          />
          <PrefilledNote story={story} />
        </div>

        <Line
          id="story-where"
          label="Where and when?"
          hint="Every script opens with the place and what happened."
          value={story.whereWhen}
          onChange={(whereWhen) => set({ whereWhen })}
          placeholder="e.g. Oak Street, Springfield. Zoning board votes Nov. 18 at 7 p.m."
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="story-quotes" className="font-semibold">
            Quotes you&apos;ll use <span className="font-normal text-ink-2">(optional)</span>
          </label>
          <p className="-mt-1 text-sm text-ink-2">Word for word, with who said them and their title. On social the best quote often goes first. Type or paste them: no mic here, so nothing is misheard into a misquote.</p>
          <textarea
            id="story-quotes"
            data-testid="story-quotes"
            rows={3}
            maxLength={MAX_QUOTES}
            value={story.quotes}
            onChange={(e) => set({ quotes: e.target.value })}
            placeholder={"e.g. \u201cWe weren't asked,\u201d said Dana Ortiz, a parent at the school."}
            className={`${field} py-2`}
          />
        </div>

        <fieldset className="flex flex-col gap-2" data-testid="story-assets">
          <legend className="mb-1 font-semibold">
            What are you working with? <span className="font-normal text-ink-2">(optional)</span>
          </legend>
          <p className="-mt-1 text-sm text-ink-2">So the script only describes what you have, and is written for you to say on camera, as voiceover, or as text on screen.</p>
          <div className="flex flex-wrap gap-2">
            {ASSETS.map((a) => {
              const on = story.assets.includes(a.id);
              return (
                <ChoiceChip
                  key={a.id}
                  on={on}
                  onClick={() => set({ assets: on ? story.assets.filter((x) => x !== a.id) : ASSETS.map((x) => x.id).filter((x) => x === a.id || story.assets.includes(x)) })}
                  testId={`asset-${a.id}`}
                >
                  {a.label}
                </ChoiceChip>
              );
            })}
            {/* The same answer as "Told by" on Write's brief card, which also offers voiceover and text on screen. */}
            <ChoiceChip on={story.toldBy === "camera"} onClick={() => set({ toldBy: story.toldBy === "camera" ? null : "camera" })} testId="asset-camera">
              You on camera
            </ChoiceChip>
          </div>
          <input
            aria-label="More about what you're working with"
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

        <div className="flex flex-col gap-1.5">
          <label htmlFor="story-notes" className="font-semibold">
            Additional notes <span className="font-normal text-ink-2">(optional)</span>
          </label>
          <p className="-mt-1 text-sm text-ink-2">Direction for the draft. Facts go in the outline above: nothing here is stated as fact. Type it, or tap the mic and say it.</p>
          <DictationBox
            id="story-notes"
            testId="story-notes"
            rows={3}
            maxLength={MAX_DIRECTIONS}
            value={story.notes}
            onChange={(notes) => set({ notes })}
            placeholder={"Call to action or follow-up, e.g. \"Follow for the vote results\". What to lead with. Anything to leave out, e.g. don't name the street."}
          />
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
