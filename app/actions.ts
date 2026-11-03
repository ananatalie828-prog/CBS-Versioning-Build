"use server";
// Story actions used across Today, the story page and the board. Every action
// re-reads the session and lets the data layer enforce permissions.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { DEMO_COOKIE, getSession } from "@/lib/auth";
import { isDemoMode } from "@/lib/config";
import { supabaseForRequest } from "@/lib/supabase/server";
import { PICKUP_STATUSES, PLATFORMS, type ActionResult, type PickupStatus, type PlatformLinks, type Tone } from "@/lib/types";

const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

type SessionRepo = NonNullable<Awaited<ReturnType<typeof getSession>>>["repo"];

/** Runs a write as the signed-in user and refreshes the page on success. */
async function withSession(fn: (repo: SessionRepo) => Promise<{ ok: true } | Extract<ActionResult, { ok: false }>>): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "not_authenticated" };
  const result = await fn(session.repo);
  if (!result.ok) return result;
  refresh();
  return { ok: true };
}

export async function claimAction(storyId: string): Promise<ActionResult> {
  if (!isId(storyId)) return { ok: false, error: "invalid_input" };
  return withSession((repo) => repo.claim(storyId));
}

export async function releaseAction(pickupId: string): Promise<ActionResult> {
  if (!isId(pickupId)) return { ok: false, error: "invalid_input" };
  return withSession((repo) => repo.release(pickupId));
}

export async function setStatusAction(pickupId: string, status: PickupStatus): Promise<ActionResult> {
  if (!isId(pickupId) || !PICKUP_STATUSES.includes(status)) return { ok: false, error: "invalid_input" };
  return withSession((repo) => repo.setStatus(pickupId, status));
}

export async function setLinksAction(pickupId: string, links: PlatformLinks): Promise<ActionResult> {
  if (!isId(pickupId) || typeof links !== "object" || links === null) return { ok: false, error: "invalid_input" };
  const clean: PlatformLinks = {};
  for (const p of PLATFORMS) if (typeof links[p] === "string") clean[p] = links[p];
  return withSession((repo) => repo.setLinks(pickupId, clean));
}

export async function reassignAction(storyId: string, msjId: string): Promise<ActionResult> {
  if (!isId(storyId) || !isId(msjId)) return { ok: false, error: "invalid_input" };
  return withSession((repo) => repo.reassign(storyId, msjId));
}

export async function setToneAction(storyId: string, tone: Tone): Promise<ActionResult> {
  if (!isId(storyId) || (tone !== "light" && tone !== "serious")) return { ok: false, error: "invalid_input" };
  return withSession((repo) => repo.setStoryTone(storyId, tone));
}

export async function flagBrollAction(storyId: string, message: string): Promise<ActionResult> {
  if (!isId(storyId) || typeof message !== "string") return { ok: false, error: "invalid_input" };
  return withSession((repo) => repo.flagBroll(storyId, message));
}

export async function resolveBrollAction(flagId: string): Promise<ActionResult> {
  if (!isId(flagId)) return { ok: false, error: "invalid_input" };
  return withSession((repo) => repo.resolveBrollFlag(flagId));
}

export async function signOutAction() {
  if (isDemoMode()) (await cookies()).delete(DEMO_COOKIE);
  else await (await supabaseForRequest()).auth.signOut();
  redirect("/login");
}
