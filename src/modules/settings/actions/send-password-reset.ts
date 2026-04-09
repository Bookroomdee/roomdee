"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { rateLimit } from "@/shared/middleware/rate-limit";
import { serverEnv } from "@/config/env.server";
import { headers } from "next/headers";
import { logger } from "@/shared/lib/logger";
import type { PasswordResetState } from "@/modules/settings/types";

export async function sendPasswordReset(
  _prevState: PasswordResetState
): Promise<PasswordResetState> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !user.email) {
    // Generic response to prevent email enumeration
    return { success: true };
  }

  // Rate limit: 1 request per minute per user
  const { success: allowed } = await rateLimit(user.id, "passwordReset");
  if (!allowed) {
    return { success: false, error: "rateLimitExceeded" };
  }

  const headersList = await headers();
  const rawLocale = headersList.get("x-next-intl-locale");
  const locale = rawLocale === "en" ? "en" : "th";
  const redirectTo = `${serverEnv.APP_URL}/${locale}/auth/callback`;

  const { error } = await supabase.auth.resetPasswordForEmail(user.email, { redirectTo });
  if (error) {
    // Log only message/status — full error object may contain PII in future SDK versions
    logger.error(
      { userId: user.id, msg: error.message, status: error.status },
      "resetPasswordForEmail failed"
    );
  }

  // Always return success to prevent information leakage
  return { success: true };
}
