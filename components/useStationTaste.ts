"use client";
import { useMemo, useSyncExternalStore } from "react";
import { parseTaste, rawTaste, TASTE_KEY, type StationTaste } from "@/lib/station-taste";

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => e.key === TASTE_KEY && onChange();
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

/**
 * The station's saved style profile: undefined until the browser has been
 * read (the server can't see it), then the profile or null.
 */
export function useStationTaste(): StationTaste | null | undefined {
  const raw = useSyncExternalStore<string | null | undefined>(subscribe, rawTaste, () => undefined);
  return useMemo(() => (raw === undefined ? undefined : parseTaste(raw)), [raw]);
}
