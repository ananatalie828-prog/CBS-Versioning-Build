import type { CsvReport } from "@/lib/csv";
import type { RankingSettingsInput, WatchlistEntryInput } from "@/lib/data/repo";
import type { ActionResult } from "@/lib/types";
import type { SocialView } from "@/lib/view-models";
import { Board } from "./Board";
import { CsvImport } from "./CsvImport";
import { RankingControls } from "./RankingControls";
import { WatchlistEditor } from "./WatchlistEditor";

export interface SocialActions {
  saveWatchlist: (entries: WatchlistEntryInput[]) => Promise<ActionResult>;
  saveRanking: (s: RankingSettingsInput) => Promise<ActionResult>;
  previewCsv: (text: string) => Promise<ActionResult<{ report: CsvReport }>>;
  importCsv: (text: string) => Promise<ActionResult<{ count: number; report: CsvReport }>>;
}

export function SocialScreen({ view, actions }: { view: SocialView; actions: SocialActions }) {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-xl font-semibold">Social team</h1>
      <WatchlistEditor view={view.editor} onSave={actions.saveWatchlist} />
      <Board view={view.board} heading="Progress" />
      <RankingControls view={view.ranking} onSave={actions.saveRanking} />
      <CsvImport host={view.csvHost} onPreview={actions.previewCsv} onImport={actions.importCsv} />
    </div>
  );
}
