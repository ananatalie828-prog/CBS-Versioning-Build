/**
 * Reads footage in the browser. Nothing here uploads anything: the file is read
 * from the journalist's disk, and only derived data (the transcript, a shot list
 * and small frames) ever leaves this module.
 */
import { ALL_FORMATS, BlobSource, Input } from "mediabunny";
import { buildEnvelope } from "../envelope";
import type { EnvelopeData, Shot } from "../types";
import { decodeInPieces } from "./decode";

export const SAMPLE_RATE = 16000;

export class MediaError extends Error {}

function videoFor(file: File): { video: HTMLVideoElement; done: () => void } {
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

const once = (el: HTMLMediaElement, ok: string, timeoutMs = 20000) =>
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

/** Frames per second sampled for shot changes. Seeking costs about 33 ms a frame, so a 4-minute package takes about 30 s. */
export const SHOT_FPS = 4;

/**
 * Finds shot changes by stepping through the file four frames a second and
 * comparing tiny grayscale frames. Tuned on a 3:46 test package against its
 * hand-checked shot list: 49 of 51 cuts found, 4 extra (F1 0.94).
 */
export async function detectShots(file: File, sourceId: string, duration: number, onProgress: (f: number) => void, frameWidth = 256, quality = 0.6): Promise<FramedShot[]> {
  const { video, done } = videoFor(file);
  const W = 48;
  const H = 27;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  // The frames for the model and the thumbnails are taken on this same pass, so
  // the video isn't stepped through a second time.
  const big = document.createElement("canvas");
  const bigCtx = big.getContext("2d")!;
  const samples: { t: number; g: Uint8Array; jpeg: string }[] = [];
  try {
    await once(video, "loadeddata");
    big.width = frameWidth;
    big.height = Math.max(1, Math.round((frameWidth * video.videoHeight) / Math.max(1, video.videoWidth)));
    for (let t = 0.5 / SHOT_FPS; t < duration; t += 1 / SHOT_FPS) {
      video.currentTime = t;
      await once(video, "seeked");
      ctx.drawImage(video, 0, 0, W, H);
      const px = ctx.getImageData(0, 0, W, H).data;
      const g = new Uint8Array(W * H);
      for (let i = 0; i < g.length; i++) g[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) | 0;
      bigCtx.drawImage(video, 0, 0, big.width, big.height);
      samples.push({ t, g, jpeg: big.toDataURL("image/jpeg", quality) });
      onProgress(Math.min(1, t / duration));
    }
  } finally {
    done();
  }
  return frameShots(shotsFromSamples(samples, sourceId, duration), samples);
}

export type FramedShot = Shot & { frame: string; sameAs?: string };

/** Below this (mean absolute difference, 0-255) two frames are the same picture, e.g. the anchor shot coming back. */
export const SAME_PICTURE = 6;

/**
 * Gives each shot the sampled frame nearest its middle. A shot that shows the
 * same picture as an earlier one is marked sameAs, so the model isn't sent the
 * same image twice.
 */
export function frameShots<S extends { t: number; g: Uint8Array; jpeg: string }>(shots: Shot[], samples: S[]): FramedShot[] {
  const kept: { id: string; g: Uint8Array }[] = [];
  return shots.flatMap((s) => {
    const mid = (s.start + s.end) / 2;
    let best: S | null = null;
    for (const x of samples) if (!best || Math.abs(x.t - mid) < Math.abs(best.t - mid)) best = x;
    if (!best) return [];
    const twin = kept.find((k) => diff(k.g, best.g) < SAME_PICTURE);
    if (!twin) kept.push({ id: s.id, g: best.g });
    return [{ ...s, frame: best.jpeg, ...(twin ? { sameAs: twin.id } : {}) }];
  });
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

export function shotsFromSamples(samples: { t: number; g: Uint8Array }[], sourceId: string, duration: number): Shot[] {
  const cuts: number[] = [];
  const d1 = samples.map((s, i) => (i ? diff(s.g, samples[i - 1].g) : 0));
  const d2 = samples.map((s, i) => (i >= 2 ? diff(s.g, samples[i - 2].g) : 0));
  const median = (arr: number[]) => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)] ?? 0;
  for (let i = 1; i < samples.length; i++) {
    const around = d1.slice(Math.max(1, i - 8), i + 9);
    const peak = d1[i] >= Math.max(d1[i - 1], d1[i + 1] ?? 0);
    const hard = peak && (d1[i] > CUT_HARD || (d1[i] > 8 && d1[i] > CUT_RELATIVE * median(around)));
    const soft = !hard && d1[i] < CUT_HARD && d2[i] > CUT_DISSOLVE && d2[i] >= Math.max(...d2.slice(Math.max(2, i - 2), i + 3));
    if (hard) cuts.push((samples[i - 1].t + samples[i].t) / 2);
    else if (soft) cuts.push(samples[i - 1].t);
  }
  const bounds = [0];
  for (const c of cuts.sort((a, b) => a - b)) if (c - bounds[bounds.length - 1] >= 0.6 && duration - c >= 0.4) bounds.push(c);
  bounds.push(duration);
  return bounds.slice(0, -1).map((start, k) => ({ id: `${sourceId}-V${String(k + 1).padStart(2, "0")}`, sourceId, start: Math.round(start * 100) / 100, end: Math.round(bounds[k + 1] * 100) / 100 }));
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
