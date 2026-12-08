import type { Platform, Story } from "./types";

/**
 * What Chartbeat says about a trending story, turned into advice an MSJ can
 * act on: how important it is to post now, where, and what kind of post. Plain
 * rules, no AI (Chartbeat data never goes to the AI). Every suggestion can be
 * changed when the MSJ opens the story.
 */

/** The short video platforms the guided flow offers. */
export type ShortPlatform = Extract<Platform, "instagram" | "tiktok" | "youtube_shorts" | "facebook">;
export const SHORT_LABEL: Record<ShortPlatform, string> = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube_shorts: "YouTube Shorts" };

export interface PlatformPick {
  platform: ShortPlatform;
  reason: string;
}

export interface StoryAdvice {
  /** 0-100: how much posting this one now matters, compared with the others. */
  priority: number;
  /** Up to three short facts behind the advice, for the card. */
  why: string[];
  /** Where to post, strongest reason first. */
  postTo: PlatformPick[];
  /** What kind of post to make. */
  make: string;
}

const REFERRER_PLATFORM: [RegExp, ShortPlatform][] = [
  [/facebook|fb\.com/i, "facebook"],
  [/instagram/i, "instagram"],
  [/tiktok/i, "tiktok"],
  [/youtube/i, "youtube_shorts"],
];

const pct = (x: number) => `${Math.round(x * 100)}%`;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** Below this many readers a share ("100% from social") is one or two people: too few to act on. */
export const MIN_READERS = 5;
/** How far to trust a share at this many readers: half at 8, most of the way by 30. */
const trust = (people: number) => people / (people + 8);

/** Readers are up by a quarter and at least 3 since the last capture. */
export function isRising(s: Pick<Story, "concurrents" | "prevConcurrents">): boolean {
  return s.prevConcurrents != null && s.concurrents >= 3 && s.concurrents >= s.prevConcurrents * 1.25 && s.concurrents - s.prevConcurrents >= 3;
}

/**
 * Priority, out of 100:
 *   50  readers now (log scale, against the busiest story in the list)
 *   20  share arriving from social (full marks at half)
 *   15  time spent reading (full marks at 90 s)
 *   10  share who are new to the site
 *   ±5  rising or falling since the last capture
 * The three shares count less when few are reading (trust: half at 8 readers),
 * so one reader who came from Facebook doesn't outrank a story 13 are reading.
 * Without reader detail, readers now count alone.
 */
export function priorityOf(s: Story, maxReaders: number): number {
  const people = Math.max(0, s.concurrents);
  const reach = maxReaders > 0 ? Math.log1p(people) / Math.log1p(maxReaders) : 0;
  const sig = s.signals;
  if (!sig || people === 0) return Math.round(reach * 100);
  const w = trust(people);
  const social = w * Math.min(1, sig.social / people / 0.5);
  const engaged = w * Math.min(1, sig.engagedSeconds / 90);
  const fresh = w * Math.min(1, sig.newReaders / people);
  const trend = isRising(s) ? 5 : s.prevConcurrents != null && people <= s.prevConcurrents * 0.6 ? -5 : 0;
  return Math.max(0, Math.min(100, Math.round(reach * 50 + social * 20 + engaged * 15 + fresh * 10 + trend)));
}

export function adviceFor(s: Story, maxReaders: number): StoryAdvice {
  const people = Math.max(0, s.concurrents);
  const sig = s.signals;
  const why: string[] = [];
  const picks: PlatformPick[] = [];
  const add = (platform: ShortPlatform, reason: string) => {
    if (!picks.some((p) => p.platform === platform)) picks.push({ platform, reason });
  };

  if (isRising(s)) why.push(`Rising: ${s.prevConcurrents} → ${people} readers`);
  if (sig && people >= MIN_READERS) {
    const socialShare = sig.social / people;
    const searchShare = sig.search / people;
    const newShare = sig.newReaders / people;
    const top = [...sig.referrers].sort((a, b) => b.visitors - a.visitors)[0];

    for (const r of sig.referrers) {
      const hit = REFERRER_PLATFORM.find(([re]) => re.test(r.domain));
      if (hit && r.visitors >= 2) add(hit[1], `${r.domain} is already sending readers`);
    }
    if (socialShare >= 0.3) {
      why.push(`${pct(socialShare)} came from social`);
      add("instagram", "It's spreading on social");
      add("tiktok", "It's spreading on social");
    } else if (top && top.visitors >= 2) {
      why.push(`Most readers from ${top.domain}`);
    }
    if (searchShare >= 0.4) add("youtube_shorts", "People are searching for it, and Shorts show up in search");
    if (newShare >= 0.5) {
      why.push(`${pct(newShare)} new to CBS Boston`);
      add("tiktok", "Mostly new readers: a story that reaches past the regulars");
    }
    if (sig.engagedSeconds > 0) why.push(`Readers stay ${mmss(sig.engagedSeconds)}`);
  }
  // The station's baseline: Facebook and YouTube Shorts pay on every video.
  add("facebook", "Pays on every video");
  add("youtube_shorts", "Pays on every video");

  let make = "Short vertical video, 30 to 60 s, leading with the key fact";
  if (sig?.video) make = "Vertical cut of the video already on cbsnews.com";
  else if (sig && people >= MIN_READERS && sig.engagedSeconds >= 60) make = "Explainer: a carousel of the key facts, or a 60 to 90 s video";
  else if (sig && people >= MIN_READERS && sig.social / people >= 0.35) make = "Quick vertical video, 30 to 45 s: it's moving on social, so post it soon";
  else if (s.tone === "light") make = "Vertical video with the best moment first";

  return { priority: priorityOf(s, maxReaders), why: why.slice(0, 3), postTo: picks, make };
}

/** Stories most important to post first; ties go to more readers, then the newer capture. */
export function byPriority(stories: Story[]): { story: Story; advice: StoryAdvice }[] {
  const max = Math.max(0, ...stories.map((s) => s.concurrents));
  return stories
    .map((story) => ({ story, advice: adviceFor(story, max) }))
    .sort((a, b) => b.advice.priority - a.advice.priority || b.story.concurrents - a.story.concurrents || b.story.capturedAt.localeCompare(a.story.capturedAt));
}
