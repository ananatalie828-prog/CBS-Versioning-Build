import { describe, expect, it } from "vitest";
import { buildCaptions, endsPhrase, toSrt } from "@/lib/edit/captions";
import { bridgeGaps, buildCut, capSpans, edgesOf, EXACT_GUARD, findTrims, keepWholePieces, MIN_PICTURE, PUNCH_IN, SHOT_GUARD, shotSpans, splitEdits, usableShot, type VideoClip } from "@/lib/edit/cut";
import { buildEnvelope, Envelope } from "@/lib/edit/envelope";
import { cleanFolder, folderProblem, trimmedFileName, usableFolder } from "@/lib/edit/folder";
import { LENGTH_MARKS_S, LENGTH_MAX_S, LENGTH_MIN_S, lengthFit, lengthLabel, lengthSpoken } from "@/lib/edit/length";
import { PlanRequest } from "@/lib/edit/request";
import { MAX_FOLDERS, recentFolders, rememberFolder } from "@/lib/edit/browser/folders";
import { normalizePlan } from "@/lib/edit/plan";
import { fileTime, leftOut, LONG_S } from "@/lib/edit/omitted";
import { MAX_PIECE_SECONDS } from "@/lib/edit/browser/whisper";
import { joinWordPieces, speechSegments } from "@/lib/edit/segments";
import { locate, VERIFIED_SCORE } from "@/lib/edit/text";
import type { EnvelopeData, Plan, PlanBeat, SourceAnalysis, SourceInfo, Word } from "@/lib/edit/types";
import { approveAllNames, buildEditedCaptions, captionLines, forNewPlan, handEdits, isEdited, nameStates, NO_EDITS, setLine, setName, type CaptionEdits } from "@/lib/edit/words";
import { buildXml, CAPTION_TITLE, fillScale, fitScale, horiz, pathUrl, placement } from "@/lib/edit/xml";
import { canReframe, cropImageStyle, cropWindow, reframe } from "@/lib/edit/framing";
import { drawFrame, fontStack } from "@/lib/edit/browser/render";
import { logoBox, logoMotion, newLogo } from "@/lib/station-logo";
import { CAPTION_FONTS, captionBold, captionFontOf, paceOf, ReelStyle } from "@/lib/station-taste";

/** A fake source: words at given times, loud while a word is spoken, quiet otherwise. */
function fakeSource(id: string, spoken: [number, string][], duration = 20): { info: SourceInfo; an: SourceAnalysis } {
  const words: Word[] = spoken.map(([t, w]) => ({ t, w }));
  const step = 0.02;
  const db: number[] = [];
  for (let i = 0; i < duration / step; i++) {
    const t = i * step + step / 2;
    // Speech runs from a word's start until 0.3 s later.
    db.push(words.some((w) => t >= w.t - 0.1 && t < w.t + 0.3) ? -18 : -55);
  }
  const env: EnvelopeData = { t0: step / 2, step, db };
  const info: SourceInfo = { id, role: "package", originalName: `${id}.mov`, originalFolder: "/Volumes/News", width: 1280, height: 720, fps: 29.97, duration, hasVideo: true, audioRate: 48000, audioChannels: 2 };
  return { info, an: { sourceId: id, words, env, shots: [] } };
}

const line = (start: number, text: string, gap = 0.35): [number, string][] => text.split(" ").map((w, i) => [start + i * gap, w]);

function beat(n: number, text: string, src_in: number, src_out: number, video: PlanBeat["video"], extra: Partial<PlanBeat> = {}): PlanBeat {
  return {
    n,
    reel_in: 0,
    reel_out: 0,
    audio: { kind: "SOT", speaker: "Maria", text, source: "s1", src_in, src_out, verified: true },
    video,
    keep_pauses: false,
    trims: [],
    note: "",
    alternates: [],
    ...extra,
  };
}

describe("finding a quoted line in the transcript", () => {
  const words = [...line(1, "I said we would be back"), ...line(4, "What are you can tell the voters about")].map(([t, w]) => ({ t, w }));

  it("finds the line near the hinted time", () => {
    const loc = locate("I said we would be back", words, 1, 3)!;
    expect(words[loc.first].w).toBe("I");
    expect(words[loc.last].w).toBe("back");
    expect(loc.score).toBe(1);
  });

  it("still verifies a line with one word Whisper misheard", () => {
    const loc = locate("What are you gonna tell the voters about", words, 4, 7)!;
    expect(loc.score).toBeGreaterThanOrEqual(VERIFIED_SCORE);
  });

  it("picks the stretch that matches the line, not an earlier phrase that starts the same way", () => {
    const ws = [...line(41, "And I went to the store."), ...line(44, "I went to the dock to see it.")].map(([t, w]) => ({ t, w }));
    const loc = locate("I went to the dock to see it.", ws, 44, 47)!;
    expect(ws[loc.first].t).toBe(44); // not the "I" at 41.35
    expect(ws[loc.last].w).toBe("it.");
    expect(loc.score).toBe(1);
  });

  it("treats hyphenated words and spaced words as the same (five-year-old, five year old)", () => {
    const ws = line(56, "the five year old and the three year old met the ex mayor at the dock").map(([t, w]) => ({ t, w }));
    const loc = locate("The five-year-old and the three-year-old met the ex-mayor at the dock", ws, 56, 63)!;
    expect(loc.score).toBe(1);
  });

  it("scores a line that isn't in the transcript low", () => {
    const loc = locate("The mayor resigned this morning after the vote", words);
    expect(loc === null || loc.score < 0.5).toBe(true);
  });
});

describe("loudness trace", () => {
  it("turns samples into 20 ms dB steps", () => {
    const sr = 1000;
    const samples = new Float32Array(sr); // 1 s: first half loud, second half silent
    for (let i = 0; i < sr / 2; i++) samples[i] = 0.5;
    const env = buildEnvelope(samples, sr);
    expect(env.db.length).toBe(50);
    expect(env.db[0]).toBeGreaterThan(-10);
    expect(env.db[49]).toBeLessThan(-100);
  });

  it("finds pauses inside a stretch but not at its edges", () => {
    const { an } = fakeSource("s1", [...line(1, "one two"), ...line(3.5, "three four")]);
    const env = new Envelope(an.env);
    const runs = env.quietRuns(0.8, 4.2, env.threshold(0.8, 4.2), 0.5);
    expect(runs).toHaveLength(1);
    expect(runs[0][0]).toBeGreaterThan(1.5);
    expect(runs[0][1]).toBeLessThan(3.5);
  });
});

describe("cutting", () => {
  // "and the ferry" comes after a pause, plus an "um".
  const spoken = [...line(1, "We waited at the dock all night long"), ...line(5, "um and the ferry came in at dawn")];
  const { info, an } = fakeSource("s1", spoken);
  const sources = new Map([["s1", info]]);
  const analyses = new Map([["s1", an]]);
  const text = "We waited at the dock all night long and the ferry came in at dawn";
  const shot = { shot: "s1-V1", source: "s1", src_in: 0.9, src_out: 7.5, shot_start: 0, shot_end: 20, label: "Close-up", framing: "", fit: "fill" as const, cx: 0.58, cx_end: null, zoom: 1 };

  it("shortens long pauses and takes out ums", () => {
    const { trims } = findTrims(0.9, 7.4, an);
    expect(trims.map((t) => t.kind).sort()).toEqual(["pause", "um"]);
    const pause = trims.find((t) => t.kind === "pause")!;
    // "long" ends at 3.75 s and "um" starts at 4.9 s: a 1.15 s pause, cut down to 0.25 s.
    expect(pause.dur).toBeCloseTo(0.9, 1);
  });

  it("keeps the pauses when the plan says so", () => {
    const cut = buildCut([beat(1, text, 0.9, 7.4, [shot], { keep_pauses: true })], analyses, sources);
    expect(cut.beats[0].trims).toHaveLength(0);
    expect(cut.audio).toHaveLength(1);
  });

  it("plays a speaker on camera as spoken: no pause or um comes out, so the face never jumps", () => {
    const cut = buildCut([beat(1, text, 0.9, 7.4, [shot])], analyses, sources);
    expect(cut.beats[0].trims).toHaveLength(0);
    expect(cut.audio).toHaveLength(1);
    expect(cut.video).toHaveLength(1);
    expect(cut.video[0].src_in).toBeCloseTo(cut.audio[0].src_in, 2); // picture stays in sync
    expect(cut.video[0].zoom).toBe(1);
    expect(cut.duration).toBeCloseTo(cut.audio[0].reel_out - cut.audio[0].reel_in, 3);
  });

  it("still tightens pauses and ums under voice-over, where the picture is b-roll", () => {
    const broll = { ...shot, shot: "s1-V9", src_in: 8, src_out: 14, shot_start: 8, shot_end: 20, label: "Harbor" };
    const vo = beat(1, text, 0.9, 7.4, [broll]);
    const cut = buildCut([{ ...vo, audio: { ...vo.audio, kind: "VO" } }], analyses, sources);
    expect(cut.beats[0].trims.map((t) => t.kind).sort()).toEqual(["pause", "um"]);
    expect(cut.audio.length).toBeGreaterThan(1);
    expect(cut.video).toHaveLength(1); // one continuous b-roll clip: the trims don't show
  });

  it("lays B-roll over a line without following the audio", () => {
    const broll = { ...shot, shot: "s1-V9", src_in: 8, src_out: 11, shot_start: 8, shot_end: 20, label: "Courtroom" };
    const cut = buildCut([beat(1, text, 0.9, 7.4, [broll], { keep_pauses: true })], analyses, sources);
    expect(cut.video).toHaveLength(1);
    // Planned from the shot's first frame, it starts a guard inside it: the detected edge is only an estimate.
    expect(cut.video[0].src_in).toBeCloseTo(8 + SHOT_GUARD, 3);
    expect(cut.video[0].reel_out - cut.video[0].reel_in).toBeCloseTo(cut.duration, 3);
  });

  it("captions use the plan's words, at most 5 per card, never overlapping", () => {
    const beats = [beat(1, text, 0.9, 7.4, [shot])];
    const cut = buildCut(beats, analyses, sources);
    const { captions, warnings } = buildCaptions(beats, cut, analyses, 30000 / 1001);
    expect(warnings).toEqual([]);
    expect(captions.map((c) => c.text).join(" ")).toBe(text);
    for (const [i, c] of captions.entries()) {
      expect(c.text.split(" ").length).toBeLessThanOrEqual(5);
      expect(c.out).toBeGreaterThan(c.in);
      if (i) expect(c.in).toBeGreaterThanOrEqual(captions[i - 1].out - 1e-9);
    }
    expect(toSrt(captions)).toMatch(/^1\n00:00:00,\d{3} --> 00:00:\d\d,\d{3}\nWe waited/);
  });
});

describe("transcribing in pieces", () => {
  it("cuts the soundtrack in pauses, at most 25 s a piece, covering all of it", () => {
    const spoken: [number, string][] = [];
    for (let t = 0.5; t < 70; t += 0.35) spoken.push([t, "word"]);
    // Pauses at about 20 s and 41 s (no words between).
    const { an } = fakeSource("s1", spoken.filter(([t]) => !(t > 19.6 && t < 20.6) && !(t > 40.6 && t < 41.6)), 70);
    const pieces = speechSegments(an.env, 70);
    expect(pieces[0][0]).toBe(0);
    expect(pieces[pieces.length - 1][1]).toBe(70);
    for (let i = 1; i < pieces.length; i++) expect(pieces[i][0]).toBe(pieces[i - 1][1]);
    for (const [a, b] of pieces) expect(b - a).toBeLessThanOrEqual(25.001);
    expect(pieces.some(([, b]) => b > 19.8 && b < 20.8)).toBe(true); // cut in the pause, not mid-word
  });

  it("fills Whisper's 30-second window instead of half-filling it", () => {
    // Seven minutes of speech with a pause in every seventh second, like a package.
    const spoken: [number, string][] = [];
    for (let t = 0.5; t < 420; t += 0.35) if (Math.floor(t) % 7 !== 6) spoken.push([t, "word"]);
    const { an } = fakeSource("s1", spoken, 420);

    // Whisper's encoder reads a 30 s window whatever it is handed, so the number of
    // pieces is the cost: at 15 s it paid for a full window to transcribe half of one.
    const pieces = speechSegments(an.env, 420, MAX_PIECE_SECONDS);
    expect(pieces.length).toBeLessThan(speechSegments(an.env, 420, 15).length * 0.65);

    // Still cut in pauses, still covering every second of the soundtrack.
    expect(pieces[0][0]).toBe(0);
    expect(pieces[pieces.length - 1][1]).toBe(420);
    for (let i = 1; i < pieces.length; i++) expect(pieces[i][0]).toBe(pieces[i - 1][1]);
    for (const [a, b] of pieces) expect(b - a).toBeLessThanOrEqual(MAX_PIECE_SECONDS + 0.001);
  });

  it("keeps a piece inside that window, or Whisper starts merging chunks and drops words", () => {
    expect(MAX_PIECE_SECONDS).toBeLessThan(30);
  });

  it("joins the browser Whisper's word pieces back together", () => {
    const joined = joinWordPieces([
      { t: 1, w: "five" },
      { t: 1.2, w: "-year" },
      { t: 1.4, w: "-old" },
      { t: 2, w: "Sam" },
      { t: 3, w: "ex" },
      { t: 3.1, w: "-mayor," },
    ]);
    expect(joined.map((w) => w.w)).toEqual(["five-year-old", "Sam", "ex-mayor,"]);
    expect(joined[0].t).toBe(1);
  });
});

describe("planning", () => {
  it("verifies lines as transcribed, then shows confirmed spellings for misheard names", () => {
    const words = line(56, "The ferry docked in pea body with captain Kathryn Lee").map(([t, w]) => ({ t, w }));
    const info = fakeSource("s1", []).info;
    const plan = normalizePlan(
      {
        why: [],
        changed: "",
        beats: [{ kind: "VO", speaker: "Reporter", text: "The ferry docked in pea body with captain Kathryn Lee", source: "s1", start: 56, end: 59, video: [], keep_pauses: false, note: "", alternates: [] }],
        names: [
          { name: "Peabody", who: "Town", source: "From the story", beats: [1], heard_as: "pea body" },
          { name: "Katherine", who: "Captain", source: "On screen: lower third", beats: [1], heard_as: "Kathryn" },
        ],
        checks: [],
      },
      { brief: { slug: "T", lengthS: 30, source: "package", reporter: "none", reporterName: "", reporterWords: "", mustInclude: "", mustAvoid: "", direction: "" }, sources: [info], words: { s1: words }, shots: [] },
      1,
      null,
      true,
    );
    expect(plan.beats[0].audio.verified).toBe(true);
    expect(plan.beats[0].audio.text).toBe("The ferry docked in Peabody with captain Katherine Lee");
    expect(plan.names.map((n) => n.heard_as)).toEqual(["pea body", "Kathryn"]);
    expect(plan.checks[0]).toEqual({ level: "ok", text: "Every line matches the transcript word for word." });
  });

  it("flags a line that isn't in the transcript", () => {
    const info = fakeSource("s1", []).info;
    const plan = normalizePlan(
      { why: [], changed: "", beats: [{ kind: "VO", speaker: "Reporter", text: "The mayor resigned this morning after a long vote", source: "s1", start: 1, end: 4, video: [], keep_pauses: false, note: "", alternates: [] }], names: [], checks: [] },
      { brief: { slug: "T", lengthS: 30, source: "package", reporter: "none", reporterName: "", reporterWords: "", mustInclude: "", mustAvoid: "", direction: "" }, sources: [info], words: { s1: line(1, "I said we would be back").map(([t, w]) => ({ t, w })) }, shots: [] },
      1,
      null,
      true,
    );
    expect(plan.beats[0].audio.verified).toBe(false);
    expect(plan.checks.some((c) => c.level === "warn" && /weren't found/.test(c.text))).toBe(true);
  });
});

describe("Premiere XML", () => {
  it("uses the Center convention confirmed in Premiere (first test reel: cx 0.58 at 266.667%)", () => {
    const { info } = fakeSource("s1", []);
    const scale = fillScale(info, 1);
    expect(scale).toBeCloseTo(266.667, 2);
    expect(horiz(0.58, scale, info)).toBeCloseTo(-0.213333, 5);
    expect(horiz(0.99, scale, info)).toBeCloseTo(-(1 - 1080 / 2.66667 / 1280 / 2 - 0.5) * 2.66667, 3); // kept inside the frame
  });

  it("writes picture, captions, both audio channels and a marker per beat", () => {
    const { info, an } = fakeSource("s1", line(1, "We waited at the dock all night"));
    const beats = [beat(1, "We waited at the dock all night", 0.9, 3.5, [{ shot: "s1-V1", source: "s1", src_in: 0.9, src_out: 3.5, shot_start: 0, shot_end: 10, label: "Close-up", framing: "", fit: "fill" as const, cx: 0.4, cx_end: 0.6, zoom: 1 }])];
    const sources = new Map([["s1", info]]);
    const analyses = new Map([["s1", an]]);
    const cut = buildCut(beats, analyses, sources);
    const { captions } = buildCaptions(beats, cut, analyses, 30000 / 1001);
    const xml = buildXml({ name: "Test reel", cut, beats, sources: [info], captions });
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>')).toBe(true);
    expect(xml.match(/<clipitem id="clipitem-v/g)).toHaveLength(cut.video.length);
    expect(xml.match(/<clipitem id="clipitem-a1-/g)).toHaveLength(cut.audio.length);
    expect(xml.match(/<clipitem id="clipitem-a2-/g)).toHaveLength(cut.audio.length);
    expect(xml.match(/<generatoritem /g)).toHaveLength(captions.length);
    // Premiere draws Text generators 4x their Size, so the 64 px caption is written as 16.
    expect([...xml.matchAll(/<parameterid>fontsize<\/parameterid>[\s\S]*?<value>([\d.]+)<\/value>/g)].map((m) => +m[1])).toEqual(captions.map(() => 16));
    expect(xml.match(/<marker>/g)).toHaveLength(1);
    expect(xml.match(/<keyframe>/g)).toHaveLength(2); // the pan
    expect(xml).toContain("<pathurl>file://localhost/Volumes/News/s1.mov</pathurl>");
    // The file is described once, then referenced.
    expect(xml.match(/<file id="file-s1">/g)).toHaveLength(1);
    // Tags balance.
    const opens = (xml.match(/<(?!\/|\?|!)[a-zA-Z]+(?: [^>]*)?(?<!\/)>/g) ?? []).length;
    const closes = (xml.match(/<\/[a-zA-Z]+>/g) ?? []).length;
    expect(opens).toBe(closes);
  });
});

describe("where Premiere finds the originals", () => {
  const { info, an } = fakeSource("s1", line(1, "We waited at the dock all night"));
  const beats = [beat(1, "We waited at the dock all night", 0.9, 3.5, [{ shot: "s1-V1", source: "s1", src_in: 0.9, src_out: 3.5, shot_start: 0, shot_end: 10, label: "Close-up", framing: "", fit: "fill" as const, cx: 0.5, cx_end: null, zoom: 1 }])];
  const analyses = new Map([["s1", an]]);
  const cut = buildCut(beats, analyses, new Map([["s1", info]]));
  const xmlWith = (originalFolder: string) => buildXml({ name: "Reel", cut, beats, sources: [{ ...info, originalName: "HARBOR FERRY.mov", originalFolder }], captions: [] });

  it("with the folder filled in, points each file at its original", () => {
    expect(xmlWith("/Volumes/News/2026/Harbor Ferry")).toContain("<pathurl>file://localhost/Volumes/News/2026/Harbor%20Ferry/HARBOR%20FERRY.mov</pathurl>");
    expect(xmlWith("/Volumes/News/2026/Harbor Ferry/")).toContain("<pathurl>file://localhost/Volumes/News/2026/Harbor%20Ferry/HARBOR%20FERRY.mov</pathurl>");
  });

  it("with the folder blank, writes no path instead of one that points at the root of the disk", () => {
    // This used to come out as file://localhost/HARBOR%20FERRY.mov: an absolute path that is never right.
    for (const blank of ["", "   "]) {
      const xml = xmlWith(blank);
      expect(xml).not.toContain("<pathurl>");
      expect(xml).not.toContain("file://");
      // The file is still named, so it can be linked by hand, and the XML is still well formed.
      expect(xml).toMatch(/<file id="file-s1">\s*<name>HARBOR FERRY\.mov<\/name>\s*<rate>/);
      const opens = (xml.match(/<(?!\/|\?|!)[a-zA-Z]+(?: [^>]*)?(?<!\/)>/g) ?? []).length;
      expect(opens).toBe((xml.match(/<\/[a-zA-Z]+>/g) ?? []).length);
    }
    expect(pathUrl({ ...info, originalFolder: "" })).toBeNull();
  });

  it("takes a pasted file path and keeps the folder", () => {
    // Finder's Option-Command-C on the file copies this: unescaped, file name included.
    const pasted = "/Volumes/News/MIT Fall 2026/Harbor Ferry/HARBOR FERRY.mov";
    expect(cleanFolder(pasted, ["HARBOR FERRY.mov"])).toBe("/Volumes/News/MIT Fall 2026/Harbor Ferry");
    expect(trimmedFileName(pasted, ["HARBOR FERRY.mov"])).toBe("HARBOR FERRY.mov");
    // The proxy's own name, or any media file, is taken off too. The match ignores case.
    expect(cleanFolder("/Volumes/News/Harbor/harbor_ferry_proxy.MP4")).toBe("/Volumes/News/Harbor");
    expect(cleanFolder("/Volumes/News/Harbor/A001C003.mxf")).toBe("/Volumes/News/Harbor");
    // A folder is left alone, even one with a dot in its name.
    expect(cleanFolder("/Volumes/News/Harbor Ferry v1.2/")).toBe("/Volumes/News/Harbor Ferry v1.2");
    expect(trimmedFileName("/Volumes/News/Harbor Ferry v1.2/")).toBeNull();
    // Quotes around it and a file:// address are tidied.
    expect(cleanFolder('"/Volumes/News/Harbor Ferry"')).toBe("/Volumes/News/Harbor Ferry");
    expect(cleanFolder("file:///Volumes/News/Harbor%20Ferry/HARBOR%20FERRY.mov")).toBe("/Volumes/News/Harbor Ferry");
    // And the XML does the same, so a file path saved in an older brief still links.
    expect(xmlWith(pasted)).toContain("<pathurl>file://localhost/Volumes/News/MIT%20Fall%202026/Harbor%20Ferry/HARBOR%20FERRY.mov</pathurl>");
  });

  it("leaves out a folder that can't work, and says why", () => {
    // Dragging into Terminal escapes the spaces. That isn't untangled here, only caught.
    const escaped = "/Volumes/News/MIT\\ Fall\\ 2026";
    expect(folderProblem(escaped)).toMatch(/Terminal/);
    expect(folderProblem("~/Movies/Harbor")).toMatch(/full path/);
    expect(folderProblem("Volumes/News")).toMatch(/starts with a slash/);
    expect(folderProblem("/Volumes/News/Harbor Ferry")).toBeNull();
    expect(folderProblem("")).toBeNull(); // blank is said elsewhere, not as a mistake in what was typed
    for (const bad of [escaped, "~/Movies/Harbor", "Volumes/News"]) {
      expect(usableFolder(bad)).toBe("");
      expect(xmlWith(bad)).not.toContain("<pathurl>");
    }
  });

  it("remembers the last few folders, most recent first", () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    expect(recentFolders(store)).toEqual([]);
    rememberFolder("/Volumes/News/A", store);
    rememberFolder("/Volumes/News/B", store);
    rememberFolder("/Volumes/News/A", store); // used again: moves to the front, not listed twice
    rememberFolder("  ", store); // a blank folder isn't one to offer next time
    expect(recentFolders(store)).toEqual(["/Volumes/News/A", "/Volumes/News/B"]);
    for (let i = 0; i < 9; i++) rememberFolder(`/Volumes/News/${i}`, store);
    expect(recentFolders(store)).toHaveLength(MAX_FOLDERS);
    expect(recentFolders(store)[0]).toBe("/Volumes/News/8");
    // Junk in storage, or no storage at all, is an empty list rather than an error.
    data.set("msjhub:edit-folders", "{not json");
    expect(recentFolders(store)).toEqual([]);
    expect(recentFolders(null)).toEqual([]);
  });
});

describe("two-shot reframing", () => {
  // Interviewer then guest, both in one wide two-shot (s1-V1, 0-8 s).
  const spoken = [...line(1, "So what happened that night"), ...line(4, "We waited at the dock until dawn")];
  const { info, an } = fakeSource("s1", spoken);
  const sources = new Map([["s1", info]]);
  const analyses = new Map([["s1", an]]);
  const text = "So what happened that night We waited at the dock until dawn";
  const left = { shot: "s1-V1", source: "s1", src_in: 0.9, src_out: 3.9, label: "Two-shot, interviewer", framing: "", cx: 0.25, cx_end: null, zoom: 1 };
  const right = { shot: "s1-V1", source: "s1", src_in: 3.9, src_out: 6.6, label: "Two-shot, guest", framing: "", cx: 0.75, cx_end: null, zoom: 1 };

  it("hard-cuts between faces when one shot is split into back-to-back entries", () => {
    const cut = buildCut([beat(1, text, 0.9, 6.6, [left, right], { keep_pauses: true })], analyses, sources);
    expect(cut.video.map((v) => v.cx)).toEqual([0.25, 0.75]);
    expect(cut.video.every((v) => v.cx_end === null)).toBe(true);
    expect(cut.video[1].reel_in).toBeCloseTo(cut.video[0].reel_out, 3);
    // The picture stays in sync with the audio across the switch.
    expect(cut.video[1].src_in).toBeCloseTo(cut.video[0].src_in + (cut.video[0].reel_out - cut.video[0].reel_in), 2);
  });
});

describe("b-roll pace, cut timing and gaps", () => {
  const spoken = line(1, "We waited at the dock all night long and the ferry came in at dawn"); // "ferry" at 4.5 s
  const text = "We waited at the dock all night long and the ferry came in at dawn";
  const { info, an } = fakeSource("s1", spoken);
  const broll = fakeSource("s2", [], 30).info;
  const sources = new Map([["s1", info], ["s2", broll]]);
  const analyses = new Map([["s1", an]]);
  const shot = (id: string, src_in: number, src_out: number, cue = "") => ({ shot: id, source: "s2", src_in, src_out, label: id, framing: "", cx: 0.5, cx_end: null, zoom: 1, cue });
  const pace = { minShot: 1.2, cueLead: 0.2, bridgeGap: 2 };

  it("lands a b-roll shot just after its cue word, never before", () => {
    const cut = buildCut([beat(1, text, 0.9, 6.6, [shot("s2-V1", 0, 4), shot("s2-V2", 10, 13, "ferry")], { audio: { kind: "VO", speaker: "Reporter", text, source: "s1", src_in: 0.9, src_out: 6.6, verified: true }, keep_pauses: true })], analyses, sources, pace);
    const start = cut.beats[0].segs[0][0];
    expect(cut.video[1].reel_in).toBeCloseTo(4.5 - start + 0.2, 2);
  });

  it("follows the station's cue lead", () => {
    const cut = buildCut([beat(1, text, 0.9, 6.6, [shot("s2-V1", 0, 4), shot("s2-V2", 10, 13, "ferry")], { keep_pauses: true })], analyses, sources, { ...pace, cueLead: 0.5 });
    expect(cut.video[1].reel_in).toBeCloseTo(4.5 - cut.beats[0].segs[0][0] + 0.5, 2);
  });

  it("folds a shot shorter than the minimum into the one before", () => {
    const spans = shotSpans([shot("a", 0, 3), shot("b", 5, 5.3), shot("c", 9, 12)], [[0, 4]], 4, [], 0.2, 1.2);
    expect(spans.every((s) => s.r1 - s.r0 >= 1.2 - 1e-6)).toBe(true);
    expect(spans[spans.length - 1].r1).toBe(4);
  });

  it("lets every quick montage run under the minimum, however many the reel has", () => {
    const quick = [shot("m1", 0, 0.5), shot("m2", 2, 2.5), shot("m3", 4, 4.5), shot("m4", 6, 6.5)];
    const b = (n: number) => beat(n, "We waited at the dock all night", 0.9, 3.2, quick, { keep_pauses: true });
    expect(buildCut([b(1)], analyses, sources, pace).video).toHaveLength(4);
    // There used to be one per reel: the second montage was held to the minimum and lost shots.
    const two = buildCut([b(1), b(2)], analyses, sources, pace).video;
    expect(two.filter((v) => v.beat === 1)).toHaveLength(4);
    expect(two.filter((v) => v.beat === 2)).toHaveLength(4);
    // A beat with only a shot or two under the minimum isn't a montage: those still fold.
    const one = beat(3, "We waited at the dock all night", 0.9, 3.2, [shot("a", 0, 2), shot("b", 4, 4.4), shot("c", 8, 10)], { keep_pauses: true });
    expect(buildCut([one], analyses, sources, pace).video.length).toBeLessThan(3);
  });

  const clip = (over: Partial<VideoClip>): VideoClip => ({ beat: 1, label: "", source: "s2", src_in: 0, reel_in: 0, reel_out: 1, cx: 0.5, cx_end: null, zoom: 1, face: false, opens: false, fit: "fill", ...over });

  it("covers a face that would flash between two cutaways", () => {
    const v = [clip({ src_in: 2, reel_in: 0, reel_out: 2 }), clip({ source: "s1", face: true, reel_in: 2, reel_out: 3 }), clip({ src_in: 12, reel_in: 3, reel_out: 5 })];
    const out = bridgeGaps(v, new Map(), sources, 2);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ reel_in: 0, reel_out: 3, src_in: 2 });
  });

  it("keeps the face when it shows long enough, when the station says never, or when a soundbite starts", () => {
    const long = [clip({ reel_out: 2 }), clip({ source: "s1", face: true, reel_in: 2, reel_out: 4.5 }), clip({ reel_in: 4.5, reel_out: 6 })];
    expect(bridgeGaps(long, new Map(), sources, 2)).toHaveLength(3);
    const short = [clip({ reel_out: 2 }), clip({ source: "s1", face: true, reel_in: 2, reel_out: 3 }), clip({ reel_in: 3, reel_out: 5 })];
    expect(bridgeGaps(short, new Map(), sources, 0)).toHaveLength(3);
    const opening = [clip({ reel_out: 2 }), clip({ source: "s1", face: true, opens: true, beat: 2, reel_in: 2, reel_out: 3 }), clip({ beat: 2, reel_in: 3, reel_out: 5 })];
    expect(bridgeGaps(opening, new Map(), sources, 2)).toHaveLength(3);
  });

  it("never runs a cutaway past the end of its own shot", () => {
    const shots = new Map([["s2", { sourceId: "s2", words: [], env: { t0: 0, step: 1, db: [] }, shots: [{ id: "s2-V1", sourceId: "s2", start: 0, end: 2.4 }] }]]);
    const v = [clip({ src_in: 0.4, reel_out: 2 }), clip({ source: "s1", face: true, reel_in: 2, reel_out: 3 }), clip({ src_in: 12, reel_in: 3, reel_out: 5 })];
    // Bridging needs 3 s of picture from a 2.4 s shot: not possible, so the face stays.
    expect(bridgeGaps(v, shots, sources, 2)).toHaveLength(3);
  });
});

describe("no glitches in the edit", () => {
  // Two-beat reel: a soundbite with a long pause, then voiceover over two B-roll shots.
  const spoken = [...line(1, "We waited at the dock all night long"), ...line(5.4, "and the ferry came in at dawn"), ...line(30, "The crossing takes forty minutes on a calm day")];
  const { info, an } = fakeSource("s1", spoken, 60);
  const sources = new Map([["s1", info]]);
  const analyses = new Map([["s1", an]]);
  const mk = (over: Partial<PlanBeat["video"][number]>) => ({ shot: "s1-V1", source: "s1", src_in: 0, src_out: 1, shot_start: 0, shot_end: 60, label: "", framing: "", fit: "fill" as const, cx: 0.5, cx_end: null, zoom: 1, ...over });

  /** Clip boundaries per track, in sequence frames, from the XML text. */
  function tracks(xml: string): { start: number; end: number }[][] {
    return xml
      .split("<track>")
      .slice(1)
      .map((t) => [...t.split("</track>")[0].matchAll(/<(?:clipitem|generatoritem) id="[^"]+">[\s\S]*?<start>(\d+)<\/start>\s*<end>(\d+)<\/end>/g)].map((m) => ({ start: +m[1], end: +m[2] })));
  }

  it("B-roll never runs past the end of its own shot; the spare time goes to a shot with room", () => {
    const b: PlanBeat = beat(1, "The crossing takes forty minutes on a calm day", 29.9, 33.4, [
      mk({ shot: "s1-V20", src_in: 40, src_out: 41.5, shot_start: 40, shot_end: 41.2, label: "Short shot" }), // only 1.2 s long
      mk({ shot: "s1-V21", src_in: 44, src_out: 45.5, shot_start: 44, shot_end: 52, label: "Long shot" }),
    ]);
    const cut = buildCut([b], analyses, sources);
    const [short, long] = cut.video;
    expect(short.reel_out - short.reel_in).toBeLessThanOrEqual(1.2 + 1e-6);
    expect(short.src_in + (short.reel_out - short.reel_in)).toBeLessThanOrEqual(41.2 + 1e-6);
    expect(long.src_in + (long.reel_out - long.reel_in)).toBeLessThanOrEqual(52 + 1e-6);
    expect(cut.video.reduce((s, c) => s + c.reel_out - c.reel_in, 0)).toBeCloseTo(cut.duration, 3);
  });

  it("B-roll keeps clear of estimated shot edges, so no frames of the next shot flash up", () => {
    // Shot changes are found at 4 samples a second, so an edge can be 1/8 s off: about 4 frames.
    expect(SHOT_GUARD).toBeGreaterThanOrEqual(1 / 8 + 1 / 30 - 1e-9);
    // The file's own start and end are real, so they keep no guard; a short shot keeps its middle half.
    expect(usableShot(0, 10, 60)).toEqual([0, 10 - SHOT_GUARD]);
    expect(usableShot(50, 60, 60)).toEqual([50 + SHOT_GUARD, 60]);
    expect(usableShot(10, 10.4)).toEqual([10.1, 10.3]);
    // Planned right on the edges of a shot 40-44: the clip sits a guard inside both.
    const b: PlanBeat = beat(1, "The crossing takes forty minutes on a calm day", 29.9, 33.4, [mk({ shot: "s1-V20", src_in: 40, src_out: 44, shot_start: 40, shot_end: 44, label: "Ferry" })], { keep_pauses: true });
    const cut = buildCut([b], analyses, sources);
    expect(cut.video).toHaveLength(1);
    const [c] = cut.video;
    expect(c.src_in).toBeGreaterThanOrEqual(40 + SHOT_GUARD - 1e-3);
    expect(c.src_in + (c.reel_out - c.reel_in)).toBeLessThanOrEqual(44 - SHOT_GUARD + 1e-3);
    // A shot shorter than the station's minimum isn't stretched to it: it keeps both guards and the next shot takes the rest.
    const tight: PlanBeat = beat(1, "The crossing takes forty minutes on a calm day", 29.9, 33.4, [
      mk({ shot: "s1-V20", src_in: 40, src_out: 41.3, shot_start: 40, shot_end: 41.3, label: "Short shot" }),
      mk({ shot: "s1-V21", src_in: 44, src_out: 46, shot_start: 44, shot_end: 52, label: "Long shot" }),
    ]);
    const [short] = buildCut([tight], analyses, sources, { ...paceOf(), minShot: 1.2, bridgeGap: 0 }).video;
    const end = short.src_in + (short.reel_out - short.reel_in);
    expect(short.src_in).toBeGreaterThanOrEqual(40 + SHOT_GUARD - 1e-3);
    expect(end).toBeLessThanOrEqual(41.3 - SHOT_GUARD + 1e-3);
  });

  it("B-roll runs to within a sliver of a frame of a shot change found to the frame", () => {
    const exactAn = new Map([["s1", { ...an, shots: [{ id: "s1-V20", sourceId: "s1", start: 40, end: 44, exact: { start: true, end: true } }] }]]);
    // A third of a frame: the preview, which shows the frame on screen at a time, starts on the shot's own first frame.
    expect(EXACT_GUARD).toBeLessThan(1 / 30 / 2);
    expect(usableShot(40, 44, 60, { start: true })).toEqual([40 + EXACT_GUARD, 44 - SHOT_GUARD]);
    const b: PlanBeat = beat(1, "The crossing takes forty minutes on a calm day", 29.9, 33.4, [mk({ shot: "s1-V20", src_in: 40, src_out: 44, shot_start: 40, shot_end: 44, label: "Ferry" })], { keep_pauses: true });
    const [c] = buildCut([b], exactAn, sources).video;
    expect(c.src_in).toBeCloseTo(40 + EXACT_GUARD, 3);
    expect(c.src_in + (c.reel_out - c.reel_in)).toBeLessThanOrEqual(44 - EXACT_GUARD + 1e-3);
    // Flags only count while the plan's copy of the edges matches the shot list they came with.
    expect(edgesOf(mk({ shot: "s1-V20", shot_start: 40.5, shot_end: 44 }), exactAn)).toEqual({ start: false, end: true });
    expect(edgesOf(mk({ shot: "s1-V20", shot_start: 40, shot_end: 44 }), analyses)).toEqual({});
  });

  it("a speaker's picture keeps off a shot change found to the frame: slid by a sliver, covered beyond that", () => {
    const plan = (start: number) => beat(1, "We waited at the dock all night long", 0.9, 3.5, [mk({ shot: "s1-V1", src_in: 0.9, src_out: 3.5, shot_start: start, shot_end: 10, label: "Close-up" })], { keep_pauses: true });
    const withEdge = (start: number) => new Map([["s1", { ...an, shots: [{ id: "s1-V1", sourceId: "s1", start, end: 10, exact: { start: true, end: false } }] }]]);
    const a = buildCut([plan(0)], analyses, sources).audio[0].src_in;
    // The package cut to the speaker a frame after the line starts: the picture slides onto the shot, no one-frame punch-in.
    const near = a + 0.02;
    const slid = buildCut([plan(near)], withEdge(near), sources).video;
    expect(slid).toHaveLength(1);
    expect(slid[0].zoom).toBe(1);
    expect(slid[0].src_in).toBeGreaterThanOrEqual(near);
    // Three frames: still slid (the sound lagging the picture by 0.1 s doesn't show), so no punch-in flickers.
    const three = a + 0.09;
    const slid3 = buildCut([plan(three)], withEdge(three), sources).video;
    expect(slid3).toHaveLength(1);
    expect(slid3[0].src_in).toBeGreaterThanOrEqual(three);
    // A fifth of a second before the shot: covered with the same shot, punched in, and never the shot before.
    const far = a + 0.2;
    const covered = buildCut([plan(far)], withEdge(far), sources).video;
    expect(covered[0].zoom).toBe(PUNCH_IN);
    for (const c of covered) expect(c.src_in).toBeGreaterThanOrEqual(far);
  });

  it("capping B-roll stops at the shot's own end, even under the station's minimum, so the next shot never flashes up", () => {
    const b = beat(1, "The crossing takes forty minutes on a calm day", 29.9, 33.4, []);
    const spans = [
      { shot: mk({ shot: "s1-V20", shot_start: 40, shot_end: 40.8 }), r0: 0, r1: 2 }, // a 0.8 s shot
      { shot: mk({ shot: "s1-V21", shot_start: 44, shot_end: 52 }), r0: 2, r1: 4 },
    ];
    const [short, long] = capSpans(spans, b);
    expect(short.r1 - short.r0).toBeCloseTo(0.8 - 2 * SHOT_GUARD, 6);
    expect(long.r0).toBeCloseTo(short.r1, 6);
    expect(long.r1).toBe(4);
  });

  it("capping B-roll moves a cued shot's cut earlier only when no other shot has room", () => {
    const b = beat(1, "The crossing takes forty minutes on a calm day", 29.9, 33.4, []);
    const first = { shot: mk({ shot: "s1-V20", shot_start: 40, shot_end: 42 }), r0: 0, r1: 3 }; // no room before it
    const cuedShot = { shot: mk({ shot: "s1-V22", shot_start: 60, shot_end: 70, cue: "minutes" }), r0: 4, r1: 5 };
    // An uncued shot in between has room: it takes the spare time and the cue's cut stays put.
    const withRoom = capSpans([first, { shot: mk({ shot: "s1-V21", shot_start: 44, shot_end: 52 }), r0: 3, r1: 4 }, cuedShot], b);
    expect(withRoom[0].r1).toBeCloseTo(2 - 2 * SHOT_GUARD, 6);
    expect(withRoom[2].r0).toBe(4);
    // Nothing else has room: the cued cut comes early rather than the first shot running into the next.
    const cued = capSpans([first, { ...cuedShot, r0: 3, r1: 4 }], b);
    expect(cued[0].r1).toBeCloseTo(2 - 2 * SHOT_GUARD, 6);
    expect(cued[1].r0).toBeCloseTo(cued[0].r1, 6);
  });

  it("leaves out b-roll too short to show for MIN_PICTURE, and gives its time to the rest", () => {
    const b: PlanBeat = beat(1, "The crossing takes forty minutes on a calm day", 29.9, 33.4, [
      mk({ shot: "s1-V20", src_in: 40, src_out: 40.3, shot_start: 40, shot_end: 40.3, label: "Sliver" }),
      mk({ shot: "s1-V21", src_in: 44, src_out: 47, shot_start: 44, shot_end: 52, label: "Long shot" }),
    ], { keep_pauses: true });
    const cut = buildCut([b], analyses, sources);
    expect(cut.video.map((c) => c.label)).toEqual(["Long shot"]);
    expect(cut.video[0].reel_out - cut.video[0].reel_in).toBeCloseTo(cut.duration, 3);
  });

  it("where the b-roll runs out, cuts to the picture under the line instead of running into the next shot", () => {
    // The line's own file has a shot 28-39 under the words; the only b-roll shot is 1.3 s long.
    const withShots = new Map([["s1", { ...an, shots: [{ id: "s1-V9", sourceId: "s1", start: 28, end: 39 }, { id: "s1-V20", sourceId: "s1", start: 40, end: 41.3 }] }]]);
    const text = "The crossing takes forty minutes on a calm day";
    const b: PlanBeat = beat(1, text, 29.9, 33.4, [mk({ shot: "s1-V20", src_in: 40, src_out: 41.3, shot_start: 40, shot_end: 41.3, label: "Ferry" })], {
      keep_pauses: true,
      audio: { kind: "VO", speaker: "Reporter", text, source: "s1", src_in: 29.9, src_out: 33.4, verified: true },
    });
    const cut = buildCut([b], withShots, sources);
    const [ferry, ...rest] = cut.video;
    expect(ferry.label).toBe("Ferry");
    expect(ferry.src_in + (ferry.reel_out - ferry.reel_in)).toBeLessThanOrEqual(41.3 - SHOT_GUARD + 1e-3);
    expect(rest.length).toBeGreaterThan(0);
    const audioIn = cut.audio[0].src_in;
    for (const c of rest) {
      expect(c.label).toBe("Picture under the line");
      expect(c.src_in).toBeCloseTo(audioIn + c.reel_in, 3); // in sync with the words
      expect(c.src_in + (c.reel_out - c.reel_in)).toBeLessThanOrEqual(39 + 1e-3);
    }
    expect(cut.video.reduce((s, c) => s + c.reel_out - c.reel_in, 0)).toBeCloseTo(cut.duration, 3);
    for (const c of cut.video) expect(c.reel_out - c.reel_in).toBeGreaterThanOrEqual(MIN_PICTURE - 1e-3);
  });

  it("lets the cutaway before run on under a speaker's first words, instead of a short punch-in (a J-cut)", () => {
    const s2 = { sourceId: "s2", words: [], env: { t0: 0, step: 1, db: [] }, shots: [{ id: "s2-V1", sourceId: "s2", start: 0, end: 10, exact: { start: true, end: true } }] };
    const withB = new Map([...analyses, ["s2", s2]]);
    const srcs = new Map([...sources, ["s2", { ...sources.get("s1")!, id: "s2" }]]);
    const clip = (over: Partial<VideoClip>): VideoClip => ({ beat: 1, label: "", source: "s1", src_in: 0, reel_in: 0, reel_out: 1, cx: 0.5, cx_end: null, zoom: 1, face: false, opens: false, fit: "fill", ...over });
    const broll = clip({ source: "s2", src_in: 2, reel_in: 0, reel_out: 2 });
    const head = clip({ beat: 2, face: true, opens: true, cover: "head", zoom: PUNCH_IN, src_in: 5, reel_in: 2, reel_out: 2.25 });
    const face = clip({ beat: 2, face: true, src_in: 4.25, reel_in: 2.25, reel_out: 5 });
    const out = splitEdits([broll, head, face], withB, srcs);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ source: "s2", src_in: 2, reel_out: 2.25 });
    expect(out[1]).toMatchObject({ face: true, opens: true, zoom: 1, reel_in: 2.25 });
    // No room left in the cutaway's shot: the cover stays.
    expect(splitEdits([{ ...broll, src_in: 7.9 }, head, face], withB, srcs)).toHaveLength(3);

    // At the end: the next beat's b-roll comes in early over the last words (an L-cut), using the frames before it.
    const tail = clip({ face: true, cover: "tail", zoom: PUNCH_IN, src_in: 3, reel_in: 4.7, reel_out: 5 });
    const next = clip({ beat: 2, source: "s2", src_in: 4, reel_in: 5, reel_out: 7 });
    const l = splitEdits([clip({ face: true, reel_in: 0, reel_out: 4.7 }), tail, next], withB, srcs);
    expect(l).toHaveLength(2);
    expect(l[1]).toMatchObject({ source: "s2", src_in: 3.7, reel_in: 4.7, reel_out: 7 });
    // Not within a beat: that b-roll may have a cue word to keep after.
    expect(splitEdits([clip({ face: true, reel_in: 0, reel_out: 4.7 }), tail, { ...next, beat: 1 }], withB, srcs)).toHaveLength(3);
  });

  it("keeps a pause or um in rather than leave a piece of the line too short to show", () => {
    const pause = (at: number) => ({ kind: "pause" as const, src_at: at, dur: 0.5 });
    // Cutting both would leave 1.5-1.8, with the word "so" in it, on its own: the shorter cut (1.0-1.5) stays in.
    const words = [{ t: 0.2, w: "we" }, { t: 1.55, w: "so" }, { t: 2.5, w: "then" }];
    const kept = keepWholePieces(0, 5, [[1, 1.5], [1.8, 2.4]], [pause(1), pause(1.8)], MIN_PICTURE, words);
    expect(kept.cuts).toEqual([[1.8, 2.4]]);
    expect(kept.trims).toEqual([pause(1.8)]);
    // With no word in it, the piece is only breath between two cuts: it's cut too, and both trims stay.
    const closed = keepWholePieces(0, 5, [[1, 1.5], [1.8, 2.4]], [pause(1), pause(1.8)], MIN_PICTURE, [{ t: 0.2, w: "we" }, { t: 2.5, w: "then" }]);
    expect(closed.cuts).toEqual([[1, 1.8], [1.8, 2.4]]);
    expect(closed.trims).toEqual([{ ...pause(1), dur: 0.8 }, pause(1.8)]);
    // Pieces long enough, or a line with nothing cut, are left alone.
    expect(keepWholePieces(0, 5, [[1, 1.5], [2.2, 2.4]], [pause(1), pause(2.2)]).cuts).toHaveLength(2);
    expect(keepWholePieces(0, 0.3, [], [])).toEqual({ cuts: [], trims: [] });
  });

  it("a speaker's shot that ends before the line does is covered with the same shot, punched in", () => {
    // The package cut away from the speaker at 3.4 s, but the line runs to about 3.85 s.
    const b = beat(1, "We waited at the dock all night long", 0.9, 3.5, [mk({ shot: "s1-V1", src_in: 0.9, src_out: 3.4, shot_start: 0.5, shot_end: 3.4, label: "Close-up" })], { keep_pauses: true });
    const cut = buildCut([b], analyses, sources);
    for (const c of cut.video) {
      expect(c.src_in).toBeGreaterThanOrEqual(0.5 - 1e-6);
      expect(c.src_in + (c.reel_out - c.reel_in)).toBeLessThanOrEqual(3.4 + 1e-6);
    }
    expect(cut.video.length).toBeGreaterThan(1);
    expect(cut.video[cut.video.length - 1].zoom).toBe(PUNCH_IN);
  });

  it("a caption squeezed by fast speech comes up early instead of flashing", () => {
    // "and then he died in my arms" is six words said in half a second: two cards, the first only about 0.37 s long.
    const fast = [...line(1, "down next to him"), ...line(3, "and then he died in my arms", 0.08)];
    const { info: i2, an: a2 } = fakeSource("s1", fast, 12);
    const b = beat(1, "down next to him and then he died in my arms", 0.9, 4.5, [mk({ shot: "s1-V1", src_in: 0.9, src_out: 4.5, shot_start: 0, shot_end: 12 })], { keep_pauses: true });
    const an2 = new Map([["s1", a2]]);
    const cut = buildCut([b], an2, new Map([["s1", i2]]));
    const { captions } = buildCaptions([b], cut, an2, 30000 / 1001);
    expect(captions.length).toBeGreaterThanOrEqual(3);
    for (const c of captions) expect(c.out - c.in).toBeGreaterThanOrEqual(0.6 - 0.02);
    for (let k = 1; k < captions.length; k++) expect(captions[k].in).toBeGreaterThanOrEqual(captions[k - 1].out - 1e-6);
  });

  it("a squeezed caption with no pause before it borrows a moment from the card after", () => {
    // "in a hung jury, and she could be tried again": continuous speech, "and she could" said fast.
    const fast = [...line(1, "in a hung jury,", 0.3), ...line(2.2, "and she could", 0.1), ...line(2.5, "be tried again", 0.45)];
    const { info: i2, an: a2 } = fakeSource("s1", fast, 12);
    const b = beat(1, "in a hung jury, and she could be tried again", 0.9, 4.0, [mk({ shot: "s1-V1", src_in: 0.9, src_out: 4.0, shot_start: 0, shot_end: 12 })], { keep_pauses: true });
    const an2 = new Map([["s1", a2]]);
    const cut = buildCut([b], an2, new Map([["s1", i2]]));
    const { captions } = buildCaptions([b], cut, an2, 30000 / 1001);
    for (const c of captions) expect(c.out - c.in).toBeGreaterThanOrEqual(0.6 - 0.02);
    for (let k = 1; k < captions.length; k++) expect(captions[k].in).toBeGreaterThanOrEqual(captions[k - 1].out - 1e-6);
  });

  it("a line that runs well past its detected shot stays on the package's picture, in sync", () => {
    // Detected "cut" at 2.4 s (say, a name super going off), but the line runs to about 3.6 s.
    const b = beat(1, "We waited at the dock all night long", 0.9, 3.5, [mk({ shot: "s1-V1", src_in: 0.9, src_out: 2.4, shot_start: 0.5, shot_end: 2.4, label: "Close-up" })], { keep_pauses: true });
    const cut = buildCut([b], analyses, sources);
    expect(cut.video).toHaveLength(1);
    const [v] = cut.video;
    const [a] = cut.audio;
    expect(v.src_in).toBeCloseTo(a.src_in, 3); // picture and sound from the same moment
    expect(v.reel_out - v.reel_in).toBeCloseTo(cut.duration, 3);
    expect(v.zoom).toBe(1);
  });

  it("the XML's picture and sound tracks run start to finish with no gaps, overlaps or empty clips", () => {
    const beats = [
      beat(1, "We waited at the dock all night long and the ferry came in at dawn", 0.9, 8, [mk({ shot: "s1-V1", src_in: 0.9, src_out: 8, shot_start: 0, shot_end: 9 })]),
      beat(2, "The crossing takes forty minutes on a calm day", 29.9, 33.4, [mk({ shot: "s1-V20", src_in: 40, src_out: 42, shot_start: 40, shot_end: 41.2, fit: "fit" }), mk({ shot: "s1-V21", src_in: 44, src_out: 46, shot_start: 44, shot_end: 52 })], { audio: { kind: "VO", speaker: "Reporter", text: "The crossing takes forty minutes on a calm day", source: "s1", src_in: 29.9, src_out: 33.4, verified: true } }),
    ];
    const cut = buildCut(beats, analyses, sources);
    const { captions } = buildCaptions(beats, cut, analyses, 30000 / 1001);
    const xml = buildXml({ name: "Reel", cut, beats, sources: [info], captions });
    const total = Number(xml.match(/<sequence id="sequence-1">\s*<name>[^<]*<\/name>\s*<duration>(\d+)/)![1]);
    const [v1, v2, a1, a2] = tracks(xml);
    for (const t of [v1, a1, a2]) {
      expect(t[0].start).toBe(0);
      expect(t[t.length - 1].end).toBe(total);
      t.forEach((c, i) => {
        expect(c.end).toBeGreaterThan(c.start);
        if (i) expect(c.start).toBe(t[i - 1].end);
      });
    }
    // Captions on V2 never overlap and stay inside the reel.
    v2.forEach((c, i) => {
      expect(c.end).toBeGreaterThan(c.start);
      expect(c.end).toBeLessThanOrEqual(total);
      if (i) expect(c.start).toBeGreaterThanOrEqual(v2[i - 1].end);
    });
    // The SRT says the same thing in seconds.
    const srt = toSrt(captions)
      .trim()
      .split("\n\n")
      .map((b) => b.split("\n")[1].split(" --> ").map((t) => { const [h, m, rest] = t.split(":"); const [s, ms] = rest.split(","); return +h * 3600 + +m * 60 + +s + +ms / 1000; }));
    srt.forEach(([a, b], i) => {
      expect(b).toBeGreaterThan(a);
      if (i) expect(a).toBeGreaterThanOrEqual(srt[i - 1][1] - 1e-9);
    });
    expect(srt[srt.length - 1][1]).toBeLessThanOrEqual(cut.duration + 1e-6);
  });

  it("shows a whole-frame shot at fit-to-width scale, centered, with no pan", () => {
    expect(fitScale(info)).toBeCloseTo(84.375, 3); // a 1280x720 frame spans the 1080 width
    expect(placement({ fit: "fit", zoom: 1.12, cx: 0.2, cx_end: 0.8 }, info)).toEqual({ scale: fitScale(info), h0: 0, h1: null });
  });

  it("keeps each file at its own frame rate: a 30 fps phone clip in a 29.97 sequence", () => {
    const phone: SourceInfo = { ...info, id: "s2", role: "recap", originalName: "IMG_0001.MOV", width: 2160, height: 3840, fps: 30, duration: 20 };
    const b = beat(1, "We waited at the dock all night long", 0.9, 3.5, [mk({ shot: "s2-V01", source: "s2", src_in: 0.9, src_out: 3.5, shot_start: 0, shot_end: 20 })], { audio: { kind: "CAM", speaker: "Reporter", text: "We waited at the dock all night long", source: "s2", src_in: 0.9, src_out: 3.5, verified: true } });
    const ans = new Map([["s2", { ...an, sourceId: "s2" }]]);
    const cut = buildCut([b], ans, new Map([["s2", phone]]));
    const xml = buildXml({ name: "Reel", cut, beats: [b], sources: [info, phone], captions: [] });
    const fileBlock = xml.split('<file id="file-s2">')[1].split("</file>")[0];
    expect(fileBlock).toMatch(/<timebase>30<\/timebase>\s*<ntsc>FALSE<\/ntsc>/);
    expect(xml.split("<sequence")[1]).toMatch(/<timebase>30<\/timebase>\s*<ntsc>TRUE<\/ntsc>/); // the sequence stays 29.97
    expect(xml).toContain("<value>50</value>"); // a vertical 4K phone clip fills 1080x1920 at 50%
  });

  it("keeps the comma or period that ends a card, unless the station takes it off", () => {
    // Cards break AT punctuation, so nearly every mark sits at the end of a card. Stripping
    // them there (the old behaviour) left a real .srt with no punctuation in forty cards.
    const text = "He leaves behind his wife, and his three children. Who will care for them?";
    const { info: i2, an: a2 } = fakeSource("s1", line(1, text), 12);
    const b = beat(1, text, 0.9, 6.5, [mk({ src_in: 0.9, src_out: 6.5, shot_end: 12 })], { keep_pauses: true });
    const an2 = new Map([["s1", a2]]);
    const cut = buildCut([b], an2, new Map([["s1", i2]]));
    const fps = 30000 / 1001;

    const kept = buildCaptions([b], cut, an2, fps).captions.map((c) => c.text);
    expect(kept).toContain("He leaves behind his wife,");
    expect(kept).toContain("and his three children."); // the sentence-final period survives onto its card
    expect(kept.join(" ")).toBe(text); // nothing is lost between the plan and the captions
    expect(toSrt(buildCaptions([b], cut, an2, fps).captions)).toContain("\nand his three children.\n");

    // A station whose house style drops them can still say so. Question marks stay either way.
    const stripped = buildCaptions([b], cut, an2, fps, { punctuation: "strip" }).captions.map((c) => c.text);
    expect(stripped).toContain("He leaves behind his wife");
    expect(stripped).toContain("and his three children");
    expect(stripped.at(-1)).toMatch(/them\?$/);
    // Same cards, same timing: only the closing mark differs.
    expect(stripped).toHaveLength(kept.length);
  });

  it("never ends a caption on \"Dr.\" or an initial", () => {
    expect(endsPhrase("Dr.")).toBe(false);
    expect(endsPhrase("J.")).toBe(false);
    expect(endsPhrase("arms.")).toBe(true);
    expect(endsPhrase("sister?")).toBe(true);
    const words = line(1, "The ferry captain, Dr. Maya Ortiz, says the crossing is safe.").map(([t, w]) => ({ t, w }));
    const { an: a2, info: i2 } = fakeSource("s1", words.map((w) => [w.t, w.w] as [number, string]));
    const b = beat(1, "The ferry captain, Dr. Maya Ortiz, says the crossing is safe.", 0.9, 5.5, [mk({ src_in: 0.9, src_out: 5.5 })]);
    const cut = buildCut([b], new Map([["s1", a2]]), new Map([["s1", i2]]));
    const { captions } = buildCaptions([b], cut, new Map([["s1", a2]]), 30000 / 1001);
    expect(captions.some((c) => /\bDr\.?$/.test(c.text))).toBe(false);
    expect(captions.map((c) => c.text).join(" ")).toContain("Dr. Maya");
  });
});

describe("the Words step", () => {
  // Beat 1 is the reporter, beat 2 a soundbite. The transcript heard "pea body" for
  // Peabody; the plan wrote "Katherine Lee" from the audio, and she spells it Kathryn Leigh.
  const said1 = "The ferry docked in pea body with captain Katherine Lee.";
  const said2 = "Katherine says prices rose when Rose Smith left.";
  const { info, an } = fakeSource("s1", [...line(1, said1), ...line(6, said2)], 12);
  const sources = new Map([["s1", info]]);
  const analyses = new Map([["s1", an]]);
  const shot = { shot: "s1-V1", source: "s1", src_in: 0.9, src_out: 9.5, shot_start: 0, shot_end: 12, label: "Wide", framing: "", fit: "fill" as const, cx: 0.5, cx_end: null, zoom: 1 };
  const fps = 30000 / 1001;
  const name = (n: string, beats: number[], heard_as: string | null = null) => ({ name: n, who: "", source: "Heard in the audio only", beats, heard_as });
  const planV = (version: number): Plan => ({
    version,
    target_s: 30,
    duration_s: 9,
    changed: null,
    feedback: null,
    why: [],
    checks: [],
    beats: [
      beat(1, "The ferry docked in Peabody with captain Katherine Lee.", 0.9, 4.6, [shot], { audio: { kind: "VO", speaker: "Reporter", text: "The ferry docked in Peabody with captain Katherine Lee.", source: "s1", src_in: 0.9, src_out: 4.6, verified: true } }),
      beat(2, said2, 5.9, 9.2, [{ ...shot, src_in: 5.9, src_out: 9.2 }]),
    ],
    names: [name("Peabody", [1], "pea body"), name("Katherine Lee", [1, 2]), name("Rose Smith", [2])],
  });
  /** Freezes the plan all the way down, so anything that writes into it throws. */
  const frozen = <T,>(o: T): T => {
    if (o && typeof o === "object") {
      Object.values(o).forEach(frozen);
      Object.freeze(o);
    }
    return o;
  };
  const edit = (plan: Plan): CaptionEdits => {
    const katherine = plan.names[1];
    let e = setName(NO_EDITS, katherine, { to: "Kathryn Leigh" });
    e = setName(e, katherine, { ok: true });
    e = setName(e, plan.names[0], { ok: true });
    e = setName(e, plan.names[2], { ok: true });
    // A grammar fix typed by hand, in the confirmed spelling, as the reviewer sees the line.
    return setLine(e, plan, 2, "Kathryn says prices rose after Rose Smith left.");
  };

  it("never moves the cut: caption edits are an overlay on an immutable plan", () => {
    const plan = frozen(planV(1));
    const snapshot = structuredClone(plan);
    const before = buildCut(plan.beats, analyses, sources);
    const edits = edit(plan);
    const { captions } = buildEditedCaptions(plan, before, analyses, fps, edits);
    expect(captions.length).toBeGreaterThan(0);
    // The plan is exactly as Claude wrote it, and so is the cut made from it.
    expect(plan).toEqual(snapshot);
    expect(buildCut(plan.beats, analyses, sources)).toEqual(before);
  });

  it("one spelling fix reaches every caption that uses the name, and nothing else", () => {
    const plan = planV(1);
    const cut = buildCut(plan.beats, analyses, sources);
    const edits = edit(plan);
    const lines = captionLines(plan, edits);
    expect(lines[1]).toBe("The ferry docked in Peabody with captain Kathryn Leigh.");
    // The first name alone follows too, the hand edit keeps its "after", and the
    // verb "rose" is left alone while the name Rose Smith is unchanged.
    expect(lines[2]).toBe("Kathryn says prices rose after Rose Smith left.");
    const { captions } = buildEditedCaptions(plan, cut, analyses, fps, edits);
    const all = captions.map((c) => c.text).join(" ");
    expect(all).toBe(`${lines[1]} ${lines[2]}`);
    expect(all).not.toMatch(/Katherine|Lee\b/);
  });

  it("the SRT, the XML titles and the preview read one set of captions", () => {
    const plan = planV(1);
    const cut = buildCut(plan.beats, analyses, sources);
    const edits = edit(plan);
    const { captions, lines } = buildEditedCaptions(plan, cut, analyses, fps, edits);
    const srt = toSrt(captions);
    const xml = buildXml({ name: "Reel", cut, beats: plan.beats, sources: [info], captions, lines });
    const titles = [...xml.matchAll(/<generatoritem id="caption-\d+">\s*<name>([^<]*)<\/name>/g)].map((m) => m[1]);
    expect(titles).toEqual(captions.map((c) => c.text));
    expect(srt.trim().split("\n\n").map((b) => b.split("\n").slice(2).join(" "))).toEqual(captions.map((c) => c.text));
    // The beat markers quote the confirmed words too, not the plan's.
    expect(xml).toContain("<comment>Kathryn says prices rose after Rose Smith left.</comment>");
    expect(xml).not.toContain("Katherine");
  });

  it("flags words that aren't in the transcript, but not a corrected spelling", () => {
    const plan = planV(1);
    const cut = buildCut(plan.beats, analyses, sources);
    const { unmatched, warnings } = buildEditedCaptions(plan, cut, analyses, fps, edit(plan));
    // "Kathryn" and "Leigh" were never said that way, which is the point of correcting them.
    expect(unmatched).toEqual([{ beat: 2, words: ["after"] }]);
    expect(warnings).toHaveLength(1);
  });

  it("a hand-edited line follows the name if its spelling changes again", () => {
    const plan = planV(1);
    const edits = setName(edit(plan), plan.names[1], { to: "Catherine Leigh" });
    expect(captionLines(plan, edits)[2]).toBe("Catherine says prices rose after Rose Smith left.");
    expect(isEdited(plan, edits, 2)).toBe(true);
    // Retyping a spelling takes its tick off: the tick was for the old one.
    expect(nameStates(plan, edits)[1].ok).toBe(false);
    // Typing the plan's own words back is no edit at all.
    expect(isEdited(plan, setLine(edits, plan, 2, "Catherine says prices rose when Rose Smith left."), 2)).toBe(false);
  });

  it("approve all ticks every name in the spelling in its box, and changes no spelling", () => {
    const plan = planV(1);
    const fixed = setName(NO_EDITS, plan.names[1], { to: "Kathryn Leigh" });
    const all = approveAllNames(plan, fixed);
    expect(nameStates(plan, all).every((s) => s.ok)).toBe(true);
    expect(nameStates(plan, all).map((s) => s.to)).toEqual(nameStates(plan, fixed).map((s) => s.to));
    expect(captionLines(plan, all)).toEqual(captionLines(plan, fixed));
    // Running it again changes nothing, and a later retype still takes that one tick off.
    expect(approveAllNames(plan, all)).toBe(all);
    const retyped = setName(all, plan.names[1], { to: "Catherine Leigh" });
    expect(nameStates(plan, retyped).filter((s) => !s.ok).map((s) => s.name.name)).toEqual([plan.names[1].name]);
  });

  it("a new plan keeps the spellings and ticks, and says which hand edits it couldn't keep", () => {
    const v1 = planV(1);
    const edits = edit(v1);
    // Claude never sees the corrections, so v2 has the same mishearing, keyed the same way.
    const v2 = planV(2);
    const carried = forNewPlan(edits, v2, v1);
    expect(captionLines(v2, carried)[1]).toBe("The ferry docked in Peabody with captain Kathryn Leigh.");
    expect(captionLines(v2, carried)[2]).toBe("Kathryn says prices rose when Rose Smith left."); // the plan's own line again
    expect(nameStates(v2, carried).every((s) => s.ok)).toBe(true);
    expect(handEdits(v2, carried)).toBe(0);
    expect(carried.dropped).toEqual({ version: 1, lines: [{ n: 2, text: "Kathryn says prices rose after Rose Smith left." }] });
    // A plan that already uses the confirmed spelling is matched by it.
    const v3 = { ...planV(3), names: [name("Kathryn Leigh", [1, 2])] };
    expect(nameStates(v3, forNewPlan(carried, v3, v2))[0].ok).toBe(true);
  });

  it("a correction never touches a different name that shares a word, and is safe to apply twice", () => {
    const text = "Mark Twain met Mark Zuckerberg and Smith.";
    const p: Plan = { ...planV(1), beats: [beat(1, text, 0.9, 3, [shot])], names: [name("Mark Twain", [1]), name("Mark Zuckerberg", [1]), name("Smith", [1])] };
    let e = setName(NO_EDITS, p.names[0], { to: "Marc Twain" });
    e = setName(e, p.names[2], { to: "Smith-Jones" });
    expect(captionLines(p, e)[1]).toBe("Marc Twain met Mark Zuckerberg and Smith-Jones.");
    // The line as the reviewer sees it, stored and shown again, comes back the same.
    const again = setLine(e, p, 1, captionLines(p, e)[1]);
    expect(isEdited(p, again, 1)).toBe(false);
    expect(captionLines(p, again)[1]).toBe("Marc Twain met Mark Zuckerberg and Smith-Jones.");
  });
});

describe("what the reel leaves out", () => {
  // A reporter's open (used), a soundbite the reel cuts off mid-sentence, a stray "Yeah.",
  // a sentence nobody uses, a soundbite the plan weighed and turned down, and an "Ok."
  const spoken = [
    ...line(1, "Good evening, the harbor ferry is back."),
    ...line(4, "We waited at the dock all night long, and the ferry came in at dawn."),
    ...line(12, "Yeah."),
    ...line(14, "The city says a second boat will run by the spring of next year."),
    ...line(21, "Nobody told us anything, and we had kids with us all night."),
    ...line(27, "Ok."),
  ];
  const { info, an } = fakeSource("s1", spoken, 30);
  const analyses = new Map([["s1", an]]);
  const shot = { shot: "s1-V1", source: "s1", src_in: 0.9, src_out: 6.6, shot_start: 0, shot_end: 30, label: "", framing: "", fit: "fill" as const, cx: 0.5, cx_end: null, zoom: 1 };
  const alternate = { kind: "SOT" as const, speaker: "Maria", text: "Nobody told us anything, and we had kids with us all night.", source: "s1", src_in: 20.9, src_out: 25.2, why_not: "Says the same as beat 2" };
  const beats = [
    beat(1, "Good evening, the harbor ferry is back.", 0.9, 3.4, [shot], { audio: { kind: "VO", speaker: "Reporter", text: "Good evening, the harbor ferry is back.", source: "s1", src_in: 0.9, src_out: 3.4, verified: true } }),
    beat(2, "We waited at the dock all night long,", 3.9, 6.6, [shot], { alternates: [alternate] }),
  ];
  const plan: Plan = { version: 1, target_s: 30, duration_s: 6, changed: null, feedback: null, why: [], checks: [], beats, names: [] };

  it("lists the soundbites no beat uses, with times, and who speaks where the plan says", () => {
    const cut = buildCut(beats, analyses, new Map([["s1", info]]));
    const out = leftOut(plan, cut, analyses);
    expect(out.items.map(({ from, text, speaker, considered, joins }) => ({ from: Math.round(from * 10) / 10, text, speaker, considered, joins }))).toEqual([
      // The rest of the sentence beat 2 stops in: the same speaker, since it's the same sentence.
      { from: 6.8, text: "and the ferry came in at dawn.", speaker: "Maria", considered: null, joins: { beat: 2, side: "after" } },
      // Nothing in the plan says who this is, so no speaker is guessed.
      { from: 14, text: "The city says a second boat will run by the spring of next year.", speaker: null, considered: null, joins: null },
      { from: 21, text: "Nobody told us anything, and we had kids with us all night.", speaker: "Maria", considered: "Says the same as beat 2", joins: null },
    ]);
    // "Yeah." and "Ok." are counted, not listed.
    expect(out.scraps).toBe(2);
    expect(fileTime(out.items[1].from)).toBe("0:14");
    expect(out.usedS).toBeGreaterThan(0);
    expect(out.usedS).toBeLessThan(out.spokenS);
  });

  it("splits a long passage at sentence ends and at a new speaker, and keeps a weighed soundbite whole", () => {
    // A minute of unbroken speech: two speakers, eight sentences each, a ">>" between them.
    const sentence = (k: number) => `Sentence number ${k} runs on for a while here.`;
    const half = (at: number, k0: number) => Array.from({ length: 8 }, (_, k) => line(at + k * 3.5, sentence(k0 + k))).flat();
    const long = [...half(0, 1), [27.6, ">>"] as [number, string], ...half(28.5, 9)];
    const { an: a2 } = fakeSource("s1", long, 60);
    const none: Plan = { ...plan, beats: [] };
    const items = leftOut(none, { beats: [], audio: [], video: [], duration: 0 }, new Map([["s1", a2]])).items;
    expect(items.map((o) => o.text).join(" ")).toBe(Array.from({ length: 16 }, (_, k) => sentence(k + 1)).join(" ")); // every word, nothing twice, no ">>"
    expect(items.length).toBeGreaterThan(2); // each 28-second half is too long to list as one
    for (const o of items) {
      expect(o.to - o.from).toBeLessThanOrEqual(LONG_S);
      expect(o.text).toMatch(/^Sentence[\s\S]*here\.$/); // whole sentences only
    }
    expect(items.some((o) => o.text.includes("number 8") && o.text.includes("number 9"))).toBe(false); // the speaker change splits

    // An alternate stays one item even across a pause and under the minimum length.
    const short = [...line(1, "We stayed."), ...line(4, "All of us.")];
    const { an: a3 } = fakeSource("s1", short, 8);
    const weighed: Plan = { ...plan, beats: [{ ...beats[1], audio: { ...beats[1].audio, src_in: 50, src_out: 51 }, alternates: [{ ...alternate, src_in: 0.9, src_out: 5.5 }] }] };
    const one = leftOut(weighed, { beats: [], audio: [], video: [], duration: 0 }, new Map([["s1", a3]])).items;
    expect(one).toHaveLength(1);
    expect(one[0]).toMatchObject({ text: "We stayed. All of us.", considered: "Says the same as beat 2", speaker: "Maria" });
  });
});

describe("the target length", () => {
  it("shows lengths as 45s, 1min, 1min30s and 3min", () => {
    expect([15, 45, 60, 90, 125, 180].map(lengthLabel)).toEqual(["15s", "45s", "1min", "1min30s", "2min5s", "3min"]);
    // A screen reader gets words, not "1min30s" read out letter by letter.
    expect([45, 60, 61, 90].map(lengthSpoken)).toEqual(["45 seconds", "1 minute", "1 minute 1 second", "1 minute 30 seconds"]);
  });

  it("runs from 15 seconds to 3 minutes, and a plan request takes the whole range", () => {
    expect([LENGTH_MIN_S, LENGTH_MAX_S]).toEqual([15, 180]);
    expect(LENGTH_MARKS_S.map(lengthLabel)).toEqual(["15s", "30s", "1min", "1min30s", "2min", "2min30s", "3min"]); // marked every 30 seconds
    const lengthS = PlanRequest.shape.brief.shape.lengthS;
    expect(lengthS.safeParse(180).success).toBe(true);
    expect(lengthS.safeParse(120).success).toBe(true);
    expect(lengthS.safeParse(185).success).toBe(false);
  });

  it("says which platforms a length suits, and when it's past all of them", () => {
    expect(lengthFit(30)).toBe("Suits Instagram Reels, TikTok, YouTube Shorts and Facebook Reels.");
    expect(lengthFit(70)).toBe("Suits Instagram Reels and TikTok.");
    expect(lengthFit(15)).toBe("Shorter than the short-video platforms suggest (30s or more).");
    expect(lengthFit(180)).toBe("Longer than the short-video platforms suggest (up to 1min10s).");
  });
});

describe("the caption font", () => {
  const { info, an } = fakeSource("s1", line(1, "We waited at the dock all night"));
  const beats = [beat(1, "We waited at the dock all night", 0.9, 3.5, [{ shot: "s1-V1", source: "s1", src_in: 0.9, src_out: 3.5, shot_start: 0, shot_end: 10, label: "", framing: "", fit: "fill" as const, cx: 0.5, cx_end: null, zoom: 1 }])];
  const analyses = new Map([["s1", an]]);
  const cut = buildCut(beats, analyses, new Map([["s1", info]]));
  const { captions } = buildCaptions(beats, cut, analyses, 30000 / 1001);

  it("names the reel's font in every caption title of the XML", () => {
    const fonts = (xml: string) => [...xml.matchAll(/<parameterid>fontname<\/parameterid>[\s\S]*?<value>([^<]*)<\/value>/g)].map((m) => m[1]);
    expect(fonts(buildXml({ name: "Reel", cut, beats, sources: [info], captions }))).toEqual(captions.map(() => "Arial"));
    expect(fonts(buildXml({ name: "Reel", cut, beats, sources: [info], captions, captionStyle: { ...CAPTION_TITLE, font: "Georgia" } }))).toEqual(captions.map(() => "Georgia"));
  });

  it("draws the preview's captions in the same font, falling back to Arial", () => {
    const fonts: string[] = [];
    const ctx = { fillRect() {}, drawImage() {}, strokeText() {}, fillText() {}, set font(f: string) { fonts.push(f); } } as unknown as CanvasRenderingContext2D;
    drawFrame(ctx, 720, 1280, null, null, undefined, 0, "We waited", "Georgia");
    drawFrame(ctx, 720, 1280, null, null, undefined, 0, "We waited");
    expect(fonts).toEqual(['bold 43px "Georgia", Arial, Helvetica, sans-serif', 'bold 43px Arial, Helvetica, sans-serif']); // the default is drawn exactly as before
    expect(fontStack('Gill "Sans"')).toBe('"Gill Sans", Arial, Helvetica, sans-serif');
  });

  it("only offers fonts on the list, since the XML is opened on another computer", () => {
    expect(captionFontOf(undefined)).toBe("Arial");
    expect(captionFontOf({ captionFont: "Arial" })).toBe("Arial");
    expect(captionFontOf({ captionFont: "Papyrus" })).toBe(CAPTION_FONTS[0].value); // not on the list
    expect(ReelStyle.parse({ captionFont: 12 }).captionFont).toBeUndefined();
    // Every font on the list can be picked, and the brief only shows the picker when there's a choice.
    for (const f of CAPTION_FONTS) expect(captionFontOf({ captionFont: f.value })).toBe(f.value);
    expect(CAPTION_FONTS.length).toBeGreaterThan(1);
  });

  it("sets a font with no bold face plain, in the preview and the XML alike", () => {
    expect(captionBold("Arial")).toBe(true);
    expect(captionBold("Georgia")).toBe(true);
    expect(captionBold("Impact")).toBe(false);
    const fonts: string[] = [];
    const ctx = { fillRect() {}, drawImage() {}, strokeText() {}, fillText() {}, set font(f: string) { fonts.push(f); } } as unknown as CanvasRenderingContext2D;
    drawFrame(ctx, 720, 1280, null, null, undefined, 0, "We waited", "Impact");
    expect(fonts).toEqual(['43px "Impact", Arial, Helvetica, sans-serif']);
    const style = (xml: string) => [...xml.matchAll(/<parameterid>fontstyle<\/parameterid>[\s\S]*?<value>([^<]*)<\/value>/g)].map((m) => m[1]);
    expect(style(buildXml({ name: "Reel", cut, beats, sources: [info], captions, captionStyle: { ...CAPTION_TITLE, font: "Impact", bold: captionBold("Impact") } }))).toEqual(captions.map(() => "1"));
  });

  const logo = newLogo({ fileName: "WBZ News.png", width: 400, height: 200, opaque: false });
  const second = newLogo({ fileName: "CBS Eye.png", width: 300, height: 300, opaque: false }, [logo]);
  const folder = "/Volumes/Graphics/Logos";

  it("puts each of the station's logos on its own track above the captions, the whole length of the reel", () => {
    const xml = buildXml({ name: "Reel", cut, beats, sources: [info], captions, logos: [logo, second], logoFolder: folder });
    const tracks = xml.split("<track>").slice(1);
    expect(tracks).toHaveLength(6); // picture, captions, the two logos, then the two audio tracks
    expect(xml.indexOf("clipitem-logo-2")).toBeLessThan(xml.indexOf("<numOutputChannels>")); // in the video, before the audio
    const total = Math.round(cut.duration * (30000 / 1001));
    // In the order they were added, so a later logo sits above an earlier one.
    const [first, next] = [tracks[2], tracks[3]];
    expect(first).toContain('<clipitem id="clipitem-logo-1">');
    expect(first).toContain("<name>WBZ News.png</name>");
    expect(first).toContain("<pathurl>file://localhost/Volumes/Graphics/Logos/WBZ%20News.png</pathurl>");
    expect(first).toMatch(new RegExp(`<start>0</start>\\s*<end>${total}</end>`));
    const m = logoMotion(logo);
    expect(first).toContain(`<value>${Math.round(m.scale * 1e6) / 1e6}</value>`);
    expect(first).toContain(`<horiz>${Math.round(m.horiz * 1e6) / 1e6}</horiz>`);
    expect(first).toMatch(/<parameterid>opacity<\/parameterid>[\s\S]*?<value>70<\/value>/);
    expect(next).toContain('<clipitem id="clipitem-logo-2">');
    expect(next).toContain('<file id="file-logo-2">');
    expect(next).toContain("<pathurl>file://localhost/Volumes/Graphics/Logos/CBS%20Eye.png</pathurl>");
    expect(next).toContain(`<horiz>${Math.round(logoMotion(second).horiz * 1e6) / 1e6}</horiz>`); // top left, so left of centre
    expect(logoMotion(second).horiz).toBeLessThan(0);
    // No folder: the files are named, with no path that can't be right.
    expect(buildXml({ name: "Reel", cut, beats, sources: [info], captions, logos: [logo] })).not.toContain("Logos/WBZ");
    // No logos, no track.
    expect(buildXml({ name: "Reel", cut, beats, sources: [info], captions, logos: [] })).not.toContain("clipitem-logo");
    expect(buildXml({ name: "Reel", cut, beats, sources: [info], captions })).not.toContain("clipitem-logo");
  });

  it("draws the logos into the preview where the XML puts them, in order, faded, and under the caption", () => {
    const calls: string[] = [];
    let alpha = 1;
    const ctx = {
      fillRect() {},
      save() {},
      restore() {
        alpha = 1;
      },
      set globalAlpha(a: number) {
        alpha = a;
      },
      drawImage(_img: unknown, x: number, y: number, w: number, h: number) {
        calls.push(`image ${Math.round(x)},${Math.round(y)} ${Math.round(w)}x${Math.round(h)} at ${alpha}`);
      },
      strokeText() {},
      fillText() {
        calls.push("caption");
      },
      set font(_f: string) {},
    } as unknown as CanvasRenderingContext2D;
    const [a, b] = [logoBox(logo), logoBox(second)];
    const at = (x: typeof a, o: number) => `image ${Math.round(x.left * 720)},${Math.round(x.top * 1280)} ${Math.round(x.width * 720)}x${Math.round(x.height * 1280)} at ${o}`;
    drawFrame(ctx, 720, 1280, null, null, undefined, 0, "We waited", "Arial", [
      { image: {} as CanvasImageSource, box: a, opacity: 0.7 },
      { image: {} as CanvasImageSource, box: b, opacity: 0.4 },
    ]);
    expect(calls).toEqual([at(a, 0.7), at(b, 0.4), "caption"]);
  });
});

describe("moving the 9:16 crop by hand", () => {
  const hd = { width: 1920, height: 1080 };

  it("draws the crop from the same arithmetic as the XML, edges and zoom included", () => {
    for (const zoom of [1, PUNCH_IN, 1.5])
      for (const cx of [0, 0.1, 0.3, 0.5, 0.72, 0.95, 1]) {
        const w = cropWindow(cx, zoom, hd);
        const scale = fillScale({ ...hd } as SourceInfo, zoom);
        // horiz() is the XML's Center offset: (0.5 - center) * scale. The box's center must give the same.
        expect(0.5 - w.center).toBeCloseTo(horiz(cx, scale, { ...hd } as SourceInfo) / (scale / 100), 5);
      }
    // A 16:9 frame filled to 9:16 shows about 32% of its width, less when punched in.
    expect(cropWindow(0.5, 1, hd).width).toBeCloseTo(0.3164, 3);
    expect(cropWindow(0.5, PUNCH_IN, hd).width).toBeLessThan(cropWindow(0.5, 1, hd).width);
  });

  it("only offers a move when there is room: a vertical source fills the frame edge to edge", () => {
    expect(canReframe(cropWindow(0.5, 1, hd))).toBe(true);
    expect(canReframe(cropWindow(0.5, 1, { width: 1080, height: 1920 }))).toBe(false);
  });

  it("moves a pan with the crop, keeping its length, and keeps both inside the picture", () => {
    expect(reframe({ cx: 0.5, cx_end: null, zoom: 1 }, 0.3, hd)).toEqual({ cx: 0.3, cx_end: null });
    const moved = reframe({ cx: 0.4, cx_end: 0.6, zoom: 1 }, 0.3, hd);
    expect(moved.cx).toBeCloseTo(0.3, 4);
    expect(moved.cx_end).toBeCloseTo(0.5, 4);
    // Pushed to the right edge, both ends stop where the picture ends.
    const edge = reframe({ cx: 0.4, cx_end: 0.6, zoom: 1 }, 0.99, hd);
    const half = cropWindow(0.5, 1, hd).width / 2;
    expect(edge.cx).toBeCloseTo(1 - half, 4);
    expect(edge.cx_end).toBeCloseTo(1 - half, 4);
  });

  it("the thumbnail shows exactly the crop: the image's crop center lands on the box's center", () => {
    for (const cx of [0.2, 0.5, 0.8]) {
      const w = cropWindow(cx, 1, hd);
      const st = cropImageStyle(w);
      const left = parseFloat(st.left) / 100;
      const width = parseFloat(st.width) / 100;
      // In box units: the image spans [left, left + width]; the source point at `center` sits at the box's middle.
      expect(left + w.center * width).toBeCloseTo(0.5, 3);
      expect(parseFloat(st.height)).toBeCloseTo(100, 3); // filled by height at zoom 1
    }
  });
});

describe("no jumps in the picture", () => {
  const first = "We waited at the dock all night long";
  const second = "and the ferry finally came in at dawn";
  const take = (src_in: number, src_out: number) => ({ shot: "s1-V1", source: "s1", src_in, src_out, shot_start: 0, shot_end: 20, label: "Maria", framing: "", fit: "fill" as const, cx: 0.5, cx_end: null, zoom: 1 });

  it("plays a voice-over over its own aired picture as spoken, so the b-roll doesn't skip ahead", () => {
    const { info, an } = fakeSource("s1", [...line(1, first), ...line(5, `um ${second}`)]);
    const vo = beat(1, `${first} um ${second}`, 0.9, 8.2, [take(0.9, 8.2)]);
    const cut = buildCut([{ ...vo, audio: { ...vo.audio, kind: "VO" } }], new Map([["s1", an]]), new Map([["s1", info]]));
    expect(cut.beats[0].trims).toHaveLength(0);
    expect(cut.audio).toHaveLength(1);
    expect(cut.video).toHaveLength(1);
    expect(cut.video[0].zoom).toBe(1);
  });

  it("doesn't punch in where two soundbites from one take meet: the planner is told to cover that join", () => {
    const { info, an } = fakeSource("s1", [...line(1, first), ...line(12, second)]);
    const cut = buildCut([beat(1, first, 0.9, 3.6, [take(0.9, 3.6)]), beat(2, second, 11.9, 14.7, [take(11.9, 14.7)])], new Map([["s1", an]]), new Map([["s1", info]]));
    expect(cut.video.map((v) => v.zoom)).toEqual(cut.video.map(() => 1));
  });

  it("doesn't punch in a soundbite after b-roll from the same package", () => {
    const vo = "The ferry stopped running on Monday night";
    const { info, an } = fakeSource("s1", [...line(1, vo), ...line(12, first)], 40);
    const harbor = { ...take(20.5, 23.5), shot: "s1-V9", shot_start: 20, shot_end: 30, label: "Harbor" };
    const maria = { ...take(11.9, 14.7), shot: "s1-V2", shot_start: 11, shot_end: 19 };
    const vb = beat(1, vo, 0.9, 3.8, [harbor]);
    const cut = buildCut([{ ...vb, audio: { ...vb.audio, kind: "VO", speaker: "Reporter" } }, beat(2, first, 11.9, 14.7, [maria])], new Map([["s1", an]]), new Map([["s1", info]]));
    expect(cut.video.find((v) => v.beat === 1)!.source).toBe("s1");
    expect(cut.video.filter((v) => v.beat === 2).map((v) => v.zoom)).toEqual([1]);
  });
});
