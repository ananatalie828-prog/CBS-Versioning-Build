"use client";
import type { ComponentProps } from "react";
import { useMemo } from "react";
import { readSlot, readStory, writeSlot } from "@/lib/projects";
import { PLATFORMS, type Platform } from "@/lib/types";
import type { PlatformDraftVM } from "@/lib/view-models";
import { Loading } from "./Loading";
import { NoProject, useOpenProject } from "./ProjectProvider";
import { WriteScreen, type WriteState } from "./WriteScreen";

function parseWrite(raw: unknown): Partial<WriteState> | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return {
    script: typeof r.script === "string" ? r.script : "",
    platforms: Array.isArray(r.platforms) ? (r.platforms.filter((p) => PLATFORMS.includes(p as Platform)) as Platform[]) : undefined,
    tone: r.tone === "light" || r.tone === "serious" ? r.tone : null,
    drafts: Array.isArray(r.drafts) ? (r.drafts.filter((d) => d && typeof d === "object" && PLATFORMS.includes((d as PlatformDraftVM).platform)) as PlatformDraftVM[]) : [],
  };
}

/** Write for the open project: picks up its saved drafts, or starts from the story's script and tone. */
export function WriteRoute(props: Omit<ComponentProps<typeof WriteScreen>, "initial" | "onSave">) {
  const { project, missing } = useOpenProject();
  const id = project?.id ?? null;
  const initial = useMemo(() => {
    if (!id) return null;
    const saved = readSlot(id, "write", parseWrite);
    if (saved) return saved;
    const story = readStory(id);
    return { script: story.script, tone: story.tone };
  }, [id]);
  if (missing) return <NoProject />;
  if (!id || !initial) return <Loading />;
  return <WriteScreen key={id} {...props} initial={initial} onSave={(s) => writeSlot(id, "write", s)} />;
}
