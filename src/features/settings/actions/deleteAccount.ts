"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { deleteAccountSchema } from "@/features/settings/validators/settings";
import { clientEnv } from "@/config/env.client";
import { serverEnv } from "@/config/env.server";
import { cookies } from "next/headers";

export type DeleteAccountState = {
  success: boolean;
  error?: string;
};

export async function deleteAccount(
  _prevState: DeleteAccountState,
  formData: FormData
): Promise<DeleteAccountState> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !user.email) {
    return { success: false, error: "Not authenticated" };
  }

  const parsed = deleteAccountSchema.safeParse({
    confirmEmail: formData.get("confirmEmail"),
  });

  if (!parsed.success) {
    return { success: false, error: "Please enter a valid email" };
  }

  if (parsed.data.confirmEmail.toLowerCase() !== user.email.toLowerCase()) {
    return { success: false, error: "Email does not match your account" };
  }

  // Use admin client to delete user (requires service role key)
  const adminClient = createAdminClient(
    clientEnv.NEXT_PUBLIC_SUPABASE_URL,
    serverEnv.SUPABASE_SERVICE_ROLE_KEY
  );

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);

  if (deleteError) {
    return { success: false, error: "Failed to delete account. Please try again." };
  }

  // Clear session cookies
  const cookieStore = await cookies();
  cookieStore.getAll().forEach((cookie) => {
    if (cookie.name.startsWith("sb-")) {
      cookieStore.delete(cookie.name);
    }
  });

  return { success: true };
}
