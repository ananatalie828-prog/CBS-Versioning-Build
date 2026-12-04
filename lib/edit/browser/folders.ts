/**
 * The folders this journalist has pointed Edit at before, most recent first,
 * kept on this device. Journalists work out of the same few folders, so the
 * brief starts with the last one filled in and offers the others.
 *
 * Only the path is kept, never anything about the footage in it.
 */

export const FOLDERS_KEY = "msjhub:edit-folders";
export const MAX_FOLDERS = 5;

type Store = Pick<Storage, "getItem" | "setItem">;

function local(): Store | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function recentFolders(store: Store | null = local()): string[] {
  try {
    const raw = store?.getItem(FOLDERS_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && Boolean(x.trim())).slice(0, MAX_FOLDERS) : [];
  } catch {
    return [];
  }
}

export function rememberFolder(folder: string, store: Store | null = local()): void {
  const f = folder.trim();
  if (!f || !store) return;
  try {
    store.setItem(FOLDERS_KEY, JSON.stringify([f, ...recentFolders(store).filter((x) => x !== f)].slice(0, MAX_FOLDERS)));
  } catch {
    /* storage blocked: the brief still works, it just won't remember */
  }
}
