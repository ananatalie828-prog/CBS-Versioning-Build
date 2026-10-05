# CBS Versioning: build

Code and content for the deliverables MIT ships to CBS Stations. **Private.** Research, meeting notes and decisions live in [CBS-Versioning](https://github.com/ananatalie828-prog/CBS-Versioning); read its `product/closed-llm-rules.md` before contributing.

This is the repo CBS receives at handoff, so it never contains transcripts, footage, unaired material or credentials.

## What's here

| Folder | Deliverable |
| --- | --- |
| `content/` | Release copy of the Hub, chatbot and skill content. Written and reviewed in the knowledge base (`hub/`, `chatbot/`, `skills/`), copied here at each release |
| `hub/` | MSJ upskilling hub: one phone-first HTML page built from `content/` (generated; don't hand-edit) |
| `chatbot/` | "How do I…" Claude Project: instructions, knowledge files built from `content/`, test questions |
| `skills/` | Claude skills: approved script or transcript → hooks, platform scripts, captions, YouTube outline |
| `comms-hub/` | Channel spec and post templates for MSJ ↔ social team (runs in CBS's existing Teams or Slack) |
| `social-scan/` | Optional social scan dashboard prototype; needs a CBS-owned API key |
| `test-set/` | Links + timecodes for aired stories used to test every deliverable; no media |
| `scripts/` | Build hub, package skills as zips, export Project knowledge, export to GPT/Gem format |

## The one rule

The repo ships content and instructions. AI runs only inside a CBS-licensed product (CBS's Claude workspace). Nothing here holds its own model or API key.
