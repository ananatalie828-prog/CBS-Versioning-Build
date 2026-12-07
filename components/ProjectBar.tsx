"use client";
import { ArrowLeftRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useProjects } from "./ProjectProvider";

/**
 * Below desktop width the sidebar is a slim rail with no room for the project's
 * name, so "MSJ Hub – <project>" sits at the top. It also names the browser tab
 * after the project, on every screen size. The rail has the way back to the
 * project list; only station setup, which has no rail, shows it here.
 */
export function ProjectBar() {
  const pathname = usePathname();
  const { project } = useProjects();
  const name = project?.name;
  useEffect(() => {
    document.title = name && pathname !== "/" ? `MSJ Hub – ${name}` : "MSJ Hub";
  }, [name, pathname]);
  if (pathname === "/") return null;
  return (
    <div className="mx-auto flex min-h-11 w-full max-w-3xl items-center justify-between gap-3 border-b border-line px-4 py-2 sm:px-6 lg:hidden">
      <p className="flex min-w-0 items-baseline gap-2 truncate" data-testid="project-title-phone">
        <span className="font-display text-lg font-bold uppercase">MSJ Hub</span>
        {project && <span className="truncate text-sm font-medium text-ink-2">{project.name}</span>}
      </p>
      {pathname === "/login" && (
        <Link href="/" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-blue-ink">
          <ArrowLeftRight aria-hidden size={16} />
          Projects
        </Link>
      )}
    </div>
  );
}
