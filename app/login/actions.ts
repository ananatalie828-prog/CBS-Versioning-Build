"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_COOKIE } from "@/lib/auth";
import { isDemoMode } from "@/lib/config";
import { memoryState } from "@/lib/data/memory";
import { supabaseForRequest } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sends a sign-in email with both a 6-digit code and a link. Invite-only:
 * shouldCreateUser is false, so unknown addresses get no email. The response is
 * the same either way so the form doesn't reveal who's invited.
 */
export async function sendCodeAction(email: string): Promise<ActionResult> {
  const clean = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!EMAIL.test(clean)) return { ok: false, error: "invalid_input" };
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const { error } = await (await supabaseForRequest()).auth.signInWithOtp({
    email: clean,
    options: { shouldCreateUser: false, emailRedirectTo: `${origin}/auth/confirm?next=/today` },
  });
  if (error && error.status !== 422 && error.status !== 400) {
    console.error("sign-in email failed", error.message);
    return { ok: false, error: "server_error" };
  }
  return { ok: true };
}

export async function verifyCodeAction(email: string, code: string): Promise<ActionResult> {
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const cleanCode = typeof code === "string" ? code.replace(/\s/g, "") : "";
  if (!EMAIL.test(cleanEmail) || !/^\d{6,10}$/.test(cleanCode)) return { ok: false, error: "invalid_input" };
  const { error } = await (await supabaseForRequest()).auth.verifyOtp({ email: cleanEmail, token: cleanCode, type: "email" });
  if (error) return { ok: false, error: "invalid_input" };
  redirect("/today");
}

/** Demo mode only: sign in as one of the fake people. */
export async function demoSignInAction(personId: string): Promise<ActionResult> {
  if (!isDemoMode()) return { ok: false, error: "forbidden" };
  if (!memoryState().profiles.has(personId)) return { ok: false, error: "unknown_user" };
  (await cookies()).set(DEMO_COOKIE, personId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  redirect("/today");
}
