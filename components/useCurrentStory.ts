"use client";
import { useCallback, useEffect, useState } from "react";
import { readStory, writeStory } from "@/lib/projects";
import type { StoryInput } from "@/lib/story-input";
import { useOpenProject } from "./ProjectProvider";

/**
 * The open project's story, kept on this device only (localStorage). Scripts
 * can be unaired, so they never go to the server except inside a draft request
 * the MSJ sends.
 *
 * `init` can replace what's saved when the page opens (a Chartbeat pick fills
 * an empty story). `ready` is false until the browser has been read, so the
 * page doesn't flash; `missing` is true when no project is open.
 */
export function useCurrentStory(init?: (saved: StoryInput) => StoryInput) {
  const { project, missing } = useOpenProject();
  const id = project?.id ?? null;
  const [story, setStory] = useState<StoryInput | null>(null);
  useEffect(() => {
    if (!id) return;
    const saved = readStory(id);
    const next = init ? init(saved) : saved;
    if (next !== saved) writeStory(id, next);
    // Reading browser storage after mount is the point of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStory({ ...next, id });
    // Runs when the project is known; `init` reads the URL the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const update = useCallback(
    (next: StoryInput) => {
      if (!id) return;
      setStory(next);
      writeStory(id, next);
    },
    [id],
  );
  return { story: story?.id === id ? story : null, ready: story !== null && story.id === id, missing, update };
}
