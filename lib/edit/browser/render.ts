/**
 * Makes the reel's MP4s frame by frame, in the browser: the quick preview from
 * the files dropped into the brief, and the full-quality 1080 x 1920 download
 * from the originals. Every frame of the reel
 * is decoded from its source file at the exact time the cut asks for, drawn with
 * its framing and caption, and encoded; the sound is mixed separately from the
 * decoded audio with short fades at every cut. Nothing plays in real time, so a
 * hidden tab or a slow seek can't cause dropped or frozen frames, and picture
 * and sound always line up.
 */
import {
  ALL_FORMATS,
  AudioBufferSink,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_VERY_HIGH,
  type InputVideoTrack,
  canEncodeAudio,
  canEncodeVideo,
  type WrappedAudioBuffer,
  type WrappedCanvas,
} from "mediabunny";
import type { Cut, VideoClip } from "../cut";
import { SEQUENCE, type Caption, type SourceInfo } from "../types";
import { placement } from "../xml";
import { captionBold } from "../../station-taste";
import { logoBox, type Logo } from "../../station-logo";
import { GRAY_H, GRAY_W, grayOf, once, videoFor } from "./media";
import { avcRecord, spsInterlaced } from "./decoder";
import { reelNotes, type SceneNote } from "../scenes";

export class RenderError extends Error {}

export interface RenderInput {
  /**
   * Called once the preview is made, with what it shows that the viewer may take for a flash (reelNotes):
   * scenes up for under 15 frames, parts of a dissolve at a cut.
   */
  onScenes?: (notes: SceneNote[]) => void;
  files: Map<string, File>;
  sources: Map<string, SourceInfo>;
  cut: Cut;
  captions: Caption[];
  fps: number;
  /** The captions' font, the same one the XML names. Drawn with this computer's copy of it, or Arial if it hasn't one. */
  font?: string;
  /** The station's logos on this reel, in drawing order: each PNG and where it goes, the same placement the XML gives Premiere. */
  logos?: { blob: Blob; placement: Logo }[];
  /**
   * "preview" (the default): 720 x 1280, frames read at up to 1280 pixels, quick to make from a proxy. "full": the
   * sequence's own 1080 x 1920 at a higher bitrate, frames read at the footage's full size and interlaced footage
   * deinterlaced, for rendering from the originals.
   */
  size?: "preview" | "full";
}

/** The logo as drawFrame takes it: the picture, its box as shares of the frame, and its opacity. */
export interface DrawnLogo {
  image: CanvasImageSource;
  box: { left: number; top: number; width: number; height: number };
  opacity: number;
}

const AUDIO_RATE = 48000;
const FADE = 0.008; // seconds of fade at every audio cut, so cuts don't click
const CAPTION_Y = 0.68; // caption center, share of frame height (same as the XML's titles)

/** A stretch of one source's sound, decoded: `buffer` starts at `start` seconds in the source. */
interface Stretch {
  start: number;
  buffer: AudioBuffer;
}

/** The stretches of each source the cut uses, merged where they touch, with a little margin. */
function neededStretches(cut: Cut): Map<string, [number, number][]> {
  const by = new Map<string, [number, number][]>();
  for (const c of cut.audio) {
    const d = c.reel_out - c.reel_in;
    if (d <= 0) continue;
    const list = by.get(c.source) ?? [];
    list.push([Math.max(0, c.src_in - 0.1), c.src_in + d + 0.1]);
    by.set(c.source, list);
  }
  for (const [id, list] of by) {
    list.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const r of list) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1] + 0.5) last[1] = Math.max(last[1], r[1]);
      else merged.push([...r]);
    }
    by.set(id, merged);
  }
  return by;
}

/**
 * Decodes only the stretches the reel uses (seconds, not the whole file), so a
 * long package doesn't take its full-length sound into memory. Null if this
 * browser can't decode the file's sound this way.
 */
async function decodeStretches(file: File, ranges: [number, number][]): Promise<Stretch[] | null> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    // A phone recording can carry a spatial-audio track alongside the normal one: use one this browser can decode.
    let track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) {
      track = null;
      for (const t of await input.getAudioTracks()) {
        if (await t.canDecode()) {
          track = t;
          break;
        }
      }
    }
    if (!track) return null;
    const sink = new AudioBufferSink(track);
    const out: Stretch[] = [];
    for (const [a, b] of ranges) {
      const pieces: WrappedAudioBuffer[] = [];
      for await (const p of sink.buffers(a, b)) pieces.push(p);
      if (!pieces.length) continue;
      // Join the decoded pieces into one buffer per stretch, so playback never steps between them.
      const rate = pieces[0].buffer.sampleRate;
      const channels = pieces[0].buffer.numberOfChannels;
      const start = pieces[0].timestamp;
      const last = pieces[pieces.length - 1];
      const length = Math.max(1, Math.round((last.timestamp - start) * rate) + last.buffer.length);
      const joined = new AudioBuffer({ length, numberOfChannels: channels, sampleRate: rate });
      for (const p of pieces) {
        const at = Math.round((p.timestamp - start) * rate);
        for (let ch = 0; ch < channels; ch++) joined.copyToChannel(p.buffer.getChannelData(Math.min(ch, p.buffer.numberOfChannels - 1)).subarray(0, Math.max(0, length - at)), ch, at);
      }
      out.push({ start, buffer: joined });
    }
    return out;
  } catch {
    return null;
  } finally {
    input.dispose?.();
  }
}

/** The whole file's sound, for a browser that can't decode just the stretches. */
async function decodeWhole(file: File): Promise<Stretch[]> {
  const ctx = new AudioContext({ sampleRate: AUDIO_RATE });
  try {
    return [{ start: 0, buffer: await ctx.decodeAudioData(await file.arrayBuffer()) }];
  } catch {
    throw new RenderError(`Couldn't read the sound in ${file.name} for the preview.`);
  } finally {
    void ctx.close();
  }
}

/** Mixes every audio clip of the cut into one stereo buffer, placed to the sample. */
export async function mixAudio(files: Map<string, File>, cut: Cut): Promise<AudioBuffer> {
  const decoded = new Map<string, Stretch[]>();
  for (const [id, ranges] of neededStretches(cut)) {
    const file = files.get(id);
    if (!file) throw new RenderError("A source file is missing. Start again from the brief.");
    decoded.set(id, (await decodeStretches(file, ranges)) ?? (await decodeWhole(file)));
  }
  const out = new OfflineAudioContext(2, Math.max(1, Math.ceil(cut.duration * AUDIO_RATE)), AUDIO_RATE);
  for (const c of cut.audio) {
    const d = c.reel_out - c.reel_in;
    const stretch = decoded.get(c.source)?.find((s) => s.start <= c.src_in + 1e-3 && s.start + s.buffer.duration >= c.src_in + d - 1e-3);
    if (!stretch || d <= 0) continue;
    const node = out.createBufferSource();
    node.buffer = stretch.buffer;
    const gain = out.createGain();
    node.connect(gain).connect(out.destination);
    const fade = Math.min(FADE, d / 4);
    gain.gain.setValueAtTime(0, c.reel_in);
    gain.gain.linearRampToValueAtTime(1, c.reel_in + fade);
    gain.gain.setValueAtTime(1, c.reel_out - fade);
    gain.gain.linearRampToValueAtTime(0, c.reel_out);
    node.start(c.reel_in, Math.max(0, c.src_in - stretch.start), d);
  }
  return out.startRendering();
}

/** A caption font as a canvas font family: the font itself, then Arial where this computer doesn't have it. */
export const fontStack = (font: string) => (font === "Arial" ? "Arial, Helvetica, sans-serif" : `"${font.replace(/["\\]/g, "")}", Arial, Helvetica, sans-serif`);

/** Draws one frame of the reel: black, the picture with its framing, the logos, then the caption (so a caption crossing a logo stays readable). */
export function drawFrame(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, W: number, H: number, image: CanvasImageSource | null, clip: VideoClip | null, src: SourceInfo | undefined, progress: number, caption: string | null, font = "Arial", logos: readonly DrawnLogo[] = []) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  if (image && clip && src) {
    const k = W / SEQUENCE.width; // output pixels per sequence pixel
    const cx = clip.cx_end == null ? clip.cx : clip.cx + (clip.cx_end - clip.cx) * Math.min(1, Math.max(0, progress));
    const { scale, h0 } = placement({ ...clip, cx, cx_end: null }, src);
    const dw = ((src.width * scale) / 100) * k;
    const dh = ((src.height * scale) / 100) * k;
    const offset = h0 * src.width * k; // Center horiz is the offset in sequence pixels over the source width
    ctx.drawImage(image, W / 2 + offset - dw / 2, H / 2 - dh / 2, dw, dh);
  }
  for (const logo of logos) {
    ctx.save();
    ctx.globalAlpha = logo.opacity;
    ctx.drawImage(logo.image, logo.box.left * W, logo.box.top * H, logo.box.width * W, logo.box.height * H);
    ctx.restore();
  }
  if (caption) {
    const size = Math.round(64 * (W / SEQUENCE.width));
    ctx.font = `${captionBold(font) ? "bold " : ""}${size}px ${fontStack(font)}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(3, size / 6);
    ctx.strokeStyle = "rgba(0,0,0,0.9)";
    ctx.fillStyle = "#fff";
    ctx.strokeText(caption, W / 2, H * CAPTION_Y);
    ctx.fillText(caption, W / 2, H * CAPTION_Y);
  }
}

/**
 * How frames are read from the footage. Chrome's WebCodecs decoder is fast but
 * can refuse a file outright ("EncodingError: Decoding error"), usually the
 * graphics card's decoder turning down a codec, profile or size. Then the
 * render starts over with the software decoder, and if that fails too, reads
 * each frame by seeking a plain <video> element: slower, but it plays
 * anything Chrome can play.
 */
type DecodeMode = "default" | "software" | "seek";

/** A decoder that couldn't be set up or broke mid-file, as opposed to our own errors. */
export function isDecodeFailure(err: unknown): boolean {
  if (err instanceof RenderError) return false;
  const name = (err as { name?: string })?.name ?? "";
  const message = (err as { message?: string })?.message ?? String(err);
  return name === "EncodingError" || name === "NotSupportedError" || name === "OperationError" || /decod|codec|is lost/i.test(message);
}

interface FrameReader {
  frames(times: number[]): AsyncGenerator<CanvasImageSource | null>;
  dispose(): void;
}

/** Whether the track is interlaced H.264 (two fields in every frame), from its SPS. False when it can't tell. */
async function interlacedTrack(track: InputVideoTrack): Promise<boolean> {
  if (track.codec !== "avc") return false;
  const config = await track.getDecoderConfig().catch(() => null);
  const record = config?.description ? avcRecord(config.description) : null;
  return Boolean(record && spsInterlaced(record.sps));
}

async function interlacedFile(file: File): Promise<boolean> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    return track ? await interlacedTrack(track) : false;
  } catch {
    return false;
  } finally {
    input.dispose?.();
  }
}

/**
 * Takes the comb out of an interlaced frame: each line becomes a quarter of the line above, half itself and a
 * quarter of the line below. The two fields, shot 1/60 s apart, blend into one picture instead of alternating
 * lines, at the cost of some sharpness up and down. Two half-opacity draws, so it runs on the graphics card. The
 * canvas it returns is reused for the next frame.
 */
export function deinterlacer(width: number, height: number): (image: CanvasImageSource) => OffscreenCanvas {
  const half = new OffscreenCanvas(width, height);
  const hc = half.getContext("2d")!;
  const out = new OffscreenCanvas(width, height);
  const oc = out.getContext("2d")!;
  return (image) => {
    hc.globalAlpha = 1;
    hc.drawImage(image, 0, 0, width, height);
    hc.globalAlpha = 0.5;
    hc.drawImage(image, 0, 1, width, height); // (line + line above) / 2
    oc.globalAlpha = 1;
    oc.drawImage(half, 0, 0);
    oc.globalAlpha = 0.5;
    oc.drawImage(half, 0, -1); // averaged with the next line's: 1:2:1
    return out;
  };
}

/** How big to read a source's frames: "full" at its own size, the preview at no more than 1280 pixels across. */
const readScale = (full: boolean, width: number, height: number) => (full ? 1 : Math.min(1, 1280 / Math.max(width, height)));

async function webCodecsReader(file: File, mode: "default" | "software", full: boolean): Promise<{ reader: FrameReader; input: Input }> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new RenderError(`${file.name} has no picture.`);
  const shrink = readScale(full, track.displayWidth, track.displayHeight);
  const width = Math.round((track.displayWidth * shrink) / 2) * 2;
  const height = Math.round((track.displayHeight * shrink) / 2) * 2;
  const clean = full && (await interlacedTrack(track)) ? deinterlacer(width, height) : null;
  const sink = new CanvasSink(track, {
    width,
    height,
    fit: "fill",
    ...(mode === "software" ? { decoderOptions: { hardwareAcceleration: "prefer-software" as const } } : {}),
  });
  return {
    input,
    reader: {
      async *frames(times) {
        let last: WrappedCanvas | null = null;
        for await (const wc of sink.canvasesAtTimestamps(times)) {
          if (wc) last = wc;
          yield last ? (clean ? clean(last.canvas) : last.canvas) : null;
        }
      },
      dispose: () => input.dispose?.(),
    },
  };
}

async function seekingReader(file: File, full: boolean): Promise<FrameReader> {
  const interlaced = full && (await interlacedFile(file));
  const { video, done } = videoFor(file);
  await once(video, "loadeddata");
  const shrink = readScale(full, video.videoWidth, video.videoHeight);
  const canvas = new OffscreenCanvas(Math.max(2, Math.round(video.videoWidth * shrink)), Math.max(2, Math.round(video.videoHeight * shrink)));
  const ctx = canvas.getContext("2d")!;
  const clean = interlaced ? deinterlacer(canvas.width, canvas.height) : null;
  const end = Math.max(0, video.duration - 0.02);
  return {
    async *frames(times) {
      for (const t of times) {
        const at = Math.min(end, Math.max(0, t));
        if (Math.abs(video.currentTime - at) > 1e-4) {
          video.currentTime = at;
          await once(video, "seeked");
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        yield clean ? clean(canvas) : canvas;
      }
    },
    dispose: done,
  };
}

export async function renderPreview(input: RenderInput, onProgress: (f: number) => void, signal?: AbortSignal): Promise<Blob> {
  let lastErr: unknown;
  for (const mode of ["default", "software", "seek"] as DecodeMode[]) {
    try {
      return await renderWith(input, mode, onProgress, signal);
    } catch (err) {
      if (signal?.aborted || !isDecodeFailure(err)) throw err;
      console.warn(`${input.size === "full" ? "Full-quality MP4" : "Preview"}: the ${mode} decoder failed, trying the next way`, err);
      lastErr = err;
      onProgress(0);
    }
  }
  throw lastErr;
}

async function renderWith(input: RenderInput, mode: DecodeMode, onProgress: (f: number) => void, signal?: AbortSignal): Promise<Blob> {
  const { files, sources, cut, captions, fps, font } = input;
  const full = input.size === "full";
  let [W, H]: number[] = full ? [SEQUENCE.width, SEQUENCE.height] : [720, 1280];
  if (!(await canEncodeVideo("avc", { width: W, height: H }))) {
    if (full) throw new RenderError("This browser can't make 1080 x 1920 video. Export the reel from Premiere instead.");
    [W, H] = [540, 960];
    if (!(await canEncodeVideo("avc", { width: W, height: H }))) throw new RenderError("This browser can't make MP4 video. Try a recent Chrome, Edge or Safari.");
  }
  const logoImages: ImageBitmap[] = [];
  const logos: DrawnLogo[] = [];
  for (const l of input.logos ?? []) {
    let image: ImageBitmap;
    try {
      image = await createImageBitmap(l.blob);
    } catch {
      logoImages.forEach((i) => i.close());
      throw new RenderError(`The logo ${l.placement.fileName} couldn't be read. Remove it and add it again on the Station style page, or turn the logos off for this reel in Plan review.`);
    }
    logoImages.push(image);
    logos.push({ image, box: logoBox(l.placement), opacity: l.placement.opacity });
  }
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d")!;

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: "avc", bitrate: full ? QUALITY_VERY_HIGH : QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  const audioCodec = (await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: AUDIO_RATE })) ? "aac" : (await canEncodeAudio("opus", { numberOfChannels: 2, sampleRate: AUDIO_RATE })) ? "opus" : null;
  const audio = audioCodec ? new AudioBufferSource({ codec: audioCodec, bitrate: full ? 192_000 : 128_000 }) : null;
  if (audio) output.addAudioTrack(audio);

  const inputs: Input[] = [];
  const disposers: (() => void)[] = [];
  try {
    await output.start();
    const mixed = audio ? await mixAudio(files, cut) : null;
    const audioDone = audio && mixed ? audio.add(mixed) : Promise.resolve();

    // One frame reader per source: about the output size for the preview, the footage's own size for "full".
    const readers = new Map<string, FrameReader>();
    for (const id of new Set(cut.video.map((v) => v.source))) {
      const file = files.get(id);
      if (!file) throw new RenderError("A source file is missing. Start again from the brief.");
      if (mode === "seek") {
        const r = await seekingReader(file, full);
        readers.set(id, r);
        disposers.push(r.dispose);
      } else {
        const { reader, input: inp } = await webCodecsReader(file, mode, full);
        inputs.push(inp);
        readers.set(id, reader);
      }
    }

    const total = Math.max(1, Math.round(cut.duration * fps));
    const captionAt = (t: number) => captions.find((c) => t >= c.in && t < c.out)?.text ?? null;
    // A small grey copy of the footage in each frame, for the check by eye (reelNotes).
    const look = input.onScenes ? new OffscreenCanvas(GRAY_W, GRAY_H).getContext("2d", { willReadFrequently: true }) : null;
    const grays: (Uint8Array | undefined)[] = [];
    const clipOf = new Int32Array(total).fill(-1);
    let frame = 0;
    for (const [ci, clip] of cut.video.entries()) {
      const f0 = Math.max(frame, Math.round(clip.reel_in * fps));
      const f1 = Math.min(total, Math.round(clip.reel_out * fps));
      if (f1 <= f0) continue;
      // Any gap before this clip (there shouldn't be one) is filled with black, never skipped.
      for (; frame < f0; frame++) {
        drawFrame(ctx, W, H, null, null, undefined, 0, captionAt(frame / fps), font, logos);
        await video.add(frame / fps, 1 / fps);
      }
      const times: number[] = [];
      for (let j = f0; j < f1; j++) times.push(Math.max(0, clip.src_in + (j / fps - clip.reel_in)));
      let j = f0;
      for await (const image of readers.get(clip.source)!.frames(times)) {
        if (signal?.aborted) throw new RenderError("Stopped.");
        if (look && image) {
          look.drawImage(image, 0, 0, GRAY_W, GRAY_H);
          grays[j] = grayOf(look);
          clipOf[j] = ci;
        }
        drawFrame(ctx, W, H, image, clip, sources.get(clip.source), (j - f0) / (f1 - f0), captionAt(j / fps), font, logos);
        await video.add(j / fps, 1 / fps);
        j++;
        frame = j;
        onProgress(frame / total);
      }
    }
    for (; frame < total; frame++) {
      drawFrame(ctx, W, H, null, null, undefined, 0, captionAt(frame / fps), font, logos);
      await video.add(frame / fps, 1 / fps);
    }
    await audioDone;
    await output.finalize();
    const buffer = output.target.buffer;
    if (!buffer) throw new RenderError(`The ${full ? "MP4" : "preview"} came out empty. Try again.`);
    if (input.onScenes) {
      try {
        // Frames with no picture (a gap, black) take the one before: never a change of their own.
        let last = grays.find(Boolean) ?? new Uint8Array(GRAY_W * GRAY_H);
        const dense = Array.from({ length: total }, (_, k) => (last = grays[k] ?? last));
        input.onScenes(reelNotes(dense, clipOf, cut.video, fps));
      } catch (err) {
        console.warn("Preview: the check by eye couldn't be made", err);
      }
    }
    onProgress(1);
    return new Blob([buffer], { type: "video/mp4" });
  } catch (err) {
    if (output.state !== "finalized" && output.state !== "canceled") await output.cancel().catch(() => {});
    throw err;
  } finally {
    for (const d of disposers) d();
    for (const i of inputs) i.dispose?.();
    logoImages.forEach((i) => i.close());
  }
}
