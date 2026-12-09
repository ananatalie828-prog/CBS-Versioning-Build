"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type ComponentProps } from "react";
import { heldPackage } from "@/lib/edit/browser/handoff";
import { loadEditSession, saveEditSession, type EditSession } from "@/lib/edit/browser/session-store";
import { storyStarted, writeSlot } from "@/lib/projects";
import { LENGTH_OPTIONS } from "@/lib/story-input";
import { Loading } from "../Loading";
import { NewProjectNote, nameFrom, useNewProject } from "../NewProject";
import { NoProject } from "../ProjectProvider";
import { Kicker, Notice } from "../ui";
import { useCurrentStory } from "../useCurrentStory";
import { useStationTaste } from "../useStationTaste";
import { newRow } from "./BriefForm";
import { EditScreen } from "./EditScreen";

/**
 * Edit for the open project. Where it got to last time (brief, footage, plan
 * versions, files) comes back from this browser's storage. A new Edit starts
 * from the story: its title fills in the reel's Title, and if the reporter said they'd
 * be on camera, it starts on "On-camera recap". An aired video dropped on the
 * story page comes in as the package.
 */
export function EditRoute(props: Omit<ComponentProps<typeof EditScreen>, "initialBrief" | "initialFiles" | "initialSession" | "onSession">) {
  // From the menu (?new=1) the Editor starts blank, and the first thing filled in makes a new project.
  const fresh = useSearchParams().get("new") === "1";
  if (fresh) return <NewEdit {...props} />;
  return <ProjectEdit {...props} />;
}

function NewEdit(props: Omit<ComponentProps<typeof EditScreen>, "initialBrief" | "initialFiles" | "initialSession" | "onSession">) {
  const { project, ensure } = useNewProject();
  const onSession = (s: EditSession) => {
    const b = s.brief;
    // Opening the page isn't enough: a title, a direction or a file is.
    if (!project && !b.brief.slug.trim() && !b.brief.direction?.trim() && b.rows.length === 0) return;
    const id = ensure(nameFrom(b.brief.slug || b.rows[0]?.file?.name?.replace(/\.[^.]+$/, "") || ""));
    void saveEditSession(id, s);
    writeSlot(id, "edit-meta", { stage: s.stage, version: s.plans.at(-1)?.version ?? 0 });
  };
  return (
    <div className="flex flex-col gap-4">
      <NewProjectNote project={project} what="Add your footage or start typing" />
      <EditScreen {...props} onSession={onSession} />
    </div>
  );
}

function ProjectEdit(props: Omit<ComponentProps<typeof EditScreen>, "initialBrief" | "initialFiles" | "initialSession" | "onSession">) {
  const { story, ready, missing, update } = useCurrentStory();
  const id = story?.id ?? null;
  const [loaded, setLoaded] = useState<{ id: string; session: EditSession | null } | null>(null);
  const taste = useStationTaste();
  // Nothing saved on the Station style page yet: the Editor uses the general defaults.
  const noStyle = taste === null;
  useEffect(() => {
    if (!id) return;
    let live = true;
    void loadEditSession(id).then((session) => live && setLoaded({ id, session }));
    return () => {
      live = false;
    };
  }, [id]);

  if (missing) return <NoProject to="/edit?new=1" />;
  if (!ready || !story || loaded?.id !== story.id) return <Loading />;
  const title = story.title.trim();
  const pkg = heldPackage(story.id);
  let session = loaded.session;
  // A video dropped on the story page since Edit was last open joins a brief that has no footage yet.
  if (session && pkg && session.stage === "brief" && session.brief.rows.length === 0) session = { ...session, brief: { ...session.brief, rows: [newRow(pkg)] } };
  // Until a plan is drafted, the length picked on the story's platform step is the target here too.
  // A length set on the slider here that the platform step doesn't offer (say 2 minutes) stays: the story can't hold it.
  if (session && session.stage === "brief" && story.lengthS && session.brief.brief.lengthS !== story.lengthS && (LENGTH_OPTIONS as readonly number[]).includes(session.brief.brief.lengthS))
    session = { ...session, brief: { ...session.brief, brief: { ...session.brief.brief, lengthS: story.lengthS } } };

  const onSession = (s: EditSession) => {
    // ...and a length picked here goes back to the story, so the two always agree.
    const l = s.brief.brief.lengthS;
    if (s.stage === "brief" && l !== story.lengthS && (LENGTH_OPTIONS as readonly number[]).includes(l)) update({ ...story, lengthS: l });
    void saveEditSession(story.id, s);
    writeSlot(story.id, "edit-meta", { stage: s.stage, version: s.plans.at(-1)?.version ?? 0 });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Opened from a story's Vertical video piece, it links back there. With no story yet, there's nothing to go back to. */}
      {story.material !== null ? (
        <Link href="/start" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink" data-testid="back-to-flow">
          <ArrowLeft aria-hidden size={16} />
          Back to your story
        </Link>
      ) : (
        storyStarted(story) && (
          <Link href="/version/make/vertical_video" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink">
            <ArrowLeft aria-hidden size={16} />
            Back to Vertical video
          </Link>
        )
      )}
      {title && <Kicker tone="blue">{title}</Kicker>}
      {noStyle && (
        <Notice tone="blue">
          Cuts use the general pace and timing. Your station can set its own, if it likes.{" "}
          <Link href="/login" className="font-semibold text-blue-ink underline">
            Station style
          </Link>
        </Notice>
      )}
      <EditScreen
        key={story.id}
        {...props}
        initialSession={session}
        onSession={onSession}
        initialBrief={{
          slug: title.slice(0, 120),
          ...(story.onCamera ? { reporter: "recap_video" as const } : {}),
          ...(story.material === "package" ? { source: "package" as const } : {}),
          ...(story.directions.trim() ? { direction: story.directions.trim() } : {}),
          ...(story.lengthS ? { lengthS: story.lengthS } : {}),
          ...(story.mustInclude.trim() ? { mustInclude: story.mustInclude.trim() } : {}),
          ...(story.mustAvoid.trim() ? { mustAvoid: story.mustAvoid.trim() } : {}),
        }}
        initialFiles={pkg ? [pkg] : undefined}
      />
    </div>
  );
}
