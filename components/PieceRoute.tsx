"use client";
import Link from "next/link";
import { buildPiecePrompt, pieceById, practicesFor } from "@/lib/pieces";
import { frameworksFor } from "@/lib/hooks";
import { planFor } from "@/lib/story-input";
import type { PieceView } from "@/lib/view-models";
import { Loading } from "./Loading";
import { PieceScreen, type PieceAction } from "./PieceScreen";
import { useCurrentStory } from "./useCurrentStory";
import { btn, Notice } from "./ui";

/**
 * A piece page for the story on this device. The story (and its script) is
 * read from the browser, so the page is assembled here rather than on the server.
 */
export function PieceRoute({ pieceId, aiEnabled, maxChars, onDraft }: { pieceId: string; aiEnabled: boolean; maxChars: number; onDraft: PieceAction }) {
  const { story, ready } = useCurrentStory();
  if (!ready) return <Loading />;
  const def = pieceById(pieceId);
  const piece = story && def ? planFor(story).pieces.find((p) => p.def.id === def.id) : undefined;
  if (!story || !def || !piece) {
    return (
      <div className="flex flex-col gap-4">
        <Notice>{story ? "This piece isn't part of the plan for your story. Check your answers." : "Start with the story you're versioning, then pick a piece."}</Notice>
        <Link href={story ? "/version" : "/version?new=1"} className={`${btn.base} ${btn.primary} self-start`}>
          {story ? "Back to your story" : "What story are you versioning?"}
        </Link>
      </div>
    );
  }
  const view: PieceView = {
    storyTitle: story.title.trim() || "Your story",
    backHref: "/version",
    progressKey: story.id,
    initialInput: story.script,
    tone: story.tone,
    hookStyles: def.hookCount > 0 ? frameworksFor(story.tone).map((f) => f.label) : [],
    piece: {
      id: def.id,
      kind: def.kind,
      label: def.label,
      summary: def.summary,
      platforms: piece.platforms,
      bestPractices: practicesFor(def, piece.platforms),
      filmSteps: def.filmSteps ?? [],
      tools: def.tools ?? [],
      inputHint: def.inputHint,
      promptTemplate: buildPiecePrompt(def, piece.platforms, "", story.tone),
    },
    aiEnabled,
    maxChars,
  };
  return <PieceScreen key={story.id} view={view} onDraft={onDraft} />;
}
