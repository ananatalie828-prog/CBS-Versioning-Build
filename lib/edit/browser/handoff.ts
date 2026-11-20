/**
 * The aired video dropped on the story page, held in this tab so Edit can start
 * with it as the package. Video is too big for localStorage, so it lives in
 * memory: it survives moving between pages, not a reload.
 */
let held: { storyId: string; file: File } | null = null;

export const holdPackage = (storyId: string, file: File) => {
  held = { storyId, file };
};

export const heldPackage = (storyId: string | undefined): File | null => (storyId && held?.storyId === storyId ? held.file : null);
