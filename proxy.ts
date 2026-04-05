import createIntlMiddleware from "next-intl/middleware";
import { routing } from "@/shared/lib/i18n/routing";
import { updateSession } from "@/shared/lib/supabase/proxy";
import { rateLimit, getRateLimitKey } from "@/shared/middleware/rate-limit";
import { getRequiredRole, isAuthRoute, isAccountRoute } from "@/shared/middleware/auth";
import { type NextRequest, NextResponse } from "next/server";

const intlMiddleware = createIntlMiddleware(routing);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Rate limiting (skip for static assets)
  const rateLimitKey = getRateLimitKey(pathname);
  if (rateLimitKey) {
    const ip =
      request.headers.get("x-vercel-forwarded-for") ??
      request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
      "anonymous";
    const result = await rateLimit(ip, rateLimitKey);
    if (!result.success) {
      return NextResponse.json(
        { error: "Too many requests" },
        {
          status: 429,
          headers: {
            "X-RateLimit-Remaining": String(result.remaining),
            "X-RateLimit-Reset": String(result.reset),
          },
        }
      );
    }
  }

  // 2. Supabase session refresh — also returns the current user
  const { response: supabaseResponse, user } = await updateSession(request);

  // 3. Auth enforcement — redirect unauthenticated users away from protected routes
  const requiredRole = getRequiredRole(pathname);
  if (requiredRole && !user) {
    const locale = pathname.split("/")[1] ?? routing.defaultLocale;
    const loginUrl = new URL(`/${locale}/login`, request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 3b. Auth enforcement — redirect unauthenticated users from account routes
  if (isAccountRoute(pathname) && !user) {
    const locale = pathname.split("/")[1] ?? routing.defaultLocale;
    const loginUrl = new URL(`/${locale}/login`, request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 4. Redirect authenticated users away from auth routes (login, register, etc.)
  if (isAuthRoute(pathname) && user) {
    const locale = pathname.split("/")[1] ?? routing.defaultLocale;
    return NextResponse.redirect(new URL(`/${locale}`, request.url));
  }

  // 5. i18n locale routing
  const intlResponse = intlMiddleware(request);

  // Merge Supabase session cookies into intl response
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    intlResponse.cookies.set(cookie.name, cookie.value);
  });

  return intlResponse;
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
