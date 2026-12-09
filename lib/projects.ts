import { newStoryInput, parseStoryInput, type StoryInput } from "./story-input";

/**
 * Projects: one per story an MSJ is versioning, kept on this device only. Each
 * project holds its own story answers, piece drafts, Write drafts, Ask
 * conversation and Edit session, so switching projects picks up where you left
 * off. Small state lives in localStorage under `msjhub:p:<id>:<slot>`; Edit's
 * footage and plans are too big for that and live in IndexedDB
 * (lib/edit/browser/session-store.ts).
 *
 * Demo scope: one person, one browser. A real deployment would keep these in
 * CBS's own database instead; the slot names are the seam.
 *
 * Every function takes the Storage to use (localStorage by default) so tests
 * can pass an in-memory one, and none of them throws: blocked storage reads as
 * empty and writes are dropped.
 */
export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export const DEFAULT_PROJECT_NAME = "Untitled project";
export const MAX_PROJECT_NAME = 80;

const PROJECTS_KEY = "msjhub:projects";
const CURRENT_KEY = "msjhub:project";
const slotPrefix = (id: string) => `msjhub:p:${id}:`;
export const slotKey = (id: string, slot: string) => `${slotPrefix(id)}${slot}`;

// Before projects (Nov 23): a list of stories, and before that, a single story.
const LEGACY_STORIES = "msjhub:stories";
const LEGACY_CURRENT = "msjhub:current";
const LEGACY_STORY = "msjhub:story";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

function local(): Store | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function get(s: Store | null, key: string): unknown {
  try {
    const raw = s?.getItem(key);
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function put(s: Store | null, key: string, value: unknown) {
  try {
    s?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked or full: the page still works, it just won't remember */
  }
}

function drop(s: Store | null, key: string) {
  try {
    s?.removeItem(key);
  } catch {
    /* ignore */
  }
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, MAX_PROJECT_NAME) || DEFAULT_PROJECT_NAME;

function parseProject(raw: unknown): Project | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id) return null;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const createdAt = num(r.createdAt, 0);
  return { id: r.id, name: cleanName(typeof r.name === "string" ? r.name : ""), createdAt, updatedAt: num(r.updatedAt, createdAt) };
}

/** Turns the stories saved before projects existed into one project each, once. */
function migrate(s: Store | null) {
  if (!s || get(s, PROJECTS_KEY) !== null) return;
  const stories = [get(s, LEGACY_STORY), ...((get(s, LEGACY_STORIES) as unknown[] | null) ?? [])]
    .map(parseStoryInput)
    .filter((x): x is StoryInput => x !== null && (x.title.trim().length > 0 || x.script.trim().length > 0))
    .filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i);
  if (stories.length === 0 && s.getItem(LEGACY_STORIES) === null && s.getItem(LEGACY_STORY) === null) return;
  const now = Date.now();
  // The list was most recent first; keep that order in updatedAt.
  const projects = stories.map((x, i) => ({ id: x.id, name: cleanName(x.title), createdAt: now - i, updatedAt: now - i }));
  stories.forEach((x) => put(s, slotKey(x.id, "story"), x));
  put(s, PROJECTS_KEY, projects);
  const cur = s.getItem(LEGACY_CURRENT);
  if (cur && projects.some((p) => p.id === cur)) put(s, CURRENT_KEY, cur);
  [LEGACY_STORIES, LEGACY_CURRENT, LEGACY_STORY].forEach((k) => drop(s, k));
}

/** Every project on this device, most recently worked on first. */
export function listProjects(s: Store | null = local()): Project[] {
  migrate(s);
  const raw = get(s, PROJECTS_KEY);
  const list = Array.isArray(raw) ? raw.map(parseProject).filter((p): p is Project => p !== null) : [];
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

const saveList = (s: Store | null, list: Project[]) => put(s, PROJECTS_KEY, list);

export function getProject(id: string, s: Store | null = local()): Project | null {
  return listProjects(s).find((p) => p.id === id) ?? null;
}

/** The project open now, or null if none is (or it was deleted). */
export function currentProject(s: Store | null = local()): Project | null {
  const id = get(s, CURRENT_KEY);
  return typeof id === "string" ? getProject(id, s) : null;
}

export function setCurrentProject(id: string | null, s: Store | null = local()) {
  if (id) put(s, CURRENT_KEY, id);
  else drop(s, CURRENT_KEY);
}

export function createProject(name = DEFAULT_PROJECT_NAME, s: Store | null = local()): Project {
  const now = Date.now();
  const p: Project = { id: newId(), name: cleanName(name), createdAt: now, updatedAt: now };
  saveList(s, [p, ...listProjects(s)]);
  put(s, slotKey(p.id, "story"), newStoryInput({ id: p.id }));
  setCurrentProject(p.id, s);
  return p;
}

export function renameProject(id: string, name: string, s: Store | null = local()): Project | null {
  let out: Project | null = null;
  saveList(
    s,
    listProjects(s).map((p) => (p.id === id ? (out = { ...p, name: cleanName(name), updatedAt: Date.now() }) : p)),
  );
  return out;
}

/** Marks a project as just worked on, so it moves to the top of the list. */
export function touchProject(id: string, s: Store | null = local()) {
  const list = listProjects(s);
  const p = list.find((x) => x.id === id);
  if (!p) return;
  p.updatedAt = Date.now();
  saveList(s, list);
}

/** Deletes a project and everything saved under it in localStorage. Edit's IndexedDB data is removed by the caller. */
export function deleteProject(id: string, s: Store | null = local()) {
  saveList(s, listProjects(s).filter((p) => p.id !== id));
  if (get(s, CURRENT_KEY) === id) drop(s, CURRENT_KEY);
  if (!s) return;
  const keys: string[] = [];
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(slotPrefix(id))) keys.push(k);
    }
  } catch {
    /* ignore */
  }
  keys.forEach((k) => drop(s, k));
}

/** One slot of a project's saved state, parsed; null if missing or malformed. */
export function readSlot<T>(id: string, slot: string, parse: (raw: unknown) => T | null, s: Store | null = local()): T | null {
  const raw = get(s, slotKey(id, slot));
  if (raw === null) return null;
  try {
    return parse(raw);
  } catch {
    return null;
  }
}

export function writeSlot(id: string, slot: string, value: unknown, s: Store | null = local()) {
  put(s, slotKey(id, slot), value);
  touchProject(id, s);
}

/** The project's story. Its id is always the project's, so Edit's hand-off and the story page agree. */
export function readStory(id: string, s: Store | null = local()): StoryInput {
  const story = readSlot(id, "story", parseStoryInput, s);
  return story ? { ...story, id } : newStoryInput({ id });
}

export const writeStory = (id: string, story: StoryInput, s: Store | null = local()) => writeSlot(id, "story", { ...story, id }, s);

export const storyStarted = (story: StoryInput) =>
  story.title.trim().length > 0 || story.script.trim().length > 0 || story.tone !== null || story.material !== null || story.platforms.length > 0;

/* ---------- What each screen saves ---------- */

/** A piece page: the text in its box (null = still the story's script) and the last finished draft. */
export interface PieceSlot {
  input: string | null;
  draft: string;
}
export const pieceSlot = (pieceId: string) => `piece:${pieceId}`;
export function parsePieceSlot(raw: unknown): PieceSlot | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return { input: typeof r.input === "string" ? r.input : null, draft: typeof r.draft === "string" ? r.draft : "" };
}

/** Where Edit got to, mirrored here so Home and the project list can show it without opening IndexedDB. */
export interface EditMeta {
  stage: "brief" | "review" | "words" | "delivery";
  version: number;
}
export function parseEditMeta(raw: unknown): EditMeta | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.stage !== "brief" && r.stage !== "review" && r.stage !== "words" && r.stage !== "delivery") return null;
  return { stage: r.stage, version: typeof r.version === "number" ? r.version : 0 };
}

/** A short summary of how far a project has got, for Home and the project list. */
export interface ProjectProgress {
  story: StoryInput;
  started: boolean;
  piecesDrafted: number;
  writeDrafts: number;
  /** A script typed in Write, drafted or not. */
  writeStarted: boolean;
  questions: number;
  edit: EditMeta | null;
}

export function projectProgress(id: string, s: Store | null = local()): ProjectProgress {
  const story = readStory(id, s);
  let piecesDrafted = 0;
  if (s) {
    try {
      for (let i = 0; i < s.length; i++) {
        const k = s.key(i);
        if (k?.startsWith(slotKey(id, "piece:")) && parsePieceSlot(get(s, k))?.draft) piecesDrafted++;
      }
    } catch {
      /* ignore */
    }
  }
  const write = get(s, slotKey(id, "write")) as { drafts?: unknown; script?: unknown } | null;
  const ask = get(s, slotKey(id, "ask"));
  return {
    story,
    started: storyStarted(story),
    piecesDrafted,
    writeDrafts: Array.isArray(write?.drafts) ? write.drafts.length : 0,
    writeStarted: typeof write?.script === "string" && write.script.trim() !== "",
    questions: Array.isArray(ask) ? ask.filter((m) => (m as { role?: string })?.role === "user").length : 0,
    edit: readSlot(id, "edit-meta", parseEditMeta, s),
  };
}

/** "3 piece drafts · Edit: plan v2", or "" if nothing has been made yet. */
/** Where opening a project goes: a project begun in Write or the Editor, with no story yet, goes back there. */
export function projectHome(p: ProjectProgress): "/start" | "/write" | "/edit" {
  if (p.started) return "/start";
  if (p.edit) return "/edit";
  if (p.writeStarted) return "/write";
  return "/start";
}
export function progressLine(p: ProjectProgress): string {
  const parts: string[] = [];
  if (p.piecesDrafted) parts.push(`${p.piecesDrafted} piece draft${p.piecesDrafted === 1 ? "" : "s"}`);
  if (p.writeDrafts) parts.push(`${p.writeDrafts} Write draft${p.writeDrafts === 1 ? "" : "s"}`);
  else if (p.writeStarted) parts.push("Script in Write");
  if (p.edit?.stage === "brief") parts.push("Editor: brief started");
  if (p.edit?.stage === "review") parts.push(`Edit: plan v${p.edit.version}`);
  if (p.edit?.stage === "words") parts.push(`Edit: checking the words (v${p.edit.version})`);
  if (p.edit?.stage === "delivery") parts.push(`Edit: files ready (v${p.edit.version})`);
  if (p.questions) parts.push(`${p.questions} question${p.questions === 1 ? "" : "s"} asked`);
  return parts.join(" · ");
}
