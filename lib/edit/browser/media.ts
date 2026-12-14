/**
 * Reads footage in the browser. Nothing here uploads anything: the file is read
 * from the journalist's disk, and only derived data (the transcript, a shot list
 * and small frames) ever leaves this module.
 */
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "mediabunny";
import { buildEnvelope } from "../envelope";
import type { EnvelopeData, Shot } from "../types";
import { decodeInPieces } from "./decode";
import { registerWholeFieldsDecoder } from "./decoder";

// Interlaced packages don't decode in Chrome through mediabunny's own decoder (decoder.ts). The frame check and the
// preview read footage through this module too, so this covers them.
registerWholeFieldsDecoder();

export const SAMPLE_RATE = 16000;

export class MediaError extends Error {}

export function videoFor(file: File): { video: HTMLVideoElement; done: () => void } {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  // Detach the source so the browser frees the decoder now, not whenever it collects the element.
  const done = () => {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  };
  return { video, done };
}

export const once = (el: HTMLMediaElement, ok: string, timeoutMs = 20000) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new MediaError("timed out reading the file")), timeoutMs);
    el.addEventListener(ok, () => (clearTimeout(t), resolve()), { once: true });
    el.addEventListener("error", () => (clearTimeout(t), reject(new MediaError("can't play"))), { once: true });
  });

export interface Probe {
  duration: number;
  width: number;
  height: number;
  hasVideo: boolean;
}

/** Length and picture size of the proxy. Fails if this browser can't play it. */
export async function probe(file: File): Promise<Probe> {
  const { video, done } = videoFor(file);
  try {
    await once(video, "loadedmetadata");
    return { duration: video.duration, width: video.videoWidth, height: video.videoHeight, hasVideo: video.videoWidth > 0 };
  } catch {
    throw new MediaError(`This browser can't open ${file.name}. Export it as an H.264 MP4 and try again.`);
  } finally {
    done();
  }
}

const STANDARD_FPS = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60];

/**
 * The file's real frame rate, read from its video track (an iPhone records 30,
 * a package is usually 29.97). Null if it can't be read.
 */
export async function detectFps(file: File): Promise<number | null> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    const rate = (await track.computePacketStats(120)).averagePacketRate;
    if (!rate || !isFinite(rate)) return null;
    const nearest = STANDARD_FPS.reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a));
    return Math.abs(nearest - rate) < 0.3 ? nearest : Math.round(rate * 1000) / 1000;
  } catch {
    return null;
  } finally {
    input.dispose?.();
  }
}

/**
 * The browser has to read a file whole to get at its sound, so a file this big
 * would take that much memory at once (a camera original can be several GB and
 * freeze the computer). Proxies are well under it.
 */
export const MAX_FILE_BYTES = 1.5e9;

export function checkFileSize(file: File) {
  if (file.size > MAX_FILE_BYTES)
    throw new MediaError(`${file.name} is ${(file.size / 1e9).toFixed(1)} GB, too big to read in the browser. Use the proxy from Mimir, or export a 720p H.264 MP4, and try again.`);
}

/** Averages the channels into one (the same as the browser's own mix for mono and stereo). */
function downmix(buf: AudioBuffer): Float32Array {
  if (buf.numberOfChannels === 1) return buf.getChannelData(0);
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += ch[i];
  }
  const k = 1 / buf.numberOfChannels;
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}

/**
 * Decodes the soundtrack to 16 kHz mono (what Whisper and the loudness trace use).
 * Read a piece at a time where the browser can (decode.ts): that keeps neither
 * the file nor its full-rate sound in memory, and resamples the way this code
 * did before the memory fix (resample.ts says why that matters).
 */
export async function decodeAudio(file: File): Promise<{ samples: Float32Array; channels: number }> {
  checkFileSize(file);
  return (await decodeInPieces(file, SAMPLE_RATE)) ?? (await decodeWhole(file));
}

/**
 * Fallback for a browser without WebCodecs audio: decodeAudioData, which needs
 * the whole file. It resamples straight to 16 kHz, so the full-rate copy (three
 * times bigger, per channel) is never made, but with the decoder's own
 * filtered resampling, which made Whisper invent a sentence in a test package.
 */
async function decodeWhole(file: File): Promise<{ samples: Float32Array; channels: number }> {
  let ctx: AudioContext;
  try {
    ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
  } catch {
    ctx = new AudioContext(); // a browser that won't run at 16 kHz: resampled below instead
  }
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new MediaError(`Couldn't read the sound in ${file.name}. Export it as an H.264 MP4 with AAC audio.`);
  } finally {
    void ctx.close();
  }
  if (decoded.sampleRate === SAMPLE_RATE) return { samples: downmix(decoded), channels: decoded.numberOfChannels };
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * SAMPLE_RATE), SAMPLE_RATE);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const mono = await offline.startRendering();
  return { samples: mono.getChannelData(0), channels: decoded.numberOfChannels };
}

/**
 * True when the soundtrack is silent (peak under -60 dB). A Mac screen
 * recording of a broadcast has no sound unless "record audio" is turned on, and
 * a silent file would otherwise run all the way to the plan and fail there.
 */
export function isSilent(samples: Float32Array): boolean {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 4) {
    const v = Math.abs(samples[i]);
    if (v > peak) peak = v;
    if (peak >= 0.001) return false;
  }
  return true;
}

export const silentMessage = (name: string) =>
  `${name} has no sound. Screen recordings on a Mac don't record sound unless you turn it on, so download the video from Mimir (or wherever it aired) instead.`;

export function envelopeOf(samples: Float32Array): EnvelopeData {
  return buildEnvelope(samples, SAMPLE_RATE);
}

/**
 * Frames per second sampled for shot changes. The frames are decoded in order
 * where the browser can, so the old cost of one seek per frame (about 33 ms, a
 * minute on a 7-minute package) only applies to the fallback below.
 */
export const SHOT_FPS = 4;

/**
 * The times sampled across a file of this length: SHOT_FPS a second, and the
 * last frame, so a shot in the file's last moments is seen like any other (a
 * clip may run to the end of the file, which keeps no guard).
 */
export function sampleTimes(duration: number): number[] {
  const out: number[] = [];
  for (let t = 0.5 / SHOT_FPS; t < duration; t += 1 / SHOT_FPS) out.push(t);
  const last = duration - 0.01;
  if (out.length && last - out[out.length - 1] > 0.05) out.push(last);
  return out;
}

/** The size the frames are compared at. Small on purpose: this is about where the cuts are, not what's in shot. */
export const GRAY_W = 48;
export const GRAY_H = 27;

export function grayCanvas(): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  canvas.width = GRAY_W;
  canvas.height = GRAY_H;
  return canvas.getContext("2d", { willReadFrequently: true })!;
}

/** A tiny grayscale copy of what's on the context, for comparing one frame with the next. */
export function grayOf(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): Uint8Array {
  const px = ctx.getImageData(0, 0, GRAY_W, GRAY_H).data;
  const g = new Uint8Array(GRAY_W * GRAY_H);
  for (let i = 0; i < g.length; i++) g[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) | 0;
  return g;
}

/**
 * Finds shot changes by stepping through the file four frames a second and
 * comparing tiny grayscale frames. Tuned on a 3:46 test package against its
 * hand-checked shot list: 49 of 51 cuts found, 4 extra (F1 0.94).
 *
 * The frames are decoded in order where the browser can (WebCodecs, through
 * Mediabunny), which is much quicker than seeking to each one; a browser that
 * can't falls back to seeking, as this did throughout before. Either way only
 * the frames the plan uses, about one per shot, become JPEGs: the pass itself
 * keeps nothing bigger than a 48x27 grayscale thumbnail per sample.
 *
 * Four samples a second only say a cut is somewhere in a quarter second, so
 * each straight cut is then found to the frame (toTheFrame): that is what lets
 * the cut use a shot up to its last frame without the next shot flashing up.
 */
export async function detectShots(file: File, sourceId: string, duration: number, onProgress: (f: number) => void, frameWidth = 256, quality = 0.6): Promise<FramedShot[]> {
  const pass = (f: number) => onProgress(f * PASS_SHARE);
  const samples = (await grayByDecoding(file, duration, pass)) ?? (await grayBySeeking(file, duration, pass));
  const cuts = await toTheFrame(file, findCuts(samples), (f) => onProgress(PASS_SHARE + f * (1 - PASS_SHARE)));
  const picks = pickFrames(shotsFromCuts(cuts, sourceId, duration), samples);
  const frames = await stills(
    file,
    picks.map((p) => samples[p.index].t),
    frameWidth,
    quality,
  );
  return picks.map((p, i) => ({ ...p.shot, frame: frames[i] ?? "", ...(p.sameAs ? { sameAs: p.sameAs } : {}) }));
}

/** Samples decoded in order. Null if this browser can't decode the file's picture this way. */
async function grayByDecoding(file: File, duration: number, onProgress: (f: number) => void): Promise<{ t: number; g: Uint8Array }[] | null> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return null;
    const ctx = grayCanvas();
    const sink = new CanvasSink(track, { width: GRAY_W, height: GRAY_H, fit: "fill" });
    const times = sampleTimes(duration);
    const out: { t: number; g: Uint8Array }[] = [];
    let i = 0;
    for await (const wc of sink.canvasesAtTimestamps(times)) {
      const t = times[i++];
      if (wc) {
        ctx.drawImage(wc.canvas, 0, 0, GRAY_W, GRAY_H);
        out.push({ t, g: grayOf(ctx) });
      }
      onProgress(Math.min(1, t / duration));
    }
    return out.length ? out : null;
  } catch {
    return null;
  } finally {
    input.dispose?.();
  }
}

/** The same samples, a seek at a time, for a browser without WebCodecs video. */
async function grayBySeeking(file: File, duration: number, onProgress: (f: number) => void): Promise<{ t: number; g: Uint8Array }[]> {
  const { video, done } = videoFor(file);
  const ctx = grayCanvas();
  const out: { t: number; g: Uint8Array }[] = [];
  try {
    await once(video, "loadeddata");
    for (const t of sampleTimes(duration)) {
      video.currentTime = t;
      await once(video, "seeked");
      ctx.drawImage(video, 0, 0, GRAY_W, GRAY_H);
      out.push({ t, g: grayOf(ctx) });
      onProgress(Math.min(1, t / duration));
    }
  } finally {
    done();
  }
  return out;
}

/** Small JPEGs at the given times, decoded in order where the browser can, seeked where it can't. */
async function stills(file: File, times: number[], width: number, quality: number): Promise<string[]> {
  if (!times.length) return [];
  return (await stillsByDecoding(file, times, width, quality)) ?? (await grabFrames(file, times, width, quality));
}

async function stillsByDecoding(file: File, times: number[], width: number, quality: number): Promise<string[] | null> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return null;
    const h = Math.max(1, Math.round((width * track.displayHeight) / Math.max(1, track.displayWidth)));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    const sink = new CanvasSink(track, { width, height: h, fit: "fill" });
    const out: string[] = [];
    let last: CanvasImageSource | null = null;
    for await (const wc of sink.canvasesAtTimestamps(times)) {
      if (wc) last = wc.canvas;
      if (last) ctx.drawImage(last, 0, 0, width, h);
      out.push(canvas.toDataURL("image/jpeg", quality));
    }
    return out.length === times.length ? out : null;
  } catch {
    return null;
  } finally {
    input.dispose?.();
  }
}

export type FramedShot = Shot & { frame: string; sameAs?: string };

/** Below this (mean absolute difference, 0-255) two frames are the same picture, e.g. the anchor shot coming back. */
export const SAME_PICTURE = 6;

/**
 * Picks each shot's frame from the pass, the sample nearest its middle, and
 * marks a shot whose picture an earlier shot already showed so the model isn't
 * sent the same image twice. Only these samples are worth encoding: a 7-minute
 * package takes about 1,700 and keeps about 50.
 */
export function pickFrames(shots: Shot[], samples: { t: number; g: Uint8Array }[]): { shot: Shot; index: number; sameAs?: string }[] {
  const kept: { id: string; g: Uint8Array }[] = [];
  const out: { shot: Shot; index: number; sameAs?: string }[] = [];
  for (const s of shots) {
    const mid = (s.start + s.end) / 2;
    let best = -1;
    for (let i = 0; i < samples.length; i++) if (best < 0 || Math.abs(samples[i].t - mid) < Math.abs(samples[best].t - mid)) best = i;
    if (best < 0) continue;
    const twin = kept.find((k) => diff(k.g, samples[best].g) < SAME_PICTURE);
    if (!twin) kept.push({ id: s.id, g: samples[best].g });
    out.push({ shot: s, index: best, ...(twin ? { sameAs: twin.id } : {}) });
  }
  return out;
}

/** The same choice where the pictures are already to hand, one per sample. */
export function frameShots<S extends { t: number; g: Uint8Array; jpeg: string }>(shots: Shot[], samples: S[]): FramedShot[] {
  return pickFrames(shots, samples).map((p) => ({ ...p.shot, frame: samples[p.index].jpeg, ...(p.sameAs ? { sameAs: p.sameAs } : {}) }));
}

const diff = (a: Uint8Array, b: Uint8Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
};

/** Thresholds from tuning on a test package (mean absolute difference of 48x27 grayscale frames, 0-255). */
export const CUT_HARD = 30;
export const CUT_RELATIVE = 3;
export const CUT_DISSOLVE = 40;

/** A shot change found by the pass. */
export interface ShotChange {
  /** Where the new shot starts, seconds. */
  at: number;
  /** The samples either side: the change comes after the frame shown at `from` and by `to`. */
  from: number;
  to: number;
  /** How different the pictures either side are (the same measure as CUT_HARD). */
  jump: number;
  /** A straight cut, which can be found to the frame. A dissolve has no one frame to find. */
  hard: boolean;
  /** `at` is the first frame of the new shot, not an estimate. */
  exact?: boolean;
  /**
   * Found only because a neighbouring sample also jumped (a short shot between two cuts a sample apart). Fast
   * movement looks the same at four samples a second, so it counts only once found to the frame (toTheFrame).
   */
  unconfirmed?: boolean;
}

export function findCuts(samples: { t: number; g: Uint8Array }[]): ShotChange[] {
  const cuts: ShotChange[] = [];
  const d1 = samples.map((s, i) => (i ? diff(s.g, samples[i - 1].g) : 0));
  const d2 = samples.map((s, i) => (i >= 2 ? diff(s.g, samples[i - 2].g) : 0));
  const median = (arr: number[]) => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)] ?? 0;
  const n = samples.length;
  const hard: boolean[] = [];
  const twin: boolean[] = [];
  for (let i = 1; i < n; i++) {
    const around = d1.slice(Math.max(1, i - 8), i + 9);
    const peak = d1[i] >= Math.max(d1[i - 1], d1[i + 1] ?? 0);
    hard[i] = peak && (d1[i] > CUT_HARD || (d1[i] > 8 && d1[i] > CUT_RELATIVE * median(around)));
    // A shot shown for one sample only (under half a second) makes two jumps in a row, and only the bigger is a
    // peak. The other counts too when both are big: a cutaway of a few frames and back to the same shot looks
    // the same, and is just as much a different picture. So does fast movement, and a camera flash, so these
    // count only once found to the frame (ShotChange.unconfirmed).
    const big = (k: number) => k >= 1 && k < n && d1[k] > CUT_HARD;
    twin[i] = !hard[i] && big(i) && (big(i + 1) || big(i - 1));
  }
  for (let i = 1; i < n; i++) {
    // A dissolve's test spans two samples, so a straight cut beside it would be found twice.
    const nearCut = [i - 2, i - 1, i, i + 1, i + 2].some((k) => hard[k] || twin[k]);
    const soft = !nearCut && d1[i] < CUT_HARD && d2[i] > CUT_DISSOLVE && d2[i] >= Math.max(...d2.slice(Math.max(2, i - 2), i + 3));
    if (hard[i] || twin[i]) cuts.push({ at: (samples[i - 1].t + samples[i].t) / 2, from: samples[i - 1].t, to: samples[i].t, jump: d1[i], hard: true, ...(twin[i] ? { unconfirmed: true } : {}) });
    else if (soft) cuts.push({ at: samples[i - 1].t, from: samples[i - 2].t, to: samples[i].t, jump: d2[i], hard: false });
  }
  return cuts;
}

/**
 * Closest two shot changes may be, seconds: a frame at 30 fps. Every change
 * found is kept, however short the shot between: merging a short shot into
 * its neighbour (as changes under 0.6 s apart once were) hides a different
 * picture inside a shot the plan treats as one, and a clip of that shot
 * flashes it. A short shot stays its own; the cutter won't show it on its own (minScene in scenes.ts).
 */
const MIN_CUT_GAP = 0.03;

/** The shots between the changes. A change within a frame of the last one, or of the end, is dropped. */
export function shotsFromCuts(cuts: ShotChange[], sourceId: string, duration: number): Shot[] {
  const bounds: { t: number; exact: boolean }[] = [{ t: 0, exact: false }];
  for (const c of [...cuts].sort((a, b) => a.at - b.at)) if (c.at - bounds[bounds.length - 1].t >= MIN_CUT_GAP && duration - c.at >= MIN_CUT_GAP) bounds.push({ t: c.at, exact: Boolean(c.exact) });
  bounds.push({ t: duration, exact: false });
  // An exact edge keeps its frame time (4 places: a frame is about 0.033 s); an estimate needs no more than 2.
  const time = (b: { t: number; exact: boolean }, k: number) => (b.exact || k === 0 || k === bounds.length - 1 ? Math.round(b.t * 1e4) / 1e4 : Math.round(b.t * 100) / 100);
  return bounds.slice(0, -1).map((b, k) => {
    const e = bounds[k + 1];
    return {
      id: `${sourceId}-V${String(k + 1).padStart(2, "0")}`,
      sourceId,
      start: time(b, k),
      end: time(e, k + 1),
      ...(b.exact || e.exact ? { exact: { start: b.exact, end: e.exact } } : {}),
    };
  });
}

export function shotsFromSamples(samples: { t: number; g: Uint8Array }[], sourceId: string, duration: number): Shot[] {
  return shotsFromCuts(findCuts(samples), sourceId, duration);
}

/** Share of the shot step's progress bar the 4-a-second pass takes; finding the cuts to the frame is the rest. */
const PASS_SHARE = 0.9;
/** How far before the earlier sample the frame-by-frame look starts: more than a frame at 24 fps. */
const LOOK_BACK = 0.05;

/**
 * The frames where a straight cut happens, from every frame between the two
 * samples either side of it: the frame-to-frame changes that stand out. One is
 * the cut. Two or more are cuts with shots of a few frames between them, too
 * short for any sample to land on: the samples only saw the shots either side.
 * Null when no frame clearly stands out (a whip pan, a dissolve the pass took
 * for a cut): the estimate stands, and the cut keeps clear of it.
 */
export function sharpChanges(frames: { t: number; g: Uint8Array }[], change: Pick<ShotChange, "from" | "to" | "jump">): number[] | null {
  // The sample at `from` still showed the old shot and the one at `to` the new one, so only a change between
  // them counts. One before (the frames start a little early) is another cut, a few frames back.
  const steps = frames
    .slice(1)
    .map((f, i) => ({ t: f.t, d: diff(f.g, frames[i].g) }))
    .filter((x) => x.t > change.from && x.t <= change.to + 1e-3);
  // A cut stands out from the movement inside a shot. Against the samples' jump only a quarter: a shot of a
  // few frames between two others splits that jump in two, and its own picture can sit between theirs.
  const big = steps.filter((x) => x.d >= 0.25 * change.jump);
  if (!big.length) return null;
  const least = Math.min(...big.map((x) => x.d));
  const rest = Math.max(0, ...steps.filter((x) => !big.includes(x)).map((x) => x.d));
  return rest > 0.5 * least ? null : big.map((x) => x.t);
}

/** The frame where a straight cut happens, or null when it isn't clearly one frame (see sharpChanges). */
export function sharpestChange(frames: { t: number; g: Uint8Array }[], change: Pick<ShotChange, "from" | "to" | "jump">): number | null {
  const at = sharpChanges(frames, change);
  return at?.length === 1 ? at[0] : null;
}

/**
 * Finds each straight cut to the frame. Only the few frames between the two
 * samples around a cut are decoded (plus what the decoder needs to reach them),
 * so this costs a fraction of the pass. Where the browser can't decode the
 * picture this way, or a cut isn't clearly one frame, the estimate stands.
 */
async function toTheFrame(file: File, cuts: ShotChange[], onProgress: (f: number) => void): Promise<ShotChange[]> {
  const hard = cuts.filter((c) => c.hard).length;
  const confirmed = cuts.filter((c) => !c.unconfirmed);
  if (!hard) return cuts;
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return confirmed;
    const ctx = grayCanvas();
    const sink = new CanvasSink(track, { width: GRAY_W, height: GRAY_H, fit: "fill" });
    const out: ShotChange[] = [];
    let done = 0;
    for (const c of cuts) {
      if (!c.hard) {
        out.push(c);
        continue;
      }
      const frames: { t: number; g: Uint8Array }[] = [];
      try {
        for await (const wc of sink.canvases(Math.max(0, c.from - LOOK_BACK), c.to + 1e-3)) {
          ctx.drawImage(wc.canvas, 0, 0, GRAY_W, GRAY_H);
          frames.push({ t: wc.timestamp, g: grayOf(ctx) });
        }
      } catch {
        // This cut stays an estimate.
      }
      const at = sharpChanges(frames, c);
      if (at) for (const t of at) out.push({ ...c, at: t, exact: true, unconfirmed: undefined });
      else if (!c.unconfirmed) out.push(c);
      onProgress(++done / hard);
    }
    return out;
  } catch {
    return confirmed;
  } finally {
    input.dispose?.();
  }
}

/** Small JPEG frames at the given times: 320 px wide for the model, the same files for the plan's thumbnails. */
export async function grabFrames(file: File, times: number[], width = 320, quality = 0.7): Promise<string[]> {
  const { video, done } = videoFor(file);
  try {
    await once(video, "loadeddata");
    const h = Math.round((width * video.videoHeight) / Math.max(1, video.videoWidth));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    const out: string[] = [];
    for (const t of times) {
      video.currentTime = Math.min(Math.max(0, t), Math.max(0, video.duration - 0.05));
      await once(video, "seeked");
      ctx.drawImage(video, 0, 0, width, h);
      out.push(canvas.toDataURL("image/jpeg", quality));
    }
    return out;
  } finally {
    done();
  }
}
