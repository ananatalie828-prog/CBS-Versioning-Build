"use client";
import { Check, LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildCut } from "@/lib/edit/cut";
import { checkFileSize, decodeAudio, detectFps, detectShots, envelopeOf, isSilent, MediaError, probe, silentMessage, type FramedShot } from "@/lib/edit/browser/media";
import { readScenes } from "@/lib/edit/browser/frames";
import { recentFolders, rememberFolder } from "@/lib/edit/browser/folders";
import { heldWords } from "@/lib/edit/browser/handoff";
import { requestPlan, requestRevision, type PlanResult } from "@/lib/edit/browser/plan-client";
import type { EditDelivery, EditSession, Job, PlanInput } from "@/lib/edit/browser/session-store";
import { deviceNote, loadSpeechModel, onModelProgress, speechDevice, transcribeWords, type DownloadProgress } from "@/lib/edit/browser/whisper";
import type { Feedback, Plan, Shot, ShotFit, SourceAnalysis, SourceInfo, Word } from "@/lib/edit/types";
import { cleanFolder, usableFolder } from "@/lib/edit/folder";
import { buildXml, CAPTION_TITLE, sequenceRate } from "@/lib/edit/xml";
import { leftOut, type LeftOut } from "@/lib/edit/omitted";
import { cleanCut } from "@/lib/edit/scenes";
import { suspectWordChecks } from "@/lib/edit/segments";
import { buildEditedCaptions, captionLines, forNewPlan, handEdits, NO_EDITS, type CaptionEdits } from "@/lib/edit/words";
import { errorMessage } from "@/lib/messages";
import { captionBold, captionFontOf, captionPunctuationOf, loadTaste, paceOf, reelLogos } from "@/lib/station-taste";
import type { EditView } from "@/lib/view-models";
import { btn, EmptyState, Notice, PageHeader } from "../ui";
import { BriefForm, newRow, type BriefState } from "./BriefForm";
import { Delivery } from "./Delivery";
import { PlanReview } from "./PlanReview";
import { WordsReview } from "./WordsReview";
import { useStationLogos } from "../useStationLogos";
import { useStationTaste } from "../useStationTaste";

const EMPTY: BriefState = {
  brief: { slug: "", lengthS: 30, source: "package", reporter: "none", reporterName: "", reporterWords: "", mustInclude: "", mustAvoid: "", direction: "" },
  rows: [],
  reporterFile: null,
  originalFolder: "",
};

const STEPS = [
  { key: "read", label: "Reading the footage" },
  { key: "model", label: "Loading the speech model (first time only)" },
  { key: "listen", label: "Transcribing and finding shots" },
  { key: "plan", label: "Drafting the plan with Claude" },
  { key: "check", label: "Checking every line against the transcript" },
] as const;
type StepKey = (typeof STEPS)[number]["key"];

interface Work {
  step: StepKey;
  detail: string;
  pct: number | null;
}

/** The cut a plan makes. It reads the plan and the footage, and nothing from the Words step. */
const cutOf = (plan: Plan, job: Job) => buildCut(plan.beats, job.analyses, job.sources, paceOf(job.input.station));

/**
 * Lays a plan over the real audio: exact times, long pauses and ums taken out.
 * Also warns about lines that quote words the speech model may have invented.
 */
function finalize(plan: Plan, job: Job): Plan {
  const cut = cutOf(plan, job);
  const beats = plan.beats.map((b) => {
    const bc = cut.beats.find((x) => x.n === b.n);
    return bc ? { ...b, reel_in: bc.reel_in, reel_out: bc.reel_out, trims: bc.trims } : b;
  });
  const suspect = suspectWordChecks(beats, job.analyses).filter((c) => !plan.checks.some((x) => x.text === c.text));
  return { ...plan, beats, duration_s: cut.duration, checks: [...plan.checks, ...suspect] };
}

/** The job's sources as the XML should see them: in the folder the brief names now, which the Files step can correct after the plan. */
const sourcesIn = (job: Job, folder: string): SourceInfo[] => [...job.sources.values()].map((x) => ({ ...x, originalFolder: folder }));

/**
 * What each plan version leaves out of the footage, by version. It is extra
 * reading under the plan, so a failure here leaves it out rather than taking
 * the plan review down with it.
 */
function leftOutOf(plans: Plan[], job: Job): Map<number, LeftOut> | undefined {
  try {
    return new Map(plans.map((p) => [p.version, leftOut(p, cutOf(p, job), job.analyses)]));
  } catch (err) {
    console.error(err);
    return undefined;
  }
}

/** Spellings corrected in plan rounds made before the Words step existed: expected not to match the transcript. */
const earlierSpellingsOf = (plans: Plan[]): string[] => plans.flatMap((p) => (p.feedback ? p.feedback.names.map((n) => n.corrected) : []));

/**
 * Edit: brief, then plan review (as many rounds as needed), then the words,
 * then files. The plan review approves the edit; the Words step approves what
 * the captions say. The footage is read on this computer; only the transcript
 * and small frames go to the server, and only to draft or revise the plan.
 * Everything after the plan, the words included, is worked out here.
 */
export function EditScreen({
  view,
  onPlan = requestPlan,
  onRevise = requestRevision,
  initialBrief,
  initialFiles,
  initialSession,
  onSession,
}: {
  view: EditView;
  /** Defaults to the streaming /api/edit/plan route; tests pass their own. */
  onPlan?: (input: PlanInput, onBeats?: (n: number) => void) => Promise<PlanResult>;
  onRevise?: (input: PlanInput, previous: Plan, feedback: Feedback, onBeats?: (n: number) => void) => Promise<PlanResult>;
  /** Answers the hub already has for this story (its title, whether the reporter is on camera), so they aren't asked twice. */
  initialBrief?: Partial<BriefState["brief"]>;
  /** The aired video already dropped on the story page, added as the package. */
  initialFiles?: File[];
  /** Where this project's Edit got to last time. Takes the place of initialBrief and initialFiles. */
  initialSession?: EditSession | null;
  /** Called at each step (and as the brief is filled in), so the project can keep it. */
  onSession?: (s: EditSession) => void;
}) {
  const [stage, setStage] = useState<"brief" | "working" | "review" | "words" | "delivery">(initialSession?.stage ?? "brief");
  // A new Edit starts with the folder the last reel's originals were in: journalists work out of the same few folders.
  const [lastFolder] = useState(() => (initialSession ? "" : (recentFolders()[0] ?? "")));
  const [briefState, setBriefState] = useState<BriefState>(() => initialSession?.brief ?? { ...EMPTY, originalFolder: lastFolder, brief: { ...EMPTY.brief, ...initialBrief }, rows: (initialFiles ?? []).map(newRow) });
  const [work, setWork] = useState<Work>({ step: "read", detail: "", pct: null });
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(Math.max(0, view.limit - view.usedToday));
  const [plans, setPlans] = useState<Plan[]>(initialSession?.plans ?? []);
  const [busy, setBusy] = useState(false);
  const [busyText, setBusyText] = useState("");
  // "Build the files" checking the cut against the footage: how far it has got, 0 to 100, or null when it isn't.
  const [building, setBuilding] = useState<number | null>(null);
  const [delivery, setDelivery] = useState<EditDelivery | null>(initialSession?.delivery ?? null);
  const [job, setJob] = useState<Job | null>(initialSession?.job ?? null);
  // Spellings and caption lines from the Words step: an overlay on the plans, never written into them.
  const [edits, setEdits] = useState<CaptionEdits>(initialSession?.edits ?? NO_EDITS);
  const taste = useStationTaste();
  const punctuation = captionPunctuationOf(taste);
  // The station's logos. The reel uses them unless they're turned off in Plan review.
  const stationLogos = useStationLogos();
  // Only the logos whose pictures are on this computer: settings alone would put an empty track in the XML.
  const logosHere = useMemo(() => (stationLogos?.logos ?? []).flatMap((p) => (p.image ? [{ logo: p.logo, image: p.image }] : [])), [stationLogos]);

  const save = useRef(onSession);
  useEffect(() => {
    save.current = onSession;
  });
  // Typing in the Words step is saved a moment after the last keystroke. Any other save
  // carries the same edits and is newer, so it replaces one still waiting.
  const wordsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWords = useRef<EditSession | null>(null);
  const flushWords = () => {
    if (wordsTimer.current) clearTimeout(wordsTimer.current);
    wordsTimer.current = null;
    const w = pendingWords.current;
    pendingWords.current = null;
    if (w) save.current?.(w);
  };
  const persist = (s: EditSession) => {
    pendingWords.current = null;
    flushWords();
    save.current?.(s);
  };
  const persistSoon = (s: EditSession) => {
    pendingWords.current = s;
    if (wordsTimer.current) clearTimeout(wordsTimer.current);
    wordsTimer.current = setTimeout(flushWords, 400);
  };

  /**
   * The cut this project already has. Saving the brief has to carry it along
   * rather than write nulls over it: a plan and its files are minutes of work and
   * a journalist's decisions, and nothing about typing in the brief means they
   * should go. Kept in a ref because the save on leaving the page runs from an
   * effect cleanup, which would otherwise see the first render's values.
   */
  const cut = useRef<{ job: Job | null; plans: Plan[]; delivery: EditDelivery | null; edits: CaptionEdits }>({ job: null, plans: [], delivery: null, edits: NO_EDITS });
  useEffect(() => {
    cut.current = { job, plans, delivery, edits };
  }, [job, plans, delivery, edits]);

  // The brief is saved as it's typed, a moment after the last change (or straight away on leaving the page).
  const briefTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingBrief = useRef<BriefState | null>(null);
  const flushBrief = () => {
    if (briefTimer.current) clearTimeout(briefTimer.current);
    briefTimer.current = null;
    const b = pendingBrief.current;
    pendingBrief.current = null;
    if (b) persist({ stage: "brief", brief: b, ...cut.current });
  };
  const briefChanged = (b: BriefState) => {
    pendingBrief.current = b;
    if (briefTimer.current) clearTimeout(briefTimer.current);
    briefTimer.current = setTimeout(flushBrief, 400);
  };
  useEffect(
    () => () => {
      flushBrief();
      flushWords();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Start fetching the speech model while the brief is filled in, so it's ready
  // (or nearly) by the time the footage needs it. Skipped on data-saver connections.
  useEffect(() => {
    if (!view.enabled) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!saveData) loadSpeechModel().catch(() => {}); // a failure resurfaces, with its message, when the job starts
  }, [view.enabled]);

  // Plans and files are kept with the project, but reading the footage isn't. Warn before closing the tab mid-read.
  useEffect(() => {
    if (stage !== "working") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [stage]);

  async function start(s: BriefState) {
    pendingBrief.current = null;
    flushBrief();
    // Save the new brief, and keep the cut this project already has. This used to write
    // nulls here, before a single frame had been read, so a run that failed part-way
    // (a graphics card dropping out, the tab closing mid-read) took the previous plan
    // and files with it and left nothing in their place. The new plan replaces them
    // where it lands, below, once there is something to replace them with.
    persist({ stage: "brief", brief: s, ...cut.current });
    setBriefState(s);
    rememberFolder(usableFolder(s.originalFolder));
    setError(null);
    setStage("working");
    let stopProgress = () => {};
    try {
      const entries = [
        ...s.rows.map((r, i) => ({ id: `s${i + 1}`, file: r.file, role: (s.brief.source === "package" ? "package" : "clip") as SourceInfo["role"], row: r })),
        ...(s.reporterFile ? [{ id: `s${s.rows.length + 1}`, file: s.reporterFile, role: (s.brief.reporter === "recap_video" ? "recap" : "voiceover") as SourceInfo["role"], row: null }] : []),
      ];
      entries.forEach((e) => checkFileSize(e.file)); // before any work, not after the first file is read

      // The aired video dropped on the story page was already transcribed there.
      const known = new Map(entries.map((e) => [e.id, heldWords(e.file)]));
      const needModel = entries.some((e) => !known.get(e.id));

      // Start (or join) the model download now, so it runs while the footage is read
      // instead of after. Progress comes from whichever load started it (usually the
      // one on page open).
      let modelPct: number | null = 0;
      stopProgress = onModelProgress((p: DownloadProgress) => {
        modelPct = p.total ? Math.round((p.loaded / p.total) * 100) : null;
        setWork((wk) => (wk.step === "model" ? { ...wk, pct: modelPct } : wk));
      });
      const model = needModel ? loadSpeechModel() : Promise.resolve();
      model.catch(() => {}); // a failure is reported where it's awaited below

      const sources: SourceInfo[] = [];
      const audio = new Map<string, Float32Array>();
      const analyses = new Map<string, SourceAnalysis>();
      for (const [k, e] of entries.entries()) {
        setWork({ step: "read", detail: `${e.file.name} (${k + 1} of ${entries.length})`, pct: null });
        const isVideo = e.role !== "voiceover";
        const pr = isVideo ? await probe(e.file) : null;
        const { samples, channels } = await decodeAudio(e.file);
        // The package, a recap and a voiceover must have speech; B-roll clips may be silent.
        if (e.role !== "clip" && isSilent(samples)) throw new MediaError(silentMessage(e.file.name));
        audio.set(e.id, samples);
        const [w, h] = (e.row?.res ?? `${pr?.width ?? 1920}x${pr?.height ?? 1080}`).split("x").map(Number);
        // The brief's frame rate for package and clips (filled in from the file). For the reporter's
        // recording, read it from the file (a phone records 30, not 29.97), even when only its sound
        // is used; a sound-only file takes the package's rate.
        const fps = e.row ? Number(e.row.fps) : ((await detectFps(e.file)) ?? sources[0]?.fps ?? 29.97);
        sources.push({
          id: e.id,
          role: e.role,
          originalName: e.row?.originalName.trim() || e.file.name,
          originalFolder: s.originalFolder,
          width: w,
          height: h,
          fps,
          duration: pr?.duration ?? samples.length / 16000,
          hasVideo: Boolean(pr?.hasVideo),
          audioRate: 48000,
          audioChannels: Math.max(1, Math.min(2, channels)),
        });
        analyses.set(e.id, { sourceId: e.id, words: [], env: envelopeOf(samples), shots: [] });
      }

      if (entries.every((e) => isSilent(audio.get(e.id)!))) throw new MediaError(entries.length === 1 ? silentMessage(entries[0].file.name) : "None of these files has sound. Screen recordings on a Mac don't record sound unless you turn it on, so download the videos from Mimir instead.");

      if (needModel) {
        setWork({ step: "model", detail: "About 250 MB, kept by the browser after the first time", pct: modelPct });
        await model;
      }
      stopProgress();

      const thumbs: Record<string, string> = {};
      const words: Record<string, Word[]> = {};
      const shots: (Shot & { frame?: string; sameAs?: string })[] = [];
      for (const [k, e] of entries.entries()) {
        const src = sources[k];
        const already = known.get(e.id);
        let heard = already ? 1 : 0;
        let seen = src.hasVideo ? 0 : 1;
        // The device is worth saying: the processor path is several times slower than the graphics card,
        // and until now there was no way to tell which one a long job was using.
        const show = () => {
          const on = deviceNote(speechDevice());
          setWork({ step: "listen", detail: `${e.file.name} (${k + 1} of ${entries.length}${on ? `, ${on}` : ""})`, pct: Math.round(((heard + seen) / 2) * 100) });
        };
        show();
        const [w, found] = await Promise.all([
          already
            ? Promise.resolve(already)
            : transcribeWords(audio.get(e.id)!, analyses.get(e.id)!.env, (d, t) => {
                heard = t ? d / t : 1;
                show();
              }),
          src.hasVideo
            ? detectShots(e.file, e.id, src.duration, (f) => {
                if (Math.round(f * 50) !== Math.round(seen * 50)) {
                  seen = f;
                  show();
                }
              })
            : Promise.resolve([] as FramedShot[]),
        ]);
        words[e.id] = w;
        found.forEach(({ frame, sameAs, ...x }) => {
          thumbs[x.id] = frame;
          // A repeat of an earlier picture goes to the model as a pointer, not a second image.
          shots.push(sameAs ? { ...x, sameAs } : { ...x, frame });
        });
        analyses.set(e.id, { ...analyses.get(e.id)!, words: w, shots: found });
      }

      // Nothing to quote means nothing to plan: say so here instead of failing at the plan.
      if (!Object.values(words).some((w) => w.length)) throw new MediaError("Couldn't hear any speech in the footage. Check that the video has its sound, then try again.");

      // The station's confirmed style profile (set on /login) goes to the planner; cut timing and gaps are the same for every reel.
      const taste = loadTaste();
      const input: PlanInput = { brief: s.brief, ...(taste ? { station: taste } : {}), sources, words, shots };
      const next: Job = { input, analyses, sources: new Map(sources.map((x) => [x.id, x])), files: new Map(entries.map((e) => [e.id, e.file])), thumbs };
      setWork({ step: "plan", detail: "Claude thinks it through first, then writes the beats. Usually 1 to 3 minutes.", pct: null });
      const r = await onPlan(input, (n) => setWork({ step: "plan", detail: `Writing the plan: ${n} beat${n === 1 ? "" : "s"} so far`, pct: null }));
      if (!r.ok) throw new Error(errorMessage(r));
      setRemaining(r.data.remaining);
      setWork({ step: "check", detail: "", pct: null });
      const first = [finalize(r.data.plan, next)];
      // Confirmed spellings apply to the new plan; lines edited by hand belonged to the old one.
      const kept = forNewPlan(edits, first[0], plans.at(-1));
      setJob(next);
      setPlans(first);
      setEdits(kept);
      // A new plan is where the old cut goes, now that there is one to put in its place.
      // The files belonged to the plan that was just replaced, so the Files step has
      // nothing to show until this plan is approved.
      setDelivery(null);
      setStage("review");
      persist({ stage: "review", brief: s, job: next, plans: first, delivery: null, edits: kept });
    } catch (err) {
      console.error(err);
      setError(err instanceof MediaError ? err.message : err instanceof Error && err.message ? err.message : "Something went wrong. Try again.");
      setStage("brief");
    } finally {
      stopProgress();
    }
  }

  async function send(feedback: Feedback) {
    if (!job) return;
    setBusy(true);
    setError(null);
    setBusyText("Claude is thinking it through…");
    const r = await onRevise(job.input, plans[plans.length - 1], feedback, (n) => setBusyText(`Writing the new plan: ${n} beat${n === 1 ? "" : "s"} so far`));
    setBusy(false);
    setBusyText("");
    if (!r.ok) return setError(errorMessage(r));
    setRemaining(r.data.remaining);
    const next = finalize(r.data.plan, job);
    const all = [...plans, next];
    // The spellings confirmed so far apply to the new plan too. Lines edited by hand don't:
    // the new plan has its own lines. They are set aside for the Words step to show.
    const kept = forNewPlan(edits, next, plans.at(-1));
    setPlans(all);
    setEdits(kept);
    // The files were built from the plan this one replaces.
    setDelivery(null);
    persist({ stage: "review", brief: briefState, job, plans: all, delivery: null, edits: kept });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /** Crop to fill or show the whole frame: a framing choice, so it changes the current plan directly (and the project keeps it). */
  function setFit(beatN: number, shotIndex: number, fit: ShotFit) {
    if (!job || !plans.length) return;
    const last = plans[plans.length - 1];
    const beats = last.beats.map((b) => (b.n !== beatN ? b : { ...b, video: b.video.map((s, i) => (i === shotIndex ? { ...s, fit, cx_end: fit === "fit" ? null : s.cx_end } : s)) }));
    const all = [...plans.slice(0, -1), { ...last, beats }];
    setPlans(all);
    setDelivery(null); // files built before the framing changed are no longer this plan's
    persist({ stage: "review", brief: briefState, job, plans: all, delivery: null, edits });
  }

  /**
   * The 9:16 crop moved by hand: like the fit, a framing choice, so it changes
   * the current plan directly. A drag can land many times, so it is saved a
   * moment after the last move.
   */
  function setFrame(beatN: number, shotIndex: number, cx: number, cx_end: number | null) {
    if (!job || !plans.length) return;
    const last = plans[plans.length - 1];
    const beats = last.beats.map((b) => (b.n !== beatN ? b : { ...b, video: b.video.map((s, i) => (i === shotIndex ? { ...s, cx, cx_end } : s)) }));
    const all = [...plans.slice(0, -1), { ...last, beats }];
    setPlans(all);
    setDelivery(null); // files built before the framing changed are no longer this plan's
    persistSoon({ stage: "review", brief: briefState, job, plans: all, delivery: null, edits });
  }

  /**
   * A change in the Words step: a spelling, a tick, a caption line. It is an
   * overlay on the plan, so nothing is sent anywhere and the cut can't move.
   * Files built from the old words are cleared, so the Files step never shows
   * captions that differ from what is confirmed here.
   */
  function changeEdits(next: CaptionEdits) {
    setEdits(next);
    setDelivery(null);
    persistSoon({ stage: "words", brief: briefState, job, plans, delivery: null, edits: next });
  }

  /**
   * Builds the files from the approved plan and the confirmed words. All of it is worked out on this computer.
   * First every frame around every clip is read and the cut checked against it (cleanCut), so no clip shows a
   * few frames of another scene and every scene stays up for 15 frames. If the footage can't be read frame by
   * frame, the files are built from the cut as the shot list made it, and the Files step says so.
   */
  async function build() {
    const c = job;
    if (!c || building != null) return;
    const plan = plans[plans.length - 1];
    const sources = sourcesIn(c, briefState.originalFolder);
    const { fps } = sequenceRate(sources);
    let cut = cutOf(plan, c);
    let checked: EditDelivery["checked"] = "frames";
    setBuilding(0);
    try {
      const read = await readScenes(cut, c.files, c.sources, (f) => setBuilding(Math.round(f * 100)));
      cut = cleanCut(cut, read, c.sources, fps).cut;
    } catch (err) {
      console.warn("Build: the cut couldn't be checked frame by frame", err);
      checked = "shots";
    } finally {
      setBuilding(null);
    }
    // One set of captions, made once, for the XML's titles and the preview alike.
    const { captions, warnings, lines } = buildEditedCaptions(plan, cut, c.analyses, fps, edits, { punctuation, corrected: earlierSpellingsOf(plans) });
    // The font goes into the XML's titles and the preview alike, so the preview shows what Premiere will draw.
    const font = captionFontOf(briefState.brief.style);
    // So do the logos, unless this reel has turned them off.
    const logos = reelLogos(logosHere.map((p) => p.logo), briefState.brief.style);
    const logoFolder = stationLogos?.folder ?? "";
    const xml = buildXml({ name: `${briefState.brief.slug || "Reel"} v${plan.version}`, cut, beats: plan.beats, sources, captions, lines, captionStyle: { ...CAPTION_TITLE, font, bold: captionBold(font) }, logos, logoFolder });
    const d: EditDelivery = { version: plan.version, at: new Date(), cut, captions, warnings, xml, font, logos, logoFolder, checked };
    setDelivery(d);
    setStage("delivery");
    persist({ stage: "delivery", brief: briefState, job: c, plans, delivery: d, edits });
    window.scrollTo({ top: 0 });
  }

  /**
   * The folder with the originals, set or corrected on the Files step. Only the
   * XML depends on it, so only the XML is rebuilt: same cut, same captions, no
   * new plan and no preview render. Before this, a folder left blank in the
   * brief could only be fixed by starting a new cut.
   */
  function changeFolder(raw: string) {
    const c = job;
    const plan = delivery && plans.find((p) => p.version === delivery.version);
    if (!c || !delivery || !plan) return;
    const folder = cleanFolder(raw, [...c.sources.values()].map((x) => x.originalName));
    const brief = { ...briefState, originalFolder: folder };
    const xml = buildXml({ name: `${brief.brief.slug || "Reel"} v${plan.version}`, cut: delivery.cut, beats: plan.beats, sources: sourcesIn(c, folder), captions: delivery.captions, lines: captionLines(plan, edits), captionStyle: { ...CAPTION_TITLE, font: delivery.font ?? CAPTION_TITLE.font, bold: captionBold(delivery.font ?? CAPTION_TITLE.font) }, logos: delivery.logos, logoFolder: delivery.logoFolder });
    const d: EditDelivery = { ...delivery, xml };
    setBriefState(brief);
    setDelivery(d);
    rememberFolder(usableFolder(folder));
    persist({ stage: "delivery", brief, job: c, plans, delivery: d, edits });
  }

  /**
   * The station's logos on or off for this reel, all together, from Plan review. It's a look
   * choice like the font, so no new plan; files already made had the old
   * choice, so they're cleared, as when a shot's framing changes.
   */
  function setLogoOn(on: boolean) {
    const style = { ...briefState.brief.style };
    delete style.logo;
    if (!on) style.logo = false;
    const brief = { ...briefState, brief: { ...briefState.brief, style } };
    setBriefState(brief);
    setDelivery(null);
    persist({ stage: "review", brief, job, plans, delivery: null, edits });
  }

  /**
   * Back to a step already reached, keeping everything: every plan version, the
   * notes that produced each one, and the delivery. A journalist who has the
   * files still wants to read what they asked for, and before this the only way
   * off the Files step was "Start a new cut", which throws all of that away.
   */
  function goTo(to: EditSession["stage"]) {
    setError(null);
    setStage(to);
    persist({ stage: to, brief: briefState, job, plans, delivery, edits });
    window.scrollTo({ top: 0 });
  }

  /** Back to the brief, footage kept, for a different cut. The plans and files for this one are cleared. */
  function startOver() {
    if (!window.confirm("Start a new cut? This plan and its files are cleared from the project. The footage stays in the brief.")) return;
    setJob(null);
    setPlans([]);
    setDelivery(null);
    setEdits(NO_EDITS);
    setError(null);
    setStage("brief");
    persist({ stage: "brief", brief: briefState, job: null, plans: [], delivery: null, edits: NO_EDITS });
    window.scrollTo({ top: 0 });
  }

  const header = (
    <PageHeader eyebrow="Versioning skill" title="Edit" subtitle="Add the package or clips. Review a plan of soundbites, shots and timings, then get a Premiere timeline, captions and a preview. The footage never leaves this computer." />
  );
  const sourceList = useMemo(() => (job ? [...job.sources.values()] : []), [job]);
  const latest = plans.at(-1);
  // The Words step shows the real cards, so it needs the real cut. It depends on the plan and the footage only.
  const wordsCut = useMemo(() => (stage === "words" && job && latest ? cutOf(latest, job) : null), [stage, job, latest]);
  const earlierSpellings = useMemo(() => earlierSpellingsOf(plans), [plans]);
  // What each plan leaves out of the footage, for the plan review. Worked out here, from the transcript and the cut.
  const omitted = useMemo(() => (stage === "review" && job ? leftOutOf(plans, job) : undefined), [stage, job, plans]);
  const fileNames = useMemo(() => Object.fromEntries(sourceList.map((x) => [x.id, x.originalName])), [sourceList]);
  // One array for as long as the files and the logos stay the same: the preview starts over whenever it changes.
  const placedLogos = delivery?.logos;
  const deliveryLogos = useMemo(
    () =>
      (placedLogos ?? []).flatMap((placement) => {
        const here = logosHere.find((p) => p.logo.id === placement.id);
        return here ? [{ blob: here.image.blob, placement }] : [];
      }),
    [placedLogos, logosHere],
  );
  const sourceSizes = useMemo(() => Object.fromEntries(sourceList.filter((x) => x.hasVideo && x.width > 0 && x.height > 0).map((x) => [x.id, { width: x.width, height: x.height }])), [sourceList]);

  if (!view.enabled) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <div data-testid="edit-disabled">
          <EmptyState title="Edit isn't set up yet">It turns on once the Parley API key is added.</EmptyState>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6" {...(stage === "review" || stage === "words" || stage === "delivery" ? { "data-wide": true } : {})}>
      {header}
      <div className="flex flex-wrap items-center justify-between gap-2">
      <ol className="flex flex-wrap gap-2 text-sm" aria-label="Steps">
        {(
          [
            ["brief", "Brief"],
            ["review", "Plan review"],
            ["words", "Words"],
            ["delivery", "Files"],
          ] as const
        ).map(([k, label], i) => {
          const order = { brief: 0, working: 0, review: 1, words: 2, delivery: 3 }[stage];
          const done = i < order;
          const current = i === order;
          // A step already reached can be clicked back to, so the plan and its notes stay
          // readable after the files are made. The brief deliberately isn't one of them:
          // planning again from there clears the plans, which belongs behind the warning
          // on "Start a new cut" rather than a quiet click up here.
          // The words can be reopened once files exist: they were confirmed for this plan. Before that,
          // the way to them is approving the plan.
          const canGo = !current && stage !== "working" && !busy && (k === "review" ? plans.length > 0 && Boolean(job) : k === "words" ? Boolean(delivery) && Boolean(job) && plans.length > 0 : k === "delivery" ? Boolean(delivery) : false);
          const look = `inline-flex items-center gap-2 rounded-full px-3 py-1 font-semibold ${current ? "bg-blue-soft text-blue-ink" : done ? "text-green" : "text-ink-3"}`;
          const face = (
            <>
              {done ? <Check aria-hidden size={14} /> : <span className="tabular-nums">{i + 1}</span>}
              {label}
            </>
          );
          return (
            <li key={k} aria-current={current ? "step" : undefined}>
              {canGo ? (
                <button type="button" onClick={() => goTo(k)} data-testid={`edit-step-${k}`} title={k === "review" ? "Back to the plan and your notes" : k === "words" ? "Back to the captions and spellings" : "Back to the files"} className={`${look} transition-colors duration-200 hover:bg-surface-2`}>
                  {face}
                </button>
              ) : (
                <span className={look}>{face}</span>
              )}
            </li>
          );
        })}
      </ol>
        {(stage === "review" || stage === "words" || stage === "delivery") && (
          <button type="button" onClick={startOver} disabled={busy} data-testid="edit-start-over" className={`${btn.base} ${btn.ghost} min-h-9 text-sm`}>
            <RotateCcw aria-hidden size={14} />
            Start a new cut
          </button>
        )}
      </div>

      {error && (
        <Notice tone="red" role="alert">
          {error}
        </Notice>
      )}

      {stage === "brief" && <BriefForm initial={briefState} onSubmit={start} onChange={briefChanged} remaining={remaining} folderFromLast={Boolean(lastFolder)} />}

      {stage === "working" && (
        <section aria-live="polite" className="flex flex-col gap-3 rounded-2xl bg-surface p-5" data-testid="edit-working">
          <ol className="flex flex-col gap-3">
            {STEPS.map((st, i) => {
              const at = STEPS.findIndex((x) => x.key === work.step);
              const state = i < at ? "done" : i === at ? "active" : "todo";
              return (
                <li key={st.key} className={`grid grid-cols-[1.25rem_minmax(0,1fr)] gap-3 ${state === "todo" ? "text-ink-3" : ""}`}>
                  {state === "done" ? <Check aria-hidden size={18} className="mt-0.5 text-green" /> : state === "active" ? <LoaderCircle aria-hidden size={18} className="mt-0.5 animate-spin text-blue" /> : <span aria-hidden className="mt-1 size-3.5 rounded-full border-2 border-line-strong" />}
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className={state === "active" ? "font-semibold" : ""}>{st.label}</span>
                    {state === "active" && work.detail && <span className="text-sm text-ink-2">{work.detail}</span>}
                    {state === "active" && work.pct != null && (
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={work.pct} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full bg-blue transition-[width] duration-200" style={{ width: `${work.pct}%` }} />
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="text-xs text-ink-2">Keep this tab open. The footage is being read on this computer.</p>
        </section>
      )}

      {stage === "review" && job && (
        <PlanReview key={plans.length} plans={plans} thumbs={job.thumbs} busy={busy} busyText={busyText} onSend={send} onApprove={() => goTo("words")} remaining={remaining} onSetFit={setFit} onSetFrame={setFrame} sizes={sourceSizes} handEdits={latest ? handEdits(latest, edits) : 0} leftOut={omitted} files={fileNames} logos={logosHere.length ? { items: logosHere.map((p) => ({ src: p.image.url, placement: p.logo })), on: briefState.brief.style?.logo !== false, onToggle: setLogoOn } : null} />
      )}

      {stage === "words" && job && latest && wordsCut && (
        <WordsReview plan={latest} cut={wordsCut} analyses={job.analyses} fps={sequenceRate(sourceList).fps} edits={edits} onEdits={changeEdits} onBuild={build} building={building} onBack={() => goTo("review")} punctuation={punctuation} corrected={earlierSpellings} />
      )}

      {/* The preview draws the logos, so it waits the moment it takes to read them. */}
      {stage === "delivery" && delivery && job && stationLogos !== undefined && (
        <Delivery
          slug={briefState.brief.slug}
          version={delivery.version}
          approvedAt={delivery.at}
          cut={delivery.cut}
          captions={delivery.captions}
          warnings={delivery.warnings}
          xml={delivery.xml}
          sources={sourceList}
          files={job.files}
          folder={briefState.originalFolder}
          onFolder={changeFolder}
          font={delivery.font}
          logos={deliveryLogos}
          checked={delivery.checked}
        />
      )}
    </div>
  );
}
