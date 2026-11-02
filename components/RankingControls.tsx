"use client";
import { useMemo, useState, useTransition } from "react";
import type { RankingSettingsInput } from "@/lib/data/repo";
import { errorMessage } from "@/lib/messages";
import { rankRecommendations } from "@/lib/ranking";
import type { ActionResult } from "@/lib/types";
import type { RankingView } from "@/lib/view-models";

/**
 * Weights and light/serious mix for the recommendations under the watch list.
 * The preview runs the same ranking code MSJs get; nothing changes until Publish.
 */
export function RankingControls({ view, onSave }: { view: RankingView; onSave: (s: RankingSettingsInput) => Promise<ActionResult> }) {
  const { effectiveAt: _effectiveAt, ...initial } = view.settings;
  const [s, setS] = useState<RankingSettingsInput>(initial);
  const [sampleBeat, setSampleBeat] = useState("");
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const preview = useMemo(
    () =>
      rankRecommendations({
        candidates: view.candidates,
        watchlistStoryIds: new Set(view.watchlistStoryIds),
        claimedStoryIds: new Set(view.claimedStoryIds),
        beats: sampleBeat ? [sampleBeat] : [],
        beatMap: view.beatMap,
        settings: s,
        now: new Date(view.now),
      }),
    [s, sampleBeat, view],
  );
  const quotaTooBig = s.lightCount + s.seriousCount > s.feedSize;
  const set = (k: keyof RankingSettingsInput) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: Number(e.target.value) });

  return (
    <section aria-labelledby="ranking" data-testid="ranking-controls" className="flex flex-col gap-3">
      <h2 id="ranking" className="text-lg font-semibold tracking-tight">
        Recommendation mix
      </h2>
      <p className="text-sm text-ink-2">The watch list always comes first. These settings shape the Chartbeat stories underneath it.</p>

      <label className="flex flex-col gap-1 text-sm font-medium">
        Weight on popularity (Chartbeat readers): {s.wChartbeat.toFixed(2)}
        <input type="range" min={0} max={1} step={0.05} value={s.wChartbeat} onChange={set("wChartbeat")} data-testid="w-chartbeat" />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Weight on the MSJ&apos;s beats: {s.wFit.toFixed(2)}
        <input type="range" min={0} max={1} step={0.05} value={s.wFit} onChange={set("wFit")} data-testid="w-fit" />
      </label>
      <div className="grid grid-cols-3 gap-2 text-sm">
        <label className="flex flex-col">
          Light
          <input type="number" min={0} max={30} value={s.lightCount} onChange={set("lightCount")} data-testid="light-count" className="min-h-11 w-full min-w-0 rounded-xl border border-line-strong bg-bg px-3 text-base text-ink transition-colors duration-200 focus:border-blue focus:outline-none" />
        </label>
        <label className="flex flex-col">
          Serious
          <input type="number" min={0} max={30} value={s.seriousCount} onChange={set("seriousCount")} data-testid="serious-count" className="min-h-11 w-full min-w-0 rounded-xl border border-line-strong bg-bg px-3 text-base text-ink transition-colors duration-200 focus:border-blue focus:outline-none" />
        </label>
        <label className="flex flex-col">
          Total shown
          <input type="number" min={1} max={30} value={s.feedSize} onChange={set("feedSize")} data-testid="feed-size" className="min-h-11 w-full min-w-0 rounded-xl border border-line-strong bg-bg px-3 text-base text-ink transition-colors duration-200 focus:border-blue focus:outline-none" />
        </label>
      </div>
      {quotaTooBig && <p role="alert">Light plus serious can&apos;t be more than the total shown.</p>}

      <div className="flex flex-col gap-1">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Preview as an MSJ who covers
          <select value={sampleBeat} onChange={(e) => setSampleBeat(e.target.value)} className="min-h-11 w-full min-w-0 rounded-xl border border-line-strong bg-bg px-3 text-base text-ink transition-colors duration-200 focus:border-blue focus:outline-none" data-testid="preview-beat">
            <option value="">No particular beat</option>
            {view.beats.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        {view.freshness === "expired" || view.freshness === "no_data" ? (
          <p>No current Chartbeat data to preview.</p>
        ) : (
          <ol data-testid="ranking-preview" className="list-decimal pl-5 text-sm">
            {preview.map((r) => (
              <li key={r.story.id}>
                {r.story.title} · {r.tone} · score {r.score.toFixed(2)}
                {r.claimed ? " · claimed" : ""}
              </li>
            ))}
          </ol>
        )}
      </div>

      <button
        type="button"
        data-testid="publish-ranking"
        disabled={pending || quotaTooBig}
        className="inline-flex min-h-11 items-center justify-center rounded-full bg-blue px-5 font-semibold text-white transition-colors duration-200 hover:bg-blue-ink disabled:cursor-not-allowed disabled:opacity-50"
        onClick={() =>
          start(async () => {
            setMessage(null);
            const r = await onSave(s);
            setMessage(r.ok ? "Published. MSJs see the new mix on their next refresh." : errorMessage(r));
          })
        }
      >
        {pending ? "Publishing…" : "Publish mix"}
      </button>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
