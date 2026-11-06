"use client";
import { useCallback, useEffect, useState } from "react";
import { parseStoryInput, type StoryInput } from "@/lib/story-input";

/**
 * Stories being versioned, kept on this device only (localStorage). Scripts can
 * be unaired, so they never go to the server except inside a draft request the
 * MSJ sends. The list is most recent first; "current" is the one open now.
 */
const LIST_KEY = "msjhub:stories";
const CURRENT_KEY = "msjhub:current";
const OLD_KEY = "msjhub:story"; // single-story format before Nov 6
const MAX_STORIES = 30;

const hasContent = (s: StoryInput) => s.title.trim().length > 0 || s.script.trim().length > 0;

/** Every saved story on this device, most recent first. Empty if storage is blocked. */
export function readStories(): StoryInput[] {
  try {
    const raw = localStorage.getItem(LIST_KEY);
    const list = raw ? (JSON.parse(raw) as unknown[]).map(parseStoryInput).filter((s): s is StoryInput => s !== null) : [];
    const old = localStorage.getItem(OLD_KEY);
    if (old) {
      const s = parseStoryInput(JSON.parse(old));
      localStorage.removeItem(OLD_KEY);
      if (s && hasContent(s) && !list.some((x) => x.id === s.id)) {
        list.unshift(s);
        localStorage.setItem(LIST_KEY, JSON.stringify(list));
        localStorage.setItem(CURRENT_KEY, s.id);
      }
    }
    return list;
  } catch {
    return [];
  }
}

function writeStories(list: StoryInput[]) {
  try {
    localStorage.setItem(LIST_KEY, JSON.stringify(list.slice(0, MAX_STORIES)));
  } catch {
    /* storage blocked: the page still works, it just won't remember */
  }
}

function setCurrentId(id: string) {
  try {
    localStorage.setItem(CURRENT_KEY, id);
  } catch {
    /* ignore */
  }
}

/** The story open now, or null. */
export function readCurrentStory(): StoryInput | null {
  const list = readStories();
  let id: string | null = null;
  try {
    id = localStorage.getItem(CURRENT_KEY);
  } catch {
    /* ignore */
  }
  return list.find((s) => s.id === id) ?? null;
}

/** Saves a story to the top of the list (once it has a headline or script) and makes it current. */
export function saveStory(story: StoryInput) {
  setCurrentId(story.id);
  if (!hasContent(story)) return;
  writeStories([story, ...readStories().filter((s) => s.id !== story.id)]);
}

export function removeStory(id: string) {
  writeStories(readStories().filter((s) => s.id !== id));
}

/**
 * The story open on this page. `init` picks it from what's saved (the URL
 * decides: a Chartbeat pick, a story to continue, or a new one). `ready` is
 * false until the browser has been read, so the page doesn't flash.
 */
export function useCurrentStory(init: (current: StoryInput | null, all: StoryInput[]) => StoryInput | null = (current) => current) {
  const [story, setStory] = useState<StoryInput | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const next = init(readCurrentStory(), readStories());
    if (next) saveStory(next);
    // Reading browser storage after mount is the point of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStory(next);
    setReady(true);
    // Run once on mount; `init` reads the URL the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const update = useCallback((next: StoryInput) => {
    setStory(next);
    saveStory(next);
  }, []);
  return { story, ready, update };
}
