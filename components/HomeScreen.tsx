"use client";
import { ArrowRight, ChevronRight, Clapperboard, MessageCircleQuestion, Pencil, PenLine, TrendingUp, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { DEFAULT_PROJECT_NAME, MAX_PROJECT_NAME, progressLine, projectProgress, type Project, type ProjectProgress } from "@/lib/projects";
import type { HomeView } from "@/lib/view-models";
import { Loading } from "./Loading";
import { NoProject, useOpenProject, useProjects } from "./ProjectProvider";
import { btn, field, Notice, Pill, SectionTitle } from "./ui";

const CHARTBEAT_NOTE = {
  ok: null,
  stale: { tone: "amber", text: "Chartbeat data is more than 30 minutes old." },
  expired: { tone: "amber", text: "Chartbeat data is more than 2 hours old, so its picks are hidden until it refreshes." },
  no_data: { tone: "neutral", text: "No Chartbeat data yet." },
  none: { tone: "neutral", text: "No trending stories right now." },
} as const;

/** The open project's home. `fresh` means it was just created, so it starts by asking for a name. */
export function HomeScreen({ view, fresh = false }: { view: HomeView; fresh?: boolean }) {
  const { project, missing } = useOpenProject();
  const { rename } = useProjects();
  const id = project?.id ?? null;
  const progress = useMemo(() => (id ? projectProgress(id) : null), [id]);
  if (missing) return <NoProject />;
  if (!project || !progress) return <Loading label="Opening your project…" />;
  return (
    <ProjectHome
      key={project.id}
      view={view}
      project={project}
      progress={progress}
      fresh={fresh}
      onRename={(name) => {
        rename(project.id, name);
        // Named now: a reload shouldn't ask again.
        if (fresh) window.history.replaceState(null, "", "/home");
      }}
    />
  );
}

export function ProjectHome({ view, project, progress, fresh, onRename }: { view: HomeView; project: Project; progress: ProjectProgress; fresh: boolean; onRename: (name: string) => void }) {
  const { story, started } = progress;
  const note = CHARTBEAT_NOTE[view.state];
  const line = progressLine(progress);
  const edit = progress.edit;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold text-blue">Project</p>
        <ProjectName name={project.name} fresh={fresh} onRename={onRename} />
        <p className="text-base text-ink-2 text-pretty">Turn a story into its social versions. Everything here is saved to this project.</p>
      </header>

      <section aria-labelledby="start" data-testid="start-card" className="flex flex-col gap-4 rounded-3xl bg-blue-soft/60 p-5 ring-1 ring-blue/15 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-blue text-white">
            <PenLine aria-hidden size={20} />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            {started ? (
              <>
                <p className="text-sm font-semibold text-ink-2">Your story</p>
                <h2 id="start" className="text-xl font-bold tracking-tight text-pretty">
                  {story.title.trim() || "Untitled story"}
                </h2>
                <p className="flex flex-wrap items-center gap-1.5 text-sm text-ink-2">
                  {story.material && <Pill tone="neutral">{story.material === "package" ? "Full package" : "Ideas / outline"}</Pill>}
                  {story.source === "chartbeat" && <Pill tone="blue">From Chartbeat</Pill>}
                  <span>{line || "Pick up where you left off."}</span>
                </p>
              </>
            ) : (
              <>
                <h2 id="start" className="text-xl font-bold tracking-tight">
                  What story are you versioning?
                </h2>
                <p className="text-ink-2">A few short questions, one at a time: the story, the platform and what you have. Then it takes you to Write or the Editor with it all filled in.</p>
              </>
            )}
          </div>
        </div>
        <Link href="/start" data-testid="start-story" className={`${btn.base} ${btn.primary} self-start`}>
          {started ? "Continue the story" : "Start the story"}
          <ArrowRight aria-hidden size={18} />
        </Link>
      </section>

      {started && (
        <section aria-labelledby="also" className="flex flex-col gap-3" data-testid="project-tools">
          <SectionTitle id="also">Also in this project</SectionTitle>
          <ul className="flex flex-col gap-2">
            <ToolRow href="/write" icon={PenLine} label="Write" status={progress.writeDrafts ? `${progress.writeDrafts} draft${progress.writeDrafts === 1 ? "" : "s"} saved` : "Hooks, scripts and captions per platform"} />
            <ToolRow
              href="/edit"
              icon={Clapperboard}
              label="Editor"
              status={edit?.stage === "delivery" ? `Files ready from plan v${edit.version}` : edit?.stage === "words" ? `Plan v${edit.version}: check the words` : edit?.stage === "review" ? `Plan v${edit.version} waiting for review` : "Cut the aired package into a vertical video"}
            />
            <ToolRow href="/ask" icon={MessageCircleQuestion} label="Ask" status={progress.questions ? `${progress.questions} question${progress.questions === 1 ? "" : "s"} so far` : "\"How do I…\" assistant"} />
          </ul>
        </section>
      )}

      {!started && (
        <section aria-labelledby="trending" data-testid="chartbeat-list" data-state={view.state} className="flex flex-col gap-3">
          <SectionTitle id="trending" count={view.chartbeat.length || undefined}>
            <span className="inline-flex items-center gap-2">
              <TrendingUp aria-hidden size={18} className="text-blue" />
              Or start from what&apos;s trending on Chartbeat
            </span>
          </SectionTitle>
          <p className="-mt-1 text-sm text-ink-2">
            Most important to post first, from what Chartbeat shows right now: how many are reading, where they came from and how long they stay. Pick a story and the questions come pre-filled.
          </p>
          {note && <Notice tone={note.tone}>{note.text}</Notice>}
          <ul className="flex flex-col gap-2">
            {view.chartbeat.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/start?from=${s.id}`}
                  data-testid="chartbeat-story"
                  data-rank={s.rank}
                  className="group flex items-start gap-4 rounded border border-line bg-bg p-4 transition-colors duration-200 hover:border-line-strong hover:bg-surface"
                >
                  <span className="w-7 shrink-0 font-display text-2xl leading-none font-bold text-ink tabular-nums" aria-label={`Priority ${s.rank}`}>
                    {s.rank}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-2">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {s.rank === 1 && <Pill tone="red">Post first</Pill>}
                      {s.tone && <Pill tone={s.tone === "light" ? "amber" : "neutral"}>{s.tone === "light" ? "Light" : "Serious"}</Pill>}
                      {s.concurrents > 0 && <span className="text-xs text-ink-2 tabular-nums">{s.concurrents.toLocaleString()} reading now</span>}
                    </span>
                    <span className="font-display text-[1.0625rem] leading-snug font-bold text-pretty">{s.title}</span>
                    {s.why.length > 0 && (
                      <span className="text-sm text-ink-2" data-testid="chartbeat-why">
                        {s.why.join(" · ")}
                      </span>
                    )}
                    <span className="flex flex-col gap-1 border-t border-line pt-2 text-sm">
                      <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1" data-testid="chartbeat-post-to">
                        <span className="font-semibold">Post to</span>
                        {s.postTo.map((p, i) => (
                          <span key={p.platform} title={p.reason} className="text-ink">
                            {p.label}
                            {i < s.postTo.length - 1 && <span className="text-ink-3"> ·</span>}
                          </span>
                        ))}
                      </span>
                      <span data-testid="chartbeat-make">
                        <span className="font-semibold">Make</span> <span className="text-ink-2">{s.make}</span>
                      </span>
                    </span>
                  </span>
                  <ChevronRight aria-hidden size={18} className="mt-1 shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ToolRow({ href, icon: Icon, label, status }: { href: string; icon: LucideIcon; label: string; status: string }) {
  return (
    <li>
      <Link href={href} className="group flex items-center gap-3 rounded-2xl bg-surface px-4 py-3 transition-colors duration-200 hover:bg-surface-2">
        <Icon aria-hidden size={20} className="shrink-0 text-green" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{label}</span>
          <span className="truncate text-sm text-ink-2">{status}</span>
        </span>
        <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

/** The project's name as the page title, renamed in place. A new project opens with the field ready. */
function ProjectName({ name, fresh, onRename }: { name: string; fresh: boolean; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(fresh);
  const [value, setValue] = useState(fresh && name === DEFAULT_PROJECT_NAME ? "" : name);
  const commit = () => {
    onRename(value);
    setEditing(false);
  };

  if (!editing) {
    return (
      <div className="flex items-start gap-1">
        <h1 data-testid="project-name" className="min-w-0 text-[1.75rem] leading-tight font-bold tracking-tight break-words text-balance sm:text-[2rem]">
          {name}
        </h1>
        <button
          type="button"
          onClick={() => {
            setValue(name === DEFAULT_PROJECT_NAME ? "" : name);
            setEditing(true);
          }}
          aria-label="Rename project"
          title="Rename project"
          data-testid="rename-project"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors duration-200 hover:bg-surface-2 hover:text-blue-ink"
        >
          <Pencil aria-hidden size={18} />
        </button>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        commit();
      }}
    >
      <label htmlFor="project-name" className="text-sm font-semibold">
        {fresh ? "Name this project" : "Rename this project"}
      </label>
      <div className="flex gap-2">
        <input
          id="project-name"
          data-testid="project-name-input"
          // A new project's first question is its name.
          autoFocus
          autoComplete="off"
          maxLength={MAX_PROJECT_NAME}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && !fresh && setEditing(false)}
          placeholder="e.g. News article 5"
          className={`${field} min-h-12 text-xl font-bold`}
        />
        <button type="submit" className={`${btn.base} ${btn.primary} shrink-0`}>
          Save
        </button>
      </div>
      <p className="text-xs text-ink-3">It shows next to MSJ Hub while you work in it. Rename it any time.</p>
    </form>
  );
}
