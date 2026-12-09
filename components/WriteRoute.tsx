"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";
import { useMemo } from "react";
import { readSlot, readStory, writeSlot, writeStory } from "@/lib/projects";
import { draftingNotes, isTargetLength, materialsText, MAX_DIRECTIONS, MAX_WRITE_DIRECTIONS, openBoxes, type MaterialsBoxes, type StoryInput } from "@/lib/story-input";
import { PLATFORMS, type Platform } from "@/lib/types";
import type { PlatformDraftVM } from "@/lib/view-models";
import { Loading } from "./Loading";
import { NewProjectNote, nameFrom, useNewProject } from "./NewProject";
import { NoProject, useOpenProject } from "./ProjectProvider";
import { WriteScreen, type WriteState } from "./WriteScreen";

const parseBoxes = (v: unknown): MaterialsBoxes | undefined => {
  const r = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  return r && typeof r.story === "string" && typeof r.directions === "string" ? { story: r.story, directions: r.directions } : undefined;
};

function parseWrite(raw: unknown): Partial<WriteState> | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return {
    script: typeof r.script === "string" ? r.script : "",
    platforms: Array.isArray(r.platforms) ? (r.platforms.filter((p) => PLATFORMS.includes(p as Platform)) as Platform[]) : undefined,
    tone: r.tone === "light" || r.tone === "serious" ? r.tone : null,
    directions: typeof r.directions === "string" ? r.directions.slice(0, MAX_WRITE_DIRECTIONS) : "",
    lengthS: isTargetLength(r.lengthS) ? r.lengthS : undefined,
    from: parseBoxes(r.from),
    drafts: Array.isArray(r.drafts) ? (r.drafts.filter((d) => d && typeof d === "object" && PLATFORMS.includes((d as PlatformDraftVM).platform)) as PlatformDraftVM[]) : [],
  };
}

/**
 * Write for the open project. A story that went through the guided flow
 * brings its platforms and length, and changes made here go back to the
 * story. From the Ideas path without a script, the Materials answers come
 * written out in Write's own two boxes (story and directions): one way, so
 * edits here never change the answers, and a box follows the answers until
 * it's edited. Otherwise the script and directions are the story's, edited
 * in both places. Saved drafts are kept either way. A story from before the
 * flow starts from Write's own saved state.
 */
export function WriteRoute(props: Omit<ComponentProps<typeof WriteScreen>, "initial" | "onSave">) {
  const { project, missing } = useOpenProject();
  // From the menu (?new=1) Write starts blank, and the first typing makes a new project. With no project open, it goes there too.
  const fresh = useSearchParams().get("new") === "1";
  const id = fresh ? null : (project?.id ?? null);
  const loaded = useMemo(() => {
    if (!id) return null;
    const saved = readSlot(id, "write", parseWrite);
    const story = readStory(id);
    const guided = story.material !== null;
    if (guided && story.material === "ideas" && story.hasScript !== true) {
      const built = materialsText(story);
      const { now, from } = openBoxes(built, saved?.from ? { story: saved.script ?? "", directions: saved.directions ?? "", from: saved.from } : null);
      return {
        guided,
        story,
        notes: "",
        built,
        initial: {
          ...saved,
          script: now.story,
          directions: now.directions,
          from,
          platforms: story.platforms.length ? story.platforms : saved?.platforms,
          tone: story.tone,
          lengthS: story.lengthS ?? saved?.lengthS,
        },
      };
    }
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
  if (fresh) return <NewWrite {...props} />;
  if (missing) return <NoProject to="/write?new=1" />;
  if (!id || !loaded) return <Loading />;
  return <ProjectWrite key={id} id={id} loaded={loaded} {...props} />;
}

function NewWrite(props: Omit<ComponentProps<typeof WriteScreen>, "initial" | "onSave">) {
  const { project, ensure } = useNewProject();
  const onSave = (s: WriteState) => {
    // Picking platforms or a length alone doesn't make a project; typing does.
    if (!project && !s.script.trim() && !s.directions.trim()) return;
    writeSlot(ensure(nameFrom(s.script)), "write", s);
  };
  return (
    <div className="flex flex-col gap-4">
      <NewProjectNote project={project} what="Start typing your script" />
      <WriteScreen {...props} onSave={onSave} />
    </div>
  );
}

type Loaded = { guided: boolean; story: StoryInput | null; notes: string; built?: MaterialsBoxes; initial: Partial<WriteState> };

function ProjectWrite({ id, loaded, ...props }: { id: string; loaded: Loaded } & Omit<ComponentProps<typeof WriteScreen>, "initial" | "onSave">) {
  const onSave = (s: WriteState) => {
    writeSlot(id, "write", s);
    if (!loaded.guided) return;
    const story = readStory(id);
    // Written-out answers stay Write's own: saving them over the story would put them in the Materials outline.
    if (loaded.built) writeStory(id, { ...story, platforms: s.platforms, lengthS: s.lengthS });
    else writeStory(id, { ...story, script: s.script, platforms: s.platforms, directions: s.directions.slice(0, MAX_DIRECTIONS), lengthS: s.lengthS });
  };
  return (
    <div className="flex flex-col gap-4">
      {loaded.guided && (
        <Link href="/start" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink" data-testid="back-to-flow">
          <ArrowLeft aria-hidden size={16} />
          Back to your story
        </Link>
      )}
      <WriteScreen {...props} initial={loaded.initial} onSave={onSave} storyNotes={loaded.notes} story={loaded.story ?? undefined} built={loaded.built} />
    </div>
  );
}
