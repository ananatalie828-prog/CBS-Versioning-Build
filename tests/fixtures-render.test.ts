// Every fixture state renders without throwing, so the design session can rely
// on them. Server-rendered to a string; client components render their initial state.
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import * as F from "@/lib/fixtures/views";
import { HomeScreen } from "@/components/HomeScreen";
import { ProjectList } from "@/components/ProjectsScreen";
import { draftingNotes, newStoryInput, parseStoryInput, storyFacts } from "@/lib/story-input";
import type { ProjectProgress } from "@/lib/projects";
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
  const progress = (patch: Partial<ProjectProgress> = {}): ProjectProgress => ({ story: newStoryInput({ id: "p1" }), started: false, piecesDrafted: 0, writeDrafts: 0, questions: 0, edit: null, ...patch });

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
    expect(have).toContain("Ideas / story outline");
    expect(flow({ title: "Cell tower", material: "ideas" })).toContain('data-step="platform"');
    // Five platforms, X included, none picked for you; no long-form YouTube.
    const platforms = flow({ title: "Cell tower", material: "ideas" }, "platform");
    expect(platforms.match(/data-testid="pick-/g)).toHaveLength(5);
    expect(platforms).toContain('data-testid="pick-x"');
    expect(platforms).not.toContain('data-testid="pick-youtube"');
    expect(platforms).not.toMatch(/aria-checked="true"/);
    expect(platforms).toContain("Pick a platform to see the lengths that work there.");
    // Lengths are timecodes from 00:15 to 01:45.
    for (const t of ["00:15", "00:30", "00:45", "01:00", "01:15", "01:30", "01:45"]) expect(platforms).toContain(`>${t}<`);
    expect(platforms).not.toMatch(/\d+ s</);
    const tt = flow({ title: "Cell tower", material: "ideas", platforms: ["tiktok", "youtube_shorts"] }, "platform");
    expect(tt).toContain("00:30, 00:45, 01:00 (green)");
    expect(tt).toContain('data-testid="platform-notes"');
    expect(tt).toContain("a frame that loops back to the start");
    // X has no length guidance, so on its own nothing is recommended, and it doesn't narrow the others.
    expect(flow({ title: "Cell tower", material: "ideas", platforms: ["x"] }, "platform")).toContain("No length guidance");
    expect(flow({ title: "Cell tower", material: "ideas", platforms: ["x", "tiktok"] }, "platform")).toContain("00:30, 00:45, 01:00 (green)");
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
    const ideas = flow({ ...done, material: "ideas" });
    expect(ideas).toContain('data-testid="go-write"');
    expect(ideas).not.toContain('data-testid="go-edit"');
    expect(ideas).not.toContain('href="/edit"');
    // Ideas get their own questions; the package's editorial notes stay on the package path.
    for (const id of ["story-one-line", "story-hook", "story-audience", "story-facts", "story-assets", "asset-footage", "asset-sound", "asset-graphics", "asset-photos", "tone-breaking", "tone-explainer", "tone-light", "story-cta", "story-script"])
      expect(ideas).toContain(`data-testid="${id}"`);
    expect(ideas).not.toContain('data-testid="story-include"');
    expect(ideas).not.toContain('data-testid="story-avoid"');
    expect(ideas).not.toContain('data-testid="story-directions"');
    expect(pkg).not.toContain('data-testid="story-one-line"');
    // The story in one sentence is required before Write opens.
    expect(ideas).toMatch(/<button[^>]*disabled=""[^>]*data-testid="go-write"/);
    expect(ideas).not.toContain('href="/write"');
    const ready = flow({ ...done, material: "ideas", oneLine: "Neighbors fight a cell tower by the school." });
    expect(ready).toContain('href="/write"');
    expect(ready).toMatch(/<a[^>]*data-testid="go-write"/);
  });

  it("the ideas answers reach Write: facts as material, the rest as direction, and only on the ideas path", () => {
    const answers = {
      material: "ideas" as const,
      oneLine: "Neighbors fight a cell tower by the school.",
      keyFacts: "Vote is Nov. 18.",
      hook: "60 neighbors. One tower.",
      audience: "Parents",
      assets: ["footage" as const, "photos" as const],
      assetsNote: "Drone shot",
      ideaTone: "explainer" as const,
      cta: "Follow for the vote",
      lengthS: 45,
    };
    const s = newStoryInput({ ...answers, mustInclude: "old package note", mustAvoid: "old package note" });
    expect(storyFacts(s)).toBe("The story in one sentence: Neighbors fight a cell tower by the school.\n\nKey facts:\nVote is Nov. 18.");
    const notes = draftingNotes(s);
    expect(notes).toContain("Target length: about 45 seconds.");
    expect(notes).toContain("Hook for this platform: 60 neighbors. One tower.");
    expect(notes).toContain("Audience: Parents");
    expect(notes).toContain("Available to show: footage, photos. Drone shot");
    expect(notes).toContain("Tone: explainer.");
    expect(notes).toContain("Call to action: Follow for the vote");
    expect(notes).not.toContain("Vote is Nov. 18"); // facts never go in the directions
    expect(notes).not.toContain("old package note"); // must include / leave out are package-only
    const pkg = { ...s, material: "package" as const };
    expect(storyFacts(pkg)).toBe("");
    expect(draftingNotes(pkg)).toBe("Target length: about 45 seconds.\nMust include: old package note\nMust leave out: old package note");
    // Saved and read back, malformed values dropped.
    expect(parseStoryInput(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(parseStoryInput({ id: "x", title: "t", assets: ["photos", "nope"], ideaTone: "angry" })).toMatchObject({ assets: ["photos"], ideaTone: null });
    // Write shows the facts and drafts from them.
    const write = render(createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never, storyFacts: storyFacts(s), ideas: true, initial: { script: "", platforms: ["tiktok"] } }));
    expect(write).toContain('data-testid="write-story-facts"');
    expect(write).toContain("Key facts:");
    expect(write).not.toContain("Script from broadcast");
    expect(render(createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never }))).toContain("Script from broadcast");
    expect(write).not.toMatch(/<button[^>]*disabled=""[^>]*data-testid="write-go"/);
  });

  it("Write has no tone picker or $ markers, and takes optional editorial directions", () => {
    const html = render(createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never, initial: { script: "", platforms: [], directions: "Lead with the vote" } }));
    expect(html).not.toContain("serious or light");
    expect(html).not.toMatch(/>\$</);
    expect(html).toContain('data-testid="write-directions"');
    expect(html).toContain("Lead with the vote");
    const noted = render(createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never, storyNotes: "Target length: about 45 seconds." }));
    expect(noted).toContain('data-testid="write-story-notes"');
    expect(noted).toContain("about 45 seconds");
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
    expect(html).toContain("musk_starlink_v4_preview.mp4");
    expect(html).not.toMatch(/\.srt|SRT/);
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
