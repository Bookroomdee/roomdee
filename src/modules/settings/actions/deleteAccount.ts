"use server";

import { createClient, createAdminClient } from "@/shared/lib/supabase/server";
import { deleteAccountSchema } from "@/modules/settings/validators/settings";
import { cookies } from "next/headers";
import { logger } from "@/shared/lib/logger";
import type { DeleteAccountState } from "@/modules/settings/types";

export async function deleteAccount(
  _prevState: DeleteAccountState,
  formData: FormData
): Promise<DeleteAccountState> {
  // 1. Authenticate
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !user.email) {
    return { success: false, error: "Not authenticated" };
  }

  // 2. Validate input
  const parsed = deleteAccountSchema.safeParse({
    confirmEmail: formData.get("confirmEmail"),
  });

  if (!parsed.success) {
    return { success: false, error: "Please enter a valid email" };
  }

  if (parsed.data.confirmEmail.toLowerCase() !== user.email.toLowerCase()) {
    return { success: false, error: "Email does not match your account" };
  }

  // 3. Delete account via admin client (irreversible — do last, after all validation passes)
  // admin.deleteUser() revokes all tokens on the server automatically — no signOut() needed.
  // If this fails, the user is still signed in and can retry.
  const adminClient = createAdminClient();
  const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);

  if (deleteError) {
    logger.error({ userId: user.id, error: deleteError }, "deleteAccount: admin.deleteUser failed");
    return { success: false, error: "Failed to delete account. Please try again." };
  }

  // 4. Clear local session cookies (tokens already revoked server-side by deleteUser)
  const cookieStore = await cookies();
  cookieStore.getAll().forEach((cookie) => {
    if (cookie.name.startsWith("sb-")) {
      cookieStore.delete(cookie.name);
    }
  });

  logger.info({ userId: user.id, email: user.email }, "User account deleted");
  return { success: true };
}
