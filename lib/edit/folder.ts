/**
 * The folder the full-quality originals are in, as typed or pasted into the
 * brief. The XML joins it to each file name to tell Premiere where to look, so
 * a folder that can't be right must never reach the XML: a blank one used to
 * become "/name", the root of the disk, where the footage never is.
 *
 * A browser never says where an uploaded file came from, so this has to be
 * typed or pasted. The easy way on a Mac is Finder's Option-Command-C on the
 * file itself, which copies its full path, file name included. That is taken
 * here and the file name is trimmed off.
 */

/** Endings that mean the last part of a pasted path is a media file, not a folder. */
const MEDIA_FILE = /\.(mov|mp4|m4v|mxf|mts|m2ts|avi|mkv|mpg|mpeg|wav|aif|aiff|mp3|m4a|braw|r3d)$/i;

/** What was typed or pasted, split into the folder and the file name that was on the end of it (if any). */
function split(input: string, fileNames: string[]): { folder: string; file: string | null } {
  let s = input.trim();
  const quoted = s.match(/^(["'])(.*)\1$/);
  if (quoted) s = quoted[2].trim();
  if (/^file:\/\//i.test(s)) {
    s = s.replace(/^file:\/\/(localhost)?/i, "");
    try {
      s = decodeURIComponent(s);
    } catch {
      /* not an encoded address after all: keep it as typed */
    }
  }
  s = s.replace(/\/+$/, "");
  const cut = s.lastIndexOf("/");
  const last = s.slice(cut + 1);
  const names = new Set(fileNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  if (cut >= 0 && last && (names.has(last.toLowerCase()) || MEDIA_FILE.test(last))) return { folder: s.slice(0, cut).replace(/\/+$/, ""), file: last };
  return { folder: s, file: null };
}

/**
 * Tidies what was typed or pasted into the folder field: surrounding quotes, a
 * file:// address, a trailing slash, and a file name on the end (one of
 * `fileNames`, or anything ending like a media file).
 */
export const cleanFolder = (input: string, fileNames: string[] = []): string => split(input, fileNames).folder;

/** The file name that cleaning takes off the end, so the form can say it did. Null when there is none. */
export const trimmedFileName = (input: string, fileNames: string[] = []): string | null => split(input, fileNames).file;

/**
 * Why a folder can't go into the XML, in words for the journalist, or null when
 * it can. Blank is not a problem to report here (the form and the Files step
 * say what blank means); this is for something typed that can't work.
 */
export function folderProblem(folder: string): string | null {
  const f = folder.trim();
  if (!f) return null;
  if (/\\ /.test(f)) return "This looks like a path dragged into Terminal: it has a backslash before each space. Paste the plain path instead. In Finder, select the file and press Option-Command-C.";
  if (f.startsWith("~")) return "Use the full path instead of ~. In Finder, select the file and press Option-Command-C to copy it.";
  if (!f.startsWith("/")) return "This isn't a full path. A full path starts with a slash, like /Volumes/News/2026/Harbor Ferry.";
  return null;
}

/** The folder as the XML may use it, or "" when it is blank or can't work. */
export function usableFolder(folder: string, fileNames: string[] = []): string {
  const f = cleanFolder(folder, fileNames);
  return f && !folderProblem(f) ? f : "";
}
