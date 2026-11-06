/**
 * Runs the assistant against tests/chat-eval/questions.json and checks that
 * answerable questions cite the right guide page and everything else is
 * declined. Calls the model through Parley (costs a few cents per run):
 *   PARLEY_API_KEY=... PARLEY_BASE_URL=... npm run eval:chat
 */
import { readFileSync } from "node:fs";
import { askGuide } from "../lib/ai";

const cases = JSON.parse(readFileSync("tests/chat-eval/questions.json", "utf8")) as { q: string; expect: "answer" | "decline"; page?: string; alsoOk?: string[] }[];
let failures = 0;
for (const c of cases) {
  const a = await askGuide(c.q);
  const pass = c.expect === "decline" ? a.declined : !a.declined && (a.citedSlug === c.page || (c.alsoOk ?? []).includes(a.citedSlug ?? ""));
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${c.q}\n      → declined=${a.declined} cited=${a.citedSlug ?? "none"}: ${a.answer.slice(0, 140).replace(/\n/g, " ")}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
