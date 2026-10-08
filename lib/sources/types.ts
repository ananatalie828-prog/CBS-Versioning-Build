import type { IncomingStory } from "../types";

/** Anything that can supply trending published stories for the feed. */
export interface StorySource {
  name: "chartbeat" | "fixture";
  fetchStories(): Promise<IncomingStory[]>;
}
