import { describe, expect, it } from "vitest";
import { MonoResampler, mixDown } from "@/lib/edit/resample";
import { speechThreshold, suspectWordChecks, suspectWords } from "@/lib/edit/segments";
import { wordEnd } from "@/lib/edit/text";
import type { EnvelopeData, PlanBeat, SourceAnalysis, Word } from "@/lib/edit/types";

/** Deterministic test sound (a few tones plus a little noise), so tests don't depend on Math.random. */
function sound(n: number, seed = 1): Float32Array {
  const out = new Float32Array(n);
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) % 2 ** 31;
    out[i] = 0.4 * Math.sin(i * 0.031) + 0.2 * Math.sin(i * 0.77 + seed) + 0.05 * (x / 2 ** 31 - 0.5);
  }
  return out;
}

const resample = (channels: Float32Array[], srcRate: number, pieces: number[] = [channels[0].length], start = 0, end = Infinity) => {
  const r = new MonoResampler(srcRate, 16000, end);
  let at = 0;
  for (const len of pieces) {
    r.push(
      channels.map((c) => c.subarray(at, at + len)),
      start + at / srcRate,
    );
    at += len;
  }
  return r.finish();
};

describe("16 kHz mono for the transcript", () => {
  it("keeps every third sample of 48 kHz sound, averaged across channels (the browser's arithmetic before)", () => {
    const L = sound(48000 * 2, 1);
    const R = sound(48000 * 2, 2);
    const out = resample([L, R], 48000);
    expect(out.length).toBe(32000);
    const mono = mixDown([L, R]);
    for (let n = 0; n < out.length; n++) expect(out[n]).toBe(mono[3 * n]);
  });

  it("interpolates in a straight line between neighbors at 44.1 kHz, and holds the last sample at the very end", () => {
    const src = sound(44100, 3);
    const out = resample([src], 44100);
    expect(out.length).toBe(16000);
    for (let n = 0; n < out.length; n++) {
      const p = (n * 44100) / 16000;
      const i = Math.floor(p);
      const f = p - i;
      const want = (1 - f) * src[i] + f * src[Math.min(i + 1, src.length - 1)];
      expect(out[n]).toBeCloseTo(want, 6);
    }
  });

  it("gives the same track however the decoder splits the sound", () => {
    const L = sound(48000 * 3 + 17, 4);
    const R = sound(48000 * 3 + 17, 5);
    const whole = resample([L, R], 48000);
    const uneven = [1024, 1, 2, 1023, 5000, 333, 96000];
    uneven.push(L.length - uneven.reduce((a, b) => a + b, 0));
    expect(resample([L, R], 48000, uneven)).toEqual(whole);
    const src = sound(44100 * 2 + 5, 6);
    expect(resample([src], 44100, [1024, 2048, 7, 1024, 44100 * 2 + 5 - 4103])).toEqual(resample([src], 44100));
  });

  it("passes 16 kHz sound through unchanged", () => {
    const src = sound(16000, 7);
    expect(resample([src], 16000, [100, 15900])).toEqual(src);
  });

  it("places sound by its time: silence before a late start, encoder priming before 0 dropped", () => {
    const src = sound(48000, 8);
    const late = resample([src], 48000, [48000], 0.5);
    expect(late.length).toBe(8000 + 16000);
    expect(late.subarray(0, 8000).every((v) => v === 0)).toBe(true);
    expect(late[8000]).toBe(src[0]);

    // 1024 priming samples with negative times: the sound at time 0 is src[1024].
    const primed = resample([src], 48000, [1024, 46976], -1024 / 48000);
    expect(primed.length).toBe(Math.ceil(((48000 - 1024) * 16000) / 48000));
    expect(primed[0]).toBe(src[1024]);
    expect(primed[1]).toBe(src[1027]);
  });

  it("fills a gap between pieces with silence and drops an overlap", () => {
    const src = sound(48000, 9);
    const r = new MonoResampler(48000, 16000);
    r.push([src.subarray(0, 24000)], 0);
    r.push([src.subarray(24000)], 1); // half a second missing
    const gap = r.finish();
    expect(gap.length).toBe(16000 + 8000);
    expect(gap.subarray(8000, 16000).every((v) => v === 0)).toBe(true);
    expect(gap[16000]).toBe(src[24000]);

    const o = new MonoResampler(48000, 16000);
    o.push([src.subarray(0, 30000)], 0);
    o.push([src.subarray(24000)], 0.5); // repeats 6000 samples already received
    expect(o.finish()).toEqual(resample([src], 48000));
  });

  it("stops where the file says the sound ends, dropping the padding in the last frame", () => {
    const src = sound(48000 + 768, 10); // the last decoded frame runs 16 ms past the end
    const whole = resample([src.subarray(0, 48000)], 48000);
    expect(resample([src], 48000, [1024, 47744], 0, 1)).toEqual(whole);
    expect(resample([src], 48000, [48000, 768], 0, 1)).toEqual(whole); // a frame that starts past the end is skipped
    // With the start trimmed for priming, the end still falls at the same time.
    expect(resample([src], 48000, [1024, 47744], -1024 / 48000, 0.9).length).toBe(0.9 * 16000);
  });

  it("refuses rates that aren't whole numbers of samples a second", () => {
    expect(() => new MonoResampler(44100.5, 16000)).toThrow(RangeError);
  });
});

/** A loudness trace: speech level in the given stretches, quiet elsewhere (or at `floor`). */
function trace(duration: number, loud: [number, number][], floor = -55): EnvelopeData {
  const step = 0.02;
  const db: number[] = [];
  for (let i = 0; i < Math.round(duration / step); i++) {
    const t = i * step + step / 2;
    db.push(loud.some(([a, b]) => t >= a && t < b) ? -18 : floor);
  }
  return { t0: step / 2, step, db };
}

const words = (list: [number, string][]): Word[] => list.map(([t, w]) => ({ t, w }));
const doubts = (env: EnvelopeData, ws: Word[], duration: number) => Object.fromEntries(suspectWords(env, ws, speechThreshold(env, duration)));

// Made-up lines. Speech from 0 to 2 s and 4 to 6 s; the transcript also has three words in the pause between.
const env = trace(8, [
  [0, 2],
  [4, 6],
]);
const heard = words([
  [0.3, "We"],
  [0.7, "drove"],
  [1.2, "to"],
  [1.6, "the"],
  [2.15, "coast."], // a trailing word, just past the loud stretch: still near sound
  [2.8, "Then"], // in the pause: nothing said here
  [3.1, "it"],
  [3.4, "rained."],
  [3.8, "The"], // just before speech resumes: near sound
  [4.3, "tide"],
  [4.8, "was"],
  [5.4, "out."],
]);

// The shape of the real case: the invented words all on one instant just after a line ends, in a pause
// with sound under it (music, a room), so the loudness trace alone can't tell.
const scored = trace(8, [
  [0, 2.3],
  [2.6, 4.2],
  [4.6, 6],
]);
const crammed = words([
  [0.4, "She"],
  [0.8, "held"],
  [1.3, "the"],
  [1.6, "map."],
  [2.24, "and"],
  [2.24, "then"],
  [2.24, "we"],
  [2.24, "turned"],
  [2.24, "back."],
  [4.8, "It"],
  [5.1, "worked."],
]);

describe("words the speech model may have invented", () => {
  it("finds words in a quiet pause and leaves the spoken ones, even soft line ends", () => {
    expect(doubts(env, heard, 8)).toEqual({ 5: "quiet", 6: "quiet", 7: "quiet" });
  });

  it("finds words stacked on one instant, even with sound under them", () => {
    expect(doubts(scored, crammed, 8)).toEqual({ 4: "crammed", 5: "crammed", 6: "crammed", 7: "crammed", 8: "crammed" });
  });

  it("doesn't count fast speech: two words close together, or three 0.06 s apart", () => {
    const fast = words([
      [0.5, "Go"],
      [0.52, "on"],
      [1.0, "a"],
      [1.06, "bit"],
      [1.12, "more."],
    ]);
    expect(doubts(trace(2, [[0, 2]]), fast, 2)).toEqual({});
  });

  it("finds nothing when every word has sound near it", () => {
    expect(doubts(env, heard.filter((w) => w.t < 2.5 || w.t > 3.7), 8)).toEqual({});
  });
});

describe("a plan check for lines that quote them", () => {
  const an: SourceAnalysis = { sourceId: "s1", words: heard, env, shots: [] };
  const analyses = new Map([["s1", an]]);
  const beat = (n: number, first: number, last: number, verified = true, ws = heard): PlanBeat => ({
    n,
    reel_in: 0,
    reel_out: 1,
    audio: { kind: "SOT", speaker: "Driver", text: ws.slice(first, last + 1).map((w) => w.w).join(" "), source: "s1", src_in: ws[first].t, src_out: wordEnd(ws, last), verified },
    video: [],
    keep_pauses: false,
    trims: [],
    note: "",
    alternates: [],
  });

  it("warns about a line that runs into the pause, naming the words and where they are", () => {
    const checks = suspectWordChecks([beat(1, 0, 7), beat(2, 9, 11)], analyses);
    expect(checks).toHaveLength(1);
    expect(checks[0].level).toBe("warn");
    expect(checks[0].text).toContain('Beat 1: the transcript has "Then it rained." at 0:02.8 (where the sound is quiet).');
  });

  it("warns about words stacked on one instant", () => {
    const checks = suspectWordChecks([beat(1, 0, 10, true, crammed)], new Map([["s1", { sourceId: "s1", words: crammed, env: scored, shots: [] }]]));
    expect(checks.map((c) => c.text)).toEqual([
      'Beat 1: the transcript has "and then we turned back." at 0:02.2 (more words than anyone could say in that moment). The speech model sometimes writes words nobody said into a pause. Listen there before approving.',
    ]);
  });

  it("says nothing about lines that stop before the pause or start after it", () => {
    expect(suspectWordChecks([beat(1, 0, 4), beat(2, 8, 11)], analyses)).toEqual([]);
  });

  it("leaves lines that weren't found in the transcript to the check that already flags them", () => {
    expect(suspectWordChecks([beat(1, 0, 7, false)], analyses)).toEqual([]);
  });

  it("lists separate spots in one line separately", () => {
    const more = words([...heard.map((w): [number, string] => [w.t, w.w]), [6.9, "Again."]]);
    const a2: SourceAnalysis = { sourceId: "s1", words: more, env, shots: [] };
    const b: PlanBeat = { ...beat(1, 0, 0), audio: { ...beat(1, 0, 0).audio, src_in: 0.3, src_out: 7.3 } };
    const [check] = suspectWordChecks([b], new Map([["s1", a2]]));
    expect(check.text).toContain('"Then it rained." at 0:02.8 (where the sound is quiet) and "Again." at 0:06.9 (where the sound is quiet)');
  });
});
