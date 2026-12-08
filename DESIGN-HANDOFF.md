# Design handoff

The UI follows cbsnews.com/boston: black ink (`#101010`) on white, gray hairlines, 4px corners, a serif bold for headlines and a clean sans for everything else, red only for what's live. CBS's own fonts (TT Norms Pro Serif, Proxima Nova) are licensed, so Source Serif 4 and Figtree stand in, loaded with `next/font` in `app/layout.tsx`. The logo is the black CBS eye with an "MSJ Hub / CBS News Boston" lockup (`components/Logo.tsx`); the favicon (`app/icon.svg`) and home-screen icons are the same eye. Green still marks "built into the hub". Desktop gets a left sidebar; phones get a slim rail.

Design tokens live in `app/globals.css` (light + dark) and are exposed to Tailwind as `bg-surface`, `text-ink-2`, `text-blue-ink`, etc. Shared pieces are in `components/ui.tsx`. Use tokens, never raw hex. Accessibility and polish follow the UI UX Pro Max checklist: 4.5:1 contrast, visible focus rings, 44px tap targets, SVG icons (lucide-react, no emoji), 150–300ms transitions, reduced motion respected, no horizontal scroll at 375px.

## The rule

**Replace `components/` (and `app/globals.css`) freely. Don't change anything in `lib/` without updating its tests.**

Pages in `app/` fetch data, build one view model, and pass it to a component with callbacks. Components never fetch data or touch Supabase. If a new design needs data a view model doesn't have, add the field in `lib/view-models.ts` and fill it in `lib/feed.ts`. Don't query from a component.

## What each screen receives

All types are in `lib/view-models.ts`. Fake data for every state is in `lib/fixtures/views.ts`, so you can render any screen with no database.

| Screen | Route | Component | View model | Callbacks | Fixture states |
|---|---|---|---|---|---|
| Today | `/today` | `TodayScreen` | `TodayView` | `claim(storyId)`, `release(pickupId)` | `todayFull`, `todayPartialWatchlist`, `todayEmptyWatchlist`, `todayStale`, `todayExpired`, `todayNoData`, `todayNoTrending` |
| Story card | (in Today) | `StoryCard` | `StoryCardVM` | same as Today | `cardOpen`, `cardMineEditing`, `cardMinePosted`, `cardTaken`, `cardTypedIn`, `cardYourBeat`, `cardUntagged` |
| Story | `/story/[id]` | `StoryScreen` | `StoryView` | `claim`, `release`, `setStatus(pickupId, status)`, `setLinks(pickupId, links)`, `reassign(storyId, msjId)`, `setTone(storyId, tone)` | `storyOpen`, `storyMineEditing`, `storyMinePosted`, `storyTaken`, `storyAsSocial` |
| Board | `/board` | `Board` | `BoardView` | none | `boardBusy`, `boardEmpty` |
| Social | `/social` | `SocialScreen` (+ `WatchlistEditor`, `RankingControls`, `CsvImport`, `Board`) | `SocialView` | `saveWatchlist(entries)`, `saveRanking(settings)`, `previewCsv(text)`, `importCsv(text)` | `socialMorning`, `socialNoChartbeat` |
| Ask | `/ask` | `ChatScreen` | `ChatView` (+ `ChatMessageVM` per message) | `onAsk(question, history)` | `chatReady`, `chatLimitReached`, `chatDisabled`, `chatSampleMessages` |
| Guide | `/guide`, `/guide/[slug]` | `GuideIndex`, `GuideArticle` | `GuideIndexView`, `GuideArticleView` | none | `guideIndex`, `guideArticle` |
| Tools | `/tools` | `ToolsScreen` | `ToolsView` | none | `tools` |
| Write | `/write` | `WriteScreen` | `WriteView` (+ `PlatformDraftVM`) | `onVersion(script, platforms)` | `writeReady`, `writeDisabled`, `writeSampleDrafts` |
| Learn | `/learn` | `LearnScreen` | `LearnView` (+ `LessonVM`) | none | `learn` |
| More (phone) | `/more` | `MoreScreen` | `ViewerVM` | none | |
| Profile | `/profile` | `ProfileScreen` | `ProfileView` | `onSave(name, beats)`, `onSignOut()` | `profile` |
| Login | `/login` | `LoginScreen` | `LoginView` | `onSendCode(email)`, `onVerify(email, code)`, `onDemo(personId)` | `loginEmail`, `loginExpiredLink`, `loginDemo` |
| Nav | layout | `AppNav` (sidebar ≥1024px, bottom bar below) | `ViewerVM` | none | |

Every callback returns `ActionResult` (`{ ok: true }` or `{ ok: false, error }`). Turn errors into text with `errorMessage()` from `lib/messages.ts`.

## States a design must cover

- **Claim:** `open` (show "I'll take it"), `mine` (status + Release unless posted), `taken` (must read **"On it: Name"**).
- **Watch list:** `empty` (social hasn't posted yet), `partial` (fewer than five), `full`.
- **Recommendations:** `ok`, `stale` (banner: data over 30 minutes old), `expired` (hidden; over 2 hours), `no_data`, `none`.
- **Tone:** light, serious, or untagged (`tone: null`).
- **Pickup status:** picked up → editing → posted. Posted is final.
- **Pending and error** on every button (see `ActionButton`).

## Keep these working

- `data-testid` attributes on interactive elements are used by tests; keep them on the equivalent elements.
- Phone first: designs are checked at 375px wide with no horizontal scroll. Tap targets at least 44px.
- `LiveRefresh` (in `lib/live/`) keeps Today, Board, Story and Social current. Leave it in the pages.

## Check your work

```bash
npm run dev     # demo mode: sign in as Riley (MSJ) and Sam (social)
npm test        # includes tests/fixtures-render.test.ts: every fixture state must render
npm run lint && npm run build
```
