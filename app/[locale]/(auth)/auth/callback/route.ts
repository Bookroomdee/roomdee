import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";

// Route Handler — Supabase redirects here after user clicks the reset email link.
// ?code= is the PKCE authorization code that must be exchanged for a session server-side.
// NOTE: PASSWORD_RECOVERY event fires on the server client (no subscriber) — it does NOT
// propagate to the browser. Instead, we append ?type=recovery so ResetPasswordForm
// can initialise in "form" state immediately via useSearchParams().
export async function GET(request: NextRequest) {
  const { searchParams, origin, pathname } = new URL(request.url);
  const code = searchParams.get("code");

  // Whitelist locale — same guard as send-forgot-password-email.ts (FIND-002 fix).
  // Prevents a crafted URL like /malicious/auth/callback from injecting arbitrary path segments.
  const rawLocale = pathname.split("/")[1];
  const locale = rawLocale === "en" ? "en" : "th";

  let exchangeSucceeded = false;

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      // Log internally — redirect without ?type=recovery so form starts in "expired" state
      // rather than flashing the password form before the session guard triggers.
      logger.warn({ action: "pkce.exchange", msg: error.message });
    } else {
      exchangeSucceeded = true;
    }
  }

  // Only append ?type=recovery when exchange actually succeeded — prevents a brief
  // "form" flash for users with expired or already-used codes.
  const resetUrl = new URL(`/${locale}/reset-password`, origin);
  if (exchangeSucceeded) {
    resetUrl.searchParams.set("type", "recovery");
  }
  return NextResponse.redirect(resetUrl);
}
