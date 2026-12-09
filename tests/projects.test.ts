import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createProject,
  currentProject,
  deleteProject,
  DEFAULT_PROJECT_NAME,
  listProjects,
  progressLine,
  projectHome,
  projectProgress,
  readSlot,
  readStory,
  renameProject,
  setCurrentProject,
  writeSlot,
  writeStory,
} from "@/lib/projects";
import { newStoryInput } from "@/lib/story-input";

/** An in-memory Storage, like the browser's localStorage. */
function memory(seed: Record<string, string> = {}) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
    keys: () => [...m.keys()],
  };
}

describe("projects on this device", () => {
  afterEach(() => vi.useRealTimers());

  it("creates, opens, renames and lists projects, most recent first", () => {
    // Each step a moment apart, as in real use: in the same millisecond the rename ties with b's creation.
    vi.useFakeTimers({ now: 1_700_000_000_000, toFake: ["Date"] });
    const later = () => vi.advanceTimersByTime(1000);
    const s = memory();
    expect(listProjects(s)).toEqual([]);
    expect(currentProject(s)).toBeNull();
    const a = createProject(undefined, s);
    later();
    expect(a.name).toBe(DEFAULT_PROJECT_NAME);
    expect(currentProject(s)?.id).toBe(a.id); // a new project is the open one
    const b = createProject("  News   article 5 ", s);
    expect(b.name).toBe("News article 5");
    later();
    renameProject(a.id, "", s);
    expect(listProjects(s).find((p) => p.id === a.id)?.name).toBe(DEFAULT_PROJECT_NAME); // blank keeps a name
    renameProject(a.id, "Harbor ferry strike", s);
    expect(listProjects(s)[0].name).toBe("Harbor ferry strike"); // renaming counts as working on it
    setCurrentProject(b.id, s);
    expect(currentProject(s)?.name).toBe("News article 5");
  });

  it("keeps each project's work apart, and deleting one removes only its own", () => {
    const s = memory();
    const a = createProject("A", s);
    const b = createProject("B", s);
    writeStory(a.id, newStoryInput({ title: "Story A", script: "script a" }), s);
    writeSlot(a.id, "piece:captions", { input: null, draft: "Draft A" }, s);
    writeSlot(b.id, "write", { script: "b", drafts: [{ platform: "x" }] }, s);
    expect(readStory(a.id, s)).toMatchObject({ id: a.id, title: "Story A" }); // the story's id is the project's
    expect(readStory(b.id, s).title).toBe("");
    expect(readSlot(b.id, "piece:captions", (r) => r, s)).toBeNull();
    expect(progressLine(projectProgress(a.id, s))).toBe("1 piece draft");
    expect(progressLine(projectProgress(b.id, s))).toBe("1 Write draft");
    deleteProject(a.id, s);
    expect(listProjects(s).map((p) => p.name)).toEqual(["B"]);
    expect(s.keys().some((k) => k.includes(a.id))).toBe(false);
    expect(readSlot(b.id, "write", (r) => r, s)).not.toBeNull();
    expect(currentProject(s)?.id).toBe(b.id);
    deleteProject(b.id, s);
    expect(currentProject(s)).toBeNull();
  });

  it("turns stories saved before projects into one project each, once", () => {
    const one = newStoryInput({ id: "s1", title: "Pumpkin regatta", tone: "light" });
    const two = newStoryInput({ id: "s2", title: "", script: "A few lines on the ferry strike." });
    const blank = newStoryInput({ id: "s3" });
    // The old current-story key held a bare id, not JSON.
    const s = memory({ "msjhub:stories": JSON.stringify([one, two, blank]), "msjhub:current": "s2" });
    const list = listProjects(s);
    expect(list.map((p) => [p.id, p.name])).toEqual([
      ["s1", "Pumpkin regatta"],
      ["s2", DEFAULT_PROJECT_NAME],
    ]);
    expect(readStory("s1", s).tone).toBe("light");
    expect(currentProject(s)?.id).toBe("s2");
    expect(s.getItem("msjhub:stories")).toBeNull();
    // Running again changes nothing.
    renameProject("s2", "Ferry strike", s);
    expect(listProjects(s).map((p) => p.name)).toContain("Ferry strike");
  });

  it("reads blocked or malformed storage as empty instead of throwing", () => {
    const s = memory({ "msjhub:projects": "{not json", "msjhub:p:x:story": "[]" });
    expect(listProjects(s)).toEqual([]);
    expect(readStory("x", s).id).toBe("x");
    expect(listProjects(null)).toEqual([]);
  });
});

describe("a project begun from the Write or Editor menu", () => {
  it("opens back where it was begun, and says so in the list", () => {
    const s = memory();
    const w = createProject("Snow parking", s);
    writeSlot(w.id, "write", { script: "Boston city councilors voted", drafts: [] }, s);
    expect(projectHome(projectProgress(w.id, s))).toBe("/write");
    expect(progressLine(projectProgress(w.id, s))).toBe("Script in Write");
    const e = createProject("Ferry", s);
    writeSlot(e.id, "edit-meta", { stage: "brief", version: 0 }, s);
    expect(projectHome(projectProgress(e.id, s))).toBe("/edit");
    expect(progressLine(projectProgress(e.id, s))).toBe("Editor: brief started");
    // One begun with the story questions goes back to them, whatever else it holds.
    writeStory(w.id, newStoryInput({ title: "Snow parking", script: "x" }), s);
    expect(projectHome(projectProgress(w.id, s))).toBe("/start");
    expect(projectHome(projectProgress(createProject("Empty", s).id, s))).toBe("/start");
  });
});
