"use client";
import Link from "next/link";
import { useMemo } from "react";
import { buildPiecePrompt, pieceById, practicesFor } from "@/lib/pieces";
import { frameworksFor } from "@/lib/hooks";
import { parsePieceSlot, pieceSlot, readSlot, writeSlot } from "@/lib/projects";
import { storyPieces } from "@/lib/story-input";
import type { PieceView } from "@/lib/view-models";
import { Loading } from "./Loading";
import { PieceScreen } from "./PieceScreen";
import { NoProject } from "./ProjectProvider";
import { useStationTaste } from "./useStationTaste";
import { useCurrentStory } from "./useCurrentStory";
import { btn, Notice } from "./ui";

/**
 * A piece page for the open project's story. The story (and its script) is
 * read from the browser, so the page is assembled here rather than on the
 * server. What's typed in the box and the last draft are kept per project.
 */
export function PieceRoute({ pieceId, aiEnabled, maxChars }: { pieceId: string; aiEnabled: boolean; maxChars: number }) {
  const { story, ready, missing } = useCurrentStory();
  const taste = useStationTaste();
  const projectId = story?.id ?? null;
  const saved = useMemo(() => (projectId ? readSlot(projectId, pieceSlot(pieceId), parsePieceSlot) : null), [projectId, pieceId]);
  if (missing) return <NoProject />;
  if (!ready || !story) return <Loading />;
  const def = pieceById(pieceId);
  const piece = def ? storyPieces(story).find((p) => p.def.id === def.id) : undefined;
  if (!def || !piece) {
    return (
      <div className="flex flex-col gap-4">
        <Notice>This piece isn&apos;t part of the plan for your story. Check your answers.</Notice>
        <Link href="/start" className={`${btn.base} ${btn.primary} self-start`}>
          Back to your story
        </Link>
      </div>
    );
  }
  const view: PieceView = {
    storyTitle: story.title.trim() || "Your story",
    backHref: "/start",
    // Until it's edited here, the box follows the story's script.
    initialInput: saved?.input ?? story.script,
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
      promptTemplate: buildPiecePrompt(def, piece.platforms, "", story.tone, taste ?? null),
    },
    aiEnabled,
    maxChars,
  };
  return (
    <PieceScreen
      key={`${story.id}:${def.id}`}
      view={view}
      initialDraft={saved?.draft ? { text: saved.draft, checks: [] } : undefined}
      onSave={({ input, draft }) => writeSlot(story.id, pieceSlot(def.id), { input: input === story.script ? null : input, draft })}
    />
  );
}
