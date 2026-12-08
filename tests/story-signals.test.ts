import { describe, expect, it } from "vitest";
import { adviceFor, byPriority, isRising, priorityOf } from "@/lib/story-signals";
import { parseTopPages } from "@/lib/sources/chartbeat";
import type { Story, StorySignals } from "@/lib/types";

const sig = (p: Partial<StorySignals> = {}): StorySignals => ({ social: 0, search: 0, direct: 0, internal: 0, newReaders: 0, engagedSeconds: 0, referrers: [], video: false, ...p });
const story = (id: string, concurrents: number, extra: Partial<Story> = {}): Story => ({
  id,
  source: "chartbeat",
  url: `https://www.cbsnews.com/boston/news/${id}`,
  title: id,
  sections: [],
  concurrents,
  capturedAt: "2026-12-07T20:00:00.000Z",
  tone: null,
  toneSource: null,
  ...extra,
});

describe("reading Chartbeat's reader detail", () => {
  it("keeps sources, new readers, reading time and top referrers from the proxy", () => {
    const [s] = parseTopPages(
      {
        pages: [
          {
            path: "/boston/news/x/",
            title: "X - CBS Boston",
            sections: ["bos-sports", "page-video"],
            stats: { people: 21, type: "Article", social: 10, search: 9, direct: 0, internal: 1, new: 10, engaged_time: { median: 15 }, toprefs: [{ domain: "Google Discover", visitors: 8 }] },
          },
        ],
      },
      "www.cbsnews.com",
    );
    expect(s.title).toBe("X");
    expect(s.signals).toEqual({ social: 10, search: 9, direct: 0, internal: 1, newReaders: 10, engagedSeconds: 15, referrers: [{ domain: "Google Discover", visitors: 8 }], video: true });
  });
});

describe("priority", () => {
  it("puts a story spreading on social and holding readers ahead of a slightly bigger one nobody stays on", () => {
    const sticky = story("sticky", 30, { signals: sig({ social: 15, engagedSeconds: 80, newReaders: 20 }) });
    const glance = story("glance", 40, { signals: sig({ social: 0, engagedSeconds: 5, newReaders: 2 }) });
    expect(byPriority([glance, sticky]).map((x) => x.story.id)).toEqual(["sticky", "glance"]);
  });

  it("orders by readers alone when there is no reader detail", () => {
    expect(byPriority([story("a", 5), story("b", 50), story("c", 20)]).map((x) => x.story.id)).toEqual(["b", "c", "a"]);
  });

  it("counts a rising story up and stays within 0-100", () => {
    const base = story("r", 20, { signals: sig({ social: 10, engagedSeconds: 90, newReaders: 20 }) });
    const rising = { ...base, prevConcurrents: 10 };
    expect(isRising(rising)).toBe(true);
    expect(priorityOf(rising, 20)).toBe(87);
    expect(priorityOf(base, 20)).toBe(82);
    expect(priorityOf(rising, 20)).toBeLessThanOrEqual(100);
  });
});

describe("small numbers", () => {
  it("doesn't let one reader from social outrank a story many are reading", () => {
    const one = story("one", 1, { signals: sig({ social: 1, newReaders: 1, engagedSeconds: 120 }) });
    const many = story("many", 13, { signals: sig({ social: 2, newReaders: 4, engagedSeconds: 15 }) });
    expect(byPriority([one, many]).map((x) => x.story.id)).toEqual(["many", "one"]);
    expect(adviceFor(one, 13).why).toEqual([]);
    expect(adviceFor(one, 13).postTo.map((p) => p.platform)).toEqual(["facebook", "youtube_shorts"]);
  });
});

describe("where to post and what to make", () => {
  it("follows the readers: Facebook referrals, social share, search share", () => {
    const a = adviceFor(story("a", 20, { signals: sig({ social: 8, search: 10, referrers: [{ domain: "Facebook", visitors: 5 }] }) }), 20);
    expect(a.postTo.map((p) => p.platform)).toEqual(["facebook", "instagram", "tiktok", "youtube_shorts"]);
    expect(a.postTo[0].reason).toMatch(/Facebook is already sending readers/);
    expect(a.why).toContain("40% came from social");
  });

  it("always keeps the station's Facebook and YouTube Shorts baseline", () => {
    expect(adviceFor(story("b", 3), 3).postTo.map((p) => p.platform)).toEqual(["facebook", "youtube_shorts"]);
  });

  it("suggests an explainer when readers stay, and a cut of the video when one exists", () => {
    expect(adviceFor(story("c", 10, { signals: sig({ engagedSeconds: 75 }) }), 10).make).toMatch(/Explainer/);
    expect(adviceFor(story("d", 10, { signals: sig({ video: true, engagedSeconds: 75 }) }), 10).make).toMatch(/video already on cbsnews.com/);
  });
});
