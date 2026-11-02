import type { Story, Tone } from "./types";

/**
 * Light/serious from Chartbeat sections, no AI. Chartbeat's API terms bar
 * sending its data to an outside gen-AI service (hub PDR §1), so the old
 * headline tagger is gone. Untagged stories count as serious; the social team
 * can still mark any story by hand.
 */
const LIGHT = ["entertainment", "lifestyle", "food", "pets", "animals", "travel", "features", "offbeat", "good news", "sports", "arts", "community"];
const SERIOUS = ["crime", "courts", "politics", "local news", "news", "health", "weather", "traffic", "transportation", "business", "money", "education", "investigations", "i-team"];

export function toneForSections(sections: string[]): Tone | null {
  const s = sections.map((x) => x.toLowerCase());
  if (s.some((x) => SERIOUS.some((k) => x.includes(k)))) return "serious";
  if (s.some((x) => LIGHT.some((k) => x.includes(k)))) return "light";
  return null;
}

export function mapTones(stories: Story[]): { id: string; tone: Tone }[] {
  return stories.flatMap((st) => {
    if (st.source !== "chartbeat") return [];
    const tone = toneForSections(st.sections);
    return tone ? [{ id: st.id, tone }] : [];
  });
}
