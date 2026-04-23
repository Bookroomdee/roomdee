import createIntlMiddleware from "next-intl/middleware";
import { routing } from "@/shared/lib/i18n/routing";
import { updateSession } from "@/shared/lib/supabase/proxy";
import { rateLimit, getRateLimitKey } from "@/shared/middleware/rate-limit";
import { getRequiredRole, isAuthRoute, isAccountRoute } from "@/shared/middleware/auth";
import type { Role } from "@/shared/types";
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

  const locale = pathname.split("/")[1] ?? routing.defaultLocale;

  // ลบ locale prefix ออก — next-intl redirect จะเติม locale กลับให้อัตโนมัติ
  const pathWithoutLocale = pathname.replace(new RegExp(`^/${locale}(/|$)`), "$1") || "/";

  // 3. Auth and authorization enforcement
  const requiredRole = getRequiredRole(pathname);

  if (requiredRole) {
    // Route requires a specific role
    if (!user) {
      // Not logged in — redirect to login with ?next= for post-login redirect
      const loginUrl = new URL(`/${locale}/login`, request.url);
      loginUrl.searchParams.set("next", pathWithoutLocale);
      return NextResponse.redirect(loginUrl);
    }

    // First-layer role check via JWT app_metadata (set by service-role key, cannot be forged).
    // A second-layer DB check runs in layout.tsx for defence-in-depth.
    // Source of truth for role: become-host action must update BOTH app_metadata AND userRoles table.
    const userRole = user.app_metadata?.role as Role | undefined;
    if (userRole !== requiredRole) {
      // Wrong role — redirect to home page
      // (Don't return 403 — that reveals the route exists to unauthorized users)
      return NextResponse.redirect(new URL(`/${locale}`, request.url));
    }
  }

  // 3b. Account routes require authentication but not a specific role
  if (isAccountRoute(pathname) && !user) {
    const loginUrl = new URL(`/${locale}/login`, request.url);
    loginUrl.searchParams.set("next", pathWithoutLocale);
    return NextResponse.redirect(loginUrl);
  }

  // 4. Redirect authenticated users away from auth routes (login, register, etc.)
  if (isAuthRoute(pathname) && user) {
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
