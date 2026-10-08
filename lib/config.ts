import "server-only";

/**
 * Demo mode runs on an in-memory store with fake data and a pick-a-person
 * login. It's on when Supabase isn't configured, outside production, or when
 * NEXT_PUBLIC_DEMO_MODE=1 is set explicitly (e.g. a throwaway showcase deploy).
 */
export function isDemoMode(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === "1") return true;
  const hasSupabase = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && supabaseAnonKey());
  if (hasSupabase) return false;
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, or NEXT_PUBLIC_DEMO_MODE=1.");
  }
  return true;
}

export function supabaseAnonKey(): string | undefined {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || undefined;
}

export const CHAT_DAILY_LIMIT = Number(process.env.CHAT_DAILY_LIMIT ?? 30);
export const CHAT_LOG_RETENTION_DAYS = 30;
