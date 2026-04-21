import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { createClient } from "@/shared/lib/supabase/server";
import { getHostStats, DashboardStats } from "@/modules/host";

type Props = { params: Promise<{ locale: string }> };

export default async function HostDashboardPage({ params }: Props) {
  const { locale } = await params;

  // layout.tsx is the authoritative host-role guard — this page only needs user.id
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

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
        labels={{
          totalProperties: t("dashboard.totalProperties"),
          activeProperties: t("dashboard.activeProperties"),
          pendingBookings: t("dashboard.pendingBookings"),
        }}
      />
    </div>
  );
}
