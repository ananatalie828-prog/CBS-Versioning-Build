import { LENGTH_MAX_S, LENGTH_MIN_S, SHORT_VIDEO_PLATFORMS } from "../story-input";

/** The target length: a slider from 15 seconds to 3 minutes, in 5-second steps, the same in the Editor and in Write. */
export { LENGTH_MAX_S, LENGTH_MIN_S, LENGTH_STEP_S } from "../story-input";
/** The marks under the slider: where it starts, then every 30 seconds to the end. */
export const LENGTH_MARKS_S: readonly number[] = [LENGTH_MIN_S, ...Array.from({ length: LENGTH_MAX_S / 30 }, (_, i) => (i + 1) * 30)];

const parts = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return { m: Math.floor(t / 60), r: t % 60 };
};

/** A length as it's shown: 45s, 1min, 1min30s, 3min. */
export function lengthLabel(s: number): string {
  const { m, r } = parts(s);
  if (!m) return `${r}s`;
  return r ? `${m}min${r}s` : `${m}min`;
}

/** The same length for a screen reader, which would read "1min30s" letter by letter: "1 minute 30 seconds". */
export function lengthSpoken(s: number): string {
  const { m, r } = parts(s);
  const unit = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  return [m ? unit(m, "minute") : "", r || !m ? unit(r, "second") : ""].filter(Boolean).join(" ");
}

/** The short-video platforms whose suggested range (from the Hub's own guides) takes in this length. */
export const platformsFor = (s: number): string[] => SHORT_VIDEO_PLATFORMS.filter((p) => p.range && s >= p.range[0] && s <= p.range[1]).map((p) => p.label);
const RANGES = SHORT_VIDEO_PLATFORMS.flatMap((p) => (p.range ? [p.range] : []));

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** One line on how a length sits with the platforms, so a long reel isn't presented as a Short. */
export function lengthFit(s: number): string {
  const fits = platformsFor(s);
  if (fits.length) return `Suits ${list(fits)}.`;
  const lo = Math.min(...RANGES.map((r) => r[0]));
  const hi = Math.max(...RANGES.map((r) => r[1]));
  return s < lo ? `Shorter than the short-video platforms suggest (${lengthLabel(lo)} or more).` : `Longer than the short-video platforms suggest (up to ${lengthLabel(hi)}).`;
}
