"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { notificationPreferences } from "@/shared/db/schema";
import { notificationsSchema } from "@/features/settings/validators/settings";

export type NotificationsState = {
  success: boolean;
  error?: string;
};

export async function updateNotifications(
  _prevState: NotificationsState,
  formData: FormData
): Promise<NotificationsState> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Not authenticated" };
  }

  const parsed = notificationsSchema.safeParse({
    bookingConfirmations: formData.get("bookingConfirmations") === "true",
    messages: formData.get("messages") === "true",
    promotions: formData.get("promotions") === "true",
  });

  if (!parsed.success) {
    return { success: false, error: "Invalid notification settings" };
  }

  await db
    .insert(notificationPreferences)
    .values({
      userId: user.id,
      ...parsed.data,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: {
        ...parsed.data,
        updatedAt: new Date(),
      },
    });

  return { success: true };
}
