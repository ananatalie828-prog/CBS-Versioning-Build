/**
 * Edit's progress for each project, kept in this browser's IndexedDB so it
 * survives switching projects and reloading: the brief and its footage, what was
 * learned from the footage, every plan version, the caption edits from the Words
 * step, and the approved delivery.
 *
 * Footage stays on this computer, as before; it's just kept by the browser now
 * instead of only in the open tab. Each file is written once and then referred
 * to by id, so saving the brief as it's typed doesn't copy the video again.
 * Files nothing refers to any more are deleted on the next save.
 */
import type { Logo } from "../../station-logo";
import type { BriefState, FileRow } from "@/components/edit/BriefForm";
import type { Cut } from "../cut";
import type { Caption, Plan, Shot, SourceAnalysis, SourceInfo, Word } from "../types";
import type { CaptionEdits } from "../words";
import type { StationTaste } from "../../station-taste";

export type PlanInput = { brief: BriefState["brief"]; station?: StationTaste; sources: SourceInfo[]; words: Record<string, Word[]>; shots: (Shot & { frame?: string; sameAs?: string })[] };

/** Everything learned from the footage. */
export interface Job {
  input: PlanInput;
  analyses: Map<string, SourceAnalysis>;
  sources: Map<string, SourceInfo>;
  files: Map<string, File>;
  thumbs: Record<string, string>;
}

export interface EditDelivery {
  version: number;
  at: Date;
  cut: Cut;
  captions: Caption[];
  warnings: string[];
  xml: string;
  /** The captions' font, as the XML names it, so the preview draws the same one. Missing in files made before there was a choice: Arial. */
  font?: string;
  /** The station's logos as the XML placed them, so the preview draws them the same. Missing or empty: none. */
  logos?: Logo[];
  /** The folder the XML says the logos are in, so a new footage folder keeps it. */
  logoFolder?: string;
  /**
   * What the cut was checked against before the files were made: "frames", every frame around every clip
   * (cleanCut); "shots", only the shot list, because the footage couldn't be read frame by frame. Missing in
   * files made before the check existed.
   */
  checked?: "frames" | "shots";
}

export interface EditSession {
  /** "review" approves the edit (soundbites, shots, timing); "words" approves the captions; "delivery" is the files. */
  stage: "brief" | "review" | "words" | "delivery";
  brief: BriefState;
  job: Job | null;
  plans: Plan[];
  delivery: EditDelivery | null;
  /** Spellings and caption lines changed in the Words step, kept apart from the plans. Missing in sessions saved before that step existed. */
  edits?: CaptionEdits;
}

/* ---------- Stored shape: files swapped for ids ---------- */

type FileRef = { fileId: string };
type StoredRow = Omit<FileRow, "file"> & { file: FileRef };
interface StoredSession {
  stage: EditSession["stage"];
  brief: Omit<BriefState, "rows" | "reporterFile"> & { rows: StoredRow[]; reporterFile: FileRef | null };
  job: (Omit<Job, "files"> & { files: [string, FileRef][] }) | null;
  plans: Plan[];
  delivery: EditDelivery | null;
  edits?: CaptionEdits;
}

const DB = "msjhub";
const SESSIONS = "edit-sessions";
const FILES = "edit-files";

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB unavailable"));
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(SESSIONS);
      req.result.createObjectStore(FILES);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbp.catch(() => (dbp = null));
  return dbp;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("aborted"));
  });

const result = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/** A key range covering every file of one project. */
const filesOf = (projectId: string) => IDBKeyRange.bound(`${projectId}/`, `${projectId}/￿`);

/* ---------- File ids ---------- */

const ids = new WeakMap<File, string>();
/** Files already written, per project, so they aren't written again. */
const written = new Set<string>();
const idOf = (f: File) => {
  let id = ids.get(f);
  if (!id) ids.set(f, (id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`));
  return id;
};

/* ---------- Memory cache: switching back within the tab is instant and keeps the same File objects ---------- */

const cache = new Map<string, EditSession | null>();
const queue = new Map<string, Promise<void>>();

/** The project's saved Edit session, or null if there isn't one (or it can't be read). */
export async function loadEditSession(projectId: string): Promise<EditSession | null> {
  if (cache.has(projectId)) return cache.get(projectId)!;
  await queue.get(projectId);
  try {
    const d = await db();
    const tx = d.transaction([SESSIONS, FILES], "readonly");
    const stored = (await result(tx.objectStore(SESSIONS).get(projectId))) as StoredSession | undefined;
    if (!stored) return null;
    const keys = (await result(tx.objectStore(FILES).getAllKeys(filesOf(projectId)))) as string[];
    const blobs = (await result(tx.objectStore(FILES).getAll(filesOf(projectId)))) as File[];
    const byId = new Map<string, File>();
    keys.forEach((k, i) => {
      const id = k.slice(projectId.length + 1);
      byId.set(id, blobs[i]);
      ids.set(blobs[i], id);
      written.add(k);
    });
    const file = (r: FileRef) => {
      const f = byId.get(r.fileId);
      if (!f) throw new Error("missing footage");
      return f;
    };
    const session: EditSession = {
      stage: stored.stage,
      brief: { ...stored.brief, rows: stored.brief.rows.map((r) => ({ ...r, file: file(r.file) })), reporterFile: stored.brief.reporterFile ? file(stored.brief.reporterFile) : null },
      job: stored.job ? { ...stored.job, files: new Map(stored.job.files.map(([k, r]) => [k, file(r)])) } : null,
      plans: stored.plans,
      delivery: stored.delivery,
      edits: stored.edits,
    };
    cache.set(projectId, session);
    return session;
  } catch (err) {
    // Unreadable (or footage missing): start fresh rather than half-restore.
    console.warn("Couldn't restore the saved Edit session", err);
    return null;
  }
}

/** Saves the project's Edit session. Saves for one project run in order; failures are logged, not thrown. */
export function saveEditSession(projectId: string, session: EditSession): Promise<void> {
  cache.set(projectId, session);
  const run = async () => {
    const files = new Map<string, File>();
    const ref = (f: File): FileRef => {
      const id = idOf(f);
      files.set(id, f);
      return { fileId: id };
    };
    const stored: StoredSession = {
      stage: session.stage,
      brief: { ...session.brief, rows: session.brief.rows.map((r) => ({ ...r, file: ref(r.file) })), reporterFile: session.brief.reporterFile ? ref(session.brief.reporterFile) : null },
      job: session.job ? { ...session.job, files: [...session.job.files].map(([k, f]) => [k, ref(f)]) } : null,
      plans: session.plans,
      delivery: session.delivery,
      edits: session.edits,
    };
    const d = await db();
    const tx = d.transaction([SESSIONS, FILES], "readwrite");
    const fs = tx.objectStore(FILES);
    for (const [id, f] of files) {
      const key = `${projectId}/${id}`;
      if (!written.has(key)) fs.put(f, key);
    }
    tx.objectStore(SESSIONS).put(stored, projectId);
    // Footage nothing refers to any more (removed from the brief, or a new cut started).
    const keys = (await result(fs.getAllKeys(filesOf(projectId)))) as string[];
    const stale = keys.filter((k) => !files.has(k.slice(projectId.length + 1)));
    stale.forEach((k) => fs.delete(k));
    await done(tx);
    for (const id of files.keys()) written.add(`${projectId}/${id}`);
    stale.forEach((k) => written.delete(k));
  };
  const next = (queue.get(projectId) ?? Promise.resolve()).then(run).catch((err) => console.warn("Couldn't save the Edit session", err));
  queue.set(projectId, next);
  return next;
}

/** Removes a project's Edit session and footage. */
export async function deleteEditSession(projectId: string): Promise<void> {
  cache.delete(projectId);
  await queue.get(projectId);
  try {
    const d = await db();
    const tx = d.transaction([SESSIONS, FILES], "readwrite");
    tx.objectStore(SESSIONS).delete(projectId);
    tx.objectStore(FILES).delete(filesOf(projectId));
    await done(tx);
    for (const k of [...written]) if (k.startsWith(`${projectId}/`)) written.delete(k);
  } catch (err) {
    console.warn("Couldn't delete the Edit session", err);
  }
}

/* ---------- The station's logos ---------- */

/**
 * Each logo's PNG from the Station style page, kept with the footage under the
 * logo's id. The keys have no project's prefix, so no project's save or delete
 * ever reaches them. Their settings are kept apart (lib/station-logo).
 */
const logoKey = (id: string) => `@station/logo/${id}`;

/** A logo's PNG, or null if it isn't in this browser (or can't be read). */
export async function loadLogoImage(id: string): Promise<Blob | null> {
  try {
    const d = await db();
    const blob = (await result(d.transaction(FILES, "readonly").objectStore(FILES).get(logoKey(id)))) as Blob | undefined;
    return blob ?? null;
  } catch (err) {
    console.warn("Couldn't read a station logo", err);
    return null;
  }
}

/** Saves a logo's PNG. Throws if the browser won't keep it. */
export async function saveLogoImage(id: string, blob: Blob): Promise<void> {
  const d = await db();
  const tx = d.transaction(FILES, "readwrite");
  tx.objectStore(FILES).put(blob, logoKey(id));
  await done(tx);
}

/** Removes a logo's PNG. */
export async function deleteLogoImage(id: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(FILES, "readwrite");
  tx.objectStore(FILES).delete(logoKey(id));
  await done(tx);
}
