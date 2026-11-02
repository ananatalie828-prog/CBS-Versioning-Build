/**
 * Runs the assistant against tests/chat-eval/questions.json and checks that
 * answerable questions cite the right guide page and everything else is
 * declined. Calls the real Claude API (costs a few cents per run):
 *   ANTHROPIC_API_KEY=... npm run eval:chat
 */
import { readFileSync } from "node:fs";
import { askGuide } from "../lib/claude";

const cases = JSON.parse(readFileSync("tests/chat-eval/questions.json", "utf8")) as { q: string; expect: "answer" | "decline"; page?: string }[];
let failures = 0;
for (const c of cases) {
  const a = await askGuide(c.q);
  const pass = c.expect === "decline" ? a.declined : !a.declined && a.citedSlug === c.page;
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${c.q}\n      → declined=${a.declined} cited=${a.citedSlug ?? "none"}: ${a.answer.slice(0, 140).replace(/\n/g, " ")}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
