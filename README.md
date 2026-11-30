# MSJ Versioning Hub

A mobile-first web app for CBS Stations' multi-skilled journalists (MSJs) and social team, designed to match the Oct 28 "MSJ Hub" deck. MIT Sloan Action Learning × CBS Stations, fall 2026. **Private.**

- **No logins.** Anyone with the link opens the hub. Story assignment stays in WolfTech (Nov 4 decision); the hub's job is how to version a story, not who does it.
- **Projects:** the hub opens on "Which project do you want to open?": a list of projects and a New project button. A new project opens straight into the hub and asks for its name, which then shows as "MSJ Hub – <name>" in the sidebar, the phone header and the browser tab. One project is one story, and everything made for it (story answers, piece drafts, Write drafts, the Ask conversation, Edit's brief, footage, plan versions and files) is saved to it, so switching projects picks up where you left off. Demo scope: projects live in this browser only (localStorage, plus IndexedDB for Edit's footage), for one person; a deployment would keep them in CBS's own database. `lib/projects.ts` holds the slots.
- **Project home:** "What story are you versioning?" plus Chartbeat's top stories right now, until the story is started; then the story to continue and what's been made in Write, Edit and Ask. Picking a Chartbeat story pre-fills the questions (headline, tone, topics) and goes straight to the same plan.
- **Story questions → plan:** headline, serious or light, the script or a description, topics, and three yes/no details (long interview or extra footage; on camera; strong photos or several key facts). The plan updates as you answer: which accounts it posts to (with the reason for each) and which pieces to make. Answers and the script stay in the browser (localStorage), saved to the open project; the server never stores them.
- **Piece pages:** best practices, how to film it, and a prompt with the script already pasted in. "Write my…" sends only that pasted text to the model and streams the draft back as it's written (`app/api/draft`).
- **Posting rules:** `content/rules/posting-rules.json` decides the accounts (Facebook and YouTube Shorts for everything; hard news adds YouTube and X; light stories add Instagram, TikTok and the reporter's account; a long interview adds YouTube; on camera adds the reporter's accounts; strong visuals add an Instagram carousel). No AI decides this. Until a tone is picked, tone rules wait.
- **Write:** paste an approved script, get a draft hook, script and caption per platform (Facebook, YouTube, YouTube Shorts, Instagram, TikTok, X). Drafts are labeled, never stored, and the journalist posts by hand.
- **Edit:** offered only on the Vertical video piece page ("Cut it from the package"), not in the nav. It turns a package or clips (plus an optional new voiceover or on-camera recap from the reporter) into a vertical reel. The browser reads the footage: Whisper small transcribes it on the computer (about 250 MB downloaded once and cached), and shots are found from tiny frames. Only the transcript and one small frame per shot go to the model, which picks lines and shots; code checks every line against the transcript, takes out long pauses and ums, and confirms names with the journalist. After approval the browser writes a Premiere XML (linked to the originals by name), an SRT and a preview MP4. Footage never reaches the server; the brief, footage, plans and files are kept with the project in this browser (IndexedDB), and "Start a new cut" clears them. Every text box has a mic that transcribes on the computer.
- **Guides + Ask:** the field card, platform specs, hooks, guardrails and how-tos, plus a "How do I…" assistant that answers only from the guides and cites the page.
- **Learn:** six prompting lessons (role, context, format, constraints, iterate, fact-check). Static content, no AI.
- **Tools (linked out):** Mimir Editor for reframing, WolfTech Scout for web articles, plus Chartbeat, iNews, EDIUS, Premiere, Prism and Slack. Anything CBS already owns is linked, not rebuilt.

Research and decisions live in the private [CBS-Versioning](https://github.com/ananatalie828-prog/CBS-Versioning) knowledge base. This repo is the one CBS receives, so it never holds transcripts, footage, unaired material or credentials.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000, demo mode
npm test             # unit + database tests (Postgres runs in-process via PGlite)
npm run build
```

With no Supabase settings, the app runs in **demo mode** on fake Chartbeat stories. There's nothing to sign in to. The daily AI limit (30 requests) is counted per browser with an anonymous cookie, in server memory.

## Set up a real environment

> Since the hub dropped logins (Nov 6), only the Chartbeat story tables, ranking settings, tool links and chat log are read. The user, pickup, watch-list and b-roll tables and the steps below for sign-in emails and `add-user` are left over from the earlier design; prune them at handoff.

1. **Supabase:** create a project and run `supabase/migrations/*.sql` in order (SQL editor or `supabase db push`). Then:
   - Auth → Providers → Email: turn **off** "Allow new users to sign up" (the hub is invite-only).
   - Auth → Email templates → Magic Link: include both the code and a link, so people whose mail scanner burns the link can type the code:
     ```html
     <p>Your MSJ Hub code: <strong>{{ .Token }}</strong></p>
     <p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/today">Or tap to sign in</a></p>
     ```
   - Auth → URL configuration: set the site URL to the deployed domain.
   - Database → Replication: the migration adds `pickups`, `watchlist_items` and `ranking_settings` to `supabase_realtime`. Check they're listed.
2. **Env vars:** copy `.env.example` to `.env.local` (and into Vercel) and fill it in.
3. **People:** `npm run add-user -- someone@cbs.com "Name" msj` (or `social` / `admin`).
4. **Vercel:** import the repo; production deploys from `main`, and each PR gets a preview. `vercel.json` runs the Chartbeat pull and the chat-log cleanup once a day, which Hobby allows. Fresher Chartbeat data needs refresh-on-read (hub PDR §4.2, not built yet) or an outside scheduler calling `/api/cron/chartbeat` with the `CRON_SECRET` header.
5. **AI (Parley):** set `PARLEY_API_KEY`, `PARLEY_BASE_URL` and `PARLEY_MODEL`. Get the key at parley.mit.edu → "Parley API"; the base URL and model names are on parley-docs.mit.edu. With no key, Ask and Write show "not set up" and everything else works. Then run `npm run eval:chat`.

Hosting plan and free-tier limits: [HOSTING.md](HOSTING.md).

**Two Supabase projects:** `demo` (fake data only: `SEED_FAKE_DATA=1 npm run seed:demo`; kept for the Dec 9 showcase) and `pilot` (real users; exported and deleted after Dec 2 per the plan).

## How it's built

| Where | What |
|---|---|
| `supabase/migrations/` | Schema, row-level security, and the SQL functions that own every write to pickups (claim, release, reassign, status, links), the watch list, story ingest and chat limits |
| `lib/data/` | `Repo` interface with two implementations: `supabase.ts` (RLS + SQL functions) and `memory.ts` (demo mode, same rules in TypeScript) |
| `lib/ranking.ts` | The recommendation algorithm (pure, unit-tested) |
| `lib/feed.ts` | Builds each screen's view model from the repo |
| `lib/view-models.ts` | **What each screen receives.** The contract between logic and UI |
| `lib/llm.ts` | The one AI client: OpenAI-compatible calls to MIT's Parley API (Claude or Gemini, picked by `PARLEY_MODEL`) |
| `lib/ai.ts` | Ask (answers only from the guide, cites a page) and Write (approved script → per-platform drafts, source-bound) |
| `lib/edit/` | Edit: the planner prompt and checks (`plan.ts`), cut points, pause and um trimming (`cut.ts`), captions and SRT (`captions.ts`), Premiere XML (`xml.ts`); `browser/` holds the in-browser footage reader, Whisper worker and the frame-by-frame preview renderer (Mediabunny) |
| `lib/tone-map.ts` | Light/serious from Chartbeat sections. No AI: Chartbeat's API terms bar sending its data to outside gen-AI |
| `lib/lessons.ts` | Learn tab content |
| `lib/sources/` | Chartbeat Top Pages adapter, fixture source |
| `app/` | Routes and server actions. Pages fetch, then hand a view model and callbacks to a component |
| `components/` | UI built to the deck. Tokens in `app/globals.css`; see [DESIGN-HANDOFF.md](DESIGN-HANDOFF.md) |
| `content/guide/` | The guide (Markdown). `npm run guide` compiles it into `lib/guide.generated.ts` |

### Rules the code enforces

- **One owner per story.** A partial unique index plus `claim_story()` makes simultaneous claims safe: one wins, the other is told who has it. Posted stories can't be released or reassigned. Every claim, release, reassignment and status change is logged in `pickup_events`.
- **No Watch List or Chartbeat data goes to a model.** Watch List entries are unaired planning; Chartbeat data is barred by its API terms. Tone comes from sections or the social team; a manual tone always wins.
- **Write is source-bound.** It uses only facts and quotes in the pasted script, marks gaps as `[CHECK: …]`, labels every output a draft, and stores nothing. Parley is approved for low/medium-risk data only, so the screen asks for aired or approved material.
- **Chat keeps no transcripts.** The server stores only the question text and cited page (no user id), deletes them after 30 days, and limits each person to `CHAT_DAILY_LIMIT` AI requests a day (Ask and Write combined).
- **Model IDs, keys and the Chartbeat site come from env vars.** Handing off to CBS changes configuration, not code.

### Recommendation ranking

```
score = w_chartbeat × P + w_fit × F
P = log(1 + concurrent readers), min-max normalized (0 readers → 0; all equal → 1)
F = 1 if a story section maps to one of the MSJ's beats (beat_section_map), else 0
```

The Watch List is always shown first and is never displaced. Recommendations fill the light and serious quotas by score, backfill from the other tone when one runs short, and fill any remaining slots with the best of the rest. Untagged stories count as serious. Open stories come before claimed ones. Data older than 30 minutes shows a banner; older than 2 hours hides recommendations.

## Tests

- `tests/sql/`: the migrations run in PGlite with a stub of Supabase's auth schema. Covers RLS denials, simultaneous claims, release and reclaim, the posted lock, reassignment, the audit log, watch-list rules, ingest, and chat limits.
- `tests/memory-repo.test.ts`: the demo store follows the same rules.
- `tests/ranking.test.ts`, `csv`, `url`, `time`, `sources`, `cron`, `reference`, `fixtures-render`.
- `npm run eval:chat`: runs the assistant against `tests/chat-eval/questions.json` (citations, declines, prompt-injection attempts). Calls the real API, so it isn't part of `npm test`.
