/**
 * Makes the preview MP4 frame by frame, in the browser. Every frame of the reel
 * is decoded from its source file at the exact time the cut asks for, drawn with
 * its framing and caption, and encoded; the sound is mixed separately from the
 * decoded audio with short fades at every cut. Nothing plays in real time, so a
 * hidden tab or a slow seek can't cause dropped or frozen frames, and picture
 * and sound always line up.
 */
import {
  ALL_FORMATS,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  canEncodeAudio,
  canEncodeVideo,
  type WrappedCanvas,
} from "mediabunny";
import type { Cut, VideoClip } from "../cut";
import { SEQUENCE, type Caption, type SourceInfo } from "../types";
import { placement } from "../xml";

export class RenderError extends Error {}

export interface RenderInput {
  files: Map<string, File>;
  sources: Map<string, SourceInfo>;
  cut: Cut;
  captions: Caption[];
  fps: number;
}

const AUDIO_RATE = 48000;
const FADE = 0.008; // seconds of fade at every audio cut, so cuts don't click
const CAPTION_Y = 0.68; // caption center, share of frame height (same as the XML's titles)

/** Mixes every audio clip of the cut into one stereo buffer, placed to the sample. */
export async function mixAudio(files: Map<string, File>, cut: Cut): Promise<AudioBuffer> {
  const decoder = new AudioContext({ sampleRate: AUDIO_RATE });
  const decoded = new Map<string, AudioBuffer>();
  try {
    for (const id of new Set(cut.audio.map((a) => a.source))) {
      const file = files.get(id);
      if (!file) throw new RenderError("A source file is missing. Start again from the brief.");
      decoded.set(id, await decoder.decodeAudioData(await file.arrayBuffer()));
    }
  } finally {
    void decoder.close();
  }
  const out = new OfflineAudioContext(2, Math.max(1, Math.ceil(cut.duration * AUDIO_RATE)), AUDIO_RATE);
  for (const c of cut.audio) {
    const buffer = decoded.get(c.source);
    const d = c.reel_out - c.reel_in;
    if (!buffer || d <= 0) continue;
    const node = out.createBufferSource();
    node.buffer = buffer;
    const gain = out.createGain();
    node.connect(gain).connect(out.destination);
    const fade = Math.min(FADE, d / 4);
    gain.gain.setValueAtTime(0, c.reel_in);
    gain.gain.linearRampToValueAtTime(1, c.reel_in + fade);
    gain.gain.setValueAtTime(1, c.reel_out - fade);
    gain.gain.linearRampToValueAtTime(0, c.reel_out);
    node.start(c.reel_in, c.src_in, d);
  }
  return out.startRendering();
}

/** Draws one frame of the reel: black, the picture with its framing, then the caption. */
export function drawFrame(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, W: number, H: number, image: CanvasImageSource | null, clip: VideoClip | null, src: SourceInfo | undefined, progress: number, caption: string | null) {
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
  if (caption) {
    const size = Math.round(64 * (W / SEQUENCE.width));
    ctx.font = `bold ${size}px Arial, Helvetica, sans-serif`;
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

export async function renderPreview(input: RenderInput, onProgress: (f: number) => void, signal?: AbortSignal): Promise<Blob> {
  const { files, sources, cut, captions, fps } = input;
  let [W, H] = [720, 1280];
  if (!(await canEncodeVideo("avc", { width: W, height: H }))) {
    [W, H] = [540, 960];
    if (!(await canEncodeVideo("avc", { width: W, height: H }))) throw new RenderError("This browser can't make MP4 video. Try a recent Chrome, Edge or Safari.");
  }
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d")!;

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: "avc", bitrate: QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  const audioCodec = (await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: AUDIO_RATE })) ? "aac" : (await canEncodeAudio("opus", { numberOfChannels: 2, sampleRate: AUDIO_RATE })) ? "opus" : null;
  const audio = audioCodec ? new AudioBufferSource({ codec: audioCodec, bitrate: 128_000 }) : null;
  if (audio) output.addAudioTrack(audio);

  const inputs: Input[] = [];
  try {
    await output.start();
    const mixed = audio ? await mixAudio(files, cut) : null;
    const audioDone = audio && mixed ? audio.add(mixed) : Promise.resolve();

    // One frame reader per source, decoding at about the output size.
    const sinks = new Map<string, CanvasSink>();
    for (const id of new Set(cut.video.map((v) => v.source))) {
      const file = files.get(id);
      if (!file) throw new RenderError("A source file is missing. Start again from the brief.");
      const inp = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
      inputs.push(inp);
      const track = await inp.getPrimaryVideoTrack();
      if (!track) throw new RenderError(`${file.name} has no picture.`);
      const tw = track.displayWidth;
      const th = track.displayHeight;
      const shrink = Math.min(1, 1280 / Math.max(tw, th));
      sinks.set(id, new CanvasSink(track, { width: Math.round((tw * shrink) / 2) * 2, height: Math.round((th * shrink) / 2) * 2, fit: "fill" }));
    }

    const total = Math.max(1, Math.round(cut.duration * fps));
    const captionAt = (t: number) => captions.find((c) => t >= c.in && t < c.out)?.text ?? null;
    let frame = 0;
    for (const clip of cut.video) {
      const f0 = Math.max(frame, Math.round(clip.reel_in * fps));
      const f1 = Math.min(total, Math.round(clip.reel_out * fps));
      if (f1 <= f0) continue;
      // Any gap before this clip (there shouldn't be one) is filled with black, never skipped.
      for (; frame < f0; frame++) {
        drawFrame(ctx, W, H, null, null, undefined, 0, captionAt(frame / fps));
        await video.add(frame / fps, 1 / fps);
      }
      const times: number[] = [];
      for (let j = f0; j < f1; j++) times.push(Math.max(0, clip.src_in + (j / fps - clip.reel_in)));
      const sink = sinks.get(clip.source)!;
      let last: WrappedCanvas | null = null;
      let j = f0;
      for await (const wc of sink.canvasesAtTimestamps(times)) {
        if (signal?.aborted) throw new RenderError("Stopped.");
        if (wc) last = wc;
        drawFrame(ctx, W, H, last?.canvas ?? null, clip, sources.get(clip.source), (j - f0) / (f1 - f0), captionAt(j / fps));
        await video.add(j / fps, 1 / fps);
        j++;
        frame = j;
        onProgress(frame / total);
      }
    }
    for (; frame < total; frame++) {
      drawFrame(ctx, W, H, null, null, undefined, 0, captionAt(frame / fps));
      await video.add(frame / fps, 1 / fps);
    }
    await audioDone;
    await output.finalize();
    const buffer = output.target.buffer;
    if (!buffer) throw new RenderError("The preview came out empty. Try again.");
    onProgress(1);
    return new Blob([buffer], { type: "video/mp4" });
  } catch (err) {
    if (output.state !== "finalized" && output.state !== "canceled") await output.cancel().catch(() => {});
    throw err;
  } finally {
    for (const i of inputs) i.dispose?.();
  }
}
