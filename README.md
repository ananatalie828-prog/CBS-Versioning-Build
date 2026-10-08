# MSJ Versioning Hub

A mobile-first web app for CBS Boston's multi-skilled journalists (MSJs) and social team. MIT Sloan Action Learning × CBS Stations, fall 2026. **Private.**

- **Today:** the social team's Watch List (up to five stories from the editorial meeting), then Chartbeat recommendations weighted toward the MSJ's beats. Tap **I'll take it** to claim a story; everyone sees who's on what.
- **Board:** live progress of every claimed story (picked up → editing → posted, with links).
- **Social:** the social team posts the Watch List, watches progress, tunes the recommendation mix (popularity vs. beat weight, light vs. serious) with a live preview, and imports Chartbeat CSVs until the live feed is connected.
- **Guide + Ask:** the field card, platform specs, hooks, guardrails and how-tos, plus a Claude assistant that answers only from the guide and cites the page.
- **Tools:** links to Chartbeat, WolfTech, iNews, Mimir, EDIUS, Premiere, Prism and Slack.

Research and decisions live in the private [CBS-Versioning](https://github.com/ananatalie828-prog/CBS-Versioning) knowledge base. This repo is the one CBS receives, so it never holds transcripts, footage, unaired material or credentials.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000, demo mode
npm test             # unit + database tests (Postgres runs in-process via PGlite)
npm run build
```

With no Supabase settings, the app runs in **demo mode**: fake people, fake stories, and a pick-a-person login. Sign in as Sam (social) to post a watch list, and as Riley (MSJ) in another browser to claim stories.

## Set up a real environment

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
4. **Vercel:** import the repo; production deploys from `main`, and each PR gets a preview. `vercel.json` schedules the Chartbeat pull every 10 minutes and the chat-log cleanup nightly. **Ten-minute crons need a Vercel Pro plan**; on Hobby, crons run at most daily, so either upgrade or call `/api/cron/chartbeat` from another scheduler with the `CRON_SECRET` header.

**Two Supabase projects:** `demo` (fake data only: `SEED_FAKE_DATA=1 npm run seed:demo`; kept for the Dec 9 showcase) and `pilot` (real users; exported and deleted after Dec 2 per the plan).

## How it's built

| Where | What |
|---|---|
| `supabase/migrations/` | Schema, row-level security, and the SQL functions that own every write to pickups (claim, release, reassign, status, links), the watch list, story ingest and chat limits |
| `lib/data/` | `Repo` interface with two implementations: `supabase.ts` (RLS + SQL functions) and `memory.ts` (demo mode, same rules in TypeScript) |
| `lib/ranking.ts` | The recommendation algorithm (pure, unit-tested) |
| `lib/feed.ts` | Builds each screen's view model from the repo |
| `lib/view-models.ts` | **What each screen receives.** The contract between logic and UI |
| `lib/claude.ts` | Guide assistant (Sonnet, guide in a cached prompt, cites a page) and headline tone tagger (Haiku, published Chartbeat headlines only) |
| `lib/sources/` | Chartbeat Top Pages adapter, fixture source |
| `app/` | Routes and server actions. Pages fetch, then hand a view model and callbacks to a component |
| `components/` | Bare UI. Replace freely; see [DESIGN-HANDOFF.md](DESIGN-HANDOFF.md) |
| `content/guide/` | The guide (Markdown). `npm run guide` compiles it into `lib/guide.generated.ts` |

### Rules the code enforces

- **One owner per story.** A partial unique index plus `claim_story()` makes simultaneous claims safe: one wins, the other is told who has it. Posted stories can't be released or reassigned. Every claim, release, reassignment and status change is logged in `pickup_events`.
- **Watch List entries never go to Claude.** They're unaired editorial planning. The tagger refuses anything that isn't a published Chartbeat story, and the social team sets watch-list tone by hand. A manual tone always beats an AI tag.
- **Chat keeps no transcripts.** The server stores only the question text and cited page (no user id), deletes them after 30 days, and limits each person to `CHAT_DAILY_LIMIT` questions a day.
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
