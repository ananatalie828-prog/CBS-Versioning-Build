"use client";
import { ChevronRight, MessageSquarePlus } from "lucide-react";
import { fileTime, type LeftOut as LeftOutData, type Omission } from "@/lib/edit/omitted";
import { Pill } from "../ui";

const length = (s: number) => {
  const t = Math.round(s);
  return t < 60 ? `${t} s` : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

/** A line the reviewer can drop into their notes to ask for an omission back. */
export const askFor = (o: Omission, file: string | null) => `Consider using the soundbite at ${fileTime(o.from)}${file ? ` in ${file}` : ""}: "${o.text}"`;

/**
 * Under the plan on step 2, closed until opened: the speech in the footage that
 * no beat uses, so a soundbite the reviewer would have kept is easy to spot.
 * Times are from the start of each file, to find the spot in Premiere.
 */
export function LeftOut({ data, files, onAsk }: { data: LeftOutData; files: Record<string, string>; onAsk?: (o: Omission) => void }) {
  const { items } = data;
  const weighed = items.filter((o) => o.considered).length;
  const many = Object.keys(files).length > 1;
  return (
    <details className="group rounded-2xl bg-surface px-4 py-3" data-testid="plan-left-out">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-2 transition-transform duration-200 group-open:rotate-90" />
        <span className="font-semibold">What was left out</span>
        <span className="text-sm text-ink-2">
          {items.length ? `${items.length} soundbite${items.length === 1 ? " from the footage isn't" : "s from the footage aren't"} in the reel` : "Nothing longer than a few words"}
          {weighed > 0 && `, ${weighed} of them weighed for this plan`}
        </span>
      </summary>
      <div className="flex flex-col gap-3 pt-2 pb-1">
        <p className="text-sm text-ink-2">
          The reel uses {length(data.usedS)} of the {length(data.spokenS)} of speech in the footage. Below is the rest that runs to a sentence or more, in the order it plays. Times are from the start of the file. A speaker is shown only where the plan says who it is.
          {data.scraps > 0 && ` ${data.scraps} shorter bit${data.scraps === 1 ? " isn't" : "s aren't"} listed.`}
        </p>
        {items.length > 0 && (
          <ol className="flex flex-col gap-2" aria-label="Speech not in the reel">
            {items.map((o) => (
              <li key={`${o.source}:${o.from}`} className="flex flex-col gap-1 rounded-xl bg-surface-2 px-3 py-2.5" data-testid="left-out-item">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
                  <span className="font-semibold text-ink tabular-nums">
                    {fileTime(o.from)} to {fileTime(o.to)}
                  </span>
                  {many && <span>{files[o.source] ?? o.source}</span>}
                  {o.speaker && <span className="font-semibold">{o.speaker}</span>}
                  {o.considered && <Pill tone="blue">Weighed for this plan</Pill>}
                  {o.joins && <span>{o.joins.side === "after" ? `The rest of the sentence beat ${o.joins.beat} stops in` : `The start of the sentence beat ${o.joins.beat} begins in`}</span>}
                </p>
                <p className="text-[0.9375rem]">&ldquo;{o.text}&rdquo;</p>
                {o.considered && <p className="text-xs text-ink-2">Why it was left out: {o.considered}</p>}
                {onAsk && (
                  <button type="button" onClick={() => onAsk(o)} className="inline-flex min-h-9 items-center gap-1.5 self-start text-xs font-semibold text-blue-ink" data-testid="left-out-ask">
                    <MessageSquarePlus aria-hidden size={14} /> Ask for this in the notes
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </details>
  );
}
