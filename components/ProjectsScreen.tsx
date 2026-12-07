"use client";
import { ChevronRight, FolderOpen, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";
import { progressLine, projectProgress, type Project, type ProjectProgress } from "@/lib/projects";
import { isConfirmed } from "@/lib/station-taste";
import { Loading } from "./Loading";
import { useProjects } from "./ProjectProvider";
import { useStationTaste } from "./useStationTaste";
import { btn, EmptyState } from "./ui";
import { LogoMark } from "./Logo";

/** The front door: pick a project, or start a new one. */
export function ProjectsScreen() {
  const { ready, projects, open, create, remove, refresh } = useProjects();
  const router = useRouter();
  // No confirmed station profile yet: set up the station first (b-roll-finder's onboarding gate).
  const taste = useStationTaste();
  const station = taste === undefined ? "checking" : isConfirmed(taste) ? "ok" : "missing";
  useEffect(() => {
    if (station === "missing") router.replace("/login");
  }, [station, router]);
  // The list's order and progress change while you work in a project.
  useEffect(() => {
    if (ready) refresh();
  }, [ready, refresh]);
  const rows = useMemo(() => (ready ? projects.map((p) => ({ project: p, progress: projectProgress(p.id) })) : []), [ready, projects]);

  if (!ready || station !== "ok") return <Loading label="Loading your projects…" />;
  return (
    <ProjectList
      rows={rows}
      onOpen={(id) => {
        open(id);
        router.push("/home");
      }}
      onCreate={() => {
        create();
        router.push("/home?new=1");
      }}
      onRemove={(p) => {
        if (window.confirm(`Delete "${p.name}"? Its story, drafts and Edit footage are removed from this device.`)) remove(p.id);
      }}
    />
  );
}

const ago = (t: number, now = Date.now()) => {
  const m = Math.round((now - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString();
};

export function ProjectList({
  rows,
  onOpen,
  onCreate,
  onRemove,
}: {
  rows: { project: Project; progress: ProjectProgress }[];
  onOpen: (id: string) => void;
  onCreate: () => void;
  onRemove: (p: Project) => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-8 lg:pt-8" data-testid="projects">
      <header className="flex flex-col items-center gap-3 text-center">
        <LogoMark size={64} />
        <div className="flex flex-col items-center gap-1">
          <h1 className="text-[2.5rem] leading-none font-bold uppercase">MSJ Hub</h1>
          <p className="text-xs font-bold tracking-[0.14em] text-ink-2 uppercase">CBS News Boston</p>
        </div>
      </header>

      <section aria-labelledby="about-h" className="flex flex-col gap-3 rounded-2xl bg-surface p-5" data-testid="about-hub">
        <h2 id="about-h" className="font-semibold">
          What the Hub is
        </h2>
        <p className="text-sm text-ink-2 text-pretty">
          The MSJ Hub has social versioning best practices and your station&apos;s style preferences built in, so it suggests what to post, how to
          open it and what to shoot. Follow the workflow to version a story from start to finish, or go straight to a tool for one
          piece: a vertical video, hooks, scripts or captions.
        </p>
        <h3 className="pt-1 text-sm font-semibold">How to work with it</h3>
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-ink-2 marker:font-semibold marker:text-blue">
          <li>
            <span className="font-semibold text-ink">Open or start a project</span> for your story and give it a name.
          </li>
          <li>
            <span className="font-semibold text-ink">Answer a few short questions,</span> one at a time: the story, which platforms the short video is for (with
            the length that suits them), and what you have (a full package or ideas and an outline). Add your transcript or outline, and any editorial notes.
          </li>
          <li>
            <span className="font-semibold text-ink">Go to the next step.</span> Write / plan drafts the versions for your platforms. With a full package you can
            also open the Editor to cut a vertical video. Your answers go with you, and you can go back and change them any time.
          </li>
          <li>
            <span className="font-semibold text-ink">Check and post it yourself.</span> Everything the AI writes is a draft, so check it against your script.
            Assignments stay in WolfTech.
          </li>
        </ol>
        <p className="text-xs text-ink-3">Already know which tool you need? Every tool is also in the sidebar.</p>
      </section>

      <button type="button" onClick={onCreate} data-testid="new-project" className={`${btn.base} ${btn.primary} self-center`}>
        <Plus aria-hidden size={18} />
        New project
      </button>

      {rows.length === 0 ? (
        <EmptyState title="No projects yet">Start one with New project. It stays on this device.</EmptyState>
      ) : (
        <section aria-labelledby="projects-h" className="flex flex-col gap-2">
          <h2 id="projects-h" className="px-1 text-sm font-semibold text-ink-2">
            Your projects
          </h2>
          <ul className="flex flex-col gap-2" data-testid="project-list">
            {rows.map(({ project: p, progress }) => {
              const headline = progress.story.title.trim();
              const line = progressLine(progress);
              return (
                <li key={p.id} className="flex items-stretch gap-1">
                  <button
                    type="button"
                    onClick={() => onOpen(p.id)}
                    data-testid="open-project"
                    className="group flex min-w-0 flex-1 items-center gap-3 rounded-2xl bg-surface p-4 text-left transition-colors duration-200 hover:bg-surface-2"
                  >
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-soft text-blue-ink">
                      <FolderOpen aria-hidden size={18} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate font-semibold">{p.name}</span>
                      <span className="truncate text-sm text-ink-2">{headline && headline !== p.name ? headline : progress.started ? "Story started" : "No story yet"}</span>
                      <span className="text-xs text-ink-3">
                        {line ? `${line} · ` : ""}Edited {ago(p.updatedAt)}
                      </span>
                    </span>
                    <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="delete-project"
                    aria-label={`Delete ${p.name}`}
                    title="Delete from this device"
                    onClick={() => onRemove(p)}
                    className="inline-flex w-11 shrink-0 items-center justify-center rounded-2xl text-ink-3 transition-colors duration-200 hover:bg-surface-2 hover:text-red"
                  >
                    <X aria-hidden size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <p className="text-center text-xs text-ink-3">Projects are saved in this browser only, not on a server.</p>
    </div>
  );
}
