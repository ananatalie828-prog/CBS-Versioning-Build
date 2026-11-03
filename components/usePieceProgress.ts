"use client";
import { useCallback, useEffect, useState } from "react";

const KEY = (pickupId: string) => `msjhub:pieces:${pickupId}`;

/**
 * Which pieces of an assignment the MSJ has marked done. Kept on this device
 * (the social team tracks posting through the links), so it survives closing
 * the app and coming back to the story.
 */
export function usePieceProgress(pickupId: string | null) {
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    if (!pickupId) return;
    try {
      const raw = localStorage.getItem(KEY(pickupId));
      // Reading browser storage after mount is the point of this effect.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setDone(JSON.parse(raw) as string[]);
    } catch {
      /* storage blocked or corrupt: start empty */
    }
  }, [pickupId]);
  const toggle = useCallback(
    (pieceId: string) => {
      setDone((cur) => {
        const next = cur.includes(pieceId) ? cur.filter((p) => p !== pieceId) : [...cur, pieceId];
        try {
          if (pickupId) localStorage.setItem(KEY(pickupId), JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [pickupId],
  );
  return { done, toggle };
}
