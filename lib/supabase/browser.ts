"use client";
import { createBrowserClient } from "@supabase/ssr";

let client: ReturnType<typeof createBrowserClient> | undefined;

/** Browser client, used only for Realtime subscriptions. */
export function supabaseBrowser(url: string, anonKey: string) {
  client ??= createBrowserClient(url, anonKey);
  return client;
}
