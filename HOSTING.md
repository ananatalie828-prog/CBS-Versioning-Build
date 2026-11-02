# Hosting

| Purpose | Owner | Last updated | Status |
| --- | --- | --- | --- |
| Where the hub runs during the MIT pilot, what it costs, and what changes at handoff | Ana | 2026-11-02 | Draft |

The hub needs three things: a Next.js host, a Postgres database with email sign-in, and an AI endpoint. During the pilot all three run on free tiers. At handoff CBS moves them to its own accounts by changing environment variables, not code.

## Pilot setup (Nov–Dec 2026)

| Piece | Service | Plan | Cost | Notes |
| --- | --- | --- | --- | --- |
| App host | Vercel | Hobby (free) | $0 | Crons run once a day on Hobby; `vercel.json` is set to daily. Hobby is for non-commercial use, which covers a student prototype; a CBS pilot runs on CBS's account |
| Database + sign-in | Supabase | Free | $0 | Free plan allows **2 active projects per owner**. Inactive projects pause after a week; the pilot has daily traffic. Default email sender can't reach CBS inboxes, so add custom SMTP before inviting CBS staff |
| AI (Ask + Write) | MIT Parley API | Usage-based, MIT-provided | ~$0–20/mo at pilot volume | Key from parley.mit.edu; approved for low/medium-risk data only |

### If the Supabase owner is already at two free projects

Pick one:

1. **A teammate owns the project (recommended).** Another team member creates a free Supabase account, creates the `msj-hub` project, and invites the others as **Developer**. Free-project limits count per owner, so this costs nothing and keeps the hub separate from anyone's personal projects. The project can later be transferred to a CBS organization.
2. **Pause one of the owner's existing projects.** Paused projects don't count toward the limit, but the paused app goes offline.
3. **Supabase Pro ($25/month).** Only if (1) and (2) don't work; flag it as a budget ask.

Don't share a project with an unrelated app: sign-in users are per project, so the hub's invite list would mix with the other app's users.

### Demo without a database

Until Supabase is set up, a Vercel deploy with `NEXT_PUBLIC_DEMO_MODE=1` runs the whole hub on fake in-memory data with a pick-a-person login. It's enough to show Sean or the kickoff group the flow. Data resets on every cold start.

## Setup order

1. Supabase project (see options above) → run `supabase/migrations/*.sql` → auth settings from the README → custom SMTP.
2. Vercel: import the GitHub repo, add the env vars from `.env.example`, deploy.
3. Parley: generate the key, set `PARLEY_API_KEY`, `PARLEY_BASE_URL`, `PARLEY_MODEL`, run `npm run eval:chat`.
4. `npm run add-user` for the beta group.

## At handoff to CBS

- **App:** CBS's Vercel team (or any Node host) imports the repo.
- **Database:** transfer the Supabase project to a CBS organization, or run the migrations in a fresh one.
- **AI:** point the three `PARLEY_*` variables at CBS's own OpenAI-compatible gateway in front of its licensed Claude or Gemini account.
