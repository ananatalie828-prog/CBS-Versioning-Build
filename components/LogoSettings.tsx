"use client";
import { Download, ImageUp, Trash2 } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { folderProblem } from "@/lib/edit/folder";
import { LogoError, logoToPng } from "@/lib/edit/browser/logo-image";
import { APP_ZONES, atSpot, clampLogo, LOGO_ACCEPT, LOGO_OPACITY, LOGO_SIZE, LOGO_SPOTS, logoBox, logoHeight, newLogo, spotOf, underAppButtons, type Logo, type LogoSpot } from "@/lib/station-logo";
import { Radio } from "./StationSetup";
import { btn, field, Notice } from "./ui";

/** A logo picked on this page and not saved yet, or null when it's been removed. */
export type LogoUpload = { blob: Blob; url: string } | null;

/**
 * The Logo part of the Station style page: upload, then place it on a sample
 * frame. Tap a spot to start, then drag it, pull a corner to resize, or use
 * the sliders. The apps' button areas show on the frame, so it's easy to keep
 * the logo where nothing covers it.
 */
export function LogoSettings({
  logo,
  src,
  missing,
  onChange,
}: {
  logo: Logo | null;
  /** The image to show: the one just uploaded, or the saved one. */
  src: string | null;
  /** Settings saved but the image itself can't be found on this device. */
  missing: boolean;
  onChange: (logo: Logo | null, upload?: LogoUpload) => void;
}) {
  const ids = { file: useId(), size: useId(), opacity: useId(), folder: useId() };
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      const img = await logoToPng(file);
      const next = logo ? clampLogo({ ...logo, fileName: img.fileName, width: img.width, height: img.height, opaque: img.opaque }) : newLogo(img);
      onChange(next, { blob: img.blob, url: URL.createObjectURL(img.blob) });
    } catch (err) {
      setError(err instanceof LogoError ? err.message : "That logo couldn't be read. Try a PNG.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const set = (patch: Partial<Logo>) => logo && onChange(clampLogo({ ...logo, ...patch }));
  // At a spot, it stays at that spot as it grows or shrinks; placed by hand, it keeps its centre.
  const resize = (size: number) => {
    if (!logo) return;
    const spot = spotOf(logo);
    set(spot ? { size, ...atSpot({ ...logo, size }, spot) } : { size });
  };
  const folderIssue = logo?.folder.trim() ? folderProblem(logo.folder.trim()) : null;

  return (
    <div className="flex flex-col gap-4" data-testid="taste-logo">
      <p className="text-sm text-ink-2">Put your station&apos;s logo on every reel the Editor makes, in the preview and in the Premiere XML. A reel can turn it off in the Editor&apos;s Plan review.</p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.file} className="text-sm font-semibold">
          {logo ? "Replace the logo" : "Upload a logo"} <span className="font-normal text-ink-3">(optional: PNG or JPEG)</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label className={`${btn.base} ${btn.secondary} cursor-pointer`}>
            <ImageUp aria-hidden size={18} />
            {busy ? "Reading…" : logo ? "Choose another" : "Choose a file"}
            <input id={ids.file} ref={input} type="file" accept={LOGO_ACCEPT} className="sr-only" onChange={(e) => void upload(e.target.files?.[0])} data-testid="taste-logo-file" />
          </label>
          {logo && (
            <button type="button" onClick={() => onChange(null, null)} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-red" data-testid="taste-logo-remove">
              <Trash2 aria-hidden size={16} />
              Remove the logo
            </button>
          )}
        </div>
        <p className="text-xs text-ink-2">From the Platform guide: Instagram lists watermarks among the things it shows less.</p>
        {error && (
          <Notice tone="red" role="alert">
            {error}
          </Notice>
        )}
      </div>

      {logo && missing && !src && (
        <Notice tone="amber">The logo&apos;s settings are saved, but the image isn&apos;t on this device any more. Upload it again to use it.</Notice>
      )}

      {logo && src && (
        <div className="grid items-start gap-5 sm:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <Placer logo={logo} src={src} onChange={(l) => onChange(l)} />
          <div className="flex min-w-0 flex-col gap-4">
            <Radio<LogoSpot | "">
              legend="Where it goes"
              hint="Start from a spot, then drag the logo on the frame to fine-tune it."
              options={(Object.keys(LOGO_SPOTS) as LogoSpot[]).map((s) => ({ value: s, label: LOGO_SPOTS[s] }))}
              value={spotOf(logo) ?? ""}
              onChange={(s) => s && set(atSpot(logo, s))}
              testId="taste-logo-spot"
            />
            <Slider id={ids.size} label="Size" value={Math.round(logo.size * 100)} min={LOGO_SIZE.min * 100} max={LOGO_SIZE.max * 100} step={1} shown={`${Math.round(logo.size * 100)}% of the frame's width`} onChange={(v) => resize(v / 100)} testId="taste-logo-size" />
            <Slider id={ids.opacity} label="Opacity" value={Math.round(logo.opacity * 100)} min={LOGO_OPACITY.min * 100} max={LOGO_OPACITY.max * 100} step={5} shown={`${Math.round(logo.opacity * 100)}%`} onChange={(v) => set({ opacity: v / 100 })} testId="taste-logo-opacity" />
            {underAppButtons(logo) && (
              <Notice tone="amber" role="status">
                Part of the logo is where Instagram or TikTok put their buttons and text, so it may be covered there.
              </Notice>
            )}
            {logo.opaque && <p className="text-xs text-ink-2">This logo has no see-through background, so it shows as a box. A PNG with a transparent background looks best.</p>}
          </div>
        </div>
      )}

      {logo && (
        <div className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
          <p className="text-sm font-semibold">For Premiere</p>
          <p className="text-sm text-ink-2">
            The XML puts the logo on its own track above the captions and names the file <b className="text-ink">{logo.fileName}</b>. Download it once and keep it on the edit computer. If Premiere can&apos;t find it, it asks where it is.
          </p>
          {src && (
            <a href={src} download={logo.fileName} className={`${btn.base} ${btn.secondary} self-start`} data-testid="taste-logo-download">
              <Download aria-hidden size={18} />
              Download the logo for Premiere
            </a>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.folder} className="text-sm font-semibold">
              Where it&apos;s kept on the edit computer <span className="font-normal text-ink-3">(optional)</span>
            </label>
            <input id={ids.folder} className={field} value={logo.folder} onChange={(e) => set({ folder: e.target.value })} placeholder="e.g. /Volumes/Graphics/Logos" maxLength={400} autoComplete="off" spellCheck={false} data-testid="taste-logo-folder" />
            <p className={`text-xs ${folderIssue ? "text-red" : "text-ink-2"}`}>{folderIssue ?? "The folder, not the file. On a Mac, select the folder in Finder and press Option-Command-C to copy its path."}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function Slider({ id, label, value, min, max, step, shown, onChange, testId }: { id: string; label: string; value: number; min: number; max: number; step: number; shown: string; onChange: (v: number) => void; testId: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        <output htmlFor={id} className="text-sm text-ink-2 tabular-nums">
          {shown}
        </output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={shown} onChange={(e) => onChange(Number(e.target.value))} className="h-6 w-full cursor-pointer accent-[var(--blue)]" data-testid={testId} />
    </div>
  );
}

type Drag = { kind: "move"; px: number; py: number; x: number; y: number } | { kind: "resize"; ax: number; ay: number; sx: number; sy: number };

/** The sample frame: a plain 9:16 shot with a sample caption, the apps' button areas, and the logo to drag and resize. */
function Placer({ logo, src, onChange }: { logo: Logo; src: string; onChange: (l: Logo) => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState(false);
  const [zones, setZones] = useState(true);
  const box = logoBox(logo);
  const at = (e: ReactPointerEvent) => {
    const r = frame.current!.getBoundingClientRect();
    return { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
  };

  function start(e: ReactPointerEvent<HTMLElement>, d: Drag) {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = d;
    setDragging(true);
  }
  function move(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d || !frame.current) return;
    const { fx, fy } = at(e);
    if (d.kind === "move") {
      onChange(clampLogo({ ...logo, x: d.x + fx - d.px, y: d.y + fy - d.py }));
      return;
    }
    // A corner: the opposite corner stays put, and the logo keeps its shape.
    const perWidth = logoHeight({ ...logo, size: 1 }); // the logo's height for a full-width logo
    const size = Math.max(Math.abs(fx - d.ax), Math.abs(fy - d.ay) / perWidth);
    const sized = clampLogo({ ...logo, size });
    onChange(clampLogo({ ...sized, x: d.ax + (d.sx * sized.size) / 2, y: d.ay + (d.sy * logoHeight(sized)) / 2 }));
  }
  const end = () => {
    drag.current = null;
    setDragging(false);
  };

  function key(e: KeyboardEvent) {
    const step = e.shiftKey ? 0.05 : 0.01;
    const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
    const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    onChange(clampLogo({ ...logo, x: logo.x + dx, y: logo.y + dy }));
  }

  const pct = (v: number) => `${v * 100}%`;
  return (
    <figure className="flex flex-col gap-2">
      <div ref={frame} className="relative aspect-[9/16] w-full touch-none overflow-hidden rounded-2xl bg-[linear-gradient(180deg,#6f8193_0%,#9fb0bf_46%,#56616b_47%,#2e353c_100%)] shadow-card select-none" data-testid="taste-logo-frame">
        {zones &&
          APP_ZONES.map((z, i) => (
            <div key={i} aria-hidden className="pointer-events-none absolute" style={{ left: pct(z.left), top: pct(z.top), width: pct(z.width), height: pct(z.height), background: "repeating-linear-gradient(135deg, rgb(255 255 255 / 0.16) 0 6px, rgb(0 0 0 / 0.12) 6px 12px)" }} />
          ))}
        <p aria-hidden className="pointer-events-none absolute inset-x-0 top-[68%] -translate-y-1/2 px-3 text-center text-[0.8rem] leading-tight font-bold text-white [text-shadow:0_0_3px_#000,0_0_3px_#000]">
          A sample caption
        </p>
        <div
          role="group"
          tabIndex={0}
          aria-label={`Logo, ${Math.round(logo.x * 100)}% across and ${Math.round(logo.y * 100)}% down. Drag it, pull a corner to resize, or use the arrow keys to move it (hold Shift for bigger steps).`}
          onKeyDown={key}
          onPointerDown={(e) => start(e, { kind: "move", px: at(e).fx, py: at(e).fy, x: logo.x, y: logo.y })}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          className={`group absolute cursor-move outline-none ${dragging ? "is-dragging" : ""}`}
          style={{ left: pct(box.left), top: pct(box.top), width: pct(box.width), height: pct(box.height) }}
          data-testid="taste-logo-placed"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a local blob URL, which next/image can't optimise */}
          <img src={src} alt="" draggable={false} className="pointer-events-none size-full" style={{ opacity: logo.opacity }} />
          <span aria-hidden className="pointer-events-none absolute -inset-1 rounded border-2 border-dashed border-white/80 opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100 group-[.is-dragging]:opacity-100" />
          {([
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ] as const).map(([sx, sy]) => (
            <span
              key={`${sx}${sy}`}
              aria-hidden
              onPointerDown={(e) => start(e, { kind: "resize", ax: logo.x - (sx * logo.size) / 2, ay: logo.y - (sy * logoHeight(logo)) / 2, sx, sy })}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              className={`absolute size-5 ${sy < 0 ? "-top-3" : "-bottom-3"} ${sx < 0 ? "-left-3" : "-right-3"} ${sx === sy ? "cursor-nwse-resize" : "cursor-nesw-resize"} flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100 group-[.is-dragging]:opacity-100`}
              data-testid="taste-logo-corner"
            >
              <span className="size-2 rounded-[2px] border border-ink bg-white shadow" />
            </span>
          ))}
        </div>
      </div>
      <figcaption className="flex flex-col gap-1 text-xs text-ink-2">
        <span>A sample frame. Drag the logo to move it. Point at it, or tap it, to show the corners, then pull one to resize it.</span>
        <label className="inline-flex min-h-9 items-center gap-2">
          <input type="checkbox" checked={zones} onChange={(e) => setZones(e.target.checked)} className="size-4 accent-[var(--blue)]" />
          Show where Instagram and TikTok put their buttons (striped)
        </label>
      </figcaption>
    </figure>
  );
}
