"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { users } from "@/shared/db/schema";
import { preferencesSchema } from "@/features/settings/validators/settings";
import { eq } from "drizzle-orm";

export type PreferencesState = {
  success: boolean;
  redirectTo?: string;
  error?: string;
};

export async function updatePreferences(
  _prevState: PreferencesState,
  formData: FormData
): Promise<PreferencesState> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Not authenticated" };
  }

  const parsed = preferencesSchema.safeParse({
    preferredLocale: formData.get("preferredLocale"),
    preferredCurrency: formData.get("preferredCurrency"),
  });

  if (!parsed.success) {
    return { success: false, error: "Invalid preferences" };
  }

  // Fetch current locale to detect change
  const [currentUser] = await db
    .select({ preferredLocale: users.preferredLocale })
    .from(users)
    .where(eq(users.id, user.id));

  await db
    .update(users)
    .set({
      preferredLocale: parsed.data.preferredLocale,
      preferredCurrency: parsed.data.preferredCurrency,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  // If locale changed, tell the client to redirect
  if (currentUser && currentUser.preferredLocale !== parsed.data.preferredLocale) {
    return {
      success: true,
      redirectTo: `/${parsed.data.preferredLocale}/settings`,
    };
  }

  return { success: true };
}
