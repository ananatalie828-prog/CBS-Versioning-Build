"use client";
import { useState, useTransition } from "react";
import type { CsvReport } from "@/lib/csv";
import { errorMessage } from "@/lib/messages";
import type { ActionResult } from "@/lib/types";

/** Chartbeat CSV fallback: preview problems first, then import the good rows. */
export function CsvImport({
  host,
  onPreview,
  onImport,
}: {
  host: string | null;
  onPreview: (text: string) => Promise<ActionResult<{ report: CsvReport }>>;
  onImport: (text: string) => Promise<ActionResult<{ count: number; report: CsvReport }>>;
}) {
  const [text, setText] = useState("");
  const [report, setReport] = useState<CsvReport | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <section aria-labelledby="csv" data-testid="csv-import" className="flex flex-col gap-2">
      <h2 id="csv" className="text-lg font-semibold tracking-tight">
        Import a Chartbeat export
      </h2>
      <p className="text-sm text-ink-2">
        Use this until the live Chartbeat feed is connected. Needs a title column and a url or path column; section and concurrents are optional.
        {host ? ` Bare paths are read as ${host}.` : ""}
      </p>
      <input
        type="file"
        accept=".csv,text/csv"
        data-testid="csv-file"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setText(await file.text());
          setReport(null);
          setMessage(null);
        }}
      />
      <div className="flex gap-2">
        <button
          type="button"
          data-testid="csv-preview"
          disabled={!text || pending}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-blue px-5 font-semibold text-white transition-colors duration-200 hover:bg-blue-ink disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() =>
            start(async () => {
              const r = await onPreview(text);
              if (r.ok) setReport(r.data.report);
              else setMessage(errorMessage(r));
            })
          }
        >
          Check file
        </button>
        <button
          type="button"
          data-testid="csv-commit"
          disabled={!report || report.accepted.length === 0 || pending}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-blue px-5 font-semibold text-white transition-colors duration-200 hover:bg-blue-ink disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() =>
            start(async () => {
              const r = await onImport(text);
              setMessage(r.ok ? `Imported ${r.data.count} stories.` : errorMessage(r));
              if (r.ok) setReport(null);
            })
          }
        >
          Import {report?.accepted.length ?? ""} stories
        </button>
      </div>
      {report && (
        <div data-testid="csv-report" className="text-sm">
          {report.missingColumns.length > 0 ? (
            <p role="alert">Missing columns: {report.missingColumns.join(", ")}</p>
          ) : (
            <p>
              {report.accepted.length} ready · {report.rejected.length} rejected · {report.duplicates.length} duplicates
            </p>
          )}
          {report.rejected.length > 0 && (
            <ul className="list-disc pl-5">
              {report.rejected.slice(0, 20).map((r) => (
                <li key={`r${r.line}`}>
                  Line {r.line}: {r.reason}
                </li>
              ))}
            </ul>
          )}
          {report.duplicates.length > 0 && (
            <ul className="list-disc pl-5">
              {report.duplicates.slice(0, 20).map((d) => (
                <li key={`d${d.line}`}>
                  Line {d.line} repeats line {d.firstLine}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
