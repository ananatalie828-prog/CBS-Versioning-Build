import { SEQUENCE, type PlanShot } from "./types";

/**
 * The 9:16 crop of a shot, for drawing it and moving it by hand.
 *
 * The XML and the preview place a filled shot with fillScale and horiz
 * (lib/edit/xml.ts). This is the same arithmetic turned around: what share of
 * the source the 9:16 frame shows, and where its center lands once it is kept
 * inside the picture. The crop box on the plan review and the vertical
 * thumbnail beside each shot are drawn from it, so what the reviewer drags is
 * what Premiere and the preview will show.
 */
export interface CropWindow {
  /** Share of the source's width the 9:16 frame shows (1 = all of it). */
  width: number;
  /** Share of the source's height it shows. */
  height: number;
  /** The crop's horizontal center, as a share of the source width, kept inside the picture. */
  center: number;
}

type Size = { width: number; height: number };

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const round4 = (x: number) => Math.round(x * 1e4) / 1e4;

export function cropWindow(cx: number, zoom: number, s: Size): CropWindow {
  // fillScale(s, zoom) / 100: the source pixels the sequence draws per source pixel.
  const k = Math.max(SEQUENCE.width / s.width, SEQUENCE.height / s.height) * zoom;
  const width = Math.min(1, SEQUENCE.width / k / s.width);
  const height = Math.min(1, SEQUENCE.height / k / s.height);
  const half = width / 2;
  return { width, height, center: clamp(cx, half, 1 - half) };
}

/** Whether the crop has room to move sideways. A vertical source fills the frame edge to edge, so it has none. */
export const canReframe = (w: CropWindow) => w.width < 0.99;

/**
 * A shot moved to a new crop center. A planned pan keeps its length and
 * direction, as far as the picture allows: the reviewer moves the framing,
 * not the camera move.
 */
export function reframe(shot: Pick<PlanShot, "cx" | "cx_end" | "zoom">, cx: number, s: Size): { cx: number; cx_end: number | null } {
  const from = cropWindow(shot.cx, shot.zoom, s);
  const to = cropWindow(cx, shot.zoom, s);
  if (shot.cx_end == null) return { cx: round4(to.center), cx_end: null };
  const pan = cropWindow(shot.cx_end, shot.zoom, s).center - from.center;
  const half = to.width / 2;
  return {
    cx: round4(to.center),
    cx_end: round4(clamp(to.center + pan, half, 1 - half)),
  };
}

/**
 * CSS for an image of the whole source inside a box the shape of the crop, so
 * the box shows exactly the crop: percentages of the box, for an absolutely
 * placed <img>.
 */
export function cropImageStyle(w: CropWindow): {
  left: string;
  top: string;
  width: string;
  height: string;
} {
  const pct = (x: number) => `${round4(x * 100)}%`;
  return {
    width: pct(1 / w.width),
    height: pct(1 / w.height),
    left: pct(-(w.center - w.width / 2) / w.width),
    top: pct(-((1 - w.height) / 2) / w.height),
  };
}
