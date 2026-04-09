"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { resetPasswordSchema } from "../validators/password-reset";
import { logger } from "@/shared/lib/logger";
import type { ResetPasswordResult } from "../types";

export async function resetPassword(
  _prevState: ResetPasswordResult | null,
  formData: FormData
): Promise<ResetPasswordResult> {
  // 1. Validate — server-side enforcement; client-side validation in ResetPasswordForm is UX-only
  const result = resetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!result.success) {
    return { success: false, error: "validationError" };
  }

  // 2. Auth check — guards against forged ?type=recovery URL with no real recovery session
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: "resetLinkExpired" };
  }

  // 3. Update password — uses the recovery session established by /auth/callback
  const { error } = await supabase.auth.updateUser({ password: result.data.password });
  if (error) {
    logger.error(
      { userId: user.id, msg: error.message, status: error.status },
      "updateUser failed"
    );
    return { success: false, error: "resetPasswordFailed" };
  }

  return { success: true };
}
