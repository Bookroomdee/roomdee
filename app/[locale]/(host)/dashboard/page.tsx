import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { getAuthUser } from "@/shared/lib/supabase/get-user";
import { getHostStats, DashboardStats } from "@/modules/host";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "host" });
  return { title: t("dashboard.title") };
}

export default async function HostDashboardPage({ params }: Props) {
  const { locale } = await params;

  // layout.tsx is the authoritative host-role guard — this page only needs user.id
  // getAuthUser() is cached per-request: no second Supabase Auth HTTP call
  const {
    data: { user },
  } = await getAuthUser();

  // Defensive redirect if somehow reached without session (layout should prevent this)
  if (!user) redirect(`/${locale}/login`);

  const [t, stats] = await Promise.all([getTranslations("host"), getHostStats(user.id)]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t("dashboard.title")}</h1>
        <p className="text-sm text-gray-500 mt-1">{t("dashboard.subtitle")}</p>
      </div>
      <DashboardStats
        stats={stats}
        locale={locale}
        labels={{
          totalProperties: t("dashboard.totalProperties"),
          activeProperties: t("dashboard.activeProperties"),
          pendingBookings: t("dashboard.pendingBookings"),
        }}
      />
    </div>
  );
}
