"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { serverEnv } from "@/config/env.server";
import { headers } from "next/headers";
import { forgotPasswordSchema } from "../validators/password-reset";
import { logger } from "@/shared/lib/logger";
import type { ForgotPasswordResult } from "../types";

// Kept local — identical to login-user.ts. Only 2 callers total, below the 3+ shared-util threshold.
async function verifyTurnstile(token: string | null, ip: string | null): Promise<boolean> {
  // When TURNSTILE_SECRET_KEY is absent, Turnstile is intentionally disabled (dev/staging).
  // The client also hides the widget when NEXT_PUBLIC_TURNSTILE_SITE_KEY is absent —
  // both sides must agree: no key = bypass, both keys present = enforce.
  if (!serverEnv.TURNSTILE_SECRET_KEY) return true;
  if (!token) return false;

  const body: Record<string, string> = {
    secret: serverEnv.TURNSTILE_SECRET_KEY,
    response: token,
  };
  if (ip) body.remoteip = ip;

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });

  const data = (await res.json()) as { success: boolean; hostname: string };
  if (serverEnv.EXPECTED_HOSTNAME && data.hostname !== serverEnv.EXPECTED_HOSTNAME) return false;
  return data.success === true;
}

export async function sendForgotPasswordEmail(
  _prevState: ForgotPasswordResult | null,
  formData: FormData
): Promise<ForgotPasswordResult> {
  const headersList = await headers();

  // 1. Verify Turnstile first — block bots before any Supabase work
  const rawToken = formData.get("cf-turnstile-response");
  // x-vercel-forwarded-for is Vercel-injected (not spoofable by the client).
  const ip = headersList.get("x-vercel-forwarded-for") ?? null;
  const isHuman = await verifyTurnstile(typeof rawToken === "string" ? rawToken : null, ip);
  if (!isHuman) {
    return { success: false, error: "invalidTurnstile" };
  }

  // 2. Validate email format — silently succeed on invalid format to prevent enumeration.
  // .safeParse() is intentional here: a failed parse returns success: true (not an error)
  // so the response is indistinguishable from a valid email submission.
  const raw = { email: formData.get("email") };
  const result = forgotPasswordSchema.safeParse(raw);
  if (!result.success) {
    return { success: true };
  }

  // 3. Build locale-aware redirectTo URL using trusted APP_URL env var (never the origin header).
  // APP_URL is server-validated at startup — cannot be influenced by request data (FIND-001 fix).
  // Locale is validated against known values to prevent path injection (FIND-002 fix).
  const rawLocale = headersList.get("x-next-intl-locale");
  const locale = rawLocale === "en" ? "en" : "th";
  const redirectTo = `${serverEnv.APP_URL}/${locale}/auth/callback`;

  // 4. Send reset email — always return success to prevent email enumeration
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(result.data.email, { redirectTo });
  if (error) {
    // Log only message/status — full Supabase error object may contain PII in future SDK versions
    logger.error({ msg: error.message, status: error.status }, "resetPasswordForEmail failed");
  }

  return { success: true };
}
