import { FIXTURE_STORIES } from "../fixtures/stories";
import type { StorySource } from "./types";

/**
 * Stand-in for Chartbeat until CBS provides an API key. Returns the fake
 * stories with a little jitter so the feed moves between refreshes.
 */
export function fixtureSource(random: () => number = Math.random): StorySource {
  return {
    name: "fixture",
    async fetchStories() {
      return FIXTURE_STORIES.map(({ tone: _tone, ...s }) => ({
        ...s,
        concurrents: s.concurrents === 0 ? 0 : Math.round(s.concurrents * (0.85 + random() * 0.3)),
      }));
    },
  };
}
