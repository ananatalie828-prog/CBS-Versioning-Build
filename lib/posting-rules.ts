import { z } from "zod";
import RULES_JSON from "../content/rules/posting-rules.json";
import { PLATFORMS, type Platform, type Tone } from "./types";

/**
 * Which social accounts a story should post to. Plain rules, no AI. The rule
 * file is content/rules/posting-rules.json; the schema below is what an
 * uploaded rule file will have to match.
 */
const AccountSchema = z.object({
  id: z.string().min(1),
  platform: z.enum(PLATFORMS as [Platform, ...Platform[]]),
  owner: z.enum(["station", "reporter"]),
  label: z.string().min(1),
  /** One post shared by two profiles: the station posts and adds the reporter as a collaborator. */
  collab: z.boolean().optional(),
});
const RuleSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  when: z.object({
    always: z.boolean().optional(),
    tone: z.enum(["light", "serious"]).optional(),
    sectionsAny: z.array(z.string()).optional(),
    watchlist: z.boolean().optional(),
  }),
  accounts: z.array(z.string()).min(1),
  why: z.string(),
});
export const RuleFileSchema = z
  .object({ version: z.literal(1), updated: z.string(), note: z.string().optional(), accounts: z.array(AccountSchema).min(1), rules: z.array(RuleSchema).min(1) })
  .refine((f) => f.rules.every((r) => r.accounts.every((a) => f.accounts.some((x) => x.id === a))), { message: "A rule names an account that isn't in the accounts list" });

export type SocialAccount = z.infer<typeof AccountSchema>;
export type PostingRule = z.infer<typeof RuleSchema>;
export type RuleFile = z.infer<typeof RuleFileSchema>;

export const POSTING_RULES: RuleFile = RuleFileSchema.parse(RULES_JSON);

export interface StoryFacts {
  tone: Tone | null;
  sections: string[];
  onWatchlist: boolean;
}

export interface Suggestion extends SocialAccount {
  why: string;
}

function matches(rule: PostingRule, s: StoryFacts): boolean {
  const w = rule.when;
  if (w.always) return true;
  // Untagged stories count as serious, same as the ranking.
  if (w.tone && w.tone !== (s.tone ?? "serious")) return false;
  if (w.sectionsAny && !s.sections.some((sec) => w.sectionsAny!.some((k) => sec.toLowerCase().includes(k.toLowerCase())))) return false;
  if (w.watchlist !== undefined && w.watchlist !== s.onWatchlist) return false;
  return Boolean(w.tone || w.sectionsAny || w.watchlist !== undefined);
}

/** Accounts for a story, in platform priority order (paying platforms first), each with the first reason that added it. */
export function suggestAccounts(s: StoryFacts, file: RuleFile = POSTING_RULES): Suggestion[] {
  const out = new Map<string, Suggestion>();
  for (const rule of file.rules) {
    if (!matches(rule, s)) continue;
    for (const id of rule.accounts) {
      const acct = file.accounts.find((a) => a.id === id);
      if (acct && !out.has(id)) out.set(id, { ...acct, why: rule.why });
    }
  }
  const order = (a: Suggestion) => PLATFORMS.indexOf(a.platform) * 2 + (a.owner === "station" ? 0 : 1);
  return [...out.values()].sort((a, b) => order(a) - order(b));
}

/** Distinct platforms a story should end up on; used for progress. */
export const suggestedPlatforms = (s: StoryFacts) => [...new Set(suggestAccounts(s).map((a) => a.platform))];
