/**
 * Tidies a piece draft for display: drops code fences and markdown bold the
 * model sometimes adds, and lists the [CHECK: …] items. Pure, so the piece page
 * can run it on a draft as it streams in.
 */
export interface PieceDraft {
  text: string;
  checks: string[];
}

export function cleanDraft(raw: string): PieceDraft {
  const text = raw
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/```\s*$/, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .trim();
  return { text, checks: [...new Set(text.match(/\[CHECK:[^\]]*\]/g) ?? [])] };
}
