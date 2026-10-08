import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { isDemoMode } from "./config";
import { MemoryRepo, MemoryServiceRepo, memoryState } from "./data/memory";
import type { Repo, ServiceRepo } from "./data/repo";
import { SupabaseRepo, SupabaseServiceRepo, toProfile } from "./data/supabase";
import { supabaseForRequest, supabaseService } from "./supabase/server";
import type { Profile, Role } from "./types";

export const DEMO_COOKIE = "msj_demo_user";

/**
 * The signed-in user and a data store scoped to them, or null.
 * Every page and server action goes through this; nothing trusts the client.
 */
export async function getSession(): Promise<{ viewer: Profile; repo: Repo } | null> {
  // Everything behind sign-in is per-user and time-dependent ("today"), so render at request time.
  await connection();
  if (isDemoMode()) {
    const id = (await cookies()).get(DEMO_COOKIE)?.value;
    const viewer = id ? memoryState().profiles.get(id) : undefined;
    return viewer ? { viewer: { ...viewer }, repo: new MemoryRepo(viewer) } : null;
  }

  const db = await supabaseForRequest();
  const { data } = await db.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return null;
  const { data: row } = await db.from("profiles").select("id, email, name, role, beats").eq("id", uid).maybeSingle();
  if (!row) return null; // signed in but not invited (no profile)
  const viewer = toProfile(row);
  return { viewer, repo: new SupabaseRepo(viewer, db) };
}

export async function requireSession(roles?: Role[]) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (roles && !roles.includes(session.viewer.role)) redirect("/today");
  return session;
}

export const isSocial = (p: Pick<Profile, "role">) => p.role === "social" || p.role === "admin";

/** Privileged store for cron routes only. */
export function serviceRepo(): ServiceRepo {
  return isDemoMode() ? new MemoryServiceRepo() : new SupabaseServiceRepo(supabaseService());
}
