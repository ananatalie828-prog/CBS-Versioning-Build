import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { STATUS_LABEL } from "@/lib/messages";
import type { StoryListItemVM } from "@/lib/view-models";
import { PlatformChips, ProgressBar } from "./Progress";
import { Avatar, Pill } from "./ui";

const STATUS_TONE = {
  open: "neutral",
  picked_up: "blue",
  editing: "amber",
  posted: "green",
} as const;

/**
 * One story on the shared list. The viewer's own stories are highlighted.
 * `preview` draws the same bubble without a link (the add-a-story form), and
 * `action` sits in the top-right corner (the social team's delete button).
 */
export function StoryRow({ story, preview = false, action }: { story: StoryListItemVM; preview?: boolean; action?: ReactNode }) {
  const { isMine, assignee } = story;
  const cls = `group flex flex-col gap-2.5 rounded-2xl p-4 transition-colors duration-200 ${action ? "pr-14" : ""} ${
    isMine ? "bg-blue-soft ring-2 ring-blue/40 hover:bg-blue-soft/80" : preview ? "bg-surface" : "bg-surface hover:bg-surface-2"
  }`;
  const body = (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        {isMine && <Pill tone="dark">Your story</Pill>}
        <Pill tone={story.origin === "editorial" ? "green" : "neutral"}>{story.origin === "editorial" ? "Editorial meeting" : "Chartbeat"}</Pill>
        {story.tone && <Pill tone={story.tone === "light" ? "amber" : "neutral"}>{story.tone === "light" ? "Light" : "Serious"}</Pill>}
        {story.concurrents !== null && story.concurrents > 0 && <span className="text-xs text-ink-2 tabular-nums">{story.concurrents.toLocaleString()} reading now</span>}
      </div>
      <div className="flex items-start gap-2">
        <span className={`min-w-0 flex-1 leading-snug font-semibold text-pretty ${isMine ? "text-[1.0625rem]" : ""}`}>{story.title}</span>
        {!action && <ChevronRight aria-hidden size={18} className="mt-0.5 shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />}
      </div>
      {story.angle && <span className="text-sm text-ink-2">Angle: {story.angle}</span>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {assignee ? (
          <span className="inline-flex items-center gap-1.5 text-ink-2">
            <Avatar name={assignee.name} size={22} />
            {isMine ? "You" : assignee.name}
          </span>
        ) : (
          <span className="text-ink-3">Not assigned</span>
        )}
        {assignee && <Pill tone={STATUS_TONE[story.status]}>{STATUS_LABEL[story.status]}</Pill>}
      </div>
      {assignee && !preview && (
        <>
          <ProgressBar progress={story.progress} />
          {isMine && <PlatformChips progress={story.progress} />}
        </>
      )}
    </>
  );
  if (preview)
    return (
      <div data-testid="story-preview" className={cls}>
        {body}
      </div>
    );
  return (
    <li className="relative">
      <Link href={`/story/${story.storyId}`} data-testid="story-row" data-mine={isMine || undefined} data-status={story.status} className={cls}>
        {body}
      </Link>
      {action && <div className="absolute top-2 right-2">{action}</div>}
    </li>
  );
}
