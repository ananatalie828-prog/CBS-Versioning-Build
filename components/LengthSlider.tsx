"use client";
import Link from "next/link";
import { Fragment, useId, type ReactNode } from "react";
import { LENGTH_MARKS_S, LENGTH_MAX_S, LENGTH_MIN_S, LENGTH_STEP_S, lengthLabel, lengthSpoken } from "@/lib/edit/length";
import { recommendedRange, SHORT_VIDEO_PLATFORMS } from "@/lib/story-input";
import type { Platform } from "@/lib/types";

/** The browser's range thumb is about 16px wide; marks line up with its centre (as in the Editor). */
const THUMB_PX = 16;
/** Where a length sits along the slider, allowing for the thumb's half width at each end. */
const at = (s: number) => {
  const f = (s - LENGTH_MIN_S) / (LENGTH_MAX_S - LENGTH_MIN_S);
  return { f, css: `calc(${f * 100}% + ${(0.5 - f) * THUMB_PX}px)` };
};
/** The platforms Write's length applies to: the vertical video scripts. The X post and a long YouTube video keep their own length. */
const VIDEO_SCRIPTS: readonly Platform[] = ["instagram", "tiktok", "youtube_shorts", "facebook"];

/**
 * Write's target length: the same slider as the Editor's (15 seconds to 3
 * minutes, 5-second steps, a mark every 30 seconds), with the range that suits
 * every picked platform shaded green, and each platform's length, hook and
 * ending advice from the platform specs guide underneath.
 */
export function LengthSlider({ value, onChange, platforms, note }: { value: number; onChange: (s: number) => void; platforms: readonly Platform[]; note?: ReactNode }) {
  const id = useId();
  const picks = SHORT_VIDEO_PLATFORMS.filter((p) => platforms.includes(p.id));
  const range = recommendedRange(platforms);
  const lo = range && at(range[0]);
  const hi = range && at(range[1]);
  const otherLength = platforms.some((p) => !VIDEO_SCRIPTS.includes(p));
  return (
    <div className="flex flex-col gap-2" data-testid="write-length-section">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold">
          How long should the video be?
        </label>
        <output htmlFor={id} className="text-base font-semibold tabular-nums text-blue-ink" data-testid="write-length-value">
          {lengthLabel(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={LENGTH_MIN_S}
        max={LENGTH_MAX_S}
        step={LENGTH_STEP_S}
        value={Math.min(LENGTH_MAX_S, Math.max(LENGTH_MIN_S, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={lengthSpoken(value)}
        className="h-6 w-full cursor-pointer accent-[var(--blue)]"
        data-testid="write-length"
      />
      <div aria-hidden className="relative h-6 text-xs tabular-nums text-ink-3" data-testid="write-length-marks">
        {lo && hi && (
          <span
            className="absolute top-0 h-1.5 rounded-full bg-green/50"
            style={{ left: lo.css, right: `calc(${(1 - hi.f) * 100}% - ${(0.5 - hi.f) * THUMB_PX}px)` }}
            data-testid="write-length-recommended"
          />
        )}
        {LENGTH_MARKS_S.map((t, i, all) => {
          const { css } = at(t);
          // 30s, 1min30s and 2min30s would crowd on a phone, so they show from a wider screen up.
          const half = i > 0 && i < all.length - 1 && t % 60 !== 0 ? "hidden sm:block" : "";
          return (
            <Fragment key={t}>
              <span className={`absolute top-0 h-1.5 w-px bg-ink-3 ${half}`} style={{ left: css }} />
              <span className={`absolute top-2 ${half}`} style={i === 0 ? { left: 0 } : i === all.length - 1 ? { right: 0 } : { left: css, transform: "translateX(-50%)" }}>
                {lengthLabel(t)}
              </span>
            </Fragment>
          );
        })}
      </div>
      {note && <p className="text-sm font-semibold text-ink">{note}</p>}
      <p className="text-sm text-ink-2" data-testid="length-advice">
        {picks.length === 0
          ? "Pick a platform above to see the lengths that work there."
          : range
            ? `Recommended for ${picks.length === 1 ? picks[0].label : "your platforms"}: ${lengthLabel(range[0])} to ${lengthLabel(range[1])} (green). If you were asked for a set length, use it. Otherwise use the shortest version that fully tells the story; don't pad.`
            : "No length guidance for the platform you picked yet; see the notes below. Use the shortest version that fully tells the story; don't pad."}
      </p>
      {otherLength && <p className="text-xs text-ink-2">This sets the length of the Reels, TikTok, Shorts and Facebook scripts. The X post and a long YouTube video keep their own length.</p>}
      {picks.length > 0 && (
        <ul className="flex flex-col gap-2" data-testid="platform-notes">
          {picks.map((p) => (
            <li key={p.id} className="rounded-xl bg-surface px-3.5 py-2.5 text-sm">
              <p className="font-semibold">{p.label}</p>
              <ul className="mt-1 flex flex-col gap-0.5 text-ink-2">
                <li>
                  <span className="font-semibold text-ink">Length:</span> {p.length}
                </li>
                <li>
                  <span className="font-semibold text-ink">Hook:</span> {p.hook}
                </li>
                <li>
                  <span className="font-semibold text-ink">End with:</span> {p.ending}
                </li>
                <li>{p.tip}</li>
              </ul>
            </li>
          ))}
          <li className="px-1 text-xs text-ink-3">
            From the{" "}
            <Link href="/guide/platform-specs" className="font-semibold text-blue-ink underline">
              platform specs guide
            </Link>
            . Limits change, so confirm numbers in the app or with the social team.
          </li>
        </ul>
      )}
    </div>
  );
}
