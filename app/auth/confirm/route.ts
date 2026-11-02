import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseForRequest } from "@/lib/supabase/server";

/** Magic-link landing: exchanges the token for a session, then goes to Today. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") ?? "/today";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/today";

  if (tokenHash && type) {
    const { error } = await (await supabaseForRequest()).auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(new URL(safeNext, origin));
  }
  // Expired or already-used link (mail scanners often pre-click): use the code instead.
  return NextResponse.redirect(new URL("/login?error=link", origin));
}
