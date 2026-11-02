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

const ok = async () => ({ ok: true as const });
const noop = async () => {};
const storyActions = { claim: ok, release: ok, setStatus: ok, setLinks: ok, reassign: ok, setTone: ok };
const render = (el: Parameters<typeof renderToString>[0]) => renderToString(el);

describe("fixture states render", () => {
  it.each(Object.entries({ todayFull: F.todayFull, todayPartialWatchlist: F.todayPartialWatchlist, todayEmptyWatchlist: F.todayEmptyWatchlist, todayStale: F.todayStale, todayExpired: F.todayExpired, todayNoData: F.todayNoData, todayNoTrending: F.todayNoTrending }))(
    "Today: %s",
    (_name, view) => {
      const html = render(createElement(TodayScreen, { view, actions: { claim: ok, release: ok } }));
      expect(html).toContain("Watch List");
    },
  );

  it.each(Object.entries({ storyOpen: F.storyOpen, storyMineEditing: F.storyMineEditing, storyMinePosted: F.storyMinePosted, storyTaken: F.storyTaken, storyAsSocial: F.storyAsSocial }))(
    "Story: %s",
    (_name, view) => {
      expect(render(createElement(StoryScreen, { view, actions: storyActions }))).toContain(view.card.title.replace(/'/g, "&#x27;"));
    },
  );

  it("labels taken cards with the owner", () => {
    expect(render(createElement(TodayScreen, { view: F.todayFull, actions: { claim: ok, release: ok } }))).toContain("On it: <!-- -->Jordan Lee");
  });

  it("renders the rest", () => {
    for (const el of [
      createElement(Board, { view: F.boardBusy }),
      createElement(Board, { view: F.boardEmpty }),
      createElement(SocialScreen, { view: F.socialMorning, actions: { saveWatchlist: ok, saveRanking: ok, previewCsv: ok as never, importCsv: ok as never, assign: ok } }),
      createElement(SocialScreen, { view: F.socialNoChartbeat, actions: { saveWatchlist: ok, saveRanking: ok, previewCsv: ok as never, importCsv: ok as never, assign: ok } }),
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
