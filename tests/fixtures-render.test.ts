// Every fixture state renders without throwing, so the design session can rely
// on them. Server-rendered to a string; client components render their initial state.
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import * as F from "@/lib/fixtures/views";
import { TodayScreen } from "@/components/TodayScreen";
import { StoryScreen } from "@/components/StoryScreen";
import { Board } from "@/components/Board";
import { SocialScreen } from "@/components/SocialScreen";
import { ChatScreen } from "@/components/ChatScreen";
import { GuideArticle, GuideIndex } from "@/components/Guide";
import { ToolsScreen } from "@/components/ToolsScreen";
import { ProfileScreen } from "@/components/ProfileScreen";
import { LoginScreen } from "@/components/LoginScreen";
import { WriteScreen } from "@/components/WriteScreen";
import { LearnScreen } from "@/components/LearnScreen";
import { MoreScreen } from "@/components/MoreScreen";
import { PieceScreen } from "@/components/PieceScreen";

const ok = async () => ({ ok: true as const });
const noop = async () => {};
const storyActions = { claim: ok, release: ok, setStatus: ok, setLinks: ok, reassign: ok, setTone: ok, flagBroll: ok };
const socialActions = { assign: ok, unassign: ok, addWriteIn: ok as never, removeWriteIn: ok, restoreWriteIn: ok, saveRanking: ok, previewCsv: ok as never, importCsv: ok as never, resolveBroll: ok };
const render = (el: Parameters<typeof renderToString>[0]) => renderToString(el);

describe("fixture states render", () => {
  it.each(Object.entries({ todayFull: F.todayFull, todayNothingAssigned: F.todayNothingAssigned, todayEmptyList: F.todayEmptyList, todayStale: F.todayStale, todayExpired: F.todayExpired, todayNoData: F.todayNoData, todayAsSocial: F.todayAsSocial, todayAsSocialEmpty: F.todayAsSocialEmpty }))(
    "Today: %s",
    (_name, view) => {
      expect(render(createElement(TodayScreen, { view }))).toContain("From the editorial meeting");
    },
  );

  it.each(Object.entries({ storyOpen: F.storyOpen, storyMineEditing: F.storyMineEditing, storyMinePosted: F.storyMinePosted, storyTaken: F.storyTaken, storyAsSocial: F.storyAsSocial }))(
    "Story: %s",
    (_name, view) => {
      expect(render(createElement(StoryScreen, { view, actions: storyActions }))).toContain(view.card.title.replace(/'/g, "&#x27;"));
    },
  );

  it("puts the MSJ's own story first and highlighted", () => {
    const html = render(createElement(TodayScreen, { view: F.todayFull }));
    expect(html.indexOf(F.listMine.title)).toBeLessThan(html.indexOf(F.listOpen.title));
    expect(html).toContain('data-mine="true"');
    expect(html).toContain("Your story");
  });

  it("shows the social team the b-roll banner, and MSJs the b-roll button", () => {
    expect(render(createElement(TodayScreen, { view: F.todayAsSocial }))).toContain("2 b-roll notes");
    expect(render(createElement(StoryScreen, { view: F.storyMineEditing, actions: storyActions }))).toContain("Notify social team to check b-roll for additional content");
    expect(render(createElement(StoryScreen, { view: F.storyAsSocial, actions: storyActions }))).not.toContain("Notify social team");
  });

  it("lists what to make on the story page", () => {
    const html = render(createElement(StoryScreen, { view: F.storyMineEditing, actions: storyActions }));
    for (const p of ["Vertical video", "Selfie video", "Captions"]) expect(html).toContain(p);
  });

  it("renders a piece with best practices, filming steps and the prompt", () => {
    const html = render(createElement(PieceScreen, { view: F.pieceVertical, onDraft: ok as never }));
    expect(html).toContain("Best practices");
    expect(html).toContain("How to film it");
    expect(html).toContain("Copy prompt");
    // Tools and platforms in the guidance are links to where you do the step.
    expect(html).toMatch(/<a [^>]*href="\/tools#tool-mimir"[^>]*>Mimir Editor/);
    expect(html).toMatch(/<a [^>]*href="https:\/\/www\.tiktok\.com\/upload"/);
    expect(render(createElement(PieceScreen, { view: F.pieceCaptionsNoAi, onDraft: ok as never, initialDraft: F.pieceSampleDraft }))).toContain("[CHECK: street name not in script]");
  });

  it("lets the social team add, delete and recover editorial stories on Today; MSJs only see the list", () => {
    const editorialActions = { addWriteIn: ok as never, removeWriteIn: ok, restoreWriteIn: ok };
    const social = render(createElement(TodayScreen, { view: F.todayAsSocial, actions: editorialActions }));
    expect(social).toContain('data-testid="add-story-open"');
    expect(social).toContain('data-testid="delete-story"');
    expect(social).toContain('data-testid="recover-deleted"');
    expect(render(createElement(TodayScreen, { view: F.todayAsSocialEmpty, actions: editorialActions }))).toContain('data-testid="editorial-empty"');
    const msj = render(createElement(TodayScreen, { view: F.todayFull }));
    expect(msj).not.toContain("add-story-open");
    expect(msj).not.toContain("delete-story");
  });

  it("puts Chartbeat and the typed-in editorial list side by side, with an empty state to type into", () => {
    const html = render(createElement(SocialScreen, { view: F.socialMorning, actions: socialActions }));
    expect(html).toContain('data-testid="chartbeat-column"');
    expect(html).toContain('data-testid="editorial-column"');
    expect(html).toContain('data-testid="add-story-open"');
    const empty = { ...F.socialMorning, assign: { ...F.socialMorning.assign, editorial: [] } };
    expect(render(createElement(SocialScreen, { view: empty, actions: socialActions }))).toContain('data-testid="editorial-empty"');
  });

  it("renders the rest", () => {
    for (const el of [
      createElement(Board, { view: F.boardBusy }),
      createElement(Board, { view: F.boardEmpty }),
      createElement(SocialScreen, { view: F.socialMorning, actions: socialActions }),
      createElement(SocialScreen, { view: F.socialNoChartbeat, actions: socialActions }),
      createElement(ChatScreen, { view: F.chatReady, onAsk: ok as never }),
      createElement(ChatScreen, { view: F.chatLimitReached, onAsk: ok as never }),
      createElement(ChatScreen, { view: F.chatDisabled, onAsk: ok as never }),
      createElement(GuideIndex, { view: F.guideIndex }),
      createElement(GuideArticle, { view: F.guideArticle }),
      createElement(ToolsScreen, { view: F.tools }),
      createElement(ProfileScreen, { view: F.profile, onSave: ok, onSignOut: noop }),
      createElement(LoginScreen, { view: F.loginEmail, onSendCode: ok, onVerify: ok, onDemo: ok }),
      createElement(LoginScreen, { view: F.loginExpiredLink, onSendCode: ok, onVerify: ok, onDemo: ok }),
      createElement(LoginScreen, { view: F.loginDemo, onSendCode: ok, onVerify: ok, onDemo: ok }),
      createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never }),
      createElement(WriteScreen, { view: F.writeReady, onVersion: ok as never, initialDrafts: F.writeSampleDrafts }),
      createElement(WriteScreen, { view: F.writeDisabled, onVersion: ok as never }),
      createElement(LearnScreen, { view: F.learn }),
      createElement(MoreScreen, { viewer: F.profile.viewer }),
    ]) {
      expect(render(el).length).toBeGreaterThan(50);
    }
  });
});
