"use client";
import type { ReactNode } from "react";
import { DictationBox } from "./edit/DictationField";
import { LengthSlider } from "./LengthSlider";
import { ChoiceChip, field } from "./ui";
import {
  ASSETS,
  IDEA_TONES,
  LEAD_WITH,
  MAX_DIRECTIONS,
  MAX_IDEA_LINE,
  MAX_QUOTES,
  SHORT_VIDEO_PLATFORMS,
  SPOKEN_WORDS_PER_SECOND,
  TOLD_BY,
  type StoryInput,
} from "@/lib/story-input";
import type { Platform } from "@/lib/types";

/**
 * Write's brief card for a story from the Ideas path: the decisions the draft
 * will follow, built from the story's answers with no AI, every one editable
 * here (edits go back to the story). Where an answer is missing, the card says
 * what the draft will do instead.
 */
export function WriteBrief({
  story,
  onChange,
  platforms,
  lengthS,
  onLength,
}: {
  story: StoryInput;
  onChange: (patch: Partial<StoryInput>) => void;
  platforms: readonly Platform[];
  lengthS: number;
  onLength: (s: number) => void;
}) {
  const hasQuotes = story.quotes.trim().length > 0;
  const serious = IDEA_TONES.find((t) => t.id === story.ideaTone)?.tone === "serious";
  const endings = SHORT_VIDEO_PLATFORMS.filter((p) => platforms.includes(p.id));
  const words = Math.round(lengthS * SPOKEN_WORDS_PER_SECOND);
  return (
    <section aria-labelledby="brief-h" className="flex flex-col gap-5 rounded-2xl border border-line-strong p-4 sm:p-5" data-testid="write-brief">
      <div className="flex flex-col gap-1">
        <h2 id="brief-h" className="text-lg font-semibold tracking-tight">
          What the draft will follow
        </h2>
        <p className="text-sm text-ink-2">From your story. Change anything here; it&apos;s saved to your story too.</p>
      </div>

      <Row label="Headline" htmlFor="brief-headline">
        <input id="brief-headline" data-testid="brief-headline" maxLength={300} autoComplete="off" value={story.title} onChange={(e) => onChange({ title: e.target.value })} className={field} />
        <p className="text-xs text-ink-2">Also the project&apos;s name.</p>
      </Row>

      <Row label="Opens on" htmlFor="brief-where">
        <input
          id="brief-where"
          data-testid="brief-where"
          maxLength={MAX_IDEA_LINE}
          autoComplete="off"
          value={story.whereWhen}
          onChange={(e) => onChange({ whereWhen: e.target.value })}
          placeholder="Where and when, e.g. Oak Street, Springfield. Vote Nov. 18 at 7 p.m."
          className={field}
        />
        {story.whereWhen.trim() ? <p className="text-xs text-ink-2">The place and what happened, in the first sentence.</p> : <Gap>Not given: the draft will mark the place to check.</Gap>}
      </Row>

      <Row label="Leads with" group>
        <div role="radiogroup" aria-label="Leads with" className="flex flex-wrap gap-2">
          {LEAD_WITH.map((l) => (
            <ChoiceChip
              key={l.id}
              radio
              on={story.leadWith === l.id}
              disabled={l.id === "quote" && !hasQuotes}
              onClick={() => onChange({ leadWith: story.leadWith === l.id ? null : l.id })}
              testId={`brief-lead-${l.id}`}
            >
              {l.label}
            </ChoiceChip>
          ))}
          <ChoiceChip radio on={story.leadWith === null} onClick={() => onChange({ leadWith: null })} testId="brief-lead-any">
            Let the draft choose
          </ChoiceChip>
        </div>
        <label htmlFor="brief-quotes" className="pt-1 text-sm font-semibold">
          Quotes, word for word
        </label>
        <textarea
          id="brief-quotes"
          data-testid="brief-quotes"
          rows={3}
          maxLength={MAX_QUOTES}
          value={story.quotes}
          // Emptying the quotes drops "A quote" back to letting the draft choose.
          onChange={(e) => onChange({ quotes: e.target.value, ...(e.target.value.trim() || story.leadWith !== "quote" ? {} : { leadWith: null }) })}
          placeholder={"With who said them and their title, e.g. “We weren't asked,” said Dana Ortiz, a parent at the school."}
          className={`${field} py-2`}
        />
        {!hasQuotes ? <Gap>No quotes: lines will be paraphrased and attributed.</Gap> : story.leadWith === "quote" ? <p className="text-xs text-ink-2">It opens on the first quote. Put the one you want first.</p> : null}
      </Row>

      <Row label="Told by" group>
        <div role="radiogroup" aria-label="Told by" className="flex flex-wrap gap-2">
          {TOLD_BY.map((t) => (
            <ChoiceChip key={t.id} radio on={story.toldBy === t.id} onClick={() => onChange({ toldBy: story.toldBy === t.id ? null : t.id })} testId={`brief-told-${t.id}`}>
              {t.label}
            </ChoiceChip>
          ))}
        </div>
        {!story.toldBy && <Gap>Not set: the draft decides.</Gap>}
        <p className="pt-1 text-sm font-semibold">Working with</p>
        <div className="flex flex-wrap gap-2">
          {ASSETS.map((a) => {
            const on = story.assets.includes(a.id);
            return (
              <ChoiceChip
                key={a.id}
                on={on}
                onClick={() => onChange({ assets: on ? story.assets.filter((x) => x !== a.id) : ASSETS.map((x) => x.id).filter((x) => x === a.id || story.assets.includes(x)) })}
                testId={`brief-asset-${a.id}`}
              >
                {a.label}
              </ChoiceChip>
            );
          })}
        </div>
        <input
          aria-label="More about what you're working with"
          data-testid="brief-assets-note"
          maxLength={MAX_IDEA_LINE}
          autoComplete="off"
          value={story.assetsNote}
          onChange={(e) => onChange({ assetsNote: e.target.value })}
          placeholder="e.g. Drone shot of the site, sit-down with the principal"
          className={field}
        />
        {story.assets.length === 0 && !story.assetsNote.trim() && <Gap>Nothing listed: the draft won&apos;t describe specific shots.</Gap>}
      </Row>

      <Row label="Tone" group>
        <div role="radiogroup" aria-label="Tone" className="flex flex-wrap gap-2">
          {IDEA_TONES.map((t) => {
            const on = story.ideaTone === t.id;
            return (
              <ChoiceChip key={t.id} radio on={on} onClick={() => onChange(on ? { ideaTone: null, tone: null } : { ideaTone: t.id, tone: t.tone })} testId={`brief-tone-${t.id}`}>
                {t.label}
              </ChoiceChip>
            );
          })}
        </div>
        {story.ideaTone ? <p className="text-xs text-ink-2">{IDEA_TONES.find((t) => t.id === story.ideaTone)!.body}</p> : <Gap>Not set: the draft uses the careful, fact-first hooks.</Gap>}
      </Row>

      <div className="flex flex-col gap-2" data-testid="brief-length">
        <LengthSlider
          value={lengthS}
          onChange={onLength}
          platforms={platforms}
          note={
            <span data-testid="brief-words">
              About {words} {story.toldBy === "text" ? "words of on-screen text" : "spoken words"}, at about {SPOKEN_WORDS_PER_SECOND} words a second.
            </span>
          }
        />
      </div>

      <Row label="Ends with" group>
        <div className="flex flex-col gap-1 text-sm text-ink-2" data-testid="brief-ending">
          {serious ? (
            <p>A serious story: no send or follow ask beyond &ldquo;More at 5 on [station]&rdquo; (platform best practices guide).</p>
          ) : (
            <>
              <p>Your call to action, if your notes below give one. Otherwise the usual ending for each platform:</p>
              {endings.length ? (
                <ul className="flex flex-col gap-0.5">
                  {endings.map((p) => (
                    <li key={p.id}>
                      <span className="font-semibold text-ink">{p.label}:</span> {p.ending}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Pick a platform above to see its usual ending.</p>
              )}
            </>
          )}
        </div>
      </Row>

      <Row label="Additional notes" htmlFor="brief-notes">
        <DictationBox
          id="brief-notes"
          testId="brief-notes"
          rows={3}
          maxLength={MAX_DIRECTIONS}
          value={story.notes}
          onChange={(notes) => onChange({ notes })}
          placeholder={'Call to action or follow-up, e.g. "Follow for the vote results". What to lead with. Anything to leave out, e.g. don\'t name the street.'}
        />
        <p className="text-xs text-ink-2">Direction for the draft. Facts go in the outline above: nothing here is stated as fact.</p>
      </Row>
    </section>
  );
}

/** One line of the brief: a label, then its answer. A `group` row's controls are labelled by their own group, not by a single field. */
function Row({ label, htmlFor, group = false, children }: { label: string; htmlFor?: string; group?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {group || !htmlFor ? (
        <p className="text-sm font-semibold">{label}</p>
      ) : (
        <label htmlFor={htmlFor} className="text-sm font-semibold">
          {label}
        </label>
      )}
      {children}
    </div>
  );
}

/** What the draft does where the story has no answer. */
function Gap({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs text-amber-ink" data-testid="brief-gap">
      {children}
    </p>
  );
}
