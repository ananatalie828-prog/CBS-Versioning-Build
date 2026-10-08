"use client";
import { useState, useTransition } from "react";
import type { WatchlistEntryInput } from "@/lib/data/repo";
import { errorMessage } from "@/lib/messages";
import type { ActionResult, Tone } from "@/lib/types";
import type { WatchlistEditorView, WatchlistSlotVM } from "@/lib/view-models";

type Mode = WatchlistSlotVM["mode"];

/** The morning watch list: five slots, each picked from trending or typed in. */
export function WatchlistEditor({ view, onSave }: { view: WatchlistEditorView; onSave: (entries: WatchlistEntryInput[]) => Promise<ActionResult> }) {
  const [slots, setSlots] = useState<WatchlistSlotVM[]>(view.slots);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const update = (rank: number, patch: Partial<WatchlistSlotVM>) => setSlots((all) => all.map((s) => (s.rank === rank ? { ...s, ...patch } : s)));

  const entries = (): WatchlistEntryInput[] =>
    slots.flatMap((s): WatchlistEntryInput[] => {
      if (s.mode === "picked" && s.storyId) return [{ rank: s.rank, storyId: s.storyId, angle: s.angle, tone: s.tone }];
      if (s.mode === "typed" && s.title.trim()) {
        // Keep the existing story so MSJ claims survive edits to the list.
        return s.storyId
          ? [{ rank: s.rank, storyId: s.storyId, title: s.title, url: s.url || null, angle: s.angle, tone: s.tone }]
          : [{ rank: s.rank, title: s.title, url: s.url || null, angle: s.angle, tone: s.tone }];
      }
      return [];
    });

  return (
    <section aria-labelledby="wl-editor" data-testid="watchlist-editor" className="flex flex-col gap-3">
      <h2 id="wl-editor" className="font-semibold">
        Today&apos;s watch list
      </h2>
      <p className="text-sm">Up to five stories from the editorial meeting. MSJs see them at the top of Today as soon as you publish.</p>
      {slots.map((slot) => (
        <fieldset key={slot.rank} data-testid={`slot-${slot.rank}`} className="flex flex-col gap-2 rounded border p-2">
          <legend>#{slot.rank}</legend>
          <div role="radiogroup" aria-label={`Slot ${slot.rank} source`} className="flex flex-wrap gap-3 text-sm">
            {(["empty", "picked", "typed"] as Mode[]).map((m) => (
              <label key={m} className="flex min-h-11 items-center gap-1">
                <input type="radio" name={`mode-${slot.rank}`} checked={slot.mode === m} onChange={() => update(slot.rank, m === slot.mode ? {} : { mode: m, storyId: null, title: "", url: "" })} />
                {m === "empty" ? "Empty" : m === "picked" ? "Pick from trending" : "Type it in"}
              </label>
            ))}
          </div>

          {slot.mode === "picked" && (
            <label className="flex flex-col text-sm">
              Trending story
              <select
                data-testid={`pick-${slot.rank}`}
                value={slot.storyId ?? ""}
                onChange={(e) => {
                  const opt = view.options.find((o) => o.storyId === e.target.value);
                  update(slot.rank, { storyId: e.target.value || null, title: opt?.title ?? "", tone: slot.tone ?? opt?.tone ?? null });
                }}
                className="min-h-11 w-full min-w-0 rounded border px-2"
              >
                <option value="">Choose a story</option>
                {view.options.map((o) => (
                  <option key={o.storyId} value={o.storyId}>
                    {o.title} ({o.concurrents.toLocaleString()})
                  </option>
                ))}
              </select>
            </label>
          )}

          {slot.mode === "typed" && (
            <>
              <label className="flex flex-col text-sm">
                Story
                <input data-testid={`title-${slot.rank}`} value={slot.title} maxLength={300} onChange={(e) => update(slot.rank, { title: e.target.value })} className="min-h-11 w-full min-w-0 rounded border px-2" />
              </label>
              <label className="flex flex-col text-sm">
                Link (optional)
                <input type="url" inputMode="url" placeholder="https://" value={slot.url} onChange={(e) => update(slot.rank, { url: e.target.value })} className="min-h-11 w-full min-w-0 rounded border px-2" />
              </label>
            </>
          )}

          {slot.mode !== "empty" && (
            <>
              <label className="flex flex-col text-sm">
                Angle for MSJs
                <textarea data-testid={`angle-${slot.rank}`} value={slot.angle} maxLength={500} rows={2} onChange={(e) => update(slot.rank, { angle: e.target.value })} className="w-full min-w-0 rounded border px-2" />
              </label>
              <div role="radiogroup" aria-label={`Slot ${slot.rank} tone`} className="flex gap-3 text-sm">
                {(["light", "serious"] as Tone[]).map((t) => (
                  <label key={t} className="flex min-h-11 items-center gap-1">
                    <input type="radio" name={`tone-${slot.rank}`} checked={slot.tone === t} onChange={() => update(slot.rank, { tone: t })} />
                    {t === "light" ? "Light" : "Serious"}
                  </label>
                ))}
              </div>
            </>
          )}
        </fieldset>
      ))}
      <button
        type="button"
        data-testid="publish-watchlist"
        disabled={pending}
        className="min-h-11 rounded border px-3 disabled:opacity-50"
        onClick={() =>
          start(async () => {
            setMessage(null);
            const r = await onSave(entries());
            setMessage(r.ok ? "Published." : errorMessage(r));
          })
        }
      >
        {pending ? "Publishing…" : "Publish watch list"}
      </button>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
