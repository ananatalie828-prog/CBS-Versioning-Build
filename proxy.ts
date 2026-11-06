import { NextResponse, type NextRequest } from "next/server";

const VISITOR_COOKIE = "msj_visitor";

/**
 * No logins: every page is open. The only thing set here is an anonymous
 * visitor id, used to count each browser's daily AI requests.
 */
export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  if (!request.cookies.has(VISITOR_COOKIE)) {
    response.cookies.set(VISITOR_COOKIE, crypto.randomUUID(), { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/|.*\\.(?:png|jpg|svg|ico|webp)$).*)"],
};
