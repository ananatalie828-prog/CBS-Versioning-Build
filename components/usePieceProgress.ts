"use client";
import { useCallback, useEffect, useState } from "react";

const KEY = (storyKey: string) => `msjhub:pieces:${storyKey}`;

/**
 * Which pieces of a story the MSJ has marked done. Kept on this device only,
 * so it survives closing the app and coming back to the story.
 */
export function usePieceProgress(storyKey: string | null) {
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    if (!storyKey) return;
    try {
      const raw = localStorage.getItem(KEY(storyKey));
      // Reading browser storage after mount is the point of this effect.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setDone(JSON.parse(raw) as string[]);
    } catch {
      /* storage blocked or corrupt: start empty */
    }
  }, [storyKey]);
  const toggle = useCallback(
    (pieceId: string) => {
      setDone((cur) => {
        const next = cur.includes(pieceId) ? cur.filter((p) => p !== pieceId) : [...cur, pieceId];
        try {
          if (storyKey) localStorage.setItem(KEY(storyKey), JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [storyKey],
  );
  return { done, toggle };
}
