import type { IncomingStory } from "./types";
import { normalizeUrl } from "./url";

/** RFC 4180-style parser: quoted fields, escaped quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const HEADER_ALIASES: Record<Exclude<keyof IncomingStory, "signals">, string[]> = {
  title: ["title", "page title", "headline"],
  url: ["url", "path", "page path", "page url", "link"],
  sections: ["sections", "section"],
  concurrents: ["concurrents", "concurrent", "concurrent visitors", "people", "readers"],
};

export interface CsvRejection {
  line: number; // 1-based, counting the header
  reason: string;
}
export interface CsvDuplicate {
  line: number;
  url: string;
  firstLine: number;
}
export interface CsvReport {
  accepted: (IncomingStory & { line: number })[];
  rejected: CsvRejection[];
  duplicates: CsvDuplicate[];
  missingColumns: string[];
}

export const CSV_MAX_ROWS = 500;

/**
 * Validates a Chartbeat CSV export (or hand-made sheet) before import.
 * Needs a title and a url/path column; sections and concurrents are optional.
 * Nothing is silently dropped: every skipped row is a rejection or duplicate.
 */
export function validateStoryCsv(text: string, defaultHost?: string): CsvReport {
  const rows = parseCsv(text);
  const report: CsvReport = { accepted: [], rejected: [], duplicates: [], missingColumns: [] };
  if (rows.length === 0) {
    report.missingColumns = ["title", "url"];
    return report;
  }

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (key: keyof typeof HEADER_ALIASES) => header.findIndex((h) => HEADER_ALIASES[key].includes(h));
  const idx = { title: col("title"), url: col("url"), sections: col("sections"), concurrents: col("concurrents") };
  if (idx.title < 0) report.missingColumns.push("title");
  if (idx.url < 0) report.missingColumns.push("url");
  if (report.missingColumns.length) return report;

  const seen = new Map<string, number>();
  rows.slice(1).forEach((cells, i) => {
    const line = i + 2;
    if (report.accepted.length + report.rejected.length + report.duplicates.length >= CSV_MAX_ROWS) {
      report.rejected.push({ line, reason: `over the ${CSV_MAX_ROWS}-row limit` });
      return;
    }
    const title = (cells[idx.title] ?? "").trim();
    const url = normalizeUrl(cells[idx.url] ?? "", defaultHost);
    if (!title) return void report.rejected.push({ line, reason: "missing title" });
    if (title.length > 300) return void report.rejected.push({ line, reason: "title over 300 characters" });
    if (!url) return void report.rejected.push({ line, reason: "missing or invalid url" });

    let concurrents = 0;
    if (idx.concurrents >= 0) {
      const raw = (cells[idx.concurrents] ?? "").replace(/,/g, "").trim();
      if (raw !== "") {
        if (!/^\d+$/.test(raw)) return void report.rejected.push({ line, reason: `concurrents "${raw}" is not a whole number` });
        concurrents = Number(raw);
      }
    }
    const sections =
      idx.sections >= 0
        ? (cells[idx.sections] ?? "")
            .split(/[;|]/)
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean)
        : [];

    const first = seen.get(url);
    if (first !== undefined) return void report.duplicates.push({ line, url, firstLine: first });
    seen.set(url, line);
    report.accepted.push({ line, title, url, sections, concurrents });
  });
  return report;
}
