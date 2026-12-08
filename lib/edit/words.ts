import type { CaptionPunctuation } from "../station-taste";
import { buildCaptions, type CaptionResult } from "./captions";
import type { Cut } from "./cut";
import { tokens } from "./text";
import type { Plan, PlanName, SourceAnalysis } from "./types";

/**
 * The Words step: what the reviewer changed about the words on screen, kept
 * apart from the plan.
 *
 * A plan is never rewritten by a caption edit. The cut finds each line's in and
 * out points by locating beat.audio.text in the transcript (snapLine in cut.ts),
 * so writing a corrected spelling into a beat would move the cut and quietly
 * re-edit the video. The edits live here instead, as an overlay, and are applied
 * in exactly one place: where the captions are built. The cut never sees them,
 * so it is the same before and after any caption edit, by construction.
 *
 * Everything that shows words (the SRT, the captions burned into the preview,
 * the titles in the XML) reads the one Caption[] that buildEditedCaptions
 * returns, so they can't disagree.
 */

/** A spelling the reviewer set for one of the plan's names. */
export interface NameEdit {
  /** The spelling in the plan that this replaces. */
  from: string;
  /** What the transcript heard, when the plan flagged a mishearing. A later plan may list the name under either form. */
  heard: string | null;
  /** The spelling to show. */
  to: string;
  /** The reviewer ticked it as correct. */
  ok: boolean;
}

export interface CaptionEdits {
  /** Structured: they apply to every caption, and they carry over to a new plan. */
  names: NameEdit[];
  /** Caption lines changed by hand, by beat number, with names in the plan's own spelling. They belong to plan `version` only. */
  lines: Record<number, string>;
  /** The plan version `lines` was written for. */
  version: number;
  /** Hand-edited lines a new plan replaced: kept to show the reviewer what didn't carry over, never applied. */
  dropped?: { version: number; lines: { n: number; text: string }[] } | null;
}

export const NO_EDITS: CaptionEdits = { names: [], lines: {}, version: 0, dropped: null };

/** The edit that applies to one of a plan's names: the same spelling, or the same mishearing, or a spelling already confirmed. */
export function nameEditFor(n: PlanName, edits: CaptionEdits): NameEdit | undefined {
  const keys = [n.name, n.heard_as].filter((k): k is string => Boolean(k));
  return edits.names.find((e) => keys.includes(e.from) || (e.heard != null && keys.includes(e.heard)) || (e.ok && e.to.trim() === n.name));
}

export interface NameState {
  name: PlanName;
  /** What the spelling box shows (may be blank while it's being retyped). */
  value: string;
  /** The spelling the captions use: `value`, or the plan's when the box is blank. */
  to: string;
  ok: boolean;
  changed: boolean;
}

/** Each of the plan's names with the reviewer's spelling and tick, in the plan's order. */
export function nameStates(plan: Plan, edits: CaptionEdits): NameState[] {
  return plan.names.map((n) => {
    const e = nameEditFor(n, edits);
    const value = e?.to ?? n.name;
    const to = value.trim() || n.name;
    return { name: n, value, to, ok: Boolean(e?.ok), changed: to !== n.name };
  });
}

/** Sets a name's spelling or its tick. Retyping the spelling takes the tick off: it was for the old spelling. */
export function setName(edits: CaptionEdits, n: PlanName, patch: { to?: string; ok?: boolean }): CaptionEdits {
  const cur = nameEditFor(n, edits);
  const next: NameEdit = { from: n.name, heard: n.heard_as, to: patch.to ?? cur?.to ?? n.name, ok: patch.ok ?? (patch.to != null && patch.to !== cur?.to ? false : (cur?.ok ?? false)) };
  return { ...edits, names: [...edits.names.filter((e) => e !== cur), next] };
}

/**
 * Ticks every name as correct, each in the spelling now in its box: one click
 * when the reviewer has read the list and every name is right. It never changes
 * a spelling, and a name retyped afterwards loses its tick as usual.
 */
export function approveAllNames(plan: Plan, edits: CaptionEdits): CaptionEdits {
  return plan.names.reduce((e, n) => (nameEditFor(n, e)?.ok ? e : setName(e, n, { ok: true })), edits);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A whole word or name: not inside a longer run of letters or digits ("Lee" but not "Leeds"; "Kathryn's" still matches). */
const whole = (alternatives: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "gu");

/**
 * Rewrites the plan's spellings into the confirmed ones, and back.
 *
 * A corrected name is replaced wherever it appears whole. When the correction
 * keeps the same number of words ("Kathryn Lee" to "Katherine Lee"), each word
 * that changed is replaced on its own too, so a line that says only "Kathryn"
 * follows. Another name on the plan's list is matched whole first and left as
 * it is: correcting "Mark Twain" to "Marc Twain" never touches "Mark Zuckerberg".
 *
 * `apply` is safe to run twice: a name already in its confirmed spelling is
 * left alone even when that spelling contains the old one ("Smith" corrected to
 * "Smith-Jones"). Matching keeps capitals as they are, apart from a first letter
 * capitalized at the start of a sentence, so correcting "Rose" never touches
 * "prices rose".
 */
function spellings(plan: Plan, edits: CaptionEdits) {
  const states = nameStates(plan, edits);
  if (!states.some((s) => s.changed)) return { apply: (t: string) => t, unapply: (t: string) => t };
  const forward = new Map<string, string>();
  const back = new Map<string, string>();
  const pair = (from: string, to: string) => {
    for (const [f, t] of [[from, to], [cap(from), cap(to)]] as const) {
      if (!forward.has(f)) forward.set(f, t);
      if (!back.has(t)) back.set(t, f);
    }
  };
  // Whole names first, changed or not: an unchanged name maps to itself, which is what protects it.
  for (const s of states) pair(s.name.name, s.to);
  for (const s of states.filter((x) => x.changed)) {
    const was = s.name.name.split(/\s+/);
    const now = s.to.split(/\s+/);
    if (was.length === now.length) was.forEach((w, i) => w !== now[i] && pair(w, now[i]));
  }
  // Longest first, so a whole name is seen before one of its words, and a confirmed spelling that contains the old one is seen whole.
  const longest = (a: string, b: string) => b.length - a.length;
  const fwd = whole([...new Set([...back.keys(), ...forward.keys()])].sort(longest));
  const rev = whole([...back.keys()].sort(longest));
  return {
    apply: (t: string) => t.replace(fwd, (m) => (back.has(m) ? m : (forward.get(m) ?? m))),
    unapply: (t: string) => t.replace(rev, (m) => back.get(m) ?? m),
  };
}

/** The reviewer's own lines for this plan. Lines written for another version don't apply. */
const ownLines = (plan: Plan, edits: CaptionEdits) => (edits.version === plan.version ? edits.lines : {});

/**
 * The line each beat's captions are built from: the plan's words, or the
 * reviewer's own line where they changed it, with every confirmed spelling
 * applied on top. One name edit reaches every line, hand-edited or not.
 */
export function captionLines(plan: Plan, edits: CaptionEdits): Record<number, string> {
  const { apply } = spellings(plan, edits);
  const own = ownLines(plan, edits);
  return Object.fromEntries(plan.beats.map((b) => [b.n, apply(own[b.n] ?? b.audio.text)]));
}

/** The plan's own lines with the confirmed spellings, as they'd read with no hand edits. */
export const planLines = (plan: Plan, edits: CaptionEdits): Record<number, string> => captionLines(plan, { ...edits, lines: {} });

/** True when the reviewer changed a beat's words by hand (extra spaces don't count). */
export function isEdited(plan: Plan, edits: CaptionEdits, beatN: number): boolean {
  const own = ownLines(plan, edits)[beatN];
  const beat = plan.beats.find((b) => b.n === beatN);
  return own != null && beat != null && tokens(own).join(" ") !== tokens(beat.audio.text).join(" ");
}

/** How many beats have hand-edited words. */
export const handEdits = (plan: Plan, edits: CaptionEdits): number => plan.beats.filter((b) => isEdited(plan, edits, b.n)).length;

/**
 * Stores a line as typed in the Words step. Names go back to the plan's
 * spelling first, so the line follows the name if its spelling changes again.
 */
export function setLine(edits: CaptionEdits, plan: Plan, beatN: number, typed: string): CaptionEdits {
  const beat = plan.beats.find((b) => b.n === beatN);
  if (!beat) return edits;
  const lines = { ...ownLines(plan, edits) };
  const base = spellings(plan, edits).unapply(typed);
  if (base === beat.audio.text) delete lines[beatN];
  else lines[beatN] = base;
  return { ...edits, lines, version: plan.version };
}

/** Puts a beat back to the plan's words. */
export function resetLine(edits: CaptionEdits, plan: Plan, beatN: number): CaptionEdits {
  const lines = { ...ownLines(plan, edits) };
  delete lines[beatN];
  return { ...edits, lines, version: plan.version };
}

/**
 * Carries the edits to a new plan. Spellings are structured and matched by
 * name, so they apply again. Hand-edited lines can't: the new plan has its own
 * lines, and a beat number may mean a different soundbite now. They are set
 * aside so the Words step can say what was left behind instead of losing it
 * silently.
 */
export function forNewPlan(edits: CaptionEdits, plan: Plan, previous?: Plan): CaptionEdits {
  const had = Object.entries(edits.lines)
    .map(([n, text]) => ({ n: Number(n), text: previous ? (captionLines(previous, edits)[Number(n)] ?? text) : text }))
    .filter((x) => (previous ? isEdited(previous, edits, x.n) : true));
  return { names: edits.names, lines: {}, version: plan.version, dropped: had.length ? { version: edits.version, lines: had } : (edits.dropped ?? null) };
}

/**
 * The captions for a plan with the reviewer's edits applied: the one place the
 * overlay meets the captions. Names that were corrected won't match the
 * transcript, which is expected, so they aren't reported as unmatched.
 */
export function buildEditedCaptions(
  plan: Plan,
  cut: Cut,
  analyses: Map<string, SourceAnalysis>,
  fps: number,
  edits: CaptionEdits,
  opts: { punctuation?: CaptionPunctuation; corrected?: string[] } = {},
): CaptionResult & { lines: Record<number, string> } {
  const lines = captionLines(plan, edits);
  const corrected = [...(opts.corrected ?? []), ...plan.names.filter((n) => n.heard_as).map((n) => n.name), ...nameStates(plan, edits).map((s) => s.to)];
  return { ...buildCaptions(plan.beats, cut, analyses, fps, { lines, corrected, punctuation: opts.punctuation }), lines };
}
