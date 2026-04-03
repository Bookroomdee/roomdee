"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { rateLimit } from "@/shared/middleware/rate-limit";

export type PasswordResetState = {
  success: boolean;
  error?: string;
};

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
    return { success: false, error: "Please wait before requesting another reset email" };
  }

  await supabase.auth.resetPasswordForEmail(user.email);

  // Always return success to prevent information leakage
  return { success: true };
}
