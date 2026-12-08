"use client";
import { Check, LoaderCircle, MessageSquarePlus, TriangleAlert, Info } from "lucide-react";
import { useMemo, useState } from "react";
import { canReframe, cropImageStyle, cropWindow } from "@/lib/edit/framing";
import type { LeftOut as LeftOutData } from "@/lib/edit/omitted";
import type { Feedback, Plan, PlanBeat, PlanShot, ShotFit } from "@/lib/edit/types";
import { logoBox, LOGO_SPOTS, spotOf, type Logo } from "@/lib/station-logo";
import { btn, Pill } from "../ui";
import { CropEditor } from "./CropEditor";
import { DictationBox } from "./DictationField";
import { askFor, LeftOut } from "./LeftOut";

const fmt = (t: number) => {
  const r = Math.round(t * 10) / 10;
  const m = Math.floor(r / 60);
  const s = (r - m * 60).toFixed(1);
  return `${m}:${s.length < 4 ? `0${s}` : s}`;
};

const KIND_STYLE: Record<string, string> = { SOT: "bg-green-soft text-green", VO: "bg-blue-soft text-blue-ink", CAM: "bg-amber-soft text-amber-ink" };
const KIND_LABEL: Record<string, string> = { SOT: "Soundbite", VO: "Voiceover", CAM: "Reporter on camera" };

function trimSummary(beat: PlanBeat): string {
  const ums = beat.trims.filter((t) => t.kind === "um").length;
  const pauses = beat.trims.filter((t) => t.kind === "pause");
  const parts: string[] = [];
  if (ums) parts.push(`${ums} um${ums === 1 ? "" : "s"}`);
  if (pauses.length) parts.push(`${pauses.length} long pause${pauses.length === 1 ? "" : "s"} (${pauses.reduce((a, t) => a + t.dur, 0).toFixed(1)} s)`);
  return parts.join(", ");
}

export function PlanReview({
  plans,
  thumbs,
  busy,
  busyText = "",
  onSend,
  onApprove,
  remaining,
  onSetFit,
  onSetFrame,
  sizes = {},
  handEdits = 0,
  leftOut,
  files = {},
  logos,
}: {
  plans: Plan[];
  thumbs: Record<string, string>;
  busy: boolean;
  /** Progress while a revision is drafted. */
  busyText?: string;
  onSend: (fb: Feedback) => void;
  onApprove: () => void;
  remaining: number;
  /** Switches one shot between cropped and whole frame, right away and without an AI request. */
  onSetFit?: (beat: number, shot: number, fit: ShotFit) => void;
  /** Moves one shot's 9:16 crop, right away and without an AI request. */
  onSetFrame?: (beat: number, shot: number, cx: number, cx_end: number | null) => void;
  /** Each source's frame size, by source id: the crop is drawn from it. */
  sizes?: Record<string, { width: number; height: number }>;
  /** Caption lines the reviewer changed by hand in the Words step for the current plan. A new plan can't keep them. */
  handEdits?: number;
  /** The speech each plan version leaves out, by version (lib/edit/omitted.ts). */
  leftOut?: Map<number, LeftOutData>;
  /** Each source's file name, by source id. */
  files?: Record<string, string>;
  /** The station's logos, when it has any: shown on the frames while they're on, with one switch to turn them all off for this reel. */
  logos?: { items: { src: string; placement: Logo }[]; on: boolean; onToggle: (on: boolean) => void } | null;
}) {
  const [viewing, setViewing] = useState(plans.length - 1);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [alts, setAlts] = useState<Record<string, boolean>>({});
  // The shot whose crop is being moved, as "version:beat:shot".
  const [cropping, setCropping] = useState<string | null>(null);
  const v = Math.min(viewing, plans.length - 1);
  const p = plans[v];
  const latest = v === plans.length - 1;
  const key = (n: number | "all") => `${p.version}:${n}`;

  // Spellings are no longer sent back for a new plan: they are fixed in the Words step, on this computer, with no AI request.
  const feedback: Feedback = useMemo(
    () => ({
      overall: (notes[`${p.version}:all`] ?? "").trim(),
      beats: p.beats.map((b) => ({ n: b.n, comment: (notes[`${p.version}:${b.n}`] ?? "").trim() })).filter((x) => x.comment),
      names: [],
    }),
    [notes, p],
  );
  const changes = Boolean(feedback.overall || feedback.beats.length);
  const nShots = p.beats.reduce((a, b) => a + b.video.length, 0);
  const omitted = leftOut?.get(p.version);
  /** Adds a left-out soundbite to the overall notes, to ask for it in the next version. */
  const ask = (o: Parameters<typeof askFor>[0]) => {
    const line = askFor(o, Object.keys(files).length > 1 ? (files[o.source] ?? null) : null);
    setNotes((x) => ({ ...x, [key("all")]: [(x[key("all")] ?? "").trim(), line].filter(Boolean).join("\n") }));
  };
  const max = Math.max(p.target_s, Math.ceil(p.duration_s / 5) * 5);

  return (
    <div className="flex flex-col gap-6" data-wide>
      <div className="flex flex-col gap-3">
        {plans.length > 1 && (
          <div role="group" aria-label="Plan versions" className="flex flex-wrap gap-2">
            {plans.map((x, i) => (
              <button key={x.version} type="button" aria-pressed={i === v} onClick={() => setViewing(i)} className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${i === v ? "border-ink bg-surface-2" : "border-line-strong text-ink-2"}`}>
                v{x.version}
                {i === plans.length - 1 ? ", current" : ", changes sent"}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[1.5rem] font-bold tracking-tight">Plan v{p.version}</h2>
          {latest ? <Pill tone="blue">Waiting for your review</Pill> : <Pill>Changes sent</Pill>}
        </div>
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
          <span>
            <b className="text-ink tabular-nums">{p.duration_s.toFixed(1)} s</b> of {p.target_s} s target
          </span>
          <span>
            <b className="text-ink">{p.beats.length}</b> beats
          </span>
          <span>
            <b className="text-ink">{nShots}</b> shots
          </span>
          <span>All audio from the footage</span>
        </p>
        {logos && logos.items.length > 0 && <LogoSwitch logos={logos} first={p.beats[0]?.video[0]} thumbs={thumbs} sizes={sizes} />}
        {p.changed && (
          <div className="flex flex-col gap-1 rounded-2xl bg-green-soft px-4 py-3 text-sm">
            <p className="font-semibold">What changed from v{p.version - 1}</p>
            <p>{p.changed}</p>
            {p.feedback && (
              <p className="border-l-2 border-green pl-3 text-ink-2">
                Your notes: {[...p.feedback.beats.map((b) => `Beat ${b.n}: ${b.comment}`), ...p.feedback.names.map((n) => `Spelling: ${n.name} to ${n.corrected}`), ...(p.feedback.overall ? [`Overall: ${p.feedback.overall}`] : [])].join(" · ")}
              </p>
            )}
          </div>
        )}
        <div className="flex flex-col gap-1" aria-hidden>
          <div className="relative h-8 overflow-hidden rounded-lg bg-surface-2">
            {p.beats.map((b) => (
              <div key={b.n} className={`absolute inset-y-0 grid place-items-center border-r-2 border-bg text-xs font-semibold ${KIND_STYLE[b.audio.kind]}`} style={{ left: `${(b.reel_in / max) * 100}%`, width: `${((b.reel_out - b.reel_in) / max) * 100}%` }}>
                {b.n}
              </div>
            ))}
            <div className="absolute inset-y-0 border-l-2 border-dashed border-ink" style={{ left: `calc(${(p.target_s / max) * 100}% - 1px)` }} />
          </div>
          <div className="flex justify-between text-[0.6875rem] text-ink-3 tabular-nums">
            {Array.from({ length: max / 5 + 1 }, (_, i) => (
              <span key={i}>{i * 5}s</span>
            ))}
          </div>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <ol className="flex flex-col overflow-hidden rounded-2xl bg-surface" aria-label="Script">
            <li className="hidden grid-cols-[4rem_minmax(0,1fr)_minmax(0,1.15fr)] bg-surface-2 text-[0.6875rem] font-bold tracking-[0.08em] text-ink-3 uppercase sm:grid">
              <span className="px-4 py-2">Beat</span>
              <span className="px-4 py-2">Video</span>
              <span className="px-4 py-2">Audio</span>
            </li>
            {p.beats.map((b) => {
              const k = key(b.n);
              const note = notes[k] ?? "";
              return (
                <li key={b.n} className="grid border-t border-line first:border-t-0 sm:grid-cols-[4rem_minmax(0,1fr)_minmax(0,1.15fr)]" data-testid="plan-beat">
                  <div className="flex items-baseline gap-2 px-4 pt-4 sm:flex-col sm:gap-0 sm:pb-4">
                    <span className="text-2xl font-bold">{b.n}</span>
                    <span className="text-xs text-ink-3 tabular-nums">
                      {fmt(b.reel_in)}
                      <span className="sm:hidden"> – </span>
                      <br className="hidden sm:block" />
                      {fmt(b.reel_out)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-3 border-line px-4 py-4 sm:border-r sm:border-dashed">
                    {b.video.map((s, i) => {
                      const size = sizes[s.source];
                      const reframable = Boolean(latest && onSetFrame && s.fit !== "fit" && thumbs[s.shot] && size && canReframe(cropWindow(s.cx, s.zoom, size)));
                      const ck = `${p.version}:${b.n}:${i}`;
                      return (
                        <div key={`${s.shot}-${i}`} className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-3">
                          <div className="relative flex h-[5.75rem] w-[3.25rem] items-center overflow-hidden rounded-md bg-ink">
                            <ShotThumb src={thumbs[s.shot]} shot={s} size={size} />
                            {logos?.on && <LogosOver items={logos.items} />}
                          </div>
                          <div className="min-w-0 text-sm">
                            <p className="text-xs font-semibold text-ink-3">{s.shot}</p>
                            <p className="font-semibold">{s.label}</p>
                            <p className="text-xs text-ink-3 tabular-nums">
                              {fmt(s.src_in)} to {fmt(s.src_out)}
                              {s.fit === "fit" ? " · whole frame" : ""}
                              {s.fit !== "fit" && s.zoom > 1.01 ? " · punch-in" : ""}
                              {s.fit !== "fit" && s.cx_end != null ? " · pan" : ""}
                            </p>
                            {s.framing && <p className="text-xs text-ink-2">{s.framing}</p>}
                            {latest && onSetFit && s.source !== "" && (
                              <button
                                type="button"
                                onClick={() => onSetFit(b.n, i, s.fit === "fit" ? "fill" : "fit")}
                                className="mt-1 min-h-8 rounded-full px-2 text-xs font-semibold text-blue-ink transition-colors duration-200 hover:bg-blue-soft"
                                data-testid="shot-fit"
                              >
                                {s.fit === "fit" ? "Crop to fill" : "Show whole frame"}
                              </button>
                            )}
                            {reframable && cropping !== ck && (
                              <button
                                type="button"
                                onClick={() => setCropping(ck)}
                                className="mt-1 min-h-8 rounded-full px-2 text-xs font-semibold text-blue-ink transition-colors duration-200 hover:bg-blue-soft"
                                data-testid="shot-crop"
                              >
                                Move crop
                              </button>
                            )}
                          </div>
                          {reframable && cropping === ck && (
                            <div className="col-span-2">
                              <CropEditor thumb={thumbs[s.shot]} shot={s} size={size!} onFrame={(cx, cx_end) => onSetFrame!(b.n, i, cx, cx_end)} onDone={() => setCropping(null)} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex flex-col gap-2 px-4 py-4">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      <span className={`rounded px-1.5 py-0.5 text-[0.6875rem] font-bold ${KIND_STYLE[b.audio.kind]}`} title={KIND_LABEL[b.audio.kind]}>
                        {b.audio.kind}
                      </span>
                      {b.audio.speaker}
                    </p>
                    <p className="text-[1.0625rem] leading-relaxed">{b.audio.text}</p>
                    <p className="flex flex-wrap items-center gap-3 text-xs text-ink-3 tabular-nums">
                      <span>
                        {b.audio.source} {fmt(b.audio.src_in)} to {fmt(b.audio.src_out)}
                      </span>
                      {b.audio.verified ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-green">
                          <Check aria-hidden size={14} /> Matches transcript
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-ink">
                          <TriangleAlert aria-hidden size={14} /> Not found in transcript
                        </span>
                      )}
                    </p>
                    {b.trims.length > 0 && <p className="text-sm text-ink-2">Taken out: {trimSummary(b)}. The cut is hidden with a punch-in or B-roll.</p>}
                    {b.note && <p className="text-sm text-ink-2">{b.note}</p>}
                  </div>
                  <div className="flex flex-col gap-2 px-4 pb-4 sm:col-span-2 sm:col-start-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {latest && (
                        <button type="button" aria-expanded={Boolean(open[k])} onClick={() => setOpen((o) => ({ ...o, [k]: !o[k] }))} className={`${btn.base} ${btn.secondary} min-h-9 px-3 text-sm`}>
                          <MessageSquarePlus aria-hidden size={16} /> {note ? "Edit note" : "Add a note"}
                        </button>
                      )}
                      {b.alternates.length > 0 && (
                        <button type="button" aria-expanded={Boolean(alts[k])} onClick={() => setAlts((o) => ({ ...o, [k]: !o[k] }))} className={`${btn.base} ${btn.secondary} min-h-9 px-3 text-sm`}>
                          Other options ({b.alternates.length})
                        </button>
                      )}
                      {note && !open[k] && <span className="rounded-full bg-blue-soft px-2.5 py-0.5 text-xs font-semibold text-blue-ink">Note: {note.length > 60 ? `${note.slice(0, 58)}…` : note}</span>}
                    </div>
                    {latest && open[k] && <DictationBox id={`note-${k}`} aria-label={`Note on beat ${b.n}`} value={note} onChange={(val) => setNotes((x) => ({ ...x, [k]: val }))} placeholder="What should change in this beat?" />}
                    {alts[k] && (
                      <div className="flex flex-col gap-3 rounded-xl bg-bg p-3">
                        {b.alternates.map((a, i) => (
                          <div key={i} className="flex flex-col gap-1 border-line text-sm [&+&]:border-t [&+&]:pt-3">
                            <p className="flex flex-wrap items-center gap-2 font-semibold">
                              <span className={`rounded px-1.5 py-0.5 text-[0.6875rem] font-bold ${KIND_STYLE[a.kind]}`}>{a.kind}</span>
                              {a.speaker}
                              <span className="text-xs font-normal text-ink-3 tabular-nums">
                                {a.source} {fmt(a.src_in)} to {fmt(a.src_out)}
                              </span>
                            </p>
                            <p>{a.text}</p>
                            <p className="text-xs text-ink-2">Not used: {a.why_not}</p>
                            {latest && (
                              <button
                                type="button"
                                className={`${btn.base} ${btn.ghost} min-h-9 self-start px-2 text-sm`}
                                onClick={() => {
                                  setNotes((x) => ({ ...x, [k]: `${x[k] ? `${x[k]}\n` : ""}Use this instead: "${a.text}" (${a.source} ${fmt(a.src_in)})` }));
                                  setOpen((o) => ({ ...o, [k]: true }));
                                }}
                              >
                                Ask for this instead
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {omitted && omitted.spokenS > 0 && <LeftOut key={p.version} data={omitted} files={files} onAsk={latest ? ask : undefined} />}
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6" aria-label="Review">
          {p.why.length > 0 && (
            <section className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
              <h3 className="font-semibold">Why this order</h3>
              <ul className="list-disc pl-5 text-sm">
                {p.why.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </section>
          )}
          {p.checks.length > 0 && (
            <section className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
              <h3 className="font-semibold">Checks</h3>
              <ul className="flex flex-col gap-2 text-sm">
                {p.checks.map((c, i) => (
                  <li key={i} className="grid grid-cols-[1.125rem_minmax(0,1fr)] gap-2">
                    {c.level === "ok" ? <Check aria-hidden size={16} className="mt-0.5 text-green" /> : c.level === "warn" ? <TriangleAlert aria-hidden size={16} className="mt-0.5 text-amber-ink" /> : <Info aria-hidden size={16} className="mt-0.5 text-ink-3" />}
                    <span>{c.text}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {latest && (
            <section className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
              <label htmlFor={`overall-${p.version}`} className="text-sm font-semibold">
                Overall notes <span className="font-normal text-ink-2">(optional)</span>
              </label>
              <DictationBox id={`overall-${p.version}`} value={notes[`${p.version}:all`] ?? ""} onChange={(val) => setNotes((x) => ({ ...x, [`${p.version}:all`]: val }))} placeholder="Anything that applies to the whole plan" />
              <button
                type="button"
                data-testid="plan-decide"
                disabled={busy || (changes && remaining === 0)}
                onClick={() => (changes ? onSend(feedback) : onApprove())}
                className={`${btn.base} ${btn.primary} w-full`}
              >
                {busy && <LoaderCircle aria-hidden size={18} className="animate-spin" />}
                {busy && busyText ? busyText : changes ? "Send changes" : "Approve plan"}
              </button>
              <p className="text-xs text-ink-2">
                {changes
                  ? "Your notes go back to Claude, and a new version comes back for review."
                  : "Approving settles the edit: the soundbites, the shots and the timing. Next you check the words, the names and spellings, and then the files are built."}
              </p>
              {changes && handEdits > 0 && (
                <p className="rounded-xl bg-amber-soft px-3 py-2 text-xs text-amber-ink" data-testid="plan-hand-edits">
                  You changed {handEdits} caption line{handEdits === 1 ? "" : "s"} by hand in the Words step. A new plan writes its own lines, so {handEdits === 1 ? "that edit" : "those edits"} won&apos;t carry over. Your name spellings will.
                </p>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

/** The station's logos over a frame, where the reel will have them. */
function LogosOver({ items }: { items: { src: string; placement: Logo }[] }) {
  const pct = (v: number) => `${v * 100}%`;
  return items.map(({ src, placement }) => {
    const b = logoBox(placement);
    // eslint-disable-next-line @next/next/no-img-element -- the station's own logo, a local blob URL
    return <img key={placement.id} src={src} alt="" aria-hidden className="pointer-events-none absolute max-w-none" style={{ left: pct(b.left), top: pct(b.top), width: pct(b.width), height: pct(b.height), opacity: placement.opacity }} data-testid="plan-logo-over" />;
  });
}

/** The one switch for the station's logos on this reel, beside the reel's first frame with them on it. */
function LogoSwitch({ logos, first, thumbs, sizes }: { logos: NonNullable<Parameters<typeof PlanReview>[0]["logos"]>; first?: PlanShot; thumbs: Record<string, string>; sizes: Record<string, { width: number; height: number }> }) {
  const many = logos.items.length > 1;
  const one = logos.items[0].placement;
  const spot = spotOf(one);
  const where = spot ? LOGO_SPOTS[spot].toLowerCase() : "where your station placed it";
  return (
    <div className="flex items-start gap-4 rounded-2xl bg-surface p-4" data-testid="plan-logo">
      <div className="relative flex aspect-[9/16] w-20 shrink-0 items-center overflow-hidden rounded-lg bg-ink">
        {first && <ShotThumb src={thumbs[first.shot]} shot={first} size={sizes[first.source]} />}
        {logos.on && <LogosOver items={logos.items} />}
      </div>
      <div className="flex min-w-0 flex-col gap-2 text-sm">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
          <button
            type="button"
            role="switch"
            aria-checked={logos.on}
            onClick={() => logos.onToggle(!logos.on)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${logos.on ? "bg-blue" : "bg-line-strong"}`}
            data-testid="plan-logo-switch"
          >
            <span aria-hidden className={`inline-block size-5 rounded-full bg-white shadow transition-transform duration-200 ${logos.on ? "translate-x-5.5" : "translate-x-0.5"}`} />
          </button>
          {many ? "Station logos on this reel" : "Station logo on this reel"}
        </label>
        <p className="text-ink-2">
          {logos.on
            ? many
              ? `On: all ${logos.items.length}, where your station placed them, in the preview and the Premiere XML. Turn them off if the footage already shows your logo.`
              : `On: ${where}, at ${Math.round(one.opacity * 100)}% opacity, in the preview and the Premiere XML. Turn it off if the footage already shows your logo.`
            : `Off for this reel. The preview and the Premiere XML leave ${many ? "them" : "it"} out.`}{" "}
          {many ? "Their places and sizes are" : "Its place and size are"} set on the Station style page.
        </p>
      </div>
    </div>
  );
}

/**
 * A shot as the vertical video will show it. A cropped shot is drawn from the
 * same arithmetic as the XML (lib/edit/framing.ts), zoom included. Without the
 * source's size it falls back to the old CSS position, which is close but not exact.
 */
function ShotThumb({ src, shot, size }: { src?: string; shot: PlanShot; size?: { width: number; height: number } }) {
  if (!src) return null;
  if (shot.fit === "fit") {
    // eslint-disable-next-line @next/next/no-img-element -- local frame from the journalist's own file
    return <img src={src} alt={shot.label} className="w-full object-contain" />;
  }
  if (!size) {
    // eslint-disable-next-line @next/next/no-img-element -- local frame from the journalist's own file
    return <img src={src} alt={shot.label} className="size-full object-cover" style={{ objectPosition: `${Math.round(shot.cx * 100)}% 50%` }} />;
  }
  // eslint-disable-next-line @next/next/no-img-element -- local frame from the journalist's own file
  return <img src={src} alt={shot.label} className="absolute max-w-none" style={cropImageStyle(cropWindow(shot.cx, shot.zoom, size))} data-testid="shot-thumb" />;
}
