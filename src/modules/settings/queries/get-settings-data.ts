import { db } from "@/shared/db";
import { users, userRoles, notificationPreferences } from "@/shared/db/schema";
import { eq } from "drizzle-orm";
import type { NotificationPrefs } from "@/modules/settings/types";

export async function getSettingsData(userId: string) {
  const [userData, roles, notifPrefs] = await Promise.all([
    db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .then((rows) => rows[0]),
    db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, userId)),
    db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .then((rows) => rows[0]),
  ]);

  if (!userData) {
    return null;
  }

  const notifDefaults: NotificationPrefs = {
    bookingConfirmations: notifPrefs?.bookingConfirmations ?? true,
    messages: notifPrefs?.messages ?? true,
    promotions: notifPrefs?.promotions ?? false,
  };

  return { userData, roles, notifPrefs: notifDefaults };
}
