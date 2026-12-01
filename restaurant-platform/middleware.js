import { NextResponse } from "next/server";

const PROTECTED_PREFIXES = ["/admin", "/manager", "/reception", "/waiter", "/kitchen", "/reports"];

export function middleware(request) {
  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isProtected) {
    return NextResponse.next();
  }

  const hasAccess = Boolean(request.cookies.get("access_token")?.value);
  const hasRefresh = Boolean(request.cookies.get("refresh_token")?.value);

  if (!hasAccess && !hasRefresh) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/manager/:path*",
    "/reception/:path*",
    "/waiter/:path*",
    "/kitchen/:path*",
    "/reports/:path*"
  ]
};
