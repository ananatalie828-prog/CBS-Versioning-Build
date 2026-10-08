import { NextResponse, type NextRequest } from "next/server";
import { refreshSession } from "@/lib/supabase/proxy";

const PUBLIC = ["/login", "/auth/", "/api/cron/", "/manifest.webmanifest", "/icon", "/apple-icon", "/favicon"];
const DEMO_COOKIE = "msj_demo_user";

/**
 * Optimistic gate: keeps the Supabase session fresh and sends signed-out
 * visitors to /login. Pages and actions still verify the user themselves.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC.some((p) => pathname.startsWith(p));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const demo = process.env.NEXT_PUBLIC_DEMO_MODE === "1" || !url || !key;

  if (demo) {
    if (isPublic || request.cookies.has(DEMO_COOKIE)) return NextResponse.next();
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const { response, signedIn } = await refreshSession(request, url, key);
  if (!signedIn && !isPublic) return NextResponse.redirect(new URL("/login", request.url));
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|svg|ico|webp)$).*)"],
};
