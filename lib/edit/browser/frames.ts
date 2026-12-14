/**
 * Reads every frame around every clip of a cut, small and grey, and labels the
 * scenes in it (sceneLabels), for "Build the files" to check the cut against
 * (cleanCut). The frames are decoded in order where the browser can
 * (WebCodecs); where it can't, a plain <video> is seeked to each one, slower
 * but able to play anything Chrome can. Nothing is kept but a 48x27 grey copy
 * of each frame while its stretch is labelled.
 */
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "mediabunny";
import type { Cut } from "../cut";
import { sceneLabels, type ReadStretch } from "../scenes";
import type { SourceInfo } from "../types";
import { GRAY_H, GRAY_W, grayCanvas, grayOf, once, videoFor } from "./media";

/**
 * How much is read either side of each clip, seconds. Room for a clip to slide
 * or run on within its scene, and the context a dissolve needs to be told from
 * a camera move (sceneLabels looks up to a second around a frame).
 */
export const READ_AROUND = 1;

/** The frames of each file the cut's clips show, READ_AROUND either side, stretches that touch merged. Frame numbers at the file's own rate. */
export function stretchesOf(cut: Cut, sources: Map<string, SourceInfo>): Map<string, [number, number][]> {
  const out = new Map<string, [number, number][]>();
  for (const c of cut.video) {
    const s = sources.get(c.source);
    if (!s?.hasVideo || !(s.fps > 0)) continue;
    const last = Math.max(1, Math.floor(s.duration * s.fps));
    const a = Math.max(0, Math.floor((c.src_in - READ_AROUND) * s.fps));
    const b = Math.min(last, Math.ceil((c.src_in + (c.reel_out - c.reel_in) + READ_AROUND) * s.fps));
    if (b > a) out.set(c.source, [...(out.get(c.source) ?? []), [a, b]]);
  }
  for (const [id, list] of out) {
    list.sort((x, y) => x[0] - y[0]);
    const merged: [number, number][] = [];
    for (const r of list) {
      const m = merged[merged.length - 1];
      if (m && r[0] <= m[1]) m[1] = Math.max(m[1], r[1]);
      else merged.push([r[0], r[1]]);
    }
    out.set(id, merged);
  }
  return out;
}

/** The frames of each stretch by decoding in order, or null if this browser can't decode the file's picture that way. */
async function byDecoding(file: File, ranges: [number, number][], fps: number, tick: () => void): Promise<Uint8Array[][] | null> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return null;
    const ctx = grayCanvas();
    const sink = new CanvasSink(track, { width: GRAY_W, height: GRAY_H, fit: "fill" });
    const out: Uint8Array[][] = [];
    for (const [a, b] of ranges) {
      const frames: (Uint8Array | undefined)[] = new Array(b - a);
      for await (const wc of sink.canvases(a / fps, b / fps)) {
        const k = Math.round(wc.timestamp * fps) - a;
        if (k < 0 || k >= frames.length) continue;
        ctx.drawImage(wc.canvas, 0, 0, GRAY_W, GRAY_H);
        frames[k] = grayOf(ctx);
        tick();
      }
      out.push(filled(frames));
    }
    return out;
  } catch {
    return null;
  } finally {
    input.dispose?.();
  }
}

/** The same frames a seek at a time. */
async function bySeeking(file: File, ranges: [number, number][], fps: number, tick: () => void): Promise<Uint8Array[][]> {
  const { video, done } = videoFor(file);
  const ctx = grayCanvas();
  try {
    await once(video, "loadeddata");
    const out: Uint8Array[][] = [];
    for (const [a, b] of ranges) {
      const frames: Uint8Array[] = [];
      for (let k = a; k < b; k++) {
        // The middle of the frame, so rounding can't land on its neighbour.
        video.currentTime = Math.min((k + 0.5) / fps, Math.max(0, video.duration - 0.01));
        await once(video, "seeked");
        ctx.drawImage(video, 0, 0, GRAY_W, GRAY_H);
        frames.push(grayOf(ctx));
        tick();
      }
      out.push(frames);
    }
    return out;
  } finally {
    done();
  }
}

/** A frame the decoder skipped takes the one before it (or after, at the start): a missing frame is never a change. */
function filled(frames: (Uint8Array | undefined)[]): Uint8Array[] {
  const first = frames.find(Boolean) ?? new Uint8Array(GRAY_W * GRAY_H);
  let last = first;
  return Array.from(frames, (f) => (last = f ?? last));
}

/**
 * Every frame the cut shows, READ_AROUND either side, labelled by scene, for
 * each file with a picture. Throws if a file's picture can't be read at all:
 * the caller then builds the files from the cut as the shot list made it.
 */
export async function readScenes(cut: Cut, files: Map<string, File>, sources: Map<string, SourceInfo>, onProgress: (f: number) => void): Promise<Map<string, ReadStretch[]>> {
  const want = stretchesOf(cut, sources);
  const total = Math.max(1, [...want.values()].flat().reduce((n, [a, b]) => n + (b - a), 0));
  let done = 0;
  const tick = () => {
    done++;
    if (done % 30 === 0) onProgress(Math.min(1, done / total));
  };
  const out = new Map<string, ReadStretch[]>();
  for (const [id, ranges] of want) {
    const file = files.get(id);
    const fps = sources.get(id)?.fps ?? 0;
    if (!file || !(fps > 0)) continue;
    const before = done;
    let frames = await byDecoding(file, ranges, fps, tick);
    if (!frames) {
      done = before;
      frames = await bySeeking(file, ranges, fps, tick);
    }
    out.set(
      id,
      ranges.map(([a], i) => ({ first: a, labels: sceneLabels(frames[i]) })),
    );
  }
  onProgress(1);
  return out;
}
