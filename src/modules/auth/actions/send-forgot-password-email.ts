"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { serverEnv } from "@/config/env.server";
import { headers } from "next/headers";
import { forgotPasswordSchema } from "../validators/password-reset";
import { logger } from "@/shared/lib/logger";
import type { ForgotPasswordResult } from "../types";

async function verifyTurnstile(token: string | null, ip: string | null): Promise<boolean> {
  if (!serverEnv.TURNSTILE_SECRET_KEY) return false;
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

  const rawToken = formData.get("cf-turnstile-response");

  const ip = headersList.get("x-vercel-forwarded-for") ?? null;
  const isHuman = await verifyTurnstile(typeof rawToken === "string" ? rawToken : null, ip);
  if (!isHuman) {
    return { success: false, error: "invalidTurnstile" };
  }

  const rawEmail = formData.get("email");
  const result = forgotPasswordSchema.safeParse({ email: rawEmail });

  if (!result.success) {
    return { success: true };
  }

  const rawLocale = headersList.get("x-next-intl-locale");
  const locale = rawLocale === "en" ? "en" : "th";

  const redirectTo = `${serverEnv.APP_URL}/${locale}/reset-password`;

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(result.data.email, { redirectTo });

  if (error) {
    logger.error({ error }, "resetPasswordForEmail failed");
  }

  return { success: true };
}
