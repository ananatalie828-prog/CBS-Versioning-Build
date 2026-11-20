// Every fixture state renders without throwing, so the design session can rely
// on them. Server-rendered to a string; client components render their initial state.
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import * as F from "@/lib/fixtures/views";
import { HomeScreen } from "@/components/HomeScreen";
import { VersionScreen } from "@/components/VersionScreen";
import { ChatScreen } from "@/components/ChatScreen";
import { GuideArticle, GuideIndex } from "@/components/Guide";
import { ToolsScreen } from "@/components/ToolsScreen";
import { WriteScreen } from "@/components/WriteScreen";
import { LearnScreen } from "@/components/LearnScreen";
import { MoreScreen } from "@/components/MoreScreen";
import { PieceScreen } from "@/components/PieceScreen";
import { EditScreen } from "@/components/edit/EditScreen";

const ok = async () => ({ ok: true as const });
const render = (el: Parameters<typeof renderToString>[0]) => renderToString(el);

describe("fixture states render", () => {
  it("opens on 'What story are you versioning?' with Chartbeat's top stories below, no sign-in", () => {
    const html = render(createElement(HomeScreen, { view: F.homeOk }));
    expect(html).toContain("What story are you versioning?");
    expect(html).toContain('href="/version?new=1"');
    expect(html).toContain(`href="/version?from=${F.homeOk.chartbeat[0].id}"`);
    expect(html.match(/data-testid="chartbeat-story"/g)).toHaveLength(F.homeOk.chartbeat.length);
    expect(html).not.toMatch(/sign in|log in/i);
    expect(render(createElement(HomeScreen, { view: F.homeStale }))).toContain("more than 30 minutes old");
    expect(render(createElement(HomeScreen, { view: F.homeNoData }))).toContain("No Chartbeat data yet");
  });

  it("the story page waits for this device's saved answers before drawing (no flash of an empty form)", () => {
    expect(render(createElement(VersionScreen, { seed: F.storyChartbeat, fresh: false }))).toContain('data-testid="loading"');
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
    expect(html).toContain("Suitable for Instagram Reels, TikTok and YouTube Shorts");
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
  });
});
