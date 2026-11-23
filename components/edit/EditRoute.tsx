"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import { heldPackage } from "@/lib/edit/browser/handoff";
import { Loading } from "../Loading";
import { Kicker } from "../ui";
import { useCurrentStory } from "../useCurrentStory";
import { EditScreen } from "./EditScreen";

/**
 * Edit for the story open on this device. The story lives in the browser, so it's
 * read here: its title becomes the slug, and if the reporter said they'd be on
 * camera, Edit starts on "On-camera recap" and asks for that footage from Mimir.
 * An aired video dropped on the story page comes in as the package.
 */
export function EditRoute(props: Omit<ComponentProps<typeof EditScreen>, "initialBrief" | "initialFiles">) {
  const { story, ready } = useCurrentStory();
  if (!ready) return <Loading />;
  const title = story?.title.trim() ?? "";
  const pkg = heldPackage(story?.id);
  return (
    <div className="flex flex-col gap-4">
      {/* Opened from a story's Vertical video piece, it links back there. From the nav with no story, there's nothing to go back to. */}
      {story && (
        <Link href="/version/make/vertical_video" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-blue-ink">
          <ArrowLeft aria-hidden size={16} />
          Back to Vertical video
        </Link>
      )}
      {title && <Kicker tone="blue">{title}</Kicker>}
      <EditScreen {...props} initialBrief={{ slug: title.slice(0, 120), ...(story?.onCamera ? { reporter: "recap_video" as const } : {}) }} initialFiles={pkg ? [pkg] : undefined} />
    </div>
  );
}
