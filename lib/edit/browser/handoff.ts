/**
 * The aired video dropped on the story page, held in this tab so Edit can start
 * with it as the package. Video is too big for localStorage, so it lives in
 * memory: it survives moving between pages, not a reload.
 *
 * The word-timed transcript made on the story page travels with it, so Edit
 * doesn't transcribe the same video a second time.
 */
import type { Word } from "../types";

let held: { storyId: string; file: File; words: Word[] | null } | null = null;

export const holdPackage = (storyId: string, file: File, words: Word[] | null = null) => {
  held = { storyId, file, words };
};

export const heldPackage = (storyId: string | undefined): File | null => (storyId && held?.storyId === storyId ? held.file : null);

/** The transcript already made for this exact file, if there is one. */
export const heldWords = (file: File): Word[] | null => (held && held.file === file && held.words?.length ? held.words : null);
