"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { users } from "@/shared/db/schema";
import { profileSchema } from "@/features/settings/validators/settings";
import { eq } from "drizzle-orm";

export type ProfileState = {
  success: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

export async function updateProfile(
  _prevState: ProfileState,
  formData: FormData
): Promise<ProfileState> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Not authenticated" };
  }

  const parsed = profileSchema.safeParse({
    fullName: formData.get("fullName"),
    phone: formData.get("phone"),
  });

  if (!parsed.success) {
    return {
      success: false,
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));
  } catch {
    return { success: false, error: "Failed to update profile" };
  }

  return { success: true };
}
