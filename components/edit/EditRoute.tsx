"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ComponentProps } from "react";
import { heldPackage } from "@/lib/edit/browser/handoff";
import { loadEditSession, saveEditSession, type EditSession } from "@/lib/edit/browser/session-store";
import { storyStarted, writeSlot } from "@/lib/projects";
import { isConfirmed } from "@/lib/station-taste";
import { LENGTH_OPTIONS } from "@/lib/story-input";
import { Loading } from "../Loading";
import { NoProject } from "../ProjectProvider";
import { Kicker, Notice } from "../ui";
import { useCurrentStory } from "../useCurrentStory";
import { useStationTaste } from "../useStationTaste";
import { newRow } from "./BriefForm";
import { EditScreen } from "./EditScreen";

/**
 * Edit for the open project. Where it got to last time (brief, footage, plan
 * versions, files) comes back from this browser's storage. A new Edit starts
 * from the story: its title becomes the slug, and if the reporter said they'd
 * be on camera, it starts on "On-camera recap". An aired video dropped on the
 * story page comes in as the package.
 */
export function EditRoute(props: Omit<ComponentProps<typeof EditScreen>, "initialBrief" | "initialFiles" | "initialSession" | "onSession">) {
  const { story, ready, missing, update } = useCurrentStory();
  const id = story?.id ?? null;
  const [loaded, setLoaded] = useState<{ id: string; session: EditSession | null } | null>(null);
  const taste = useStationTaste();
  const station = taste === undefined ? null : isConfirmed(taste) ? taste.station : "";
  useEffect(() => {
    if (!id) return;
    let live = true;
    void loadEditSession(id).then((session) => live && setLoaded({ id, session }));
    return () => {
      live = false;
    };
  }, [id]);

  if (missing) return <NoProject />;
  if (!ready || !story || loaded?.id !== story.id) return <Loading />;
  const title = story.title.trim();
  const pkg = heldPackage(story.id);
  let session = loaded.session;
  // A video dropped on the story page since Edit was last open joins a brief that has no footage yet.
  if (session && pkg && session.stage === "brief" && session.brief.rows.length === 0) session = { ...session, brief: { ...session.brief, rows: [newRow(pkg)] } };
  // Until a plan is drafted, the length picked on the story's platform step is the target here too.
  if (session && session.stage === "brief" && story.lengthS && session.brief.brief.lengthS !== story.lengthS)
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
      {station === "" && (
        <Notice tone="blue">
          Cuts use the general pace and timing until your station sets its own.{" "}
          <Link href="/login" className="font-semibold text-blue-ink underline">
            Set up your station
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
