"use server";
import { refresh } from "next/cache";
import { getSession } from "@/lib/auth";
import { BEATS, type ActionResult } from "@/lib/types";

export async function updateProfileAction(name: string, beats: string[]): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "not_authenticated" };
  const cleanName = typeof name === "string" ? name.trim().slice(0, 80) : "";
  if (!cleanName || !Array.isArray(beats)) return { ok: false, error: "invalid_input" };
  const cleanBeats = [...new Set(beats.filter((b): b is string => (BEATS as readonly string[]).includes(b)))];
  const result = await session.repo.updateMyProfile({ name: cleanName, beats: cleanBeats });
  if (result.ok) refresh();
  return result;
}
