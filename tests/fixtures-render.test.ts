// Every fixture state renders without throwing, so the design session can rely
// on them. Server-rendered to a string; client components render their initial state.
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import * as F from "@/lib/fixtures/views";
import { HomeScreen } from "@/components/HomeScreen";
import { ProjectList } from "@/components/ProjectsScreen";
import { draftingNotes, materialsText, newStoryInput, openBoxes, parseStoryInput, staleBoxes } from "@/lib/story-input";
import { writeSlot, type ProjectProgress } from "@/lib/projects";
import { Flow, StartFlow } from "@/components/StartFlow";
import { ChatScreen } from "@/components/ChatScreen";
import { GuideArticle, GuideIndex } from "@/components/Guide";
import { ToolsScreen } from "@/components/ToolsScreen";
import { WriteScreen } from "@/components/WriteScreen";
import { LearnScreen } from "@/components/LearnScreen";
import { MoreScreen } from "@/components/MoreScreen";
import { PieceScreen } from "@/components/PieceScreen";
import { EditScreen } from "@/components/edit/EditScreen";
import { Delivery } from "@/components/edit/Delivery";
import { PlanReview } from "@/components/edit/PlanReview";
import { StationSetup } from "@/components/StationSetup";
import type { StationLogoSet } from "@/components/useStationLogos";
import { newLogo } from "@/lib/station-logo";

const ok = async () => ({ ok: true as const });
const render = (el: Parameters<typeof renderToString>[0]) => renderToString(el);

describe("fixture states render", () => {
  const project = { id: "p1", name: "News article 5", createdAt: 0, updatedAt: Date.now() };
  const progress = (patch: Partial<ProjectProgress> = {}): ProjectProgress => ({ story: newStoryInput({ id: "p1" }), started: false, piecesDrafted: 0, writeDrafts: 0, writeStarted: false, questions: 0, edit: null, ...patch });

  it("Home only explains the Hub; the projects are on their own page", () => {
    const html = render(createElement(HomeScreen));
    expect(html).toContain("MSJ Hub");
    expect(html).toContain("CBS News");
    expect(html).not.toContain("Boston");
    expect(html).toContain("What the Hub is");
    expect(html).toContain("How to work with it");
    expect(html).toContain("The Hub will guide you through the rest.");
    expect(html).toContain('href="/projects"');
    expect(html).not.toContain('data-testid="new-project"');
    expect(html).not.toMatch(/sign in|log in/i);
  });

  it("Projects lists every project with New project, and no Hub explanation", () => {
    const empty = render(createElement(ProjectList, { rows: [], onOpen: () => {}, onCreate: () => {}, onRemove: () => {} }));
    expect(empty).toContain("Projects");
    expect(empty).toContain('data-testid="new-project"');
    expect(empty).toContain("No projects yet");
    expect(empty).not.toContain("What the Hub is");
    const story = newStoryInput({ id: "p1", title: "Neighbors push back on a cell tower", tone: "serious" });
    const listed = render(createElement(ProjectList, { rows: [{ project, progress: progress({ story, started: true, piecesDrafted: 2, edit: { stage: "review", version: 2 } }) }], onOpen: () => {}, onCreate: () => {}, onRemove: () => {} }));
    expect(listed).toContain("News article 5");
    expect(listed).toContain("Neighbors push back on a cell tower");
    expect(listed).toContain("2 piece drafts · Edit: plan v2");
  });

  it("the story page waits for this device's saved answers before drawing (no flash of an empty form)", () => {
    expect(render(createElement(StartFlow, { seed: F.storyChartbeat, chartbeat: F.homeOk }))).toContain('data-testid="loading"');
  });

  it("the guided flow: story, what you have, platform, materials, then Edit for a package or Write for ideas", () => {
    const flow = (patch: Parameters<typeof newStoryInput>[0], initialStep?: "story" | "have" | "platform" | "material", chartbeat: typeof F.homeOk | null = null) =>
      render(createElement(Flow, { story: newStoryInput({ id: "p1", ...patch }), onChange: () => {}, chartbeat, initialStep }));
    // A new story opens on its name, which is the project's name: asked once, with Chartbeat's picks below.
    const first = flow({}, undefined, F.homeOk);
    expect(first).toContain('data-step="story"');
    expect(first).toContain("Step 1 of 5");
    expect(first).not.toContain("Project:");
    expect(first).toMatch(/<button[^>]*disabled=""[^>]*data-testid="flow-next"/);
    expect(first).toContain(`href="/start?from=${F.homeOk.chartbeat[0].id}"`);
    expect(first.match(/data-testid="chartbeat-story"/g)).toHaveLength(F.homeOk.chartbeat.length);
    expect(flow({}, undefined, F.homeStale)).toContain("more than 30 minutes old");
    expect(flow({}, undefined, F.homeNoData)).toContain("No Chartbeat data yet");
    // A Chartbeat story is named from it, and the picks go away.
    const picked = flow({ title: "Pumpkin regatta", source: "chartbeat" }, "story", F.homeOk);
    expect(picked).toContain('value="Pumpkin regatta"');
    expect(picked).toContain('data-testid="from-chartbeat"');
    expect(picked).not.toContain('data-testid="chartbeat-story"');
    // It picks up at the first open question: what you have comes right after the story, then the platform.
    expect(flow({ title: "Cell tower" })).toContain('data-step="have"');
    const have = flow({ title: "Cell tower" }, "have");
    expect(have).toContain("Full package");
    // Ideas / story outline is the first option.
    expect(have.indexOf("Ideas / story outline")).toBeGreaterThan(-1);
    expect(have.indexOf("Ideas / story outline")).toBeLessThan(have.indexOf("Full package"));
    expect(flow({ title: "Cell tower", material: "ideas" })).toContain('data-step="platform"');
    // Five platforms, X included, none picked for you; no long-form YouTube.
    const platforms = flow({ title: "Cell tower", material: "ideas" }, "platform");
    expect(platforms.match(/data-testid="pick-/g)).toHaveLength(5);
    expect(platforms).toContain('data-testid="pick-x"');
    expect(platforms).not.toContain('data-testid="pick-youtube"');
    expect(platforms).not.toMatch(/aria-checked="true"/);
    // The length is set in Write now, not here.
    expect(platforms).not.toContain("How long should the video be?");
    expect(platforms).not.toContain('data-testid="platform-notes"');
    // On the ideas path the platform step also asks whether there's a script, and both are needed to go on.
    expect(platforms).toContain("Do you have a script?");
    const picked3 = flow({ title: "Cell tower", material: "ideas", platforms: ["tiktok"] }, "platform");
    expect(picked3).toMatch(/<button[^>]*disabled=""[^>]*data-testid="flow-next"/);
    expect(picked3).toContain("Say whether you have a script");
    expect(flow({ title: "Cell tower", material: "package", platforms: ["tiktok"] }, "platform")).not.toContain('data-testid="script-question"');
    // No script: Next goes on to the Materials questions.
    const noScript = flow({ title: "Cell tower", material: "ideas", platforms: ["tiktok"], hasScript: false }, "platform");
    expect(noScript).toMatch(/<button(?![^>]*disabled="")[^>]*data-testid="flow-next"/);
    expect(noScript).not.toContain('href="/write"');
    expect(flow({ title: "Cell tower", material: "ideas", platforms: ["tiktok"], hasScript: false })).toContain('data-step="material"');
    // A script: straight to Write from here (still step 5), with Materials skipped.
    const withScript = flow({ title: "Cell tower", material: "ideas", platforms: ["tiktok"], hasScript: true });
    expect(withScript).toContain('data-step="platform"');
    expect(withScript).toContain("Step 3 of 5");
    expect(withScript).toMatch(/<a[^>]*data-testid="go-write"[^>]*href="\/write"/);
    expect(withScript).toMatch(/<button[^>]*disabled=""[^>]*data-testid="step-material"[^>]*>Materials<span[^>]*>· skipped</);
    expect(withScript).toMatch(/<a[^>]*data-testid="step-go"/);
    // Materials is the last question, and its button is the next tool: Edit for a full package (no plan step), Write for ideas.
    const done = { title: "Cell tower", platforms: ["instagram" as const], script: "Neighbors packed the meeting to oppose the tower." };
    const pkg = flow({ ...done, material: "package" });
    expect(pkg).toContain('data-step="material"');
    expect(pkg).toContain('data-testid="story-script"');
    expect(pkg).toContain('data-testid="story-include"');
    expect(pkg).toContain('data-testid="go-edit"');
    expect(pkg).toContain('href="/edit"');
    expect(pkg).not.toContain('data-testid="go-write"');
    expect(pkg).not.toContain('data-step="next"');
    const ideas = flow({ ...done, material: "ideas", hasScript: false });
    expect(ideas).toContain('data-testid="go-write"');
    expect(ideas).not.toContain('data-testid="go-edit"');
    expect(ideas).not.toContain('href="/edit"');
    // Ideas get their own questions; the package's editorial notes stay on the package path.
    const page = ideas.slice(ideas.indexOf('data-testid="ideas-materials"'));
    const order = ["story-script", "story-where", "story-quotes", "story-assets", "asset-footage", "asset-sound", "asset-graphics", "asset-photos", "asset-camera", "story-assets-note", "tone-breaking", "tone-explainer", "tone-light", "story-notes"];
    for (const id of order) expect(page).toContain(`data-testid="${id}"`);
    expect(order.map((id) => page.indexOf(`data-testid="${id}"`))).toEqual(order.map((id) => page.indexOf(`data-testid="${id}"`)).sort((a, b) => a - b));
    expect(page).toContain("Outline and key facts");
    expect(page).toContain("What are you working with?");
    expect(page).toContain("You on camera");
    expect(page).toContain("Additional notes");
    // The one-sentence story, the hook, who it's for and the call to action aren't asked any more; the call to action lives in the notes.
    for (const gone of ["story-one-line", "story-hook", "story-audience", "story-cta", "story-facts"]) expect(ideas).not.toContain(`data-testid="${gone}"`);
    expect(page).not.toContain("Who&#x27;s it for?");
    expect(page).toContain("Call to action or follow-up");
    // The outline and the notes can be dictated; the quotes can't.
    const micAfter = (id: string) => page.slice(page.indexOf(`data-testid="${id}"`)).search(/data-testid="mic"/);
    expect(page.match(/data-testid="mic"/g)).toHaveLength(2);
    expect(micAfter("story-script")).toBeLessThan(page.slice(page.indexOf('data-testid="story-script"')).indexOf('data-testid="story-where"'));
    expect(micAfter("story-notes")).toBeGreaterThan(-1);
    expect(page.slice(page.indexOf('data-testid="story-quotes"'), page.indexOf('data-testid="story-assets"'))).not.toContain('data-testid="mic"');
    expect(ideas).not.toContain('data-testid="story-include"');
    expect(ideas).not.toContain('data-testid="story-avoid"');
    expect(ideas).not.toContain('data-testid="story-directions"');
    expect(pkg).not.toContain('data-testid="story-quotes"');
    // The outline and key facts are required before Write opens.
    const empty = flow({ ...done, script: "", material: "ideas", hasScript: false });
    expect(empty).toContain('data-step="material"');
    expect(empty).toMatch(/<button[^>]*disabled=""[^>]*data-testid="go-write"/);
    expect(empty).not.toContain('href="/write"');
    expect(empty).toContain("Add the outline and key facts to go on");
    expect(ideas).toContain('href="/write"');
    expect(ideas).toMatch(/<a[^>]*data-testid="go-write"/);
  });

  it("a project with an edit already made opens it from the last step, before every question is answered", () => {
    const m = new Map<string, string>();
    const store = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      key: (i: number) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
    };
    vi.stubGlobal("localStorage", store);
    try {
      const flow = () => render(createElement(Flow, { story: newStoryInput({ id: "p1", title: "Harbor ferry", material: "package" }), onChange: () => {} }));
      // No edit yet: the platform is still open, so Edit stays shut.
      expect(flow()).not.toMatch(/<a[^>]*data-testid="step-go"/);
      writeSlot("p1", "edit-meta", { stage: "delivery", version: 2 }, store);
      const withEdit = flow();
      expect(withEdit).toContain('data-step="platform"');
      expect(withEdit).toMatch(/<a[^>]*data-testid="step-go"[^>]*href="\/edit"/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("the ideas answers reach Write written out: what the drafts may state in one box, how to tell it in the other, and only on the ideas path", () => {
    const answers = {
      title: "Neighbors fight a cell tower by the school",
      material: "ideas" as const,
      script: "About 60 neighbors came to Monday's meeting.",
      whereWhen: "Oak Street, Springfield. Vote Nov. 18.",
      quotes: "“We weren't asked,” said Dana Ortiz, a parent.",
      assets: ["footage" as const, "sound" as const],
      assetsNote: "Drone shot",
      toldBy: "camera" as const,
      ideaTone: "light" as const,
      notes: "End with: follow for the vote results",
      lengthS: 45,
    };
    const s = newStoryInput({ ...answers, mustInclude: "old package note", mustAvoid: "old package note" });
    const { story, directions } = materialsText(s);
    expect(story).toBe(
      "Headline: Neighbors fight a cell tower by the school\n\nWhere and when: Oak Street, Springfield. Vote Nov. 18.\n\nOutline and key facts:\nAbout 60 neighbors came to Monday's meeting.\n\nQuotes, to use word for word with who said them:\n“We weren't asked,” said Dana Ortiz, a parent.",
    );
    expect(directions).toBe(
      "Who tells it: the journalist, on camera. Write it to be said to camera, in short lines that are easy to say out loud.\nWhat to show: footage and interviews / sound. Shots available: Drone shot. Only describe these.\nTone: light / feature. A people or feel-good story. Lighter hooks allowed.\nEnding: one ask. Use the call to action or follow-up in the notes if there is one; otherwise the usual ending for each platform.\nNotes: End with: follow for the vote results",
    );
    // The length goes to the AI on its own, from Write's slider; facts never go in the directions; must include and leave out are package-only.
    expect(directions).not.toContain("45");
    expect(directions).not.toContain("Oak Street");
    expect(`${story}${directions}`).not.toContain("old package note");
    // Breaking gets the guide's serious-story ending, notes or not. An explainer ends on the notes' call to action if they give one, otherwise the same.
    expect(materialsText({ ...s, ideaTone: "breaking" }).directions).toContain("Ending: a serious story, so no send or follow ask beyond “More at 5 on [station]”.");
    expect(materialsText({ ...s, ideaTone: "explainer" }).directions).toContain(
      "Ending: one ask. Use the call to action or follow-up in the notes if there is one; otherwise no send or follow ask beyond “More at 5 on [station]”.",
    );
    expect(materialsText({ ...s, ideaTone: "explainer", notes: "" }).directions).toContain("Ending: no send or follow ask beyond “More at 5 on [station]”.");
    // Little answered: only what there is, and the directions still say what to do.
    const bare = materialsText(newStoryInput({ material: "ideas", title: "Bike lane vote", script: "The council votes Tuesday." }));
    expect(bare.story).toBe("Headline: Bike lane vote\n\nOutline and key facts:\nThe council votes Tuesday.");
    expect(bare.directions).toBe("What to show: nothing is listed, so don't describe specific shots.\nEnding: one ask, the usual one for each platform.");
    expect(materialsText({ ...s, assets: [], toldBy: "text" }).directions).toMatch(/^Who tells it: text on screen only, no voice\..*\nWhat to show: Drone shot\. Only describe these\./);
    expect(materialsText({ ...s, assetsNote: "" }).directions).toContain("What to show: footage and interviews / sound. No specific shots are listed, so don't describe any.");
    // Answers to questions that aren't asked any more aren't sent, except key facts from before, which are still facts.
    const older = newStoryInput({ ...answers, oneLine: "old one-liner", hook: "old hook", audience: "old audience", cta: "old ask", keyFacts: "Vote is Nov. 18." });
    expect(JSON.stringify(materialsText(older))).not.toMatch(/old (one-liner|hook|audience|ask)/);
    expect(materialsText(older).story).toContain("Key facts:\nVote is Nov. 18.");
    const pkg = { ...s, material: "package" as const };
    expect(materialsText(pkg)).toEqual({ story: "", directions: "" });
    expect(draftingNotes(pkg)).toBe("Must include: old package note\nMust leave out: old package note");
    expect(draftingNotes(s)).toBe("");
    // Saved and read back, malformed values dropped. Any slider length is kept (not just the old 15-second steps).
    expect(parseStoryInput(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(parseStoryInput(JSON.parse(JSON.stringify(older)))).toEqual(older);
    expect(parseStoryInput({ id: "x", title: "t", assets: ["photos", "camera", "nope"], ideaTone: "angry", quotes: 5, toldBy: "radio" })).toMatchObject({ assets: ["photos"], ideaTone: null, quotes: "", toldBy: null });
    expect(parseStoryInput({ id: "x", title: "t", toldBy: "voiceover", leadWith: "fact" })).toMatchObject({ toldBy: "voiceover" });
    expect(parseStoryInput({ id: "x", title: "t", leadWith: "fact" })).not.toHaveProperty("leadWith");
    expect(parseStoryInput({ ...s, hasScript: true, lengthS: 50 })).toMatchObject({ hasScript: true, lengthS: 50 });
    expect(parseStoryInput({ ...s, hasScript: "yes", lengthS: 47 })).toMatchObject({ hasScript: null, lengthS: null });
    expect(parseStoryInput({ ...s, lengthS: 185 })?.lengthS).toBeNull();
  });

  it("Write has no tone picker or $ markers, and takes optional editorial directions", () => {
    const html = render(createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never, initial: { script: "", platforms: [], directions: "Lead with the vote" } }));
    expect(html).not.toContain("serious or light");
    expect(html).not.toMatch(/>\$</);
    expect(html).toContain('data-testid="write-directions"');
    expect(html).toContain("Lead with the vote");
    const noted = render(createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never, storyNotes: "Audience: Parents" }));
    expect(noted).toContain('data-testid="write-story-notes"');
    expect(noted).toContain("Audience: Parents");
  });

  it("Write sets the length on the Editor's slider, with the advice for the platforms picked", () => {
    const write = (initial: Parameters<typeof WriteScreen>[0]["initial"]) => render(createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never, initial }));
    // 15 seconds to 3 minutes in 5-second steps, marked like the Editor's; with nothing saved it starts at the shortest the platforms suit.
    const html = write({ script: "", platforms: ["facebook", "youtube_shorts", "instagram"] });
    expect(html).toMatch(/type="range"[^>]*min="15"[^>]*max="180"[^>]*step="5"[^>]*value="30"/);
    expect(html).toMatch(/data-testid="write-length-value"[^>]*>30s</);
    const marks = html.slice(html.indexOf('data-testid="write-length-marks"'), html.indexOf('data-testid="length-advice"'));
    expect([...marks.matchAll(/>(\d+(?:min)?(?:\d+s)?)</g)].map((m) => m[1])).toEqual(["15s", "30s", "1min", "1min30s", "2min", "2min30s", "3min"]);
    // The recommended range is shaded green, explained, and each platform's advice links to the guide.
    expect(html).toContain('data-testid="write-length-recommended"');
    expect(html).toContain("Recommended for your platforms: 30s to 1min (green).");
    expect(html).toContain('data-testid="platform-notes"');
    expect(html).toContain("a frame that loops back to the start");
    expect(html).toContain('href="/guide/platform-specs"');
    expect(html).not.toContain("keep their own length");
    // A saved length comes back on the slider.
    const saved = write({ script: "", platforms: ["tiktok"], lengthS: 75 });
    expect(saved).toMatch(/type="range"[^>]*value="75"/);
    expect(saved).toMatch(/data-testid="write-length-value"[^>]*>1min15s</);
    expect(saved).toContain("Recommended for TikTok: 30s to 1min10s (green).");
    // X has no length guidance, so on its own nothing is recommended, and the X post keeps its own length.
    const x = write({ script: "", platforms: ["x"] });
    expect(x).toContain("No length guidance");
    expect(x).not.toContain('data-testid="write-length-recommended"');
    expect(x).toContain("keep their own length");
    expect(write({ script: "", platforms: ["x", "tiktok"] })).toContain("30s to 1min10s (green)");
    expect(write({ script: "", platforms: [] })).toContain("Pick a platform above");
    // With a script in hand on the ideas path, the box asks for the script, not an outline.
    const scripted = render(createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never, story: newStoryInput({ material: "ideas", hasScript: true }) }));
    expect(scripted).toContain("Your script");
    expect(scripted).not.toContain("Written out from your story answers");
  });

  it("Write on the Ideas path: the answers written out in two editable boxes with the slider between, and no separate card", () => {
    const story = newStoryInput({ material: "ideas", hasScript: false, title: "Bike lane vote", script: "The council votes Tuesday.", toldBy: "text", ideaTone: "breaking" });
    const built = materialsText(story);
    const write = (initial: Parameters<typeof WriteScreen>[0]["initial"]) => render(createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never, story, built, initial: { platforms: ["tiktok"], ...initial } }));
    const html = write({ script: built.story, directions: built.directions, from: built });
    expect(html).not.toContain('data-testid="write-brief"');
    expect(html).not.toContain('data-testid="write-story-notes"');
    expect(html).toContain(">Your story<");
    expect(html).toContain("Written out from your story answers.");
    expect(html).toMatch(/data-testid="write-script"[^>]*>Headline: Bike lane vote\n\nOutline and key facts:\nThe council votes Tuesday\.</);
    expect(html).toMatch(/data-testid="write-directions"[^>]*>Who tells it: text on screen only, no voice\./);
    expect(html).toContain("Ending: a serious story, so no send or follow ask beyond “More at 5 on [station]”.");
    expect(html).toMatch(/data-testid="write-directions"[^>]*max[lL]ength="2000"/);
    // In order: the story, the slider with its advice and the word budget, then the directions.
    const at = (id: string) => html.indexOf(`data-testid="${id}"`);
    expect(at("write-script")).toBeLessThan(at("write-length"));
    expect(at("platform-notes")).toBeLessThan(at("write-directions"));
    expect(html).toMatch(/data-testid="write-words"[^>]*>About <!-- -->75<!-- --> <!-- -->words of on-screen text/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*data-testid="write-go"/);
    // No rebuild offer while the boxes hold what they were filled with.
    expect(html).not.toContain('data-testid="write-stale"');
    // An edited box whose answers have changed since gets the offer; the edit stays until it's taken.
    const edited = write({ script: "My own words about the bike lane vote, edited.", directions: built.directions, from: { ...built, story: "Headline: Old headline" } });
    expect(edited).toMatch(/data-testid="write-stale"[^>]*>Your story answers have changed since you edited <!-- -->Your story/);
    expect(edited).toContain('data-testid="write-rebuild"');
    expect(edited).toContain("My own words about the bike lane vote, edited.");
    // A broadcast script keeps the plain slider and the short directions box, with no word budget.
    const broadcast = render(createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never, initial: { script: "", platforms: ["tiktok"] } }));
    expect(broadcast).toContain("Script from broadcast");
    expect(broadcast).not.toContain("Written out from your story answers");
    expect(broadcast).toMatch(/data-testid="write-directions"[^>]*max[lL]ength="1000"/);
    expect(broadcast).not.toContain('data-testid="write-words"');
  });

  it("Write's boxes follow the story answers until edited, and an edited box is only rebuilt when asked", () => {
    const built = { story: "Headline: New", directions: "Tone: breaking." };
    // Nothing saved yet, or saved before the boxes were written out: both start as the answers.
    expect(openBoxes(built, null)).toEqual({ now: built, from: built });
    expect(openBoxes(built, { story: "an old outline", directions: "" })).toEqual({ now: built, from: built });
    // Saved but untouched: they follow the answers as they are now.
    const old = { story: "Headline: Old", directions: "Tone: explainer." };
    expect(openBoxes(built, { ...old, from: old })).toEqual({ now: built, from: built });
    // An edited box keeps its text and what it was filled from; the other still follows.
    const opened = openBoxes(built, { story: "Headline: Old, edited", directions: old.directions, from: old });
    expect(opened).toEqual({ now: { story: "Headline: Old, edited", directions: built.directions }, from: { story: old.story, directions: built.directions } });
    expect(staleBoxes(built, opened.now, opened.from)).toEqual(["story"]);
    // Edited, but the answers haven't changed since it was filled: nothing to rebuild.
    expect(staleBoxes(built, { story: "edited", directions: built.directions }, built)).toEqual([]);
  });

  it("renders a piece with best practices, filming steps and the prompt, script pre-filled", () => {
    const html = render(createElement(PieceScreen, { view: F.pieceVertical }));
    expect(html).toContain("Best practices");
    expect(html).toContain("How to film it");
    expect(html).toContain("Copy prompt");
    expect(html).toContain('href="/version"');
    expect(html).not.toContain("Mark this piece done");
    // Edit is offered on the vertical video piece only.
    expect(html).toContain('data-testid="edit-entry"');
    expect(html).toContain('href="/edit"');
    // Tools and platforms in the guidance are links to where you do the step.
    expect(html).toMatch(/<a [^>]*href="\/tools#tool-mimir"[^>]*>Mimir Editor/);
    expect(html).toMatch(/<a [^>]*href="https:\/\/www\.tiktok\.com\/upload"/);
    const captions = render(createElement(PieceScreen, { view: F.pieceCaptionsNoAi, initialDraft: F.pieceSampleDraft }));
    expect(captions).toContain("[CHECK: street name not in script]");
    expect(captions).toContain("A Dorchester neighborhood group");
    expect(captions).not.toContain('data-testid="edit-entry"');
  });

  it("renders the rest", () => {
    for (const el of [
      createElement(ChatScreen, { view: F.chatReady, onAsk: ok as never }),
      createElement(ChatScreen, { view: F.chatLimitReached, onAsk: ok as never }),
      createElement(ChatScreen, { view: F.chatDisabled, onAsk: ok as never }),
      createElement(GuideIndex, { view: F.guideIndex }),
      createElement(GuideArticle, { view: F.guideArticle }),
      createElement(ToolsScreen, { view: F.tools }),
      createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never }),
      createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never, initialDrafts: F.writeSampleDrafts }),
      createElement(WriteScreen, { view: F.writeDisabled, onVersion: ok as never }),
      createElement(LearnScreen, { view: F.learn }),
      createElement(MoreScreen),
    ]) {
      expect(render(el).length).toBeGreaterThan(50);
    }
  });

  it("Edit opens on the brief, with a mic on every text box, and says when AI isn't set up", () => {
    const html = render(createElement(EditScreen, { view: F.editReady, onPlan: ok as never, onRevise: ok as never }));
    expect(html).toContain("Did the reporter record anything new for this reel?");
    expect(html).toContain("Nothing new");
    expect(html).toContain("On-camera recap");
    // Target length is a slider up to 3 minutes, shown as 30s, 1min30s and so on.
    expect(html).toMatch(/type="range"[^>]*min="15"[^>]*max="180"[^>]*step="5"[^>]*value="30"/);
    expect(html).toMatch(/data-testid="edit-length-value"[^>]*>30s</);
    const marks = html.slice(html.indexOf('data-testid="edit-length-marks"'), html.indexOf('data-testid="edit-length-fit"'));
    expect([...marks.matchAll(/>(\d+(?:min)?(?:\d+s)?)</g)].map((m) => m[1])).toEqual(["15s", "30s", "1min", "1min30s", "2min", "2min30s", "3min"]);
    // The length picked on the platform step comes in already set on the slider.
    const picked = render(createElement(EditScreen, { view: F.editReady, onPlan: ok as never, onRevise: ok as never, initialBrief: { lengthS: 75 } }));
    expect(picked).toMatch(/type="range"[^>]*value="75"/);
    expect(picked).toMatch(/data-testid="edit-length-value"[^>]*>1min15s</);
    expect(html).toContain("Suits Instagram Reels, TikTok, YouTube Shorts and Facebook Reels.");
    expect(html.match(/data-testid="mic"/g)).toHaveLength(3); // must include, must leave out, editing direction
    expect(html).not.toMatch(/Video type|Tone|Sensitivity/);
    // The reel is named by its Title (not a slug), and its style is the caption font only.
    expect(html).toMatch(/<label[^>]*>Title<\/label>/);
    expect(html).not.toMatch(/>Slug</);
    const style = html.slice(html.indexOf('data-testid="edit-style"'));
    expect(style).toContain("Caption font");
    expect(style).toContain('data-testid="edit-font-Arial"');
    expect(style).not.toMatch(/When should b-roll come in|Gaps between cutaways|Look and sound|Natural sound|Photos and stills|Courtesy/);
    expect(render(createElement(EditScreen, { view: F.editDisabled, onPlan: ok as never, onRevise: ok as never }))).toContain("Edit isn&#x27;t set up yet");
  });

  it("Edit starts from what the story already answered: title as the slug, on camera asks for the Mimir footage", () => {
    const html = render(createElement(EditScreen, { view: F.editReady, onPlan: ok as never, onRevise: ok as never, initialBrief: { slug: "Pumpkin regatta", reporter: "recap_video" } }));
    expect(html).toContain('value="Pumpkin regatta"');
    expect(html).toContain('data-testid="edit-mimir-note"');
    expect(html).toContain("Bring your on-camera footage from Mimir.");
    const plain = render(createElement(EditScreen, { view: F.editReady, onPlan: ok as never, onRevise: ok as never }));
    expect(plain).not.toContain('data-testid="edit-mimir-note"');
    // The guided flow's editorial directions arrive as the editing direction.
    const directed = render(createElement(EditScreen, { view: F.editReady, onPlan: ok as never, onRevise: ok as never, initialBrief: { slug: "Cell tower", source: "package", direction: "Lead with the school" } }));
    expect(directed).toContain("Lead with the school");
  });

  it("Edit lets you step back to a plan you've already left, and only then", () => {
    const brief = { brief: { slug: "musk_starlink", lengthS: 30, source: "package", reporter: "none", reporterName: "", reporterWords: "", mustInclude: "", mustAvoid: "", direction: "" }, rows: [], reporterFile: null, originalFolder: "" };
    const plan = { version: 4, target_s: 30, duration_s: 24.6, changed: "Shortened beat 2.", feedback: { overall: "", beats: [{ n: 1, comment: "start on the anchor" }], names: [] }, why: [], beats: [], checks: [], names: [{ name: "Weijia Jiang", who: "CBS News senior White House correspondent", source: "the transcript", beats: [1], heard_as: "Wade Jang" }] };
    const job = { input: {}, analyses: new Map(), sources: new Map(), files: new Map(), thumbs: {} };
    const session = (delivery: unknown) => ({ stage: "review", brief, job, plans: [plan], delivery });
    const at = (delivery: unknown) => render(createElement(EditScreen, { view: F.editReady, onPlan: ok as never, onRevise: ok as never, initialSession: session(delivery) as never }));

    // Files already made: the step goes back to them, so reading the plan again costs nothing.
    const made = at({ version: 4, at: new Date(), cut: { duration: 24.6, video: [], audio: [] }, captions: [], warnings: [], xml: "<xmeml/>" });
    expect(made).toContain('data-testid="edit-step-delivery"');
    expect(made).toContain("Back to the files");

    // No files yet: nothing to go forward to, so the step stays plain text.
    expect(at(null)).not.toContain('data-testid="edit-step-delivery"');

    // The brief is never a click away, because planning again from there clears the plans.
    expect(made).not.toContain('data-testid="edit-step-brief"');
  });

  it("Edit keeps a cut reachable from the brief, so a failed run doesn't strand it", () => {
    // What a project looks like after a run died part-way: back on the brief, with the
    // plan and files it already had still saved. They used to be written over with nulls
    // before the run started, so a crash left nothing behind.
    const brief = { brief: { slug: "musk_starlink", lengthS: 30, source: "package", reporter: "none", reporterName: "", reporterWords: "", mustInclude: "", mustAvoid: "", direction: "" }, rows: [], reporterFile: null, originalFolder: "" };
    const plan = { version: 4, target_s: 30, duration_s: 24.6, changed: null, feedback: null, why: [], beats: [], checks: [], names: [] };
    const job = { input: {}, analyses: new Map(), sources: new Map(), files: new Map(), thumbs: {} };
    const delivery = { version: 4, at: new Date(), cut: { duration: 24.6, video: [], audio: [] }, captions: [], warnings: [], xml: "<xmeml/>" };
    const html = render(createElement(EditScreen, { view: F.editReady, onPlan: ok as never, onRevise: ok as never, initialSession: { stage: "brief", brief, job, plans: [plan], delivery } as never }));

    expect(html).toContain('data-testid="edit-step-review"');
    expect(html).toContain('data-testid="edit-step-delivery"');

    // With nothing saved, as after a genuine "Start a new cut", they stay plain text.
    const cleared = render(createElement(EditScreen, { view: F.editReady, onPlan: ok as never, onRevise: ok as never, initialSession: { stage: "brief", brief, job: null, plans: [], delivery: null } as never }));
    expect(cleared).not.toContain('data-testid="edit-step-review"');
    expect(cleared).not.toContain('data-testid="edit-step-delivery"');
  });

  it("Edit marks names and spellings as required on the Words step, and keeps them off the plan review", () => {
    const brief = { brief: { slug: "musk_starlink", lengthS: 30, source: "package", reporter: "none", reporterName: "", reporterWords: "", mustInclude: "", mustAvoid: "", direction: "" }, rows: [], reporterFile: null, originalFolder: "" };
    const plan = { version: 1, target_s: 30, duration_s: 24.6, changed: null, feedback: null, why: [], beats: [], checks: [], names: [{ name: "Weijia Jiang", who: "CBS News senior White House correspondent", source: "the transcript", beats: [1], heard_as: "Wade Jang" }] };
    const job = { input: { brief: brief.brief }, analyses: new Map(), sources: new Map(), files: new Map(), thumbs: {} };
    const at = (stage: string) => render(createElement(EditScreen, { view: F.editReady, onPlan: ok as never, onRevise: ok as never, initialSession: { stage, brief, job, plans: [plan], delivery: null } as never }));

    // Step 2 approves the edit. Spellings are no longer a reason to wait for a new plan.
    const review = at("review");
    expect(review).not.toContain('data-testid="plan-names"');
    expect(review).toContain("Next you check the words");

    // Step 3 approves the words, names first.
    const words = at("words");
    expect(words).toContain('data-testid="words-names"');
    expect(words).toContain("required before you can build the files"); // read out to a screen reader
    expect(words).toContain("Every one has to be ticked before you can build the files.");
    expect(words).toMatch(/Names and spellings[\s\S]{0,200}?\*/); // the star sits in the heading
    expect(words).toMatch(/Transcript heard &quot;(<!-- -->)?Wade Jang/);
    // Advice, not a block: the free text stays editable.
    expect(words).toContain('data-testid="words-advice"');
    expect(words).toContain("go back and revise the plan");
    expect(words).toMatch(/data-testid="words-build"[^>]*disabled/); // not until the name is ticked
  });

  it("Edit shows what the plan leaves out under it, closed until opened", () => {
    const brief = { brief: { slug: "musk_starlink", lengthS: 30, source: "package", reporter: "none", reporterName: "", reporterWords: "", mustInclude: "", mustAvoid: "", direction: "" }, rows: [], reporterFile: null, originalFolder: "" };
    const plan = { version: 1, target_s: 30, duration_s: 24.6, changed: null, feedback: null, why: [], beats: [], checks: [], names: [] };
    const words = "The city says a second boat will run by the spring of next year.".split(" ").map((w, i) => ({ t: 2 + i * 0.35, w }));
    const analyses = new Map([["s1", { sourceId: "s1", words, env: { t0: 0.01, step: 0.02, db: [] }, shots: [] }]]);
    const job = { input: { brief: brief.brief }, analyses, sources: new Map(), files: new Map(), thumbs: {} };
    const html = render(createElement(EditScreen, { view: F.editReady, onPlan: ok as never, onRevise: ok as never, initialSession: { stage: "review", brief, job, plans: [plan], delivery: null } as never }));
    expect(html).toContain('data-testid="plan-left-out"');
    expect(html).not.toMatch(/data-testid="plan-left-out"[^>]*\bopen\b/);
    expect(html).toContain("1 soundbite from the footage isn&#x27;t in the reel");
    expect(html).toContain("The city says a second boat will run by the spring of next year.");
  });

  it("Edit's Files step offers the Premiere XML and the MP4, and no SRT", () => {
    const cut = { duration: 24.6, video: [], audio: [], beats: [] };
    const html = render(createElement(Delivery, { slug: "Musk Starlink", version: 4, approvedAt: new Date(), cut, captions: [], warnings: [], xml: "<xmeml/>", sources: [], files: new Map(), folder: "" }));
    expect(html).toContain("musk_starlink_v4.xml");
    expect(html).toContain("musk_starlink_v4.mp4");
    expect(html).toContain("Full quality, 1080 x 1920");
    expect(html).not.toContain("_preview.mp4");
    expect(html).not.toMatch(/\.srt|SRT/);
  });

  it("Edit's MP4 is made from the originals: with proxies in the brief, the download says it asks for their folder", () => {
    const source = { id: "s1", role: "package", originalName: "HARBOR FERRY PKG.mp4", originalFolder: "", width: 1920, height: 1080, fps: 29.97, duration: 120, hasVideo: true, audioRate: 48000, audioChannels: 2 };
    const clip = { beat: 1, label: "a", source: "s1", src_in: 10, reel_in: 0, reel_out: 4, cx: 0.5, cx_end: null, zoom: 1, face: false, opens: true, fit: "fill" };
    const cut = { duration: 4, video: [clip], audio: [{ beat: 1, label: "a", source: "s1", src_in: 10, reel_in: 0, reel_out: 4 }], beats: [] };
    const props = { slug: "Harbor ferry", version: 1, approvedAt: new Date(), cut, captions: [], warnings: [], xml: "<xmeml/>", sources: [source], folder: "" } as never;
    const proxy = render(createElement(Delivery, { ...(props as object), files: new Map([["s1", new File([], "HARBOR FERRY PKG_proxy.mp4")]]) } as never));
    expect(proxy).toContain("the first download asks for its folder");
    expect(proxy).toContain("Made from the proxy, so it looks softer than the full-quality download.");
    const original = render(createElement(Delivery, { ...(props as object), files: new Map([["s1", new File([], "harbor ferry pkg.mp4")]]) } as never));
    expect(original).toContain("Made from the footage in the brief.");
    expect(original).not.toContain("asks for its folder");
  });

  const logo = newLogo({ fileName: "WBZ News.png", width: 400, height: 200, opaque: true });
  const second = newLogo({ fileName: "CBS Eye.png", width: 300, height: 300, opaque: false }, [logo]);
  const actions = { add: async () => logo, change: () => {}, remove: async () => {} };
  const pic = (name: string) => ({ blob: new Blob(), url: `blob:${name}` });
  const station = (logos: StationLogoSet | undefined) => render(createElement(StationSetup, { initial: null, logos, logoActions: actions, onSave: () => {} }));

  it("Station style asks only for an upload until there's a logo, then shows it on the phone with its controls", () => {
    const none = station({ folder: "", logos: [] });
    expect(none).toContain('data-testid="taste-logo-file"');
    expect(none).toContain("(optional: PNG or JPEG, up to 5)");
    expect(none).toContain('accept=".png,.jpg,.jpeg,image/png,image/jpeg"');
    expect(none).toContain("kept in this browser as soon as you add it, until you remove it");
    expect(none).not.toContain('data-testid="taste-logo-frame"');
    expect(station(undefined)).toContain("Looking for your logos");

    const html = station({ folder: "", logos: [{ logo, image: pic("wbz") }] });
    expect(html).toContain('data-testid="taste-logo-frame"');
    // The sample frame is a reel on a phone: a city photo, the status bar, and an app's buttons and account line. No striped zones.
    expect(html).toContain('data-testid="taste-logo-phone"');
    expect(html).toMatch(/<img[^>]*logo-sample-scene\.jpg/);
    expect(html).toContain("9:41");
    expect(html).toContain("yourstation");
    expect(html).not.toContain("repeating-linear-gradient");
    expect(html).not.toContain("striped");
    expect(html).toMatch(/aria-checked="true"[^>]*data-testid="taste-logo-spot-top_right"/); // the default spot
    expect(html).toContain("13% of the frame&#x27;s width");
    expect(html).not.toMatch(/type="range"[^>]*data-testid="taste-logo-size"/); // no size slider: the corners resize it
    expect(html.match(/type="range"/g)).toHaveLength(1); // only opacity
    expect(html).toMatch(/data-testid="taste-logo-opacity"/);
    expect(html).toContain("From the Platform guide: Instagram lists watermarks among the things it shows less.");
    expect(html).toContain("no see-through background"); // this one is opaque
    expect(html).toContain('download="WBZ News.png"');
    expect(html).not.toContain("where Instagram or TikTok put their buttons and text"); // the default spot is clear of them
    expect(html).toContain("**WBZ News.png:** top right"); // in the TASTE.md preview
  });

  it("Station style shows every logo on the one phone, with corners only on the one picked", () => {
    const html = station({ folder: "/Volumes/Graphics/Logos", logos: [{ logo, image: pic("wbz") }, { logo: second, image: pic("eye") }] });
    expect(html.match(/data-testid="taste-logo-placed"/g)).toHaveLength(2);
    expect(html.match(/data-testid="taste-logo-corner"/g)).toHaveLength(4);
    expect(html.match(/data-testid="taste-logo-item"/g)).toHaveLength(2);
    expect(html.match(/data-testid="taste-logo-download"/g)).toHaveLength(2);
    expect(html).toContain("Your logos");
    expect(html).toContain("Where WBZ News.png goes"); // the first is picked until another is
    expect(html).toContain('value="/Volumes/Graphics/Logos"'); // one folder for all of them
    expect(html).toContain("Where Premiere finds them:** /Volumes/Graphics/Logos.");

    // A logo whose picture is gone from this browser: said in the list, left off the phone.
    const gone = station({ folder: "", logos: [{ logo, image: null }] });
    expect(gone).toContain("Not in this browser any more. Remove it and add it again.");
    expect(gone).not.toContain('data-testid="taste-logo-placed"');
    expect(gone).not.toContain('data-testid="taste-logo-download"');
  });

  it("Plan review has one switch for the station's logos, on by default, and shows them on the frames while it's on", () => {
    const plan = { version: 1, target_s: 30, duration_s: 24.6, changed: null, feedback: null, why: [], checks: [], names: [], beats: [{ n: 1, audio: { kind: "SOT", speaker: "Mayor", text: "We said yes.", source: "s1", src_in: 0, src_out: 3, verified: true }, video: [{ shot: "s1-V1", source: "s1", src_in: 0, src_out: 3, label: "Mayor at podium", framing: "", cx: 0.5, cx_end: null, zoom: 1, cue: "" }], reel_in: 0, reel_out: 3, keep_pauses: false, trims: [], note: "", alternates: [] }] };
    const at = (on: boolean, items = [{ src: "blob:logo", placement: logo }]) => render(createElement(PlanReview, { plans: [plan] as never, thumbs: { "s1-V1": "blob:frame" }, busy: false, onSend: () => {}, onApprove: () => {}, remaining: 5, logos: { items, on, onToggle: () => {} } }));
    const on = at(true);
    expect(on).toMatch(/role="switch" aria-checked="true"/);
    expect(on).toContain("Station logo on this reel");
    expect(on).toContain("On: top right, at 70% opacity");
    expect(on.match(/data-testid="plan-logo-over"/g)).toHaveLength(2); // the sample beside the switch, and the shot
    const off = at(false);
    expect(off).toMatch(/role="switch" aria-checked="false"/);
    expect(off).not.toContain('data-testid="plan-logo-over"');
    // Two logos: still one switch, and both on every frame.
    const two = at(true, [
      { src: "blob:logo", placement: logo },
      { src: "blob:eye", placement: second },
    ]);
    expect(two.match(/role="switch"/g)).toHaveLength(1);
    expect(two).toContain("Station logos on this reel");
    expect(two).toContain("On: all 2, where your station placed them");
    expect(two.match(/data-testid="plan-logo-over"/g)).toHaveLength(4);
    // No logo saved: no switch.
    expect(render(createElement(PlanReview, { plans: [plan] as never, thumbs: {}, busy: false, onSend: () => {}, onApprove: () => {}, remaining: 5 }))).not.toContain('data-testid="plan-logo"');
  });
});
