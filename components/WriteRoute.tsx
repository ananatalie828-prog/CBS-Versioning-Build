"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import { useMemo } from "react";
import { readSlot, readStory, writeSlot, writeStory } from "@/lib/projects";
import { draftingNotes, MAX_DIRECTIONS, storyFacts } from "@/lib/story-input";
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
    directions: typeof r.directions === "string" ? r.directions.slice(0, MAX_DIRECTIONS) : "",
    drafts: Array.isArray(r.drafts) ? (r.drafts.filter((d) => d && typeof d === "object" && PLATFORMS.includes((d as PlatformDraftVM).platform)) as PlatformDraftVM[]) : [],
  };
}

/**
 * Write for the open project. A story that went through the guided flow
 * brings its material, platforms and directions, and edits made here go back
 * to the story, so the flow and Write always agree. Saved drafts are kept
 * either way. A story from before the flow starts from Write's own saved state.
 */
export function WriteRoute(props: Omit<ComponentProps<typeof WriteScreen>, "initial" | "onSave">) {
  const { project, missing } = useOpenProject();
  const id = project?.id ?? null;
  const loaded = useMemo(() => {
    if (!id) return null;
    const saved = readSlot(id, "write", parseWrite);
    const story = readStory(id);
    const guided = story.material !== null;
    if (guided) {
      return {
        guided,
        notes: draftingNotes(story),
        facts: storyFacts(story),
        ideas: story.material === "ideas",
        initial: {
          ...saved,
          script: story.script,
          platforms: story.platforms.length ? story.platforms : saved?.platforms,
          directions: story.directions,
          tone: story.tone,
        },
      };
    }
    return { guided, notes: "", facts: "", ideas: false, initial: saved ?? { script: story.script, tone: story.tone, directions: story.directions } };
  }, [id]);
  if (missing) return <NoProject />;
  if (!id || !loaded) return <Loading />;
  const onSave = (s: WriteState) => {
    writeSlot(id, "write", s);
    if (loaded.guided) {
      const story = readStory(id);
      writeStory(id, { ...story, script: s.script, platforms: s.platforms, directions: s.directions.slice(0, MAX_DIRECTIONS) });
    }
  };
  return (
    <div className="flex flex-col gap-4">
      {loaded.guided && (
        <Link href="/start" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink" data-testid="back-to-flow">
          <ArrowLeft aria-hidden size={16} />
          Back to your story
        </Link>
      )}
      <WriteScreen key={id} {...props} initial={loaded.initial} onSave={onSave} storyNotes={loaded.notes} storyFacts={loaded.facts} ideas={loaded.ideas} />
    </div>
  );
}
