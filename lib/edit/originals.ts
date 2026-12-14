/**
 * Finding each source's original among the files in a folder, for the full-quality MP4. The XML names the same
 * files (SourceInfo.originalName: the proxy's name without "_proxy", "_720p" or "_lowres"), so the file found here
 * is the one the XML points Premiere at.
 */
import type { Cut } from "./cut";

export interface WantedOriginal {
  id: string;
  originalName: string;
}

/** The sources the reel's picture and sound come from, each once. */
export function sourcesInCut(cut: Pick<Cut, "video" | "audio">): string[] {
  return [...new Set([...cut.video.map((v) => v.source), ...cut.audio.map((a) => a.source)])];
}

/**
 * Each wanted original by name, ignoring case (a Mac folder ignores it too). Only the exact name counts: a file
 * with the same name and another extension may be another format, and isn't what the XML names.
 */
export function matchOriginals<T extends { name: string }>(wanted: WantedOriginal[], files: T[]): { found: Map<string, T>; missing: string[] } {
  const byName = new Map(files.map((f) => [f.name.toLowerCase(), f]));
  const found = new Map<string, T>();
  const missing: string[] = [];
  for (const w of wanted) {
    const f = byName.get(w.originalName.toLowerCase());
    if (f) found.set(w.id, f);
    else if (!missing.includes(w.originalName)) missing.push(w.originalName);
  }
  return { found, missing };
}
