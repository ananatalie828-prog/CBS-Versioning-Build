/**
 * Reaching the originals for the full-quality MP4. A web page can't open a file from a typed path, so the
 * journalist picks the folder once (Chrome and Edge's folder picker; a file picker elsewhere) and the files are
 * found by the names the XML gives them. The folder is remembered until the tab is closed, so a second download
 * doesn't ask again.
 */
import { matchOriginals, type WantedOriginal } from "../originals";

/** The parts of the File System Access API used here, which TypeScript's DOM types leave out. */
interface PickedFolder {
  name: string;
  kind: "directory";
  values(): AsyncIterable<PickedFolder | PickedFile>;
}
interface PickedFile {
  name: string;
  kind: "file";
  getFile(): Promise<File>;
}
type DirectoryPicker = (options?: { id?: string; mode?: "read" }) => Promise<PickedFolder>;

export interface FoundOriginals {
  /** Each source's original, by source id. */
  files: Map<string, File>;
  /** Original names that weren't in the folder (empty when all were found). */
  missing: string[];
  /** The folder's name, to say where they were looked for. */
  folder: string;
}

let remembered: PickedFolder | null = null;

/** Folders below the one picked that are searched too (a camera card keeps its clips a few folders down). */
const DEPTH = 3;

/** The files in the folder and the folders below it, nearest first, stopping as soon as every name is found. */
async function filesIn(folder: PickedFolder, names: Set<string>): Promise<PickedFile[]> {
  const found: PickedFile[] = [];
  const left = new Set(names);
  let level = [folder];
  for (let depth = 0; depth <= DEPTH && level.length && left.size; depth++) {
    const next: PickedFolder[] = [];
    for (const dir of level) {
      for await (const entry of dir.values()) {
        if (entry.kind === "file") {
          if (left.delete(entry.name.toLowerCase())) found.push(entry);
        } else if (!entry.name.startsWith(".")) next.push(entry);
      }
    }
    level = next;
  }
  return found;
}

async function lookIn(folder: PickedFolder, wanted: WantedOriginal[]): Promise<FoundOriginals> {
  const handles = await filesIn(folder, new Set(wanted.map((w) => w.originalName.toLowerCase())));
  const { found, missing } = matchOriginals(wanted, handles);
  const files = new Map<string, File>();
  for (const [id, handle] of found) files.set(id, await handle.getFile());
  return { files, missing, folder: folder.name };
}

/** The files picked with a plain file picker, for a browser without the folder picker. Null if cancelled. */
function pickFiles(): Promise<File[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.addEventListener("change", () => resolve(input.files?.length ? [...input.files] : null), { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}

/**
 * Finds each wanted original. Looks in the folder picked earlier in this tab; asks for one when there's none yet or
 * `again` is set. Call it straight from a click: the browser opens a picker only then. Null if the journalist closes
 * the picker.
 */
export async function findOriginals(wanted: WantedOriginal[], again = false): Promise<FoundOriginals | null> {
  const picker = (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
  if (!picker) {
    const files = await pickFiles();
    if (!files) return null;
    const { found, missing } = matchOriginals(wanted, files);
    return { files: found, missing, folder: "" };
  }
  if (remembered && !again) {
    try {
      return await lookIn(remembered, wanted);
    } catch {
      // The folder was moved or renamed since: ask for it again.
      remembered = null;
    }
  }
  let folder: PickedFolder;
  try {
    folder = await picker({ id: "edit-originals", mode: "read" });
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return null;
    throw err;
  }
  remembered = folder;
  return lookIn(folder, wanted);
}
