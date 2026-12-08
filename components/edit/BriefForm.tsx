"use client";
import { Check, FileVideo, Info, Upload, X } from "lucide-react";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { recentFolders } from "@/lib/edit/browser/folders";
import { detectFps } from "@/lib/edit/browser/media";
import { cleanFolder, folderProblem, trimmedFileName } from "@/lib/edit/folder";
import { LENGTH_MARKS_S, LENGTH_MAX_S, LENGTH_MIN_S, LENGTH_STEP_S, lengthFit, lengthLabel, lengthSpoken } from "@/lib/edit/length";
import type { Brief } from "@/lib/edit/types";
import { BRIDGE_GAPS, CAPTION_FONTS, CUE_LEADS, DEFAULT_REEL_STYLE, NAT_SOUND, STILLS, type ReelStyle } from "@/lib/station-taste";
import { Radio } from "../StationSetup";
import { btn, field, Notice } from "../ui";
import { DictationField } from "./DictationField";

export interface FileRow {
  key: string;
  file: File;
  originalName: string;
  res: string; // "1920x1080"
  fps: string; // "29.97"
}

export const RES = ["3840x2160", "1920x1080", "1280x720"];
export const FPS = ["23.976", "24", "25", "29.97", "30", "50", "59.94", "60"];

let seq = 0;
export const newRow = (file: File): FileRow => ({ key: `f${++seq}`, file, originalName: file.name.replace(/[_ -]?(proxy|720p?|lowres)(?=\.[^.]+$)/i, ""), res: "1920x1080", fps: "29.97" });

const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

export interface BriefState {
  brief: Brief;
  rows: FileRow[];
  reporterFile: File | null;
  originalFolder: string;
}

/** The width of the length slider's thumb, roughly, in Chrome and Safari: the marks under the slider allow for it. */
const THUMB_PX = 16;

export function BriefForm({
  initial,
  onSubmit,
  onChange,
  remaining,
  folderFromLast = false,
}: {
  initial: BriefState;
  onSubmit: (s: BriefState) => void;
  onChange?: (s: BriefState) => void;
  remaining: number;
  /** The folder in `initial` was filled in from the last reel, not typed for this one. */
  folderFromLast?: boolean;
}) {
  const [b, setB] = useState<Brief>(initial.brief);
  const [rows, setRows] = useState<FileRow[]>(initial.rows);
  const [reporterFile, setReporterFile] = useState<File | null>(initial.reporterFile);
  const [folder, setFolder] = useState(initial.originalFolder);
  // Folders used before, on this device. Read once: the list only changes when a plan is made.
  const [recent] = useState(recentFolders);
  /** The file name taken off a pasted path, so the form can say what it did. */
  const [trimmed, setTrimmed] = useState<string | null>(null);
  // Reports every change after the first render, so the project keeps a half-filled brief.
  const report = useRef(onChange);
  useEffect(() => {
    report.current = onChange;
  });
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) return void (mounted.current = true);
    report.current?.({ brief: b, rows, reporterFile, originalFolder: folder });
  }, [b, rows, reporterFile, folder]);
  const [errors, setErrors] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const ids = { slug: useId(), length: useId(), media: useId(), rep: useId(), repName: useId(), folder: useId(), folders: useId() };
  // A pasted path may end in the file itself (Finder's Option-Command-C copies it that way): keep the folder.
  const fileNames = () => rows.flatMap((r) => [r.originalName, r.file.name]);
  const tidyFolder = (raw: string) => {
    setTrimmed(trimmedFileName(raw, fileNames()));
    setFolder(cleanFolder(raw, fileNames()));
  };
  const folderIssue = folderProblem(folder);
  const set = <K extends keyof Brief>(k: K, v: Brief[K]) => setB((x) => ({ ...x, [k]: v }));
  const style = b.style ?? {};
  const setStyle = <K extends keyof ReelStyle>(k: K, v: ReelStyle[K]) => setB((x) => ({ ...x, style: { ...x.style, [k]: v } }));
  const pick = <K extends keyof ReelStyle>(k: K) => (style[k] ?? DEFAULT_REEL_STYLE[k]) as NonNullable<ReelStyle[K]>;
  const styled = Object.values(style).some((v) => v !== undefined);

  const update = (key: string, patch: Partial<FileRow>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const addFiles = (list: FileList | File[]) => {
    const files = Array.from(list).filter((f) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|mxf)$/i.test(f.name));
    const added = (b.source === "package" ? files.slice(0, 1) : files).map(newRow);
    setRows((r) => (b.source === "package" ? added : [...r, ...added]));
    // A proxy has the same frame rate as its original, so read it from the file.
    for (const row of added) void detectFps(row.file).then((fps) => fps && update(row.key, { fps: String(fps) }));
  };
  // Rows that arrive already filled in (the aired video from the story page, a saved project) start
  // at the default 29.97: read the real rate once. A rate someone changed by hand is left alone.
  useEffect(() => {
    for (const row of initial.rows) if (row.fps === "29.97") void detectFps(row.file).then((fps) => fps && fps !== 29.97 && update(row.key, { fps: String(fps) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function submit() {
    const e: string[] = [];
    if (!b.slug.trim()) e.push("Add a slug.");
    if (!rows.length) e.push(b.source === "package" ? "Add the package proxy." : "Add at least one clip.");
    if (b.reporter !== "none" && !reporterFile) e.push(b.reporter === "recap_video" ? "Add the reporter's recap video, or pick Nothing new." : "Add the voiceover audio, or pick Nothing new.");
    if (b.reporter !== "none" && !b.reporterName.trim()) e.push("Add the reporter's name.");
    setErrors(e);
    if (!e.length) onSubmit({ brief: b, rows, reporterFile, originalFolder: cleanFolder(folder, fileNames()) });
  }

  const segBtn = (on: boolean) =>
    `inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors duration-200 ${on ? "border-blue bg-blue-soft text-blue-ink" : "border-line-strong text-ink hover:bg-surface"}`;

  return (
    <form
      className="flex flex-col gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <section className="flex flex-col gap-5" aria-labelledby="reel-h">
        <h2 id="reel-h" className="text-lg font-semibold tracking-tight">
          The reel
        </h2>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.slug} className="text-sm font-semibold">
            Slug
          </label>
          <input id={ids.slug} className={field} value={b.slug} onChange={(e) => set("slug", e.target.value)} placeholder="e.g. HARBOR FERRY STRIKE" data-testid="edit-slug" autoComplete="off" />
          <p className="text-xs text-ink-2">The short story name your newsroom uses. Files are named after it.</p>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={ids.length} className="text-sm font-semibold">
              Target length
            </label>
            <output htmlFor={ids.length} className="text-base font-semibold tabular-nums text-blue-ink" data-testid="edit-length-value">
              {lengthLabel(b.lengthS)}
            </output>
          </div>
          <input
            id={ids.length}
            type="range"
            min={LENGTH_MIN_S}
            max={LENGTH_MAX_S}
            step={LENGTH_STEP_S}
            value={Math.min(LENGTH_MAX_S, Math.max(LENGTH_MIN_S, b.lengthS))}
            onChange={(e) => set("lengthS", Number(e.target.value))}
            aria-valuetext={lengthSpoken(b.lengthS)}
            className="h-6 w-full cursor-pointer accent-[var(--blue)]"
            data-testid="edit-length"
          />
          <div aria-hidden className="relative h-6 text-xs tabular-nums text-ink-3" data-testid="edit-length-marks">
            {LENGTH_MARKS_S.map((t, i, all) => {
              const f = (t - LENGTH_MIN_S) / (LENGTH_MAX_S - LENGTH_MIN_S);
              // The thumb's centre runs from half a thumb in from each end, so a mark sits where the thumb would be at that length.
              const at = `calc(${f * 100}% + ${(0.5 - f) * THUMB_PX}px)`;
              // 30s, 1min30s and 2min30s would crowd on a phone, so they show from a wider screen up.
              const half = i > 0 && i < all.length - 1 && t % 60 !== 0 ? "hidden sm:block" : "";
              return (
                <Fragment key={t}>
                  <span className={`absolute top-0 h-1.5 w-px bg-ink-3 ${half}`} style={{ left: at }} />
                  <span className={`absolute top-2 ${half}`} style={i === 0 ? { left: 0 } : i === all.length - 1 ? { right: 0 } : { left: at, transform: "translateX(-50%)" }}>
                    {lengthLabel(t)}
                  </span>
                </Fragment>
              );
            })}
          </div>
          <p className="text-xs text-ink-2" data-testid="edit-length-fit">
            {lengthFit(b.lengthS)} The plan lands within about 2 seconds of this. With an on-camera recap from the reporter, the whole recap is used, so the reel can run longer.
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="src-h">
        <div>
          <h2 id="src-h" className="text-lg font-semibold tracking-tight">
            Source material
          </h2>
          <p className="text-sm text-ink-2">Small proxy files are enough. Your originals stay where they are, and the footage never leaves this computer.</p>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">What are you sending?</legend>
          <div role="radiogroup" aria-label="Source" className="flex flex-wrap gap-2">
            {(
              [
                ["package", "A finished package"],
                ["clips", "Raw clips"],
              ] as const
            ).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={b.source === v} onClick={() => (set("source", v), v === "package" && setRows((r) => r.slice(0, 1)))} className={segBtn(b.source === v)}>
                {b.source === v && <Check aria-hidden size={16} />}
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="flex gap-3 rounded-2xl bg-surface px-4 py-3 text-sm">
          <Info aria-hidden size={18} className="mt-0.5 shrink-0 text-blue" />
          <div className="flex flex-col gap-1">
            <p>
              <b>Send a proxy, not the original.</b> The Premiere file you get back points to your originals by name, so the reel is cut from full quality.
            </p>
            <ul className="list-disc pl-4 text-ink-2">
              <li>H.264 MP4, 720p, all audio channels</li>
              <li>Same length and frame rate as the original, starting on the same frame</li>
              <li>A 720p export is usually a few MB a minute</li>
            </ul>
          </div>
        </div>
        <label
          htmlFor={ids.media}
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            addFiles(e.dataTransfer.files);
          }}
          className={`flex min-h-28 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors duration-200 ${over ? "border-blue bg-blue-soft" : "border-line-strong hover:bg-surface"}`}
        >
          <Upload aria-hidden size={24} className="text-ink-3" />
          <span className="font-semibold">{b.source === "package" ? "Drop the package proxy here, or click to choose" : "Drop clip proxies here, or click to choose"}</span>
          <span className="text-sm text-ink-2">MP4 or MOV</span>
          <input id={ids.media} type="file" accept="video/*,.mp4,.mov,.m4v" multiple={b.source === "clips"} className="sr-only" onChange={(e) => (e.target.files && addFiles(e.target.files), (e.target.value = ""))} data-testid="edit-media" />
        </label>
        {rows.length > 0 && (
          <ul className="flex flex-col gap-2">
            {rows.map((r) => (
              <li key={r.key} className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
                <div className="flex items-start gap-3">
                  <FileVideo aria-hidden size={20} className="mt-0.5 shrink-0 text-ink-3" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-all">{r.file.name}</p>
                    <p className="text-xs text-ink-2">{size(r.file.size)}</p>
                  </div>
                  <button type="button" aria-label={`Remove ${r.file.name}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))} className="inline-flex size-11 items-center justify-center rounded-full text-ink-2 hover:bg-surface-2">
                    <X aria-hidden size={18} />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[2fr_1fr_1fr]">
                  <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-ink-2 sm:col-span-1">
                    Original file name
                    <input className={field} value={r.originalName} onChange={(e) => update(r.key, { originalName: e.target.value })} />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink-2">
                    Original size
                    <select className={field} value={r.res} onChange={(e) => update(r.key, { res: e.target.value })}>
                      {[...new Set([...RES, r.res])].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink-2">
                    Frame rate
                    <select className={field} value={r.fps} onChange={(e) => update(r.key, { fps: e.target.value })}>
                      {[...new Set([...FPS, r.fps])].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {r.file.size > 2e9 && <Notice tone="amber">This looks like a full-quality original ({size(r.file.size)}). It will be slow to read. A 720p proxy works just as well.</Notice>}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.folder} className="text-sm font-semibold">
            Folder with the originals
          </label>
          <input
            id={ids.folder}
            className={field}
            value={folder}
            // A paste is tidied as it lands; typing is left alone until the field is left.
            onChange={(e) => ((e.nativeEvent as InputEvent).inputType === "insertFromPaste" ? tidyFolder(e.target.value) : (setTrimmed(null), setFolder(e.target.value)))}
            onBlur={() => folder !== cleanFolder(folder, fileNames()) && tidyFolder(folder)}
            placeholder="/Volumes/News/2026/Harbor Ferry"
            autoComplete="off"
            spellCheck={false}
            list={recent.length ? ids.folders : undefined}
            aria-describedby={`${ids.folder}-help`}
            data-testid="edit-folder"
          />
          {recent.length > 0 && (
            <datalist id={ids.folders}>
              {recent.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          )}
          <div id={`${ids.folder}-help`} className="flex flex-col gap-1 text-xs text-ink-2">
            <p>
              The full path of the folder your original footage is in, on the computer you edit on. The Premiere file uses it to find the originals. Leave it blank and the Premiere file can&apos;t say where they are: you link each clip by hand after you import.
            </p>
            <p>
              On a Mac, select the original in Finder and press <kbd className="font-semibold">Option-Command-C</kbd> to copy its path, then paste it here. Pasting the path of the file itself is fine: the file name is taken off.
            </p>
            {trimmed && (
              <p className="font-semibold text-blue-ink" data-testid="edit-folder-trimmed">
                Took &quot;{trimmed}&quot; off the end, and kept the folder.
              </p>
            )}
            {folderFromLast && folder && folder === initial.originalFolder && (
              <p className="font-semibold text-blue-ink" data-testid="edit-folder-last">
                Filled in from your last reel. Change it if this footage is somewhere else.
              </p>
            )}
            {folderIssue && (
              <p className="font-semibold text-amber-ink" role="status" data-testid="edit-folder-issue">
                {folderIssue}
              </p>
            )}
          </div>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">Did the reporter record anything new for this reel?</legend>
          <div role="radiogroup" aria-label="Reporter recording" className="flex flex-wrap gap-2">
            {(
              [
                ["none", "Nothing new"],
                ["voiceover", "New voiceover"],
                ["recap_video", "On-camera recap"],
              ] as const
            ).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={b.reporter === v} onClick={() => (set("reporter", v), setReporterFile(null))} className={segBtn(b.reporter === v)} data-testid={`edit-reporter-${v}`}>
                {b.reporter === v && <Check aria-hidden size={16} />}
                {label}
              </button>
            ))}
          </div>
          {b.reporter === "voiceover" && <p className="text-xs text-ink-2">The reporter&apos;s voice runs over pictures from the footage, with a soundbite or two cut in.</p>}
          {b.reporter === "recap_video" && (
            <div data-testid="edit-mimir-note">
              <Notice tone="blue">
                <b>Bring your on-camera footage from Mimir.</b> Your stand-up or selfie video is stored there. Download its proxy from Mimir and add it below.
              </Notice>
            </div>
          )}
          {b.reporter === "recap_video" && (
            <p className="text-xs text-ink-2">
              The reel opens on the reporter on camera. Their voice continues over pictures from the other clips, with a soundbite or two cut in. They come back on camera at transition points, and at the end only if they have a closing remark. The whole recap is used, with long pauses and ums taken out.
            </p>
          )}
        </fieldset>
        {b.reporter !== "none" && (
          <div className="flex flex-col gap-4 rounded-2xl bg-surface p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={ids.repName} className="text-sm font-semibold">
                  Reporter
                </label>
                <input id={ids.repName} className={field} value={b.reporterName} onChange={(e) => set("reporterName", e.target.value)} placeholder="Name" autoComplete="off" />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold">{b.reporter === "recap_video" ? "Recap video (proxy)" : "Voiceover audio"}</span>
                <label htmlFor={ids.rep} className="flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-line-strong bg-bg px-3 text-sm text-ink-2 hover:bg-surface-2">
                  <Upload aria-hidden size={16} className="shrink-0" />
                  <span className="truncate">{reporterFile ? `${reporterFile.name} · ${size(reporterFile.size)}` : b.reporter === "recap_video" ? "MP4 or MOV, same proxy rules" : "WAV, MP3 or M4A"}</span>
                  <input
                    id={ids.rep}
                    type="file"
                    accept={b.reporter === "recap_video" ? "video/*,.mp4,.mov" : "audio/*,.wav,.mp3,.m4a"}
                    className="sr-only"
                    onChange={(e) => (setReporterFile(e.target.files?.[0] ?? null), (e.target.value = ""))}
                  />
                </label>
              </div>
            </div>
            <DictationField label="What the reporter says, word for word" optional value={b.reporterWords} onChange={(v) => set("reporterWords", v)} placeholder="Paste or say the script as recorded, if you have it. It helps the captions." />
          </div>
        )}
        <p className="text-xs text-ink-2">The hub never writes voiceover lines or makes a synthetic voice. Without anything new from the reporter, the reel uses only what is said in the footage.</p>
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="ed-h">
        <div>
          <h2 id="ed-h" className="text-lg font-semibold tracking-tight">
            Editorial
          </h2>
          <p className="text-sm text-ink-2">Names and spellings are confirmed later, in the Words step, after you approve the plan.</p>
        </div>
        <DictationField label="Must include" optional value={b.mustInclude} onChange={(v) => set("mustInclude", v)} placeholder="Shots, soundbites or facts that have to be in the reel. Add timecodes if you know them." testId="edit-include" />
        <DictationField label="Must leave out" optional value={b.mustAvoid} onChange={(v) => set("mustAvoid", v)} placeholder="Shots, soundbites or topics to keep out." />
        <DictationField label="Editing direction" optional value={b.direction} onChange={(v) => set("direction", v)} rows={2} placeholder="A line or two: how it should open, pacing, what to lean on." />
      </section>

      <details className="group flex flex-col rounded-2xl bg-surface p-4" open={styled || undefined} data-testid="edit-style">
        <summary className="cursor-pointer list-none">
          <span className="text-lg font-semibold tracking-tight">Style for this reel</span> <span className="text-sm text-ink-3">(optional)</span>
          <p className="text-sm text-ink-2">Leave these alone to use the defaults. Change them for this reel only.</p>
        </summary>
        <div className="mt-5 flex flex-col gap-6">
          <Radio legend="When should b-roll come in?" hint="Relative to the word it illustrates. B-roll never comes in before the word." options={CUE_LEADS.map((c) => ({ value: c.value, label: c.label, hint: c.hint }))} value={pick("cueLead")} onChange={(v) => setStyle("cueLead", v)} testId="edit-cue" />
          <Radio
            legend="Gaps between cutaways"
            hint="When the speaker's face would flash on screen between two cutaways for less than this, the first cutaway keeps running instead. A soundbite still always opens on the person talking."
            options={BRIDGE_GAPS.map((g) => ({ value: g.value, label: g.label, hint: "hint" in g ? g.hint : undefined }))}
            value={pick("bridgeGap")}
            onChange={(v) => setStyle("bridgeGap", v)}
            testId="edit-gap"
          />
          <p className="-mb-2 text-sm font-semibold text-ink-2">Look and sound: kept with the reel; the Editor will use these in a later version.</p>
          <Radio legend="Natural sound under b-roll" options={(Object.keys(NAT_SOUND) as (keyof typeof NAT_SOUND)[]).map((k) => ({ value: k, label: NAT_SOUND[k] }))} value={pick("natSound")} onChange={(v) => setStyle("natSound", v)} />
          <Radio legend="Photos and stills" options={(Object.keys(STILLS) as (keyof typeof STILLS)[]).map((k) => ({ value: k, label: STILLS[k] }))} value={pick("stills")} onChange={(v) => setStyle("stills", v)} />
          <Radio
            legend={'Courtesy credits ("Courtesy: family")'}
            options={[
              { value: true, label: "On" },
              { value: false, label: "Off" },
            ]}
            value={pick("credits")}
            onChange={(v) => setStyle("credits", v)}
          />
          {/* Shown once there is more than one font to pick. */}
          {CAPTION_FONTS.length > 1 && (
            <Radio
              legend="Caption font"
              hint="Used in the Premiere XML and the preview. It has to be installed on the computer that opens the XML in Premiere."
              options={CAPTION_FONTS.map((f) => ({ value: f.value, label: f.label, hint: f.hint }))}
              value={pick("captionFont")}
              onChange={(v) => setStyle("captionFont", v)}
              testId="edit-font"
            />
          )}
          {styled && (
            <button type="button" onClick={() => set("style", {})} className="self-start text-sm font-semibold text-blue-ink">
              Back to the defaults
            </button>
          )}
        </div>
      </details>

      {errors.length > 0 && (
        <div role="alert" className="rounded-xl bg-red-soft px-4 py-3 text-sm text-red">
          <p className="font-semibold">Fix these first:</p>
          <ul className="list-disc pl-5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={`${btn.base} ${btn.primary}`} disabled={remaining === 0} data-testid="edit-go">
          Make a plan
        </button>
        <span className="text-xs text-ink-2">
          {remaining} AI requests left today. The footage is read on this computer first; only the transcript and small frames go to Claude.
        </span>
      </div>
    </form>
  );
}
