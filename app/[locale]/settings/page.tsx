import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/shared/lib/supabase/server";
import { LogoutButton } from "@/modules/auth";
import {
  ProfileForm,
  PreferencesForm,
  AccountSection,
  NotificationsForm,
  DangerZone,
} from "@/modules/settings";
import { getSettingsData } from "@/modules/settings/queries/get-settings-data";

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "settings" });

  // Auth check (defense in depth — middleware also guards this route)
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    redirect(`/${locale}/login?next=/settings`);
  }

  const settingsData = await getSettingsData(user.id);

  if (!settingsData) {
    redirect(`/${locale}/login`);
  }

  const { userData, notifPrefs: notifDefaults } = settingsData;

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
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-gray-900">{t("signOut.title")}</h2>
          <p className="mt-1 text-sm text-gray-500">{t("signOut.description")}</p>
          <div className="mt-5">
            <LogoutButton />
          </div>
        </div>
        <DangerZone email={user.email} />
      </div>
    </>
  );
}
