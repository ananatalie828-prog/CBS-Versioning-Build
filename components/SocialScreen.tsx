"use client";
import { BellRing, FileUp, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import type { CsvReport } from "@/lib/csv";
import type { RankingSettingsInput } from "@/lib/data/repo";
import type { ActionResult } from "@/lib/types";
import type { AssignActions, SocialView } from "@/lib/view-models";
import { ActionButton } from "./ActionButton";
import { AssignBoard } from "./AssignBoard";
import { Board } from "./Board";
import { CsvImport } from "./CsvImport";
import { RankingControls } from "./RankingControls";
import { Kicker, PageHeader } from "./ui";

export interface SocialActions extends AssignActions {
  saveRanking: (s: RankingSettingsInput) => Promise<ActionResult>;
  previewCsv: (text: string) => Promise<ActionResult<{ report: CsvReport }>>;
  importCsv: (text: string) => Promise<ActionResult<{ count: number; report: CsvReport }>>;
  resolveBroll: (flagId: string) => Promise<ActionResult>;
}

export function SocialScreen({ view, actions }: { view: SocialView; actions: SocialActions }) {
  return (
    <div data-wide className="flex flex-col gap-10">
      <div className="flex max-w-3xl flex-col gap-10">
        <PageHeader eyebrow="Social team" title="Morning setup" subtitle="Type in the stories from the editorial meeting, check them against Chartbeat, and drag an MSJ onto each one." />
        <BrollInbox flags={view.flags} onResolve={actions.resolveBroll} />
      </div>
      <AssignBoard view={view.assign} actions={actions} />
      <Board view={view.board} heading="Story progress" />
      <RulesPanel rules={view.rules} />
      <details className="group rounded-2xl border border-line">
        <summary className="flex min-h-14 cursor-pointer items-center gap-2 px-4 font-semibold">
          <SlidersHorizontal aria-hidden size={18} className="text-ink-2" />
          Chartbeat settings and CSV import
        </summary>
        <div className="flex flex-col gap-8 border-t border-line p-4">
          <RankingControls view={view.ranking} onSave={actions.saveRanking} />
          <CsvImport host={view.csvHost} onPreview={actions.previewCsv} onImport={actions.importCsv} />
        </div>
      </details>
    </div>
  );
}

function BrollInbox({ flags, onResolve }: { flags: SocialView["flags"]; onResolve: (id: string) => Promise<ActionResult> }) {
  return (
    <section id="broll" aria-labelledby="broll-h" data-testid="broll-inbox" className="flex scroll-mt-6 flex-col gap-3">
      <div className="flex items-center gap-2">
        <BellRing aria-hidden size={20} className={flags.length ? "text-amber-ink" : "text-ink-3"} />
        <h2 id="broll-h" className="text-lg font-semibold tracking-tight">
          B-roll to check
        </h2>
        {flags.length > 0 && <span className="rounded-full bg-amber-soft px-2 text-sm font-bold text-amber-ink tabular-nums">{flags.length}</span>}
      </div>
      {flags.length === 0 ? (
        <p className="text-sm text-ink-2">Nothing new. MSJs can flag footage from any story page.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {flags.map((f) => (
            <li key={f.id} data-testid="broll-flag" className="flex flex-col gap-2 rounded-2xl bg-amber-soft/60 p-4 ring-1 ring-amber-ink/15">
              <p className="text-sm text-ink-2">
                <span className="font-semibold text-ink">{f.msjName}</span> ·{" "}
                <time dateTime={f.createdAt}>{new Date(f.createdAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })}</time>
              </p>
              <Link href={`/story/${f.storyId}`} className="font-semibold text-pretty hover:text-blue-ink">
                {f.storyTitle}
              </Link>
              <p className="whitespace-pre-wrap">{f.message}</p>
              <ActionButton variant="secondary" onAction={() => onResolve(f.id)} className="self-start">
                Checked it
              </ActionButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RulesPanel({ rules }: { rules: SocialView["rules"] }) {
  return (
    <section aria-labelledby="rules" className="flex flex-col gap-3" data-testid="posting-rules">
      <div>
        <h2 id="rules" className="text-lg font-semibold tracking-tight">
          Posting rules
        </h2>
        <p className="text-sm text-ink-2">Which accounts each kind of story goes to, and so which pieces MSJs are asked to make. Last updated {rules.updated}.</p>
      </div>
      <ul className="overflow-hidden rounded-2xl bg-surface">
        {rules.rules.map((r, i) => (
          <li key={r.id} className={`flex flex-col gap-1.5 px-4 py-3 ${i > 0 ? "border-t border-line" : ""}`}>
            <Kicker tone="blue">{r.label}</Kicker>
            <p className="font-semibold">{r.accounts.join(" · ")}</p>
            <p className="text-sm text-ink-2">{r.why}</p>
          </li>
        ))}
      </ul>
      <div className="flex items-start gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-3 text-sm text-ink-2">
        <FileUp aria-hidden size={18} className="mt-0.5 shrink-0" />
        <p>
          Uploading your own rule file is coming next. For now the rules live in <code className="rounded bg-surface px-1">content/rules/posting-rules.json</code>; the format is checked on every build.
        </p>
      </div>
    </section>
  );
}
