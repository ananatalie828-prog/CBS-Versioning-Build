"use client";
import { ArrowLeft, Check, RotateCcw, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import type { Cut } from "@/lib/edit/cut";
import { suspectWordChecks } from "@/lib/edit/segments";
import type { Caption, Plan, SourceAnalysis } from "@/lib/edit/types";
import { buildEditedCaptions, isEdited, nameStates, planLines, resetLine, setLine, setName, type CaptionEdits } from "@/lib/edit/words";
import { CAPTION_FONTS, fontStack, type CaptionPunctuation } from "@/lib/station-taste";
import { Radio } from "../StationSetup";
import { btn, Pill } from "../ui";

const fmt = (t: number) => {
  const r = Math.round(t * 10) / 10;
  const m = Math.floor(r / 60);
  const s = (r - m * 60).toFixed(1);
  return `${m}:${s.length < 4 ? `0${s}` : s}`;
};

const KIND_STYLE: Record<string, string> = { SOT: "bg-green-soft text-green", VO: "bg-blue-soft text-blue-ink", CAM: "bg-amber-soft text-amber-ink" };
const quoted = (words: string[]) => words.map((w) => `"${w}"`).join(", ");

/**
 * One beat's line as free text. While it has focus it shows exactly what was
 * typed: the confirmed spellings are applied to every line, and applying them
 * keystroke by keystroke would rewrite a word half-typed ("Jon" on the way to
 * "Jones" when Jon is corrected to John) and throw the cursor to the end. The
 * cards underneath still follow every keystroke. On leaving the box it shows
 * the line as the captions will have it.
 */
function LineEditor({ beat, line, onChange }: { beat: number; line: string; onChange: (typed: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? line;
  return (
    <textarea
      aria-label={`Caption words for beat ${beat}`}
      value={value}
      onFocus={() => setDraft(line)}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(e.target.value);
      }}
      rows={Math.max(2, Math.ceil(value.length / 64))}
      className="w-full min-w-0 resize-y rounded-xl border border-line-strong bg-bg px-3 py-2 text-[1.0625rem] leading-relaxed focus:border-blue focus:outline-none"
      data-testid="words-line"
    />
  );
}

/**
 * Step 3: the words. The plan review settled the edit (which soundbites, which
 * shots, the timing); this settles what the captions say. Nothing here calls the
 * model or touches the cut: a spelling or a comma changes the captions on this
 * computer, straight away.
 *
 * The reviewer edits each beat's line, not its cards. The cards under the line
 * are the real ones, re-split and re-timed as they type, so what they see is
 * what the SRT, the preview and the XML titles will say.
 */
export function WordsReview({
  plan,
  cut,
  analyses,
  fps,
  edits,
  onEdits,
  onBuild,
  onBack,
  punctuation,
  corrected,
  font,
  onFont,
}: {
  plan: Plan;
  /** The cut this plan makes. Caption edits never change it. */
  cut: Cut;
  analyses: Map<string, SourceAnalysis>;
  fps: number;
  edits: CaptionEdits;
  onEdits: (next: CaptionEdits) => void;
  /** Builds the files from the plan and these words. */
  onBuild: () => void;
  /** Back to the plan review, for a change that needs a new plan. */
  onBack: () => void;
  punctuation: CaptionPunctuation;
  /** Spellings corrected in earlier plan rounds: they won't match the transcript, and that's expected. */
  corrected: string[];
  /** The captions' font, from CAPTION_FONTS. The cards below are shown in it. */
  font: string;
  /** Changes the font. Like a word, it changes the files and not the plan. */
  onFont: (font: string) => void;
}) {
  const built = useMemo(() => buildEditedCaptions(plan, cut, analyses, fps, edits, { punctuation, corrected }), [plan, cut, analyses, fps, edits, punctuation, corrected]);
  const asPlanned = useMemo(() => planLines(plan, edits), [plan, edits]);
  // Words the speech model may have written into a pause (lib/edit/segments.ts), by beat.
  const suspects = useMemo(() => new Map(plan.beats.map((b) => [b.n, suspectWordChecks([b], analyses).map((c) => c.text.replace(/^Beat \d+: /, ""))])), [plan, analyses]);
  const cards = useMemo(() => {
    const by = new Map<number, Caption[]>();
    for (const c of built.captions) if (c.beat != null) by.set(c.beat, [...(by.get(c.beat) ?? []), c]);
    return by;
  }, [built]);
  const unmatched = new Map(built.unmatched.map((u) => [u.beat, u.words]));

  const names = nameStates(plan, edits);
  const left = names.filter((s) => !s.ok).length;
  const edited = plan.beats.filter((b) => isEdited(plan, edits, b.n)).length;
  const flags = plan.beats.flatMap((b) => [
    ...(unmatched.get(b.n)?.length ? [{ n: b.n, text: `${quoted(unmatched.get(b.n)!)} ${unmatched.get(b.n)!.length === 1 ? "isn't" : "aren't"} in the transcript` }] : []),
    ...(suspects.get(b.n)?.length ? [{ n: b.n, text: "the transcript may have words nobody said" }] : []),
    ...(!(cards.get(b.n)?.length ?? 0) ? [{ n: b.n, text: "no captions" }] : []),
  ]);
  const clear = left === 0 && flags.length === 0;
  const dropped = edits.dropped;

  return (
    <div className="flex flex-col gap-6" data-wide data-testid="edit-words">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[1.5rem] font-bold tracking-tight">Words</h2>
          {clear ? <Pill tone="green">Nothing flagged</Pill> : <Pill tone="blue">Check the captions</Pill>}
        </div>
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
          <span>
            From plan <b className="text-ink">v{plan.version}</b>
          </span>
          <span>
            <b className="text-ink">{built.captions.length}</b> captions
          </span>
          {edited > 0 && (
            <span>
              <b className="text-ink">{edited}</b> line{edited === 1 ? "" : "s"} edited by hand
            </span>
          )}
          <span>The edit is settled. Changes here are instant and use no AI request.</span>
        </p>
      </div>

      {dropped && dropped.lines.length > 0 && (
        <div role="status" className="flex flex-col gap-2 rounded-xl bg-blue-soft px-3.5 py-3 text-sm text-blue-ink" data-testid="words-dropped">
          <p>
            <b>
              Your hand edits from plan v{dropped.version} did not carry over to v{plan.version}.
            </b>{" "}
            A new plan writes its own lines, and a beat number can mean a different soundbite now, so {dropped.lines.length === 1 ? "this line was" : "these lines were"} left behind. Your name spellings were applied again.
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {dropped.lines.map((l) => (
              <li key={l.n}>
                Beat {l.n} in v{dropped.version}: &quot;{l.text}&quot;
              </li>
            ))}
          </ul>
          <button type="button" className="self-start font-semibold underline" onClick={() => onEdits({ ...edits, dropped: null })}>
            Got it
          </button>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <p className="rounded-xl bg-amber-soft px-3.5 py-2.5 text-sm text-amber-ink" data-testid="words-advice">
            Changing more than spelling or punctuation can shift the caption timing, and can put words on screen that were not said in the video. Fix spelling and grammar here. For anything that changes the meaning,{" "}
            <button type="button" className="font-semibold underline" onClick={onBack}>
              go back and revise the plan
            </button>
            .
          </p>
          <ol className="flex flex-col overflow-hidden rounded-2xl bg-surface" aria-label="Captions by beat">
            {plan.beats.map((b) => {
              const line = built.lines[b.n] ?? "";
              const own = isEdited(plan, edits, b.n);
              const bc = cut.beats.find((x) => x.n === b.n);
              const list = cards.get(b.n) ?? [];
              const miss = unmatched.get(b.n) ?? [];
              return (
                <li key={b.n} id={`words-beat-${b.n}`} className="flex scroll-mt-6 flex-col gap-2 border-t border-line px-4 py-4 first:border-t-0" data-testid="words-beat">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-xl font-bold">{b.n}</span>
                    <span className={`rounded px-1.5 py-0.5 text-[0.6875rem] font-bold ${KIND_STYLE[b.audio.kind]}`}>{b.audio.kind}</span>
                    <span className="font-semibold">{b.audio.speaker}</span>
                    {bc && (
                      <span className="text-xs text-ink-3 tabular-nums">
                        {fmt(bc.reel_in)} to {fmt(bc.reel_out)}
                      </span>
                    )}
                    {own && <Pill tone="blue">Edited by hand</Pill>}
                  </div>
                  <LineEditor beat={b.n} line={line} onChange={(typed) => onEdits(setLine(edits, plan, b.n, typed))} />
                  {own && (
                    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-ink-2">
                      <span>The plan has: &quot;{asPlanned[b.n]}&quot;</span>
                      <button type="button" className="inline-flex items-center gap-1 font-semibold text-blue-ink" onClick={() => onEdits(resetLine(edits, plan, b.n))}>
                        <RotateCcw aria-hidden size={12} /> Use the plan&apos;s words
                      </button>
                    </p>
                  )}
                  {list.length > 0 ? (
                    <ul className="flex flex-wrap gap-1.5" aria-label={`Caption cards for beat ${b.n}`}>
                      {list.map((c, i) => (
                        <li key={i} className="rounded-lg bg-surface-2 px-2 py-1 text-sm" style={{ fontFamily: fontStack(font) }} data-testid="words-card">
                          <span className="mr-1.5 text-[0.6875rem] text-ink-3 tabular-nums">{fmt(c.in)}</span>
                          {c.text}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm font-semibold text-amber-ink">No captions for this beat.</p>
                  )}
                  {miss.length > 0 && (
                    <p className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2 text-sm text-amber-ink">
                      <TriangleAlert aria-hidden size={14} className="mt-0.5" />
                      <span>
                        {quoted(miss)} {miss.length === 1 ? "isn't" : "aren't"} in the transcript for this beat, so {miss.length === 1 ? "its" : "their"} timing is estimated from the words around {miss.length === 1 ? "it" : "them"}. Fine for a corrected spelling. If the words are new, check that they were said.
                      </span>
                    </p>
                  )}
                  {(suspects.get(b.n) ?? []).map((t) => (
                    <p key={t} className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2 text-sm text-amber-ink">
                      <TriangleAlert aria-hidden size={14} className="mt-0.5" />
                      <span>{t.charAt(0).toUpperCase() + t.slice(1)}</span>
                    </p>
                  ))}
                </li>
              );
            })}
          </ol>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6" aria-label="Names and checks">
          {names.length > 0 && (
            <section className="flex flex-col gap-3 rounded-2xl bg-surface p-4" data-testid="words-names">
              {/* The files can't be built until every name is ticked, so this section is marked required. */}
              <h3 className="font-semibold">
                Names and spellings{" "}
                <span className="text-red" title="Needed before you can build the files" aria-hidden>
                  *
                </span>
                <span className="sr-only"> (required before you can build the files)</span>
              </h3>
              <p className="text-xs text-ink-2">
                Fix any spelling, or tick it as correct. A change here rewrites every caption that uses the name. Every one has to be ticked before you can build the files. {names.length - left} of {names.length} ticked.
              </p>
              {names.map((st, i) => {
                const n = st.name;
                return (
                  <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1">
                    <input
                      aria-label={`Spelling of ${n.name}`}
                      value={st.value}
                      onChange={(e) => onEdits(setName(edits, n, { to: e.target.value }))}
                      className="min-h-10 w-full min-w-0 rounded-xl border border-line-strong bg-bg px-3 text-[0.9375rem] focus:border-blue focus:outline-none"
                      data-testid="words-name"
                    />
                    <label className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold">
                      <input type="checkbox" checked={st.ok} onChange={(e) => onEdits(setName(edits, n, { ok: e.target.checked }))} className="size-4 accent-[var(--green)]" />
                      Correct
                    </label>
                    <p className="col-span-2 text-xs text-ink-2">
                      {n.heard_as && <span className="font-semibold text-amber-ink">Transcript heard &quot;{n.heard_as}&quot;. </span>}
                      {n.who}
                      {n.beats.length ? ` · beat ${n.beats.join(", ")}` : ""}. {n.source}
                      {st.changed && <span className="text-blue-ink"> Changed from &quot;{n.name}&quot; in every caption.</span>}
                    </p>
                  </div>
                );
              })}
            </section>
          )}

          {flags.length > 0 && (
            <section className="flex flex-col gap-2 rounded-2xl bg-surface p-4" data-testid="words-flags">
              <h3 className="font-semibold">Worth a look</h3>
              <ul className="flex flex-col gap-2 text-sm">
                {flags.map((f, i) => (
                  <li key={i} className="grid grid-cols-[1.125rem_minmax(0,1fr)] gap-2">
                    <TriangleAlert aria-hidden size={16} className="mt-0.5 text-amber-ink" />
                    <span>
                      <a href={`#words-beat-${f.n}`} className="font-semibold text-blue-ink underline">
                        Beat {f.n}
                      </a>
                      : {f.text}.
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-ink-2">These are warnings. They don&apos;t stop you building the files.</p>
            </section>
          )}

          {CAPTION_FONTS.length > 1 && (
            <section className="flex flex-col gap-3 rounded-2xl bg-surface p-4" data-testid="words-font">
              <Radio
                legend="Caption font"
                hint="The cards on the left show it. It goes into the Premiere XML and the preview, and changing it needs no new plan."
                options={CAPTION_FONTS.map((f) => ({ value: f.value, label: f.label, hint: f.hint }))}
                value={font}
                onChange={onFont}
                testId="words-font"
              />
            </section>
          )}

          <section className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
            <button type="button" data-testid="words-build" disabled={left > 0} onClick={onBuild} className={`${btn.base} ${btn.primary} w-full`}>
              {clear && <Check aria-hidden size={18} />}
              {clear ? "Words look right, build the files" : "Build the files"}
            </button>
            <p className="text-xs text-ink-2">
              {left
                ? `Tick each name as correct to continue (${left} left).`
                : clear
                  ? "Nothing is flagged. This builds the Premiere XML, the captions file and the preview from the plan and these words."
                  : "This builds the Premiere XML, the captions file and the preview from the plan and these words. All three use the same captions."}
            </p>
            <button type="button" onClick={onBack} className={`${btn.base} ${btn.ghost} min-h-9 self-start px-2 text-sm`} data-testid="words-back">
              <ArrowLeft aria-hidden size={16} /> Back to the plan
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
