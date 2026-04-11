import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/shared/lib/supabase/server";
import { provisionOAuthUser } from "@/modules/auth/actions/provision-oauth-user";
import { routing } from "@/shared/lib/i18n/routing";
import { serverEnv } from "@/config/env.server";
import { logger } from "@/shared/lib/logger";

// Mirrors the open-redirect guard in the original page.tsx.
function isValidNext(path: string | null): path is string {
  if (!path) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false;
  }
  return /^\/[^/\\]/.test(decoded) || decoded === "/";
}

// GET /[locale]/callback?code=xxx&next=/path
// Supabase redirects here after the user approves Google OAuth.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ locale: string }> }
) {
  const { searchParams } = new URL(request.url);
  const { locale: rawLocale } = await params;

  // Whitelist locale — prevents crafted URLs from injecting arbitrary path segments.
  const locale = (routing.locales as readonly string[]).includes(rawLocale)
    ? rawLocale
    : routing.defaultLocale;

  const code = searchParams.get("code");
  const error = searchParams.get("error");
  const next = searchParams.get("next");

  // Use APP_URL (trusted env var) as the redirect base — never the request origin.
  // The request Host header can be spoofed by a misconfigured reverse proxy (FIND-001 fix).
  const loginUrl = new URL(`/${locale}/login`, serverEnv.APP_URL).toString();

  // ── 1. Handle OAuth provider error (e.g. user cancelled Google sign-in) ──
  if (error) {
    logger.warn({ oauthError: error, locale }, "callback: OAuth provider returned error");
    return NextResponse.redirect(loginUrl);
  }

  if (!code) {
    return NextResponse.redirect(loginUrl);
  }

  // ── 2. Exchange PKCE code server-side ─────────────────────────────────────
  // WHY server-side: exchangeCodeForSession writes sb-* cookies into the
  // in-memory cookie store. A subsequent createClient() call (in provisionOAuthUser)
  // reads from the same store via getAll() — so getUser() finds the session immediately.
  // Client-side exchange (the old page.tsx approach) could not guarantee this timing.
  const supabase = await createClient();
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError) {
    logger.error({ error: exchangeError }, "callback: PKCE code exchange failed");
    return NextResponse.redirect(loginUrl);
  }

  // ── 3. Provision user in our DB ───────────────────────────────────────────
  // provisionOAuthUser creates its own createClient(). Because Step 2 wrote the
  // session cookies to the in-memory store, this new client finds them via getAll().
  const result = await provisionOAuthUser();
  if (!result.success) {
    logger.error({ error: result.error }, "callback: provisionOAuthUser failed");
    return NextResponse.redirect(loginUrl);
  }

  // ── 4. Redirect to intended destination ──────────────────────────────────
  // `next` is a path without locale (e.g. "/settings") — add locale prefix.
  const destination = isValidNext(next)
    ? new URL(`/${locale}${next}`, serverEnv.APP_URL).toString()
    : new URL(`/${locale}`, serverEnv.APP_URL).toString();
  return NextResponse.redirect(destination);
}
