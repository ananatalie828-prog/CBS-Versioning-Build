"use client";
import { Download, LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Cut } from "@/lib/edit/cut";
import { usableFolder } from "@/lib/edit/folder";
import { RenderError, renderPreview } from "@/lib/edit/browser/render";
import { findOriginals } from "@/lib/edit/browser/originals";
import { sourcesInCut } from "@/lib/edit/originals";
import type { Caption, SourceInfo } from "@/lib/edit/types";
import type { Logo } from "@/lib/station-logo";
import { sequenceRate } from "@/lib/edit/xml";
import { AccountabilityCheck, AccountabilityProvider, useAccountable } from "../Accountability";
import { btn, Notice } from "../ui";

const fmt = (t: number) => {
  const r = Math.round(t * 10) / 10;
  const m = Math.floor(r / 60);
  const s = (r - m * 60).toFixed(1);
  return `${m}:${s.length < 4 ? `0${s}` : s}`;
};

function download(name: string, data: Blob) {
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}


/** No logos, as one array, so the preview isn't made again on every render. */
const NO_LOGOS: { blob: Blob; placement: Logo }[] = [];

export function Delivery({
  slug,
  version,
  approvedAt,
  cut,
  captions,
  warnings,
  xml,
  sources,
  files,
  folder,
  font,
  logos = NO_LOGOS,
  checked,
}: {
  slug: string;
  version: number;
  approvedAt: Date;
  cut: Cut;
  captions: Caption[];
  warnings: string[];
  xml: string;
  sources: SourceInfo[];
  files: Map<string, File>;
  /** The folder with the originals, from the brief. Blank means the XML can't say where the footage is. */
  folder: string;
  /** The captions' font, the one the XML names. */
  font?: string;
  /** The station's logos as the XML places them, drawn into the preview the same way. */
  logos?: { blob: Blob; placement: Logo }[];
  /** What the cut was checked against when the files were made (EditDelivery.checked). */
  checked?: "frames" | "shots";
}) {
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState<{ blob: Blob; url: string } | null>(null);
  const [renderError, setRenderError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const base = (slug.trim() || "reel").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") + `_v${version}`;
  const srcMap = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);
  const originalNames = useMemo(() => sources.map((s) => s.originalName), [sources]);
  const linked = usableFolder(folder, originalNames);
  const fps = sequenceRate(sources).fps;

  // The full-quality MP4, made from the originals when Download is clicked, and kept for this cut.
  const [full, setFull] = useState<{ blob: Blob; made: unknown[] } | null>(null);
  const [fullProgress, setFullProgress] = useState<number | null>(null);
  const [fullError, setFullError] = useState("");
  const [missing, setMissing] = useState<{ names: string[]; folder: string } | null>(null);
  const fullAbort = useRef<AbortController | null>(null);
  useEffect(() => () => fullAbort.current?.abort(), []);
  const made = [cut, captions, font, logos, sources, files];
  const fullBlob = full && full.made.every((x, i) => x === made[i]) ? full.blob : null;
  const wanted = useMemo(() => sourcesInCut(cut).map((id) => ({ id, originalName: srcMap.get(id)?.originalName ?? "" })), [cut, srcMap]);
  // Footage dropped into the brief under the originals' own names is the originals: nothing to ask for.
  const briefHasOriginals = wanted.every((w) => files.get(w.id)?.name.toLowerCase() === w.originalName.toLowerCase());

  async function downloadFull(again = false) {
    if (fullBlob) return download(`${base}.mp4`, fullBlob);
    setFullError("");
    setMissing(null);
    let originals = files;
    if (!briefHasOriginals) {
      let found;
      try {
        found = await findOriginals(wanted, again);
      } catch (err) {
        console.error(err);
        setFullError("The folder couldn't be opened. Click Download again and choose it.");
        return;
      }
      if (!found) return;
      if (found.missing.length) return setMissing({ names: found.missing, folder: found.folder });
      originals = found.files;
    }
    fullAbort.current?.abort();
    const abort = (fullAbort.current = new AbortController());
    setFullProgress(0);
    try {
      const blob = await renderPreview({ files: originals, sources: srcMap, cut, captions, fps, font, logos, size: "full" }, setFullProgress, abort.signal);
      if (abort.signal.aborted) return;
      setFull({ blob, made });
      download(`${base}.mp4`, blob);
    } catch (err) {
      if (abort.signal.aborted) return;
      console.error(err);
      setFullError(err instanceof RenderError ? err.message : "The full-quality MP4 couldn't be made from the originals in this browser. The XML is ready: export the reel from Premiere instead.");
    } finally {
      if (fullAbort.current === abort) {
        fullAbort.current = null;
        setFullProgress(null);
      }
    }
  }

  // Build the preview frame by frame as soon as the plan is approved.
  useEffect(() => {
    const abort = new AbortController();
    let url = "";
    renderPreview({ files, sources: srcMap, cut, captions, fps, font, logos }, setProgress, abort.signal)
      .then((blob) => {
        if (abort.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setPreview({ blob, url });
      })
      .catch((err) => {
        if (abort.signal.aborted) return;
        console.error(err);
        setRenderError(err instanceof RenderError ? err.message : "The preview couldn't be made in this browser. The XML is ready, and it has everything Premiere needs.");
      });
    return () => {
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [files, srcMap, fps, cut, captions, font, logos, attempt]);
  const logoNames = logos.map((l) => l.placement.fileName);
  const nameList = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

  return (
    <AccountabilityProvider>
    <div className="flex flex-col gap-8" data-wide>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[1.5rem] font-bold tracking-tight">Delivery</h2>
        </div>
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
          <span>
            From plan <b className="text-ink">v{version}</b>
          </span>
          <span>
            Approved <b className="text-ink">{approvedAt.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</b>
          </span>
          <span>
            <b className="text-ink tabular-nums">{cut.duration.toFixed(1)} s</b>
          </span>
          <span>1080 x 1920</span>
        </p>
      </div>

      <div className="grid items-start gap-8 md:grid-cols-[16rem_minmax(0,1fr)]">
        <figure className="flex flex-col gap-2">
          <div className="relative aspect-[9/16] w-full max-w-64 overflow-hidden rounded-2xl bg-ink shadow-card">
            {preview ? (
              <video src={preview.url} controls playsInline className="size-full object-contain" aria-label="Preview of the cut" data-testid="edit-preview-video" />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center text-sm text-bg">
                {renderError ? (
                  <span>No preview this time.</span>
                ) : (
                  <>
                    <LoaderCircle aria-hidden size={22} className="animate-spin" />
                    <span>Making the preview, frame by frame: {Math.round(progress * 100)}%</span>
                    <span className="h-1.5 w-40 overflow-hidden rounded-full bg-bg/30" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                      <span className="block h-full bg-bg transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
          <figcaption className="text-xs text-ink-2">{`${briefHasOriginals ? "A quick 720 x 1280 copy" : "Made from the proxy"}, so it looks softer than the full-quality download.`}</figcaption>
        </figure>

        <div className="flex min-w-0 flex-col gap-8">
          <section className="flex flex-col gap-3" aria-labelledby="files-h">
            <h3 id="files-h" className="text-lg font-semibold tracking-tight">
              Files
            </h3>
            <AccountabilityCheck testId="delivery-accountability" />
            <ul className="overflow-hidden rounded-2xl bg-surface">
              <FileRow
                type="XML"
                name={`${base}.xml`}
                desc={`The edit as a Premiere timeline, ${linked ? "pointing at your original footage" : "naming your original footage but not where it is"}. Captions as titles on V2${logos.length ? `, ${logos.length > 1 ? `your logos (${nameList(logoNames)}) on the tracks` : `your logo (${logoNames[0]}) on the track`} above them` : ""}, a marker at each beat.`}
                onClick={() => download(`${base}.xml`, new Blob([xml], { type: "application/xml" }))}
              />
              <FileRow
                type="MP4"
                name={`${base}.mp4`}
                desc={`Full quality, 1080 x 1920, with captions${logos.length ? ` and your ${logos.length > 1 ? "logos" : "logo"}` : ""} burned in, ${cut.duration.toFixed(1)} s. ${briefHasOriginals ? "Made from the footage in the brief." : "Made from your original footage: the first download asks for its folder."}`}
                disabled={fullProgress !== null}
                busyLabel={fullProgress !== null ? `${Math.round(fullProgress * 100)}%` : undefined}
                onClick={() => void downloadFull()}
              />
            </ul>
            {missing && (
              <div data-testid="delivery-missing-originals">
                <Notice tone="amber">
                  {missing.folder ? `Not in ${missing.folder} or the folders inside it` : "Not among the files you picked"}: {nameList(missing.names)}. The full-quality MP4 is made from the originals, found by the names in the XML.{" "}
                  <button type="button" className="font-semibold underline" onClick={() => void downloadFull(true)}>
                    {missing.folder ? "Choose another folder" : "Choose again"}
                  </button>
                </Notice>
              </div>
            )}
            {fullError && <Notice tone="red">{fullError}</Notice>}
            {renderError && (
              <Notice tone="red">
                {renderError}{" "}
                <button type="button" className="font-semibold underline" onClick={() => (setRenderError(""), setProgress(0), setAttempt((a) => a + 1))}>
                  Try again
                </button>
              </Notice>
            )}
            {warnings.length > 0 && <Notice tone="amber">Check by ear: {warnings.join(" ")}</Notice>}
            {checked === "shots" && (
              <div data-testid="delivery-unchecked">
                <Notice tone="amber">This browser couldn&apos;t read the footage frame by frame, so the cuts were placed from the shot list alone. Watch the preview for a few frames of the wrong shot at a cut.</Notice>
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="caps-h">
            <h3 id="caps-h" className="text-lg font-semibold tracking-tight">
              Captions
            </h3>
            <p className="text-sm text-ink-2">These are the words you confirmed in the Words step, the same in the preview and the XML. Only the timing comes from the audio.</p>
            <div className="max-h-80 overflow-auto rounded-2xl bg-surface">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface-2 text-left text-[0.6875rem] font-bold tracking-[0.08em] text-ink-3 uppercase">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">In</th>
                    <th className="px-3 py-2">Out</th>
                    <th className="px-3 py-2">Caption</th>
                  </tr>
                </thead>
                <tbody>
                  {captions.map((c, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="px-3 py-1.5 text-ink-3 tabular-nums">{i + 1}</td>
                      <td className="px-3 py-1.5 text-ink-3 tabular-nums">{fmt(c.in)}</td>
                      <td className="px-3 py-1.5 text-ink-3 tabular-nums">{fmt(c.out)}</td>
                      <td className="px-3 py-1.5">{c.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="pr-h">
            <h3 id="pr-h" className="text-lg font-semibold tracking-tight">
              Put it in Premiere
            </h3>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
              <li>File, Import, and choose the XML. Double-click the new sequence to open it. If the footage comes in offline, or Premiere asks where it is, point it at the originals.</li>
              {logos.length > 0 && (
                <li>
                  If Premiere asks where {nameList(logoNames)} {logos.length > 1 ? "are" : "is"}, point it at the {logos.length > 1 ? "logos" : "logo"} you downloaded from the Station style page.
                </li>
              )}
              <li>Apply your template: caption track style, plate and headline. Shots shown as a whole frame have empty space above and below for the template to fill.</li>
            </ol>
          </section>

        </div>
      </div>
    </div>
    </AccountabilityProvider>
  );
}

function FileRow({ type, name, desc, onClick, disabled, busyLabel }: { type: string; name: string; desc: string; onClick: () => void; disabled?: boolean; busyLabel?: string }) {
  const accountable = useAccountable();
  return (
    <li className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-3 border-line px-4 py-3 sm:grid-cols-[3.25rem_minmax(0,1fr)_auto] [&+&]:border-t">
      <span className="rounded-lg bg-surface-2 py-2 text-center text-xs font-bold">{type}</span>
      <div className="min-w-0">
        <p className="font-semibold break-all">{name}</p>
        <p className="text-sm text-ink-2">{desc}</p>
      </div>
      <button type="button" disabled={disabled || !accountable} title={accountable ? undefined : "Tick the box above first"} className={`${btn.base} ${btn.secondary} col-span-2 min-h-9 text-sm sm:col-span-1`} onClick={onClick}>
        {busyLabel ? <LoaderCircle aria-hidden size={16} className="animate-spin" /> : <Download aria-hidden size={16} />}
        {busyLabel ?? "Download"}
      </button>
    </li>
  );
}
