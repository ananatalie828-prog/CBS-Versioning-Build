"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import { useMemo, useState } from "react";
import { readSlot, readStory, writeSlot, writeStory } from "@/lib/projects";
import { draftingNotes, isTargetLength, MAX_DIRECTIONS, type StoryInput } from "@/lib/story-input";
import { PLATFORMS, type Platform } from "@/lib/types";
import type { PlatformDraftVM } from "@/lib/view-models";
import { Loading } from "./Loading";
import { NoProject, useOpenProject, useProjects } from "./ProjectProvider";
import { WriteScreen, type WriteState } from "./WriteScreen";

function parseWrite(raw: unknown): Partial<WriteState> | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return {
    script: typeof r.script === "string" ? r.script : "",
    platforms: Array.isArray(r.platforms) ? (r.platforms.filter((p) => PLATFORMS.includes(p as Platform)) as Platform[]) : undefined,
    tone: r.tone === "light" || r.tone === "serious" ? r.tone : null,
    directions: typeof r.directions === "string" ? r.directions.slice(0, MAX_DIRECTIONS) : "",
    lengthS: isTargetLength(r.lengthS) ? r.lengthS : undefined,
    drafts: Array.isArray(r.drafts) ? (r.drafts.filter((d) => d && typeof d === "object" && PLATFORMS.includes((d as PlatformDraftVM).platform)) as PlatformDraftVM[]) : [],
  };
}

/**
 * Write for the open project. A story that went through the guided flow
 * brings its material, platforms and directions, and edits made here go back
 * to the story, so the flow and Write always agree: from the Ideas path that
 * includes every answer on the brief card. Saved drafts are kept either way.
 * A story from before the flow starts from Write's own saved state.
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
        story,
        notes: draftingNotes(story),
        initial: {
          ...saved,
          script: story.script,
          platforms: story.platforms.length ? story.platforms : saved?.platforms,
          directions: story.directions,
          tone: story.tone,
          lengthS: story.lengthS ?? saved?.lengthS,
        },
      };
    }
    return { guided, story: null, notes: "", initial: saved ?? { script: story.script, tone: story.tone, directions: story.directions, lengthS: story.lengthS ?? undefined } };
  }, [id]);
  if (missing) return <NoProject />;
  if (!id || !loaded) return <Loading />;
  return <ProjectWrite key={id} id={id} loaded={loaded} {...props} />;
}

type Loaded = { guided: boolean; story: StoryInput | null; notes: string; initial: Partial<WriteState> };

function ProjectWrite({ id, loaded, ...props }: { id: string; loaded: Loaded } & Omit<ComponentProps<typeof WriteScreen>, "initial" | "onSave">) {
  const { rename } = useProjects();
  const [story, setStory] = useState(loaded.story);
  // A brief card edit: merged into the story as saved now (Write's own saves may have changed it), and the
  // headline is also the project's name, as on the story's first step.
  const onStory = (patch: Partial<StoryInput>) => {
    const next = { ...readStory(id), ...patch };
    writeStory(id, next);
    setStory(next);
    if (patch.title !== undefined && patch.title.trim()) rename(id, patch.title);
  };
  const onSave = (s: WriteState) => {
    writeSlot(id, "write", s);
    if (loaded.guided) {
      const story = readStory(id);
      writeStory(id, { ...story, script: s.script, platforms: s.platforms, directions: s.directions.slice(0, MAX_DIRECTIONS), lengthS: s.lengthS });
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
      <WriteScreen {...props} initial={loaded.initial} onSave={onSave} storyNotes={loaded.notes} story={story ?? undefined} onStory={onStory} />
    </div>
  );
}
