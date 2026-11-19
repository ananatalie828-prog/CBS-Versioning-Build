"use client";
import { Download, LoaderCircle, Pause, Play, ShieldCheck, Video } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Cut } from "@/lib/edit/cut";
import { PreviewPlayer } from "@/lib/edit/browser/preview";
import type { Caption, SourceInfo } from "@/lib/edit/types";
import { btn, Notice, Pill } from "../ui";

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

const CHECKS = ["Listened all the way through with headphones", "Names and spellings match what was confirmed in the plan", "Template styling applied in Premiere: captions, plate, headline", "Watched the final export on a phone"];

export function Delivery({
  slug,
  version,
  approvedAt,
  cut,
  captions,
  warnings,
  xml,
  srt,
  sources,
  files,
}: {
  slug: string;
  version: number;
  approvedAt: Date;
  cut: Cut;
  captions: Caption[];
  warnings: string[];
  xml: string;
  srt: string;
  sources: SourceInfo[];
  files: Map<string, File>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<PreviewPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [recording, setRecording] = useState<number | null>(null);
  const [recorded, setRecorded] = useState<{ blob: Blob; ext: string } | null>(null);
  const [recError, setRecError] = useState("");
  const [ticks, setTicks] = useState<boolean[]>(CHECKS.map(() => false));
  const base = (slug.trim() || "reel").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") + `_v${version}`;
  const srcMap = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  useEffect(() => {
    if (!canvas.current) return;
    const p = new PreviewPlayer(canvas.current, files, srcMap, cut, captions);
    p.onTime = setTime;
    p.onEnd = () => setPlaying(false);
    player.current = p;
    void p.seek(0);
    return () => p.destroy();
  }, [files, srcMap, cut, captions]);

  return (
    <div className="flex flex-col gap-8" data-wide>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[1.5rem] font-bold tracking-tight">Delivery</h2>
          {ticks.every(Boolean) ? <Pill tone="green">Ready to post</Pill> : <Pill tone="blue">Needs sign-off</Pill>}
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
          <canvas ref={canvas} className="aspect-[9/16] w-full max-w-64 rounded-2xl bg-ink shadow-card" aria-label="Preview of the cut" />
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={playing ? "Pause preview" : "Play preview"}
              disabled={recording != null}
              onClick={async () => {
                if (!player.current) return;
                if (playing) {
                  player.current.pause();
                  setPlaying(false);
                } else {
                  setPlaying(true);
                  await player.current.play();
                }
              }}
              className={`${btn.base} ${btn.secondary} size-11 px-0`}
            >
              {playing ? <Pause aria-hidden size={18} /> : <Play aria-hidden size={18} />}
            </button>
            <input
              type="range"
              aria-label="Position in the preview"
              min={0}
              max={cut.duration}
              step={0.1}
              value={time}
              disabled={recording != null}
              onChange={(e) => void player.current?.seek(Number(e.target.value))}
              className="min-w-0 flex-1 accent-[var(--blue)]"
            />
            <span className="w-12 text-right text-xs text-ink-2 tabular-nums">{fmt(time)}</span>
          </div>
          <figcaption className="text-xs text-ink-2">Made from the proxy, so it looks softer than the final export.</figcaption>
        </figure>

        <div className="flex min-w-0 flex-col gap-8">
          <section className="flex flex-col gap-3" aria-labelledby="files-h">
            <h3 id="files-h" className="text-lg font-semibold tracking-tight">
              Files
            </h3>
            <ul className="overflow-hidden rounded-2xl bg-surface">
              <FileRow type="XML" name={`${base}.xml`} desc="The edit as a Premiere timeline, linked to your original footage. Captions as titles on V2, a marker at each beat." onClick={() => download(`${base}.xml`, new Blob([xml], { type: "application/xml" }))} />
              <FileRow type="SRT" name={`${base}.srt`} desc={`${captions.length} captions, timed to the audio. Import into Premiere as a caption track.`} onClick={() => download(`${base}.srt`, new Blob([srt], { type: "text/plain" }))} />
              <li className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-3 border-t border-line px-4 py-3 sm:grid-cols-[3.25rem_minmax(0,1fr)_auto]">
                <span className="rounded-lg bg-surface-2 py-2 text-center text-xs font-bold">MP4</span>
                <div className="min-w-0">
                  <p className="font-semibold break-all">
                    {base}_preview.{recorded?.ext ?? "mp4"}
                  </p>
                  <p className="text-sm text-ink-2">Review copy with captions burned in, recorded from the preview in real time ({cut.duration.toFixed(0)} s). Post the version you export from Premiere.</p>
                </div>
                {recorded ? (
                  <button type="button" className={`${btn.base} ${btn.secondary} col-span-2 min-h-9 text-sm sm:col-span-1`} onClick={() => download(`${base}_preview.${recorded.ext}`, recorded.blob)}>
                    <Download aria-hidden size={16} /> Download
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={recording != null}
                    className={`${btn.base} ${btn.secondary} col-span-2 min-h-9 text-sm sm:col-span-1`}
                    onClick={async () => {
                      if (!player.current) return;
                      setRecError("");
                      setPlaying(false);
                      setRecording(0);
                      try {
                        setRecorded(await player.current.record((f) => setRecording(f)));
                      } catch {
                        setRecError("This browser couldn't record the preview. Try Chrome or Safari, or skip it: the XML has everything.");
                      } finally {
                        setRecording(null);
                      }
                    }}
                  >
                    {recording != null ? <LoaderCircle aria-hidden size={16} className="animate-spin" /> : <Video aria-hidden size={16} />}
                    {recording != null ? `Recording ${Math.round(recording * 100)}%` : "Make preview"}
                  </button>
                )}
              </li>
            </ul>
            {recError && <Notice tone="red">{recError}</Notice>}
            {warnings.length > 0 && (
              <Notice tone="amber">
                Check by ear: {warnings.join(" ")}
              </Notice>
            )}
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="caps-h">
            <h3 id="caps-h" className="text-lg font-semibold tracking-tight">
              Captions
            </h3>
            <p className="text-sm text-ink-2">The words come from the approved plan. Only the timing comes from the audio.</p>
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
              <li>File, Import, and choose the XML. Double-click the new sequence to open it. If Premiere asks where the footage is, point it at the originals.</li>
              <li>Import the SRT too. Double-click it so it opens in the Source monitor.</li>
              <li>Open the sequence in the Timeline. Drag the picture from the Source monitor onto the timeline, at the very start, above the video tracks. A caption track appears.</li>
              <li>If you use the SRT captions, hide the V2 caption titles (eye icon) so they don&apos;t show twice.</li>
              <li>Apply your template: caption track style, plate and headline.</li>
            </ol>
          </section>

          <section className="flex flex-col gap-3 rounded-2xl bg-surface p-4" aria-labelledby="signoff-h">
            <h3 id="signoff-h" className="flex items-center gap-2 font-semibold">
              <ShieldCheck aria-hidden size={18} className="text-green" /> Before it goes out
            </h3>
            {CHECKS.map((c, i) => (
              <label key={c} className="flex min-h-9 items-start gap-3 text-sm">
                <input type="checkbox" checked={ticks[i]} onChange={(e) => setTicks((t) => t.map((x, j) => (j === i ? e.target.checked : x)))} className="mt-0.5 size-4 accent-[var(--blue)]" />
                {c}
              </label>
            ))}
            <p className="text-xs text-ink-2">A person signs off before anything is posted.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

function FileRow({ type, name, desc, onClick }: { type: string; name: string; desc: string; onClick: () => void }) {
  return (
    <li className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-3 border-line px-4 py-3 sm:grid-cols-[3.25rem_minmax(0,1fr)_auto] [&+&]:border-t">
      <span className="rounded-lg bg-surface-2 py-2 text-center text-xs font-bold">{type}</span>
      <div className="min-w-0">
        <p className="font-semibold break-all">{name}</p>
        <p className="text-sm text-ink-2">{desc}</p>
      </div>
      <button type="button" className={`${btn.base} ${btn.secondary} col-span-2 min-h-9 text-sm sm:col-span-1`} onClick={onClick}>
        <Download aria-hidden size={16} /> Download
      </button>
    </li>
  );
}
