// FAKE data for the demo and for local development. Every title and URL here
// is invented; nothing comes from CBS. URLs use example.com on purpose.
import type { IncomingStory, Tone } from "../types";

const BASE = "https://news.example.com/boston";

export interface FixtureStory extends IncomingStory {
  tone: Tone;
}

const RAW: Omit<FixtureStory, "url">[] = [
  { title: "Seaweed piles up along a North Shore beach after the storm", sections: ["weather", "local-news"], concurrents: 2140, tone: "light" },
  { title: "Commuter rail delays expected through the weekend", sections: ["transportation", "traffic"], concurrents: 1880, tone: "serious" },
  { title: "City council votes on new bike lane plan", sections: ["politics", "transportation"], concurrents: 960, tone: "serious" },
  { title: "Local bakery's giant cannoli draws a line around the block", sections: ["food", "lifestyle"], concurrents: 1720, tone: "light" },
  { title: "Fire crews battle overnight blaze in a triple-decker", sections: ["local-news", "crime"], concurrents: 2650, tone: "serious" },
  { title: "High school team heads to state final for first time in decades", sections: ["sports", "community"], concurrents: 1310, tone: "light" },
  { title: "Hospital system announces new emergency room hours", sections: ["health"], concurrents: 740, tone: "serious" },
  { title: "Frost advisory issued for western suburbs", sections: ["weather"], concurrents: 1190, tone: "serious" },
  { title: "Rescue dog finds its way home after two weeks", sections: ["community", "lifestyle"], concurrents: 2380, tone: "light" },
  { title: "Trial opens in a downtown fraud case", sections: ["courts"], concurrents: 880, tone: "serious" },
  { title: "School district weighs a later start time", sections: ["education"], concurrents: 650, tone: "serious" },
  { title: "Pumpkin regatta returns to a local pond", sections: ["community", "lifestyle"], concurrents: 1540, tone: "light" },
  { title: "Gas prices dip ahead of the holiday travel season", sections: ["business", "money"], concurrents: 1020, tone: "serious" },
  { title: "Police investigate a string of car break-ins", sections: ["crime"], concurrents: 1460, tone: "serious" },
  { title: "Harbor seal spotted sunbathing on a public dock", sections: ["community"], concurrents: 1980, tone: "light" },
  { title: "Statehouse debates housing bill late into the night", sections: ["politics"], concurrents: 820, tone: "serious" },
  { title: "Marathon runner, 82, finishes her 40th race", sections: ["sports", "community"], concurrents: 1650, tone: "light" },
  { title: "Water main break floods a neighborhood street", sections: ["local-news"], concurrents: 1270, tone: "serious" },
  { title: "New food hall opens in a former mill building", sections: ["food", "business"], concurrents: 710, tone: "light" },
  { title: "Health officials urge flu shots as cases rise", sections: ["health"], concurrents: 930, tone: "serious" },
  { title: "Hockey fans line up overnight for opening night", sections: ["sports"], concurrents: 1120, tone: "light" },
  { title: "Bridge repairs will close two lanes for a month", sections: ["transportation"], concurrents: 1040, tone: "serious" },
  { title: "Students build a robot that sorts recycling", sections: ["education", "community"], concurrents: 590, tone: "light" },
  { title: "Jury selection begins in a high-profile assault case", sections: ["courts", "crime"], concurrents: 1390, tone: "serious" },
  { title: "Foliage hits its peak a week early this year", sections: ["weather", "lifestyle"], concurrents: 1830, tone: "light" },
  { title: "Small businesses brace for a rent increase", sections: ["business"], concurrents: 560, tone: "serious" },
  { title: "Kayakers rescued after capsizing near the harbor islands", sections: ["local-news"], concurrents: 1590, tone: "serious" },
  { title: "Town's first drag brunch sells out in an hour", sections: ["entertainment", "community"], concurrents: 0, tone: "light" },
  { title: "Planning board approves a new waterfront park", sections: ["community", "politics"], concurrents: 470, tone: "serious" },
  { title: "Celebrity chef opens a pop-up in the Seaport", sections: [], concurrents: 1250, tone: "light" },
];

export const FIXTURE_STORIES: FixtureStory[] = RAW.map((s, i) => ({ ...s, url: `${BASE}/story-${String(i + 1).padStart(2, "0")}` }));

/** Five fake watch-list entries: two linked to trending fixture stories, three typed in. */
export const FIXTURE_WATCHLIST = [
  { rank: 1, fixtureIndex: 0, angle: "Before/after drone shot; ask beachgoers what it smells like", tone: "light" as Tone },
  { rank: 2, title: "Neighbors push back on a proposed cell tower", url: null, angle: "Explain the vote in 30 seconds; who decides and when", tone: "serious" as Tone },
  { rank: 3, fixtureIndex: 4, angle: "Stick to confirmed facts; no victim footage", tone: "serious" as Tone },
  { rank: 4, title: "Apple-picking season opens at a family orchard", url: null, angle: "POV picking shot, kid reactions", tone: "light" as Tone },
  { rank: 5, title: "Restaurant inspection results for the month", url: null, angle: "Top 3 takeaways as on-screen text", tone: "serious" as Tone },
] as const;
