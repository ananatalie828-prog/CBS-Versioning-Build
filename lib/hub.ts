import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { isDemoMode } from "./config";
import { MemoryRepo, MemoryServiceRepo, memoryState } from "./data/memory";
import type { Repo, ServiceRepo } from "./data/repo";
import { SupabaseRepo, SupabaseServiceRepo } from "./data/supabase";
import { supabaseService } from "./supabase/server";
import type { Profile } from "./types";

/** Set by proxy.ts on first visit. Only used to count daily AI requests per browser; it identifies no one. */
export const VISITOR_COOKIE = "msj_visitor";

const ANONYMOUS: Profile = { id: "00000000-0000-4000-8000-0000000000ff", email: "", name: "", role: "msj", beats: [] };

/**
 * The hub has no logins. Pages read shared data (Chartbeat stories, tool links)
 * through this store; nothing in it is per-person.
 */
export async function hubRepo(): Promise<Repo> {
  // Chartbeat data and "today" change by the minute, so render at request time.
  await connection();
  if (isDemoMode()) {
    memoryState();
    return new MemoryRepo(ANONYMOUS);
  }
  // Server-only service client: reads shared tables; never sent to the browser.
  return new SupabaseRepo(ANONYMOUS, supabaseService());
}

/** This browser's visitor id, for the daily AI limit. */
export async function visitorId(): Promise<string> {
  await connection();
  return (await cookies()).get(VISITOR_COOKIE)?.value ?? "unknown";
}

/** Privileged store for cron routes only. */
export function serviceRepo(): ServiceRepo {
  return isDemoMode() ? new MemoryServiceRepo() : new SupabaseServiceRepo(supabaseService());
}
