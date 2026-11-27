# Louise de Sadeleer's video skills (vendored)

| Purpose | Owner | Last updated | Status |
| --- | --- | --- | --- |
| Third-party Claude skills the versioning tool borrows methods from, plus the list of style choices each station will eventually set for itself | Ana | 2026-11-27 | Reference copy, not wired into the app |

These skills are by Louise de Sadeleer ([github.com/louisedesadeleer](https://github.com/louisedesadeleer)), released under the MIT License. Each folder is an unmodified copy of her repo at the commit below, with images and demo videos left out, except `clipify/`, which holds only her license because its adapted rules live in the app's code. Her `LICENSE` file stays in every folder and must ship with any copy of this repo.

| Skill | Upstream commit | What it does | What the versioning tool takes from it |
| --- | --- | --- | --- |
| [`b-roll-finder/`](b-roll-finder/) | `36b8a56` | Reads a transcript, decides what each line is really about, routes it to the right kind of footage, lands the cut on the word | **In the Editor (2026-11-27):** pace (no shot under 1.2 s, one quick montage, one long hold), cut timing (each shot lands just after its cue word, never before) and gaps between cutaways (a brief face flash is covered by the first cutaway) are in the planner prompt (`lib/edit/plan.ts`) and enforced in the cutter (`lib/edit/cut.ts`). Its `TASTE.md` is the model for each station's style profile: `/login` asks the questions, `lib/station-taste.ts` holds the answers, `content/taste/TASTE.template.md` is the blank. |
| [`clipify/`](clipify/) | `5f6b75e` | Finds the strongest moments in a long video, cuts them, reframes 16:9 to 9:16 by following the speaker, burns captions | **Only its license is kept here.** Three parts are adapted into the Edit planner prompt (`lib/edit/plan.ts`): the moment signals, the frame check, and the hard-cut speaker-follow reframing. The full skill is kept for reference in the project knowledge repo, not shipped to CBS. |
| [`cut-video/`](cut-video/) | `a5a87a6` | Tightens a recording: removes silences, ums, false starts, keeps laughs and meaningful pauses | Tone presets (`aggressive` / `balanced` / `sentimental` / `documentary`), noise-floor-relative silence detection, the "check amplitude before cutting a silence" rule |
| [`add-zooms/`](add-zooms/) | `34db910` | Adds punch-ins on emphasized words and slow pushes on key lines | The zoom map as editable JSON, the rule that rest beats carry the zooms |

Not vendored: `color-correct` and `tiktok-hooks` have no license file, so they can't be redistributed (and stylized color looks don't fit news anyway). `winning-structures` is a standalone app; its [structure anatomy](https://github.com/louisedesadeleer/winning-structures/blob/main/docs/structure-anatomy.md) is worth reading for hooks, but the hub's hook rules already live in `lib/hooks.ts`.

**These copies are written for a solo creator, not a newsroom.** Several defaults conflict with CBS rules and must not carry over: b-roll-finder pulls footage from YouTube and other outside sources (CBS reels use only station footage that aired or was approved), clipify hunts for funny moments anywhere in the raw (no unaired material on social), and AI-generated footage is off under CBS's no-AI-content policy. Read them for method, not for settings.

## Style choices that belong to the station

The key idea from b-roll-finder: the method stays the same everywhere, and a short taste file holds the choices that are a matter of style. Every station answers "what is good b-roll?" differently, so the versioning tool loads a **station style profile** the way b-roll-finder loads `TASTE.md`. Since 2026-11-27 the front door sends a station to `/login` until someone answers the setup questions and confirms the profile (her skill refuses to run until someone confirms, too). Pace, cut timing and gaps already drive the Editor; the other answers are saved in the station's TASTE.md for later.

Below is every choice we found that is style, not rules. "Fixed" means CBS policy decides it and no station may change it. "Where it lives now" is the hard-coded default in this repo today.

### B-roll

| Choice | Example answers | Where it lives now |
| --- | --- | --- |
| What counts as good b-roll for a line | Literal (show the thing named) vs. evocative (show the feeling); the point vs. the keyword | `lib/edit/plan.ts` RULES ("preferably the picture that ran under that voiceover") |
| How much of the reel is b-roll | Light (5–10%, soundbites carry it) to heavy (40–60%) | Station profile (`coverage`), passed to the planner |
| Shot length and pace | Louise: about 1.6–1.9s per shot, 26–28 cuts a minute; news: often 2–4s | Station profile (`pace`); 1.2 s floor in `lib/edit/cut.ts` |
| Quick montages | Allowed once per reel, or never | Station profile (`montage`) |
| Natural sound under b-roll | Nat sound up vs. muted under the voiceover | Asked on `/login`, saved; not used by the Editor yet |
| Photos and stills | Slow push-in (speed, max zoom) vs. static | `cx` / `cx_end` pan in `lib/edit/plan.ts` |
| On-screen receipts | Show a headline, post or document on screen, or not | Not built |
| Text cards and graphics | Station graphics template, colors, when to use | Not built |
| Courtesy and source credits | "Courtesy: family," position, color | Not built |
| Faces | Showing minors, victims, mugshots, people not named | Standards policy; partly in planner `checks` |
| Where footage may come from | **Fixed:** station footage that aired or was approved. No outside clips, no AI footage | `lib/edit/plan.ts` RULES |

### Moments and cutting

| Choice | Example answers | Where it lives now |
| --- | --- | --- |
| What makes a "moment" worth opening on | Strongest soundbite, most emotional, most visual, funniest (light stories only) | `lib/edit/plan.ts` RULES: clipify's moment signals, humor only on light stories |
| How tight to cut | cut-video's `aggressive` / `balanced` / `sentimental` / `documentary` | `PAUSE_MAX = 0.5` in `lib/edit/cut.ts` |
| Removing an interviewee's ums | Clean up vs. leave the person's speech as spoken | `lib/edit/cut.ts` (removes for everyone) |
| Keeping emotional pauses | Keep by default in serious stories, or only when asked | `keep_pauses`, only when the journalist asks |
| Reel length by platform | Station's preferred lengths | Journalist's target length; `content/guide/02-platform-specs.md` |
| Unaired material | **Fixed:** not on social | Hub guide + planner input |

### Framing, zooms, captions

| Choice | Example answers | Where it lives now |
| --- | --- | --- |
| 16:9 to 9:16 | Follow the speaker, split screen, center crop, blurred fill | `lib/edit/plan.ts` RULES: center a single talker, hard-cut between faces in a two-shot (clipify); no split screen |
| Punch-in zooms | How big, how often, allowed on hard news or not | `zoom` 1 or 1.12, only to hide a cut |
| Slow push on a key line | On or off; how subtle | Not built |
| Caption look | Big bold with highlighted word, karaoke chunks, minimal; station font and colors; position | `CAPTION_STYLE` in `lib/edit/captions.ts` (timing and word count only, no look) |
| Words per caption card | 1–5 words vs. full sentences | `CAPTION_STYLE.maxWords = 5`, `maxChars = 26` |
| Color | **Fixed for news:** neutral correction only, no stylized looks | Not built |

### Hooks and structure

| Choice | Example answers | Where it lives now |
| --- | --- | --- |
| Opening style for light stories | Curiosity, contrarian, pattern break | `lib/hooks.ts` (tone-gated) |
| Opening style for serious stories | **Fixed:** fact first, no withheld information | `lib/hooks.ts` |
| Calls to action | "Follow for more," where in the reel, or none | Not set |
| Which accounts get which story | Station's account list and rules | `content/rules/posting-rules.json` (already a per-station file, the model to copy) |

### How the station profile works

1. `/login` asks the setup questions and writes the answers as the station's TASTE.md (preview and download on the page). Fixed CBS rules are shown but can't be changed.
2. The front door (`/`) sends anyone without a confirmed profile to `/login` first, like b-roll-finder's onboarding gate.
3. The Editor sends the profile to the planner (`<station_style>` in the prompt) and gives its pace, cue lead and gap to the cutter.
4. Saved on the device for now, like projects. A real rollout keeps one profile per station in CBS's own database.

Still to do: derive a station's taste from its best-performing posted reels (cuts per minute, shot length, b-roll share) instead of only asking.
