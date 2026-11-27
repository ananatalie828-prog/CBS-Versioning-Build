import { describe, expect, it } from "vitest";
import { buildCaptions, toSrt } from "@/lib/edit/captions";
import { bridgeGaps, buildCut, findTrims, PUNCH_IN, shotSpans, type VideoClip } from "@/lib/edit/cut";
import { buildEnvelope, Envelope } from "@/lib/edit/envelope";
import { normalizePlan } from "@/lib/edit/plan";
import { joinWordPieces, speechSegments } from "@/lib/edit/segments";
import { locate, VERIFIED_SCORE } from "@/lib/edit/text";
import type { EnvelopeData, PlanBeat, SourceAnalysis, SourceInfo, Word } from "@/lib/edit/types";
import { buildXml, fillScale, horiz } from "@/lib/edit/xml";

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
  const shot = { shot: "s1-V1", source: "s1", src_in: 0.9, src_out: 7.5, label: "Close-up", framing: "", cx: 0.58, cx_end: null, zoom: 1 };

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

  it("follows the trimmed audio with the speaker's own shot and punches in at each cut", () => {
    const cut = buildCut([beat(1, text, 0.9, 7.4, [shot])], analyses, sources);
    expect(cut.audio.length).toBeGreaterThan(1);
    expect(cut.video.length).toBe(cut.audio.length);
    cut.video.forEach((v, i) => {
      expect(v.src_in).toBeCloseTo(cut.audio[i].src_in, 2); // picture stays in sync
      expect(v.zoom).toBe(i % 2 ? PUNCH_IN : 1); // alternate so the face never jumps
    });
    const aTotal = cut.audio.reduce((s, c) => s + c.reel_out - c.reel_in, 0);
    const vTotal = cut.video.reduce((s, c) => s + c.reel_out - c.reel_in, 0);
    expect(vTotal).toBeCloseTo(aTotal, 3);
    expect(cut.duration).toBeCloseTo(aTotal, 3);
  });

  it("lays B-roll over a line without following the audio", () => {
    const broll = { ...shot, shot: "s1-V9", src_in: 8, src_out: 11, label: "Courtroom" };
    const cut = buildCut([beat(1, text, 0.9, 7.4, [broll], { keep_pauses: true })], analyses, sources);
    expect(cut.video).toHaveLength(1);
    expect(cut.video[0].src_in).toBe(8);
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
    const beats = [beat(1, "We waited at the dock all night", 0.9, 3.5, [{ shot: "s1-V1", source: "s1", src_in: 0.9, src_out: 3.5, label: "Close-up", framing: "", cx: 0.4, cx_end: 0.6, zoom: 1 }])];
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
  const pace = { minShot: 1.2, cueLead: 0.2, bridgeGap: 2, montage: true };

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

  it("lets one quick montage run under the minimum, and only when the station allows it", () => {
    const quick = [shot("m1", 0, 0.5), shot("m2", 2, 2.5), shot("m3", 4, 4.5), shot("m4", 6, 6.5)];
    const b = beat(1, "We waited at the dock all night", 0.9, 3.2, quick, { keep_pauses: true });
    expect(buildCut([b], analyses, sources, pace).video).toHaveLength(4);
    expect(buildCut([b], analyses, sources, { ...pace, montage: false }).video.length).toBeLessThan(4);
  });

  const clip = (over: Partial<VideoClip>): VideoClip => ({ beat: 1, label: "", source: "s2", src_in: 0, reel_in: 0, reel_out: 1, cx: 0.5, cx_end: null, zoom: 1, face: false, opens: false, ...over });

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
