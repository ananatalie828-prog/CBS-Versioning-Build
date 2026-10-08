"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { supabaseBrowser } from "../supabase/browser";

const TABLES = ["pickups", "watchlist_items", "ranking_settings"] as const;

/**
 * Keeps a screen current: re-renders it when pickups, the watch list, or the
 * ranking mix change. Uses Supabase Realtime when configured, else polls.
 * Renders nothing; drop it into any page that shows shared state.
 */
export function LiveRefresh({ pollMs = 15_000 }: { pollMs?: number }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const refreshSoon = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 300);
    };
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!url || !key || process.env.NEXT_PUBLIC_DEMO_MODE === "1") {
      const id = setInterval(() => {
        if (document.visibilityState === "visible") router.refresh();
      }, pollMs);
      return () => clearInterval(id);
    }

    const supabase = supabaseBrowser(url, key);
    const channel = supabase.channel("hub-live");
    for (const table of TABLES) channel.on("postgres_changes", { event: "*", schema: "public", table }, refreshSoon);
    channel.subscribe();
    const onVisible = () => document.visibilityState === "visible" && refreshSoon();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [router, pollMs]);

  return null;
}
