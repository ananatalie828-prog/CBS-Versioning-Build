"use client";
import { BatteryFull, Download, Ellipsis, Heart, ImageUp, MessageCircle, Send, Signal, Trash2, Wifi } from "lucide-react";
import Image from "next/image";
import { useId, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { folderProblem } from "@/lib/edit/folder";
import { LogoError, logoToPng } from "@/lib/edit/browser/logo-image";
import { atSpot, clampLogo, LOGO_ACCEPT, LOGO_MAX, LOGO_OPACITY, LOGO_SPOTS, logoBox, logoHeight, resizeLogo, spotOf, underAppButtons, type Logo, type LogoSpot } from "@/lib/station-logo";
import { Radio } from "./StationSetup";
import { btn, field, Notice } from "./ui";
import { LogoSaveError, type LogoActions, type StationLogoSet } from "./useStationLogos";
/**
 * The sample frame's picture: downtown Seattle at dusk, cropped to 9:16 and
 * with its camera data removed. By Josh Swift, released under CC0 (no credit
 * needed): commons.wikimedia.org/wiki/File:Downtown_Seattle_skyline_(Unsplash).jpg
 */
import sampleScene from "@/public/logo-sample-scene.jpg";

/**
 * The Logos part of the Station style page. Add up to LOGO_MAX logos; each is
 * kept in this browser the moment it's added, moved or removed, so it's there
 * next time without uploading it again. All of them show on one sample frame:
 * tap one to pick it, then drag it, pull a corner to resize it (as big as the
 * frame), or use the spots and the opacity slider. A note says when a logo sits where Instagram or TikTok
 * may cover it.
 */
export function LogoSettings({ value, actions }: { value: StationLogoSet | undefined; actions: LogoActions }) {
  const ids = { file: useId(), opacity: useId(), folder: useId() };
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const logos = value?.logos ?? [];
  const selected = logos.find((p) => p.logo.id === picked) ?? logos[0] ?? null;
  const full = logos.length >= LOGO_MAX;
  const shown = logos.flatMap((p) => (p.image ? [{ logo: p.logo, src: p.image.url }] : []));

  const failed = (err: unknown, fallback: string) => setError(err instanceof LogoError || err instanceof LogoSaveError ? err.message : fallback);

  async function add(file: File | undefined) {
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      const logo = await actions.add(await logoToPng(file));
      setPicked(logo.id);
    } catch (err) {
      failed(err, "That logo couldn't be read. Try a PNG.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove(id: string) {
    setError("");
    try {
      await actions.remove(id);
    } catch (err) {
      failed(err, "The logo couldn't be removed. Try again.");
    }
  }

  /** Saves one logo's new place, size or opacity. */
  const update = (next: Logo) => {
    try {
      actions.change((s) => ({ ...s, logos: s.logos.map((l) => (l.id === next.id ? clampLogo(next) : l)) }));
    } catch (err) {
      failed(err, "The change couldn't be kept in this browser.");
    }
  };
  const setFolder = (folder: string) => {
    try {
      actions.change((s) => ({ ...s, folder }));
    } catch (err) {
      failed(err, "The folder couldn't be kept in this browser.");
    }
  };

  const sel = selected?.image ? selected.logo : null;
  const set = (patch: Partial<Logo>) => sel && update({ ...sel, ...patch });
  const folder = value?.folder ?? "";
  const folderIssue = folder.trim() ? folderProblem(folder.trim()) : null;
  const many = logos.length > 1;

  return (
    <div className="flex flex-col gap-4" data-testid="taste-logo">
      <p className="text-sm text-ink-2">
        Put your station&apos;s logos on every reel the Editor makes, in the preview and in the Premiere XML. Each logo is kept in this browser as soon as you add it, until you remove it, so there&apos;s no need to save or upload it again. A reel can turn them all off in the Editor&apos;s Plan review.
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.file} className="text-sm font-semibold">
          {logos.length ? "Add another logo" : "Add a logo"} <span className="font-normal text-ink-3">{`(optional: PNG or JPEG, up to ${LOGO_MAX})`}</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label className={`${btn.base} ${btn.secondary} ${full || busy || !value ? "pointer-events-none opacity-50" : "cursor-pointer"}`} aria-disabled={full || busy || !value}>
            <ImageUp aria-hidden size={18} />
            {busy ? "Reading…" : "Choose a file"}
            <input id={ids.file} ref={input} type="file" accept={LOGO_ACCEPT} disabled={full || busy || !value} className="sr-only" onChange={(e) => void add(e.target.files?.[0])} data-testid="taste-logo-file" />
          </label>
          {full && <span className="text-sm text-ink-2">That&apos;s {LOGO_MAX}. Remove one to add another.</span>}
        </div>
        <p className="text-xs text-ink-2">From the Platform guide: Instagram lists watermarks among the things it shows less.</p>
        {error && (
          <Notice tone="red" role="alert">
            {error}
          </Notice>
        )}
      </div>

      {!value && <p className="text-sm text-ink-2">Looking for your logos…</p>}

      {logos.length > 0 && (
        <div className="grid items-start gap-5 sm:grid-cols-[minmax(0,19.5rem)_minmax(0,1fr)]">
          <Placer logos={shown} selected={sel?.id ?? null} onSelect={setPicked} onChange={update} />
          <div className="flex min-w-0 flex-col gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold">{many ? "Your logos" : "Your logo"}</legend>
              {many && <p className="-mt-1 text-xs text-ink-2">Pick one to move or change it, here or by tapping it on the frame.</p>}
              <ul className="flex flex-col gap-2">
                {logos.map(({ logo, image }) => {
                  const on = logo.id === selected?.logo.id;
                  return (
                    <li key={logo.id} className={`flex items-center gap-2 rounded-xl border p-1.5 pr-2 ${on && many ? "border-blue bg-blue-soft" : "border-line-strong"}`} data-testid="taste-logo-item">
                      <button type="button" aria-pressed={on} onClick={() => setPicked(logo.id)} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left">
                        <span className="flex h-10 w-16 shrink-0 items-center justify-center rounded-md bg-[repeating-conic-gradient(#d4d4d4_0_25%,#f4f4f4_0_50%)] bg-[length:10px_10px] p-1">
                          {/* eslint-disable-next-line @next/next/no-img-element -- a local blob URL, which next/image can't optimise */}
                          {image && <img src={image.url} alt="" className="max-h-full max-w-full" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{logo.fileName}</span>
                          {!image && <span className="block text-xs text-amber-ink">Not in this browser any more. Remove it and add it again.</span>}
                        </span>
                      </button>
                      <button type="button" onClick={() => void remove(logo.id)} aria-label={`Remove ${logo.fileName}`} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-1 text-sm font-semibold text-red" data-testid="taste-logo-remove">
                        <Trash2 aria-hidden size={16} />
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            {sel && (
              <>
                <Radio<LogoSpot | "">
                  legend={many ? `Where ${sel.fileName} goes` : "Where it goes"}
                  hint="Start from a spot, then drag the logo on the frame to fine-tune it."
                  options={(Object.keys(LOGO_SPOTS) as LogoSpot[]).map((s) => ({ value: s, label: LOGO_SPOTS[s] }))}
                  value={spotOf(sel) ?? ""}
                  onChange={(s) => s && set(atSpot(sel, s))}
                  testId="taste-logo-spot"
                />
                <p className="text-sm" data-testid="taste-logo-size">
                  <span className="font-semibold">Size:</span> {`${Math.round(sel.size * 100)}% of the frame's width.`} <span className="text-ink-2">Pull a corner of the logo on the frame to resize it, up to the whole width. Or tap the logo and press + or −.</span>
                </p>
                <Slider id={ids.opacity} label="Opacity" value={Math.round(sel.opacity * 100)} min={LOGO_OPACITY.min * 100} max={LOGO_OPACITY.max * 100} step={5} shown={`${Math.round(sel.opacity * 100)}%`} onChange={(v) => set({ opacity: v / 100 })} testId="taste-logo-opacity" />
                {underAppButtons(sel) && (
                  <Notice tone="amber" role="status">
                    Part of {many ? "this" : "the"} logo is where Instagram or TikTok put their buttons and text, so it may be covered there.
                  </Notice>
                )}
                {sel.opaque && <p className="text-xs text-ink-2">This logo has no see-through background, so it shows as a box. A PNG with a transparent background looks best.</p>}
              </>
            )}
          </div>
        </div>
      )}

      {logos.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
          <p className="text-sm font-semibold">For Premiere</p>
          <p className="text-sm text-ink-2">
            The XML puts {many ? "each logo on its own track" : "the logo on its own track"} above the captions and names the {many ? "files" : "file"} as below. Download {many ? "them" : "it"} once and keep {many ? "them" : "it"} on the edit computer. If Premiere can&apos;t find one, it asks where it is.
          </p>
          <div className="flex flex-wrap gap-2">
            {logos.map(({ logo, image }) =>
              image ? (
                <a key={logo.id} href={image.url} download={logo.fileName} className={`${btn.base} ${btn.secondary}`} data-testid="taste-logo-download">
                  <Download aria-hidden size={18} />
                  {logo.fileName}
                </a>
              ) : null,
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.folder} className="text-sm font-semibold">
              Where {many ? "they're" : "it's"} kept on the edit computer <span className="font-normal text-ink-3">(optional)</span>
            </label>
            <input id={ids.folder} className={field} value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="e.g. /Volumes/Graphics/Logos" maxLength={400} autoComplete="off" spellCheck={false} data-testid="taste-logo-folder" />
            <p className={`text-xs ${folderIssue ? "text-red" : "text-ink-2"}`}>{folderIssue ?? `The folder, not the ${many ? "files" : "file"}. On a Mac, select the folder in Finder and press Option-Command-C to copy its path.`}</p>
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

type Drag = { id: string; logo: Logo } & ({ kind: "move"; px: number; py: number } | { kind: "resize"; ax: number; ay: number; sx: number; sy: number });

const CORNERS = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;

/**
 * The sample frame, shown as a reel on a phone: a 9:16 city shot with a sample
 * caption, an app's buttons, and every logo, drawn in the order the reel draws
 * them. Any logo can be grabbed and dragged; the picked one has corners to
 * pull. A drag works from the logo as it was when the drag started.
 */
function Placer({ logos, selected, onSelect, onChange }: { logos: { logo: Logo; src: string }[]; selected: string | null; onSelect: (id: string) => void; onChange: (l: Logo) => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState(false);
  const many = logos.length > 1;
  const at = (e: ReactPointerEvent) => {
    const r = frame.current!.getBoundingClientRect();
    return { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
  };

  function start(e: ReactPointerEvent<HTMLElement>, d: Drag) {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    // Stopping the press's default also stops it focusing the logo, so focus it here: then + and − and the arrow keys work after a tap.
    e.currentTarget.closest<HTMLElement>("[tabindex]")?.focus({ preventScroll: true });
    drag.current = d;
    onSelect(d.id);
    setDragging(true);
  }
  function move(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d || !frame.current) return;
    const { fx, fy } = at(e);
    const l = d.logo;
    if (d.kind === "move") {
      onChange(clampLogo({ ...l, x: l.x + fx - d.px, y: l.y + fy - d.py }));
      return;
    }
    // A corner: the opposite corner stays put, and the logo keeps its shape.
    const perWidth = logoHeight({ ...l, size: 1 }); // the logo's height for a full-width logo
    const size = Math.max(Math.abs(fx - d.ax), Math.abs(fy - d.ay) / perWidth);
    const sized = clampLogo({ ...l, size });
    onChange(clampLogo({ ...sized, x: d.ax + (d.sx * sized.size) / 2, y: d.ay + (d.sy * logoHeight(sized)) / 2 }));
  }
  const end = () => {
    drag.current = null;
    setDragging(false);
  };

  function key(e: KeyboardEvent, logo: Logo) {
    // + and − resize it: at a spot it stays there, placed by hand it keeps its centre.
    const grow = e.key === "+" || e.key === "=" ? 0.01 : e.key === "-" || e.key === "_" ? -0.01 : 0;
    if (grow) {
      e.preventDefault();
      onChange(resizeLogo(logo, logo.size + grow));
      return;
    }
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
      <Phone>
        <div ref={frame} className="relative aspect-[9/16] w-full touch-none overflow-hidden rounded-[2.1rem] bg-[linear-gradient(180deg,#6f8193_0%,#9fb0bf_46%,#56616b_47%,#2e353c_100%)] select-none" data-testid="taste-logo-frame">
          <Image src={sampleScene} alt="" fill sizes="19rem" draggable={false} className="pointer-events-none object-cover" />
          <p aria-hidden className="pointer-events-none absolute inset-x-0 top-[68%] -translate-y-1/2 px-3 text-center text-[0.8rem] leading-tight font-bold text-white [text-shadow:0_0_3px_#000,0_0_3px_#000]">
            A sample caption
          </p>
          <AppScreen />
          {logos.map(({ logo, src }) => {
            const box = logoBox(logo);
            const on = logo.id === selected;
            return (
              <div
                key={logo.id}
                role="group"
                tabIndex={0}
                aria-label={`${logo.fileName}, ${Math.round(logo.x * 100)}% across and ${Math.round(logo.y * 100)}% down. Drag it, or use the arrow keys to move it (hold Shift for bigger steps). Pull a corner, or press + or −, to resize it.`}
                onFocus={() => onSelect(logo.id)}
                onKeyDown={(e) => key(e, logo)}
                onPointerDown={(e) => start(e, { id: logo.id, logo, kind: "move", px: at(e).fx, py: at(e).fy })}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
                className={`group absolute cursor-move outline-none ${on ? "z-10" : ""} ${on && dragging ? "is-dragging" : ""}`}
                style={{ left: pct(box.left), top: pct(box.top), width: pct(box.width), height: pct(box.height) }}
                data-testid="taste-logo-placed"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- a local blob URL, which next/image can't optimise */}
                <img src={src} alt="" draggable={false} className="pointer-events-none size-full" style={{ opacity: logo.opacity }} />
                {/* With several logos, the picked one stays outlined, so it's clear which one the controls change. */}
                <span aria-hidden className={`pointer-events-none absolute -inset-1 rounded border-2 border-dashed border-white/80 transition-opacity group-hover:opacity-100 group-focus:opacity-100 group-[.is-dragging]:opacity-100 ${on && many ? "opacity-60" : "opacity-0"}`} />
                {on &&
                  CORNERS.map(([sx, sy]) => (
                    <span
                      key={`${sx}${sy}`}
                      aria-hidden
                      onPointerDown={(e) => start(e, { id: logo.id, logo, kind: "resize", ax: logo.x - (sx * logo.size) / 2, ay: logo.y - (sy * logoHeight(logo)) / 2, sx, sy })}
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
            );
          })}
        </div>
      </Phone>
      <figcaption className="text-xs text-ink-2">A sample reel on a phone. Drag a logo to move it. Point at it, or tap it, to show the corners, then pull one to resize it, as big as the frame.</figcaption>
    </figure>
  );
}

/** A phone's body around the sample frame: the frame is its screen, with side buttons on the edges. */
function Phone({ children }: { children: ReactNode }) {
  const side = "pointer-events-none absolute w-[3px] bg-[#3b3b3d]";
  return (
    <div className="relative mx-auto w-full max-w-[19.5rem]" data-testid="taste-logo-phone">
      <span aria-hidden className={`${side} top-[15%] -left-[3px] h-[4%] rounded-l-sm`} />
      <span aria-hidden className={`${side} top-[22%] -left-[3px] h-[8%] rounded-l-sm`} />
      <span aria-hidden className={`${side} top-[32%] -left-[3px] h-[8%] rounded-l-sm`} />
      <span aria-hidden className={`${side} top-[25%] -right-[3px] h-[12%] rounded-r-sm`} />
      <div className="rounded-[2.7rem] bg-[#111113] p-[0.55rem] shadow-card ring-1 ring-[#3b3b3d]">{children}</div>
    </div>
  );
}

const shadow = "[filter:drop-shadow(0_1px_1.5px_rgb(0_0_0/0.6))]";

/**
 * What a phone and a short-video app draw over the reel: the status bar and
 * camera at the top, the like, comment and share buttons down the right, the
 * account and its caption at the bottom. Generic, not any one app's look.
 * Nothing here takes a tap, so the logo can be dragged under any of it.
 */
function AppScreen() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 text-white">
      <div className={`absolute inset-x-0 top-0 flex h-[6.5%] items-center justify-between px-[9%] text-[0.68rem] font-semibold ${shadow}`}>
        <span className="tabular-nums">9:41</span>
        <span className="flex items-center gap-1">
          <Signal size={12} strokeWidth={2.5} />
          <Wifi size={12} strokeWidth={2.5} />
          <BatteryFull size={16} strokeWidth={2} />
        </span>
      </div>
      <span className="absolute top-[1.6%] left-1/2 h-[3.6%] w-[30%] -translate-x-1/2 rounded-full bg-black" />
      <div className={`absolute right-[3.5%] bottom-[14%] flex flex-col items-center gap-3 text-[0.6rem] font-semibold ${shadow}`}>
        {([
          [Heart, "12K"],
          [MessageCircle, "348"],
          [Send, "1.2K"],
        ] as const).map(([Icon, n]) => (
          <span key={n} className="flex flex-col items-center gap-0.5">
            <Icon size={20} strokeWidth={2} />
            {n}
          </span>
        ))}
        <Ellipsis size={20} strokeWidth={2} />
      </div>
      <div className={`absolute bottom-[4.5%] left-[5%] flex w-[68%] flex-col gap-1 text-[0.62rem] ${shadow}`}>
        <span className="flex items-center gap-1.5 font-semibold">
          <span className="size-5 shrink-0 rounded-full bg-white/35 ring-1 ring-white/70" />
          yourstation
          <span className="rounded border border-white/80 px-1.5 py-px text-[0.55rem]">Follow</span>
        </span>
        <span className="truncate opacity-90">The story in a line or two…</span>
      </div>
      <span className="absolute bottom-[1.2%] left-1/2 h-1 w-[34%] -translate-x-1/2 rounded-full bg-white/85" />
    </div>
  );
}
