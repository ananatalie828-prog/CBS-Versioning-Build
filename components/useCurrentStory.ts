"use client";
import { useCallback, useEffect, useState } from "react";
import { parseStoryInput, type StoryInput } from "@/lib/story-input";

const KEY = "msjhub:story";

/** Reads the story being versioned from this device. Null if there isn't one or storage is blocked. */
export function readCurrentStory(): StoryInput | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? parseStoryInput(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function writeCurrentStory(story: StoryInput) {
  try {
    localStorage.setItem(KEY, JSON.stringify(story));
  } catch {
    /* storage blocked: the page still works, it just won't remember */
  }
}

/**
 * The story being versioned, kept on this device only. Scripts can be unaired,
 * so they never go to the server except inside a draft request the MSJ sends.
 * `ready` is false until the browser has been read, so the page doesn't flash.
 */
export function useCurrentStory(init: (stored: StoryInput | null) => StoryInput | null = (s) => s) {
  const [story, setStory] = useState<StoryInput | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const next = init(readCurrentStory());
    if (next) writeCurrentStory(next);
    // Reading browser storage after mount is the point of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStory(next);
    setReady(true);
    // Run once on mount; `init` reads the URL the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const update = useCallback((next: StoryInput) => {
    setStory(next);
    writeCurrentStory(next);
  }, []);
  return { story, ready, update };
}
