"use client";
import { Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { cropWindow, reframe } from "@/lib/edit/framing";
import type { PlanShot } from "@/lib/edit/types";
import { btn } from "../ui";

/**
 * Moves one shot's 9:16 crop by hand: the whole frame, with the crop outlined
 * and the rest dimmed. Drag the box, tap where the subject is, or use the arrow
 * keys. Each move is kept as it lands, with no AI request; the box is drawn
 * from the same arithmetic as the XML (lib/edit/framing.ts), so it shows what
 * Premiere and the preview will show.
 */
export function CropEditor({
  thumb,
  shot,
  size,
  onFrame,
  onDone,
}: {
  thumb: string;
  shot: PlanShot;
  size: { width: number; height: number };
  /** A new crop center (and pan end), kept right away. */
  onFrame: (cx: number, cx_end: number | null) => void;
  onDone: () => void;
}) {
  // Where the crop was when the editor opened, for Undo.
  const [opened] = useState(() => ({ cx: shot.cx, cx_end: shot.cx_end }));
  // While dragging, the box follows the pointer here; it is kept when the pointer lets go.
  const [dragCx, setDragCx] = useState<number | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; cx: number } | null>(null);

  const cx = dragCx ?? shot.cx;
  const win = cropWindow(cx, shot.zoom, size);
  const end = shot.cx_end == null ? null : cropWindow(dragCx == null ? shot.cx_end : reframe(shot, cx, size).cx_end!, shot.zoom, size);
  const moved = Math.abs(shot.cx - opened.cx) > 1e-3 || (shot.cx_end ?? -1) !== (opened.cx_end ?? -1);

  const keep = (c: number) => {
    const next = reframe(shot, c, size);
    onFrame(next.cx, next.cx_end);
  };
  const at = (clientX: number) => {
    const r = frame.current!.getBoundingClientRect();
    return (clientX - r.left) / Math.max(1, r.width);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const x = at(e.clientX);
    const inBox = Math.abs(x - win.center) <= win.width / 2;
    // A tap outside the box puts the crop's center there; inside, the box is picked up where it was touched.
    const start = inBox ? win.center : cropWindow(x, shot.zoom, size).center;
    drag.current = { x, cx: start };
    setDragCx(start);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    setDragCx(cropWindow(drag.current.cx + at(e.clientX) - drag.current.x, shot.zoom, size).center);
  };
  const onPointerUp = () => {
    if (!drag.current) return;
    drag.current = null;
    if (dragCx != null) keep(dragCx);
    setDragCx(null);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    const half = win.width / 2;
    const next = e.key === "ArrowLeft" ? win.center - step : e.key === "ArrowRight" ? win.center + step : e.key === "Home" ? half : e.key === "End" ? 1 - half : null;
    if (next == null) return;
    e.preventDefault();
    keep(next);
  };

  const pct = (x: number) => `${x * 100}%`;
  const box = (w: typeof win) => ({
    left: pct(w.center - w.width / 2),
    width: pct(w.width),
    top: pct((1 - w.height) / 2),
    height: pct(w.height),
  });

  return (
    <div className="flex flex-col gap-2" data-testid="crop-editor">
      <div
        ref={frame}
        className="relative w-full cursor-grab touch-pan-y overflow-hidden rounded-lg bg-ink select-none active:cursor-grabbing"
        style={{ aspectRatio: `${size.width} / ${size.height}` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- local frame from the journalist's own file */}
        <img src={thumb} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full" />
        {/* Everything outside the crop is dimmed: it won't be in the vertical video. */}
        <div className="pointer-events-none absolute inset-y-0 left-0 bg-black/60" style={{ width: pct(win.center - win.width / 2) }} />
        <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/60" style={{ width: pct(1 - win.center - win.width / 2) }} />
        {end && <div className="pointer-events-none absolute rounded border-2 border-dashed border-white/70" style={box(end)} title="Where the pan ends" />}
        <div
          role="slider"
          tabIndex={0}
          aria-label={`Vertical crop for ${shot.label || shot.shot}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(win.center * 100)}
          aria-valuetext={`Centered ${Math.round(win.center * 100)}% across the frame`}
          onKeyDown={onKeyDown}
          className="absolute rounded border-[3px] border-white shadow-[0_0_0_1px_rgba(0,0,0,0.5)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-blue"
          style={box(win)}
          data-testid="crop-box"
        />
      </div>
      <p className="text-xs text-ink-2">
        Drag the box, or tap where the subject is. Arrow keys move it too. {end ? "The dashed box is where the pan ends; it moves with the crop. " : ""}
        Kept right away, with no new plan.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onDone} className={`${btn.base} ${btn.secondary} min-h-9 px-3 text-sm`} data-testid="crop-done">
          Done
        </button>
        {moved && (
          <button type="button" onClick={() => onFrame(opened.cx, opened.cx_end)} className={`${btn.base} ${btn.ghost} min-h-9 px-3 text-sm`} data-testid="crop-undo">
            <Undo2 aria-hidden size={16} /> Undo
          </button>
        )}
      </div>
    </div>
  );
}
