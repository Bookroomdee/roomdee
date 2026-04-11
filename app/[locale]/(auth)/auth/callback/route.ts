import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/shared/lib/supabase/server";
import { serverEnv } from "@/config/env.server";
import { logger } from "@/shared/lib/logger";

// Route Handler — Supabase redirects here after user clicks the reset email link.
// ?code= is the PKCE authorization code that must be exchanged for a session server-side.
// NOTE: PASSWORD_RECOVERY event fires on the server client (no subscriber) — it does NOT
// propagate to the browser. Instead, we append ?type=recovery so ResetPasswordForm
// can initialise in "form" state immediately via useSearchParams().
export async function GET(request: NextRequest) {
  const { searchParams, pathname } = new URL(request.url);
  const code = searchParams.get("code");

  // Whitelist locale — prevents a crafted URL like /malicious/auth/callback from
  // injecting arbitrary path segments (FIND-002 fix).
  const rawLocale = pathname.split("/")[1];
  const locale = rawLocale === "en" ? "en" : "th";

  // Use APP_URL (trusted env var) as the redirect base — never the request origin.
  // The request Host header can be spoofed by a misconfigured reverse proxy (FIND-001 fix).
  const resetUrl = new URL(`/${locale}/reset-password`, serverEnv.APP_URL);

  if (!code) {
    // No code param — bot scan, copy-paste error, or email client stripping query params.
    // Redirect to reset-password without ?type=recovery so the form shows "expired".
    logger.warn({ action: "pkce.exchange", msg: "no code param in callback URL" });
    return NextResponse.redirect(resetUrl);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    // Log internally — redirect without ?type=recovery so form starts in "expired" state
    // rather than flashing the password form before the session guard triggers.
    logger.warn({ action: "pkce.exchange", code: error.code, msg: error.message });
    return NextResponse.redirect(resetUrl);
  }

  // Only append ?type=recovery when exchange actually succeeded — prevents a brief
  // "form" flash for users with expired or already-used codes.
  resetUrl.searchParams.set("type", "recovery");
  return NextResponse.redirect(resetUrl);
}
