"use client";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { deleteEditSession } from "@/lib/edit/browser/session-store";
import { createProject, currentProject, deleteProject, listProjects, renameProject, setCurrentProject, type Project } from "@/lib/projects";
import { Loading } from "./Loading";

interface ProjectContext {
  /** False until this device's projects have been read (always false on the server). */
  ready: boolean;
  /** The project open in this tab, or null. */
  project: Project | null;
  projects: Project[];
  open: (id: string) => void;
  create: (name?: string) => Project;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  /** Re-reads the list (its order and progress change as you work). */
  refresh: () => void;
}

const noop = () => {};
const Ctx = createContext<ProjectContext>({
  ready: false,
  project: null,
  projects: [],
  open: noop,
  create: () => {
    throw new Error("No ProjectProvider");
  },
  rename: noop,
  remove: noop,
  refresh: noop,
});

const subscribeNothing = () => () => {};

/**
 * The project context, as "not read yet" while the calling component is being
 * hydrated. Suspense boundaries hydrate one by one, so by the time the nav or a
 * page hydrates, the provider may already have read storage; showing that
 * straight away would differ from the server's HTML. React re-renders with the
 * real value right after.
 */
export function useProjects(): ProjectContext {
  const ctx = useContext(Ctx);
  const hydrated = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
  return hydrated ? ctx : { ...ctx, ready: false, project: null, projects: [] };
}

/**
 * Which project is open. Held per tab once read, so opening another project in
 * a second tab doesn't swap this one out from under you; a reload reopens the
 * one used last.
 */
export function ProjectProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);

  const refresh = useCallback(() => setProjects(listProjects()), []);

  useEffect(() => {
    // Reading browser storage after mount is the point of this effect.
    /* eslint-disable react-hooks/set-state-in-effect */
    setProjects(listProjects());
    setCurrentId(currentProject()?.id ?? null);
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === "msjhub:projects") refresh();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refresh]);

  const open = useCallback(
    (id: string) => {
      setCurrentProject(id);
      setCurrentId(id);
      refresh();
    },
    [refresh],
  );
  const create = useCallback(
    (name?: string) => {
      const p = createProject(name);
      setCurrentId(p.id);
      refresh();
      return p;
    },
    [refresh],
  );
  const rename = useCallback(
    (id: string, name: string) => {
      renameProject(id, name);
      refresh();
    },
    [refresh],
  );
  const remove = useCallback(
    (id: string) => {
      deleteProject(id);
      void deleteEditSession(id);
      setCurrentId((c) => (c === id ? null : c));
      refresh();
    },
    [refresh],
  );

  const project = projects.find((p) => p.id === currentId) ?? null;

  const value = useMemo(() => ({ ready, project, projects, open, create, rename, remove, refresh }), [ready, project, projects, open, create, rename, remove, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * For pages that belong to a project. `project` is null until it's known; with
 * none open, render <NoProject /> and the visitor goes to the project list.
 */
export function useOpenProject() {
  const { ready, project } = useProjects();
  return { ready, project, missing: ready && !project };
}

export function NoProject({ to = "/projects" }: { to?: string }) {
  const router = useRouter();
  useEffect(() => router.replace(to), [router, to]);
  return <Loading label="Opening your projects…" />;
}
