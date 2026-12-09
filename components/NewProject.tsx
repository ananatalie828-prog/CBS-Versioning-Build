"use client";
import { FolderPlus } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { DEFAULT_PROJECT_NAME } from "@/lib/projects";
import { useProjects } from "./ProjectProvider";

/** The project name a first line suggests: its first few words, or the default until there are any. */
export function nameFrom(text: string): string {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean).slice(0, 8).join(" ");
  return words.length >= 3 ? words.slice(0, 60) : DEFAULT_PROJECT_NAME;
}

/**
 * Write or the Editor opened from the menu, with nothing open yet: the page shows as it is, and the
 * project is made the moment there's something to keep (the first typing, a file added). From then
 * on it's an ordinary project, listed under Projects. While its name is still the one taken from
 * the first words, it follows them.
 */
export function useNewProject() {
  const { create, rename } = useProjects();
  const [project, setProject] = useState<{ id: string; name: string } | null>(null);
  const auto = useRef(true);
  const ensure = (suggested: string): string => {
    if (!project) {
      const p = create(suggested);
      setProject({ id: p.id, name: p.name });
      return p.id;
    }
    if (auto.current && suggested !== project.name && suggested !== DEFAULT_PROJECT_NAME) {
      rename(project.id, suggested);
      setProject({ ...project, name: suggested });
    }
    return project.id;
  };
  return { project, ensure };
}

export function NewProjectNote({ project, what }: { project: { name: string } | null; what: string }) {
  return (
    <p className="flex items-start gap-2 rounded border border-line bg-surface px-3 py-2.5 text-sm text-ink-2" data-testid="new-project-note" role="status">
      <FolderPlus aria-hidden size={18} className="mt-0.5 shrink-0 text-ink" />
      {project ? (
        <span>
          Saved as a new project, <b className="text-ink">{project.name}</b>. Come back to it any time from{" "}
          <Link href="/projects" className="font-semibold text-ink underline">
            Projects
          </Link>
          .
        </span>
      ) : (
        <span>
          <b className="text-ink">New project.</b> {what} and it&apos;s saved as a new project you can open later from{" "}
          <Link href="/projects" className="font-semibold text-ink underline">
            Projects
          </Link>
          .
        </span>
      )}
    </p>
  );
}
