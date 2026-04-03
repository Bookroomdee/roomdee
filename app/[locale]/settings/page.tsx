import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { users, userRoles, notificationPreferences } from "@/shared/db/schema";
import { eq } from "drizzle-orm";
import { ProfileForm } from "@/features/settings/components/ProfileForm";
import { PreferencesForm } from "@/features/settings/components/PreferencesForm";
import { AccountSection } from "@/features/settings/components/AccountSection";
import { NotificationsForm } from "@/features/settings/components/NotificationsForm";
import { DangerZone } from "@/features/settings/components/DangerZone";

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "settings" });

  // Auth check (defense in depth — middleware also guards this route)
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    redirect(`/${locale}/login?next=/${locale}/settings`);
  }

  // Fetch user data, roles, and notification preferences in parallel
  const [userData, roles, notifPrefs] = await Promise.all([
    db
      .select()
      .from(users)
      .where(eq(users.id, user.id))
      .then((rows) => rows[0]),
    db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, user.id)),
    db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, user.id))
      .then((rows) => rows[0]),
  ]);

  if (!userData) {
    redirect(`/${locale}/login`);
  }

  // Defaults for missing notification preferences
  const notifDefaults = {
    bookingConfirmations: notifPrefs?.bookingConfirmations ?? true,
    messages: notifPrefs?.messages ?? true,
    promotions: notifPrefs?.promotions ?? false,
  };

  return (
    <>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">{t("title")}</h1>
        <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>
      </div>

      <div className="space-y-8">
        <ProfileForm
          fullName={userData.fullName}
          phone={userData.phone}
          avatarUrl={userData.avatarUrl}
        />
        <PreferencesForm
          preferredLocale={userData.preferredLocale}
          preferredCurrency={userData.preferredCurrency}
        />
        <AccountSection email={user.email} />
        <NotificationsForm preferences={notifDefaults} />
        <DangerZone email={user.email} />
      </div>
    </>
  );
}
