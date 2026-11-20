"use client";
import { ArrowLeft, Check, ChevronRight, ExternalLink, PenLine, Plus, Video } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PLATFORM_URL, toolDestination } from "@/lib/destinations";
import { PLATFORM_LABEL } from "@/lib/messages";
import { DETAIL_QUESTIONS, MAX_STORY_SCRIPT, newStoryInput, planFor, TOPICS, type StoryInput, type TopicId } from "@/lib/story-input";
import { DestinationLink } from "./LinkedText";
import { useCurrentStory } from "./useCurrentStory";
import { VideoToScript } from "./VideoToScript";
import { Loading } from "./Loading";
import { btn, field, Kicker, Pill } from "./ui";

/**
 * "What story are you versioning?" The MSJ answers a few questions and the plan
 * (where it posts, what to make) updates as they go. A Chartbeat story arrives
 * as `seed` with its headline, tone and topics already filled in.
 */
export function VersionScreen({ seed, fresh, openId = null }: { seed: StoryInput | null; fresh: boolean; openId?: string | null }) {
  const { story, ready, update } = useCurrentStory((current, all) => {
    // A Chartbeat pick reopens the story already started from it, if any.
    if (seed) return all.find((s) => s.chartbeatId === seed.chartbeatId) ?? seed;
    if (openId) return all.find((s) => s.id === openId) ?? current ?? newStoryInput();
    if (fresh || !current) return newStoryInput();
    return current;
  });

  if (!ready || !story) return <Loading />;
  const set = (patch: Partial<StoryInput>) => update({ ...story, ...patch });
  const plan = planFor(story);
  const started = story.title.trim().length > 0 || story.tone !== null;

  return (
    <div data-wide className="flex flex-col gap-6">
      <Link href="/" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink">
        <ArrowLeft aria-hidden size={16} />
        Home
      </Link>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start">
        <form aria-labelledby="q-title" className="flex flex-col gap-7" onSubmit={(e) => e.preventDefault()} data-testid="story-questions">
          <header className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Pill tone={story.source === "chartbeat" ? "blue" : "green"}>{story.source === "chartbeat" ? "From Chartbeat" : "Your story"}</Pill>
              {story.url && (
                <a href={story.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-ink">
                  Published story <ExternalLink aria-hidden size={12} />
                </a>
              )}
            </div>
            <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">What story are you versioning?</h1>
            <p className="text-ink-2">Your answers stay on this device. The plan updates as you go.</p>
            <a href="#plan-h" className="text-sm font-semibold text-blue-ink lg:hidden">
              See your plan ↓
            </a>
          </header>

          <Question n={1} id="q-title" label="The story in a headline" htmlFor="story-title">
            <input
              id="story-title"
              data-testid="story-title"
              maxLength={300}
              autoComplete="off"
              value={story.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="e.g. Neighbors push back on a proposed cell tower"
              className={field}
            />
          </Question>

          <Question n={2} label="Is it serious or light?" hint="Decides the platforms and the tone of every piece.">
            <div role="radiogroup" aria-label="Tone" className="flex gap-2">
              {(["serious", "light"] as const).map((t) => (
                <Choice key={t} on={story.tone === t} onClick={() => set({ tone: t })} testId={`tone-${t}`} role="radio">
                  {t === "serious" ? "Serious" : "Light"}
                </Choice>
              ))}
            </div>
          </Question>

          <Question n={3} label="Paste the script, or describe the story" hint="The approved script works best, or drop the aired video and we'll transcribe it. It's filled in for you on every piece, so you only paste it once." htmlFor="story-script">
            <textarea
              id="story-script"
              data-testid="story-script"
              rows={7}
              maxLength={MAX_STORY_SCRIPT}
              value={story.script}
              onChange={(e) => set({ script: e.target.value })}
              placeholder="Anchor lead, package and tag, or a few lines on what happened, who said what, and what's next."
              className={`${field} py-2`}
            />
            <VideoToScript storyId={story.id} onScript={(text) => set({ script: (story.script.trim() ? `${story.script.trim()}\n\n${text}` : text).slice(0, MAX_STORY_SCRIPT) })} />
            <p className="text-xs text-ink-3">Approved or aired material only. No unaired plans or source names.</p>
          </Question>

          <Question n={4} label="What's it about?" hint="Pick any that fit. Breaking topics also go to X.">
            <div role="group" aria-label="Topics" className="flex flex-wrap gap-2">
              {TOPICS.map((t) => {
                const on = story.topics.includes(t.id);
                return (
                  <Choice
                    key={t.id}
                    on={on}
                    testId={`topic-${t.id}`}
                    onClick={() => set({ topics: on ? story.topics.filter((x) => x !== t.id) : [...story.topics, t.id as TopicId] })}
                  >
                    {t.label}
                  </Choice>
                );
              })}
            </div>
          </Question>

          <Question n={5} label="A few details">
            <ul className="flex flex-col gap-4">
              {DETAIL_QUESTIONS.map((q) => (
                <li key={q.key} className="flex flex-col gap-2">
                  <div>
                    <p className="text-[0.9375rem]">{q.label}</p>
                    <p className="text-sm text-ink-3">{q.hint}</p>
                  </div>
                  <div role="radiogroup" aria-label={q.label} className="flex gap-2">
                    {([true, false] as const).map((v) => (
                      <Choice key={String(v)} on={story[q.key] === v} onClick={() => set({ [q.key]: story[q.key] === v ? null : v })} testId={`${q.key}-${v ? "yes" : "no"}`} role="radio">
                        {v ? "Yes" : "No"}
                      </Choice>
                    ))}
                  </div>
                  {q.key === "onCamera" && story.onCamera === true && (
                    <p data-testid="oncamera-mimir-note" className="rounded-xl bg-blue-soft px-3.5 py-2.5 text-sm text-blue-ink">
                      Great! Once you&apos;ve shot it, your stand-up or selfie video lives in Mimir. When you cut the vertical video in Edit, bring that clip over from Mimir.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </Question>

          <button type="button" onClick={() => update(newStoryInput())} className={`${btn.base} ${btn.ghost} self-start`}>
            <Plus aria-hidden size={16} />
            Start another story
          </button>
          <p className="-mt-5 text-xs text-ink-3">This one is saved. Pick it up again from Home.</p>
        </form>

        <aside aria-labelledby="plan-h" data-testid="plan" className={`flex scroll-mt-4 flex-col gap-6 rounded-3xl bg-surface p-5 lg:sticky lg:top-6 ${story.source === "chartbeat" ? "order-first lg:order-none" : ""}`}>
          <div>
            <Kicker tone="blue">Your plan</Kicker>
            <h2 id="plan-h" className="text-lg font-semibold tracking-tight text-pretty">
              {story.title.trim() || "Answer the questions to build it"}
            </h2>
            {story.source === "chartbeat" && <p className="mt-1 text-sm text-ink-2 lg:hidden">Pre-filled from Chartbeat. Add your script below to get drafts.</p>}
            {!started && <p className="text-sm text-ink-2">Every story starts on the platforms that pay. The rest depends on your answers.</p>}
            {started && story.tone === null && <p className="text-sm text-ink-2">Pick serious or light to see the rest of the plan.</p>}
          </div>

          <section aria-labelledby="where" className="flex flex-col gap-2" data-testid="plan-accounts">
            <h3 id="where" className="font-semibold">
              1. Where it goes
            </h3>
            <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-2xl bg-bg">
              {plan.accounts.map((a) => (
                <li key={a.id} className="flex flex-col gap-0.5 px-3.5 py-2.5">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <a href={PLATFORM_URL[a.platform]} target="_blank" rel="noreferrer" className="font-semibold text-blue-ink underline decoration-blue/40 underline-offset-2 hover:decoration-blue">
                      {a.label}
                      <span className="sr-only"> (opens {PLATFORM_LABEL[a.platform]} in a new tab)</span>
                    </a>
                    {a.collab && <Pill tone="blue">Collab post</Pill>}
                  </span>
                  <span className="text-sm text-ink-2">{a.why}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="make" className="flex flex-col gap-2" data-testid="plan-pieces">
            <h3 id="make" className="font-semibold">
              2. What to make
            </h3>
            <ul className="flex flex-col gap-2">
              {plan.pieces.map(({ def, platforms }) => {
                return (
                  <li key={def.id}>
                    <Link
                      href={`/version/make/${def.id}`}
                      data-testid={`piece-${def.id}`}
                      className="group flex items-center gap-3 rounded-2xl bg-bg px-3.5 py-3 transition-colors duration-200 hover:bg-surface-2"
                    >
                      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-soft text-blue-ink">
                        {def.kind === "film" ? <Video aria-hidden size={18} /> : <PenLine aria-hidden size={18} />}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-semibold">{def.label}</span>
                        <span className="text-sm text-ink-2">{platforms.map((p) => PLATFORM_LABEL[p]).join(" · ")}</span>
                      </span>
                      <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="finish" className="flex flex-col gap-1.5">
            <h3 id="finish" className="font-semibold">
              3. Finish in your tools
            </h3>
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-ink-2">
              {["Mimir", "Premiere", "Scout"].map((t) => (
                <DestinationLink key={t} dest={toolDestination(t)}>
                  {t}
                </DestinationLink>
              ))}
            </p>
            <p className="text-xs text-ink-3">You review and post every version yourself.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Question({ n, id, label, hint, htmlFor, children }: { n: number; id?: string; label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  const Label = htmlFor ? "label" : "p";
  return (
    <div className="flex flex-col gap-2.5">
      <div>
        <Label id={id} htmlFor={htmlFor} className="flex items-baseline gap-2 text-[1.0625rem] font-semibold">
          <span className="text-sm text-ink-3 tabular-nums">{n}</span>
          {label}
        </Label>
        {hint && <p className="pl-5 text-sm text-ink-2">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Choice({ on, onClick, testId, role, children }: { on: boolean; onClick: () => void; testId?: string; role?: "radio"; children: ReactNode }) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role ? on : undefined}
      aria-pressed={role ? undefined : on}
      data-testid={testId}
      onClick={onClick}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors duration-200 ${
        on ? "border-blue bg-blue-soft text-blue-ink" : "border-line-strong bg-bg text-ink hover:border-blue"
      }`}
    >
      {on && <Check aria-hidden size={14} />}
      {children}
    </button>
  );
}
