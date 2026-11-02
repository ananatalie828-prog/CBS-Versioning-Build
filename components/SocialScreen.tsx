import type { CsvReport } from "@/lib/csv";
import type { RankingSettingsInput, WatchlistEntryInput } from "@/lib/data/repo";
import type { ActionResult } from "@/lib/types";
import type { SocialView } from "@/lib/view-models";
import { Board } from "./Board";
import { CsvImport } from "./CsvImport";
import { RankingControls } from "./RankingControls";
import { WatchlistEditor } from "./WatchlistEditor";
import { FileUp } from "lucide-react";
import { Kicker, PageHeader } from "./ui";

export interface SocialActions {
  saveWatchlist: (entries: WatchlistEntryInput[]) => Promise<ActionResult>;
  saveRanking: (s: RankingSettingsInput) => Promise<ActionResult>;
  previewCsv: (text: string) => Promise<ActionResult<{ report: CsvReport }>>;
  importCsv: (text: string) => Promise<ActionResult<{ count: number; report: CsvReport }>>;
  assign: (storyId: string, msjId: string) => Promise<ActionResult>;
}

export function SocialScreen({ view, actions }: { view: SocialView; actions: SocialActions }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow="Social team" title="Morning setup" subtitle="Assign every story after the editorial meeting, then watch each one reach its accounts." />
      <Board view={view.board} heading="Story progress" onAssign={actions.assign} />
      <WatchlistEditor view={view.editor} onSave={actions.saveWatchlist} />
      <RulesPanel rules={view.rules} />
      <RankingControls view={view.ranking} onSave={actions.saveRanking} />
      <CsvImport host={view.csvHost} onPreview={actions.previewCsv} onImport={actions.importCsv} />
    </div>
  );
}

function RulesPanel({ rules }: { rules: SocialView["rules"] }) {
  return (
    <section aria-labelledby="rules" className="flex flex-col gap-3" data-testid="posting-rules">
      <div>
        <h2 id="rules" className="text-lg font-semibold tracking-tight">
          Posting rules
        </h2>
        <p className="text-sm text-ink-2">Which accounts each kind of story goes to. MSJs see the result on every assignment. Last updated {rules.updated}.</p>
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
