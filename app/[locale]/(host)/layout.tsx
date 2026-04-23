import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { eq, and } from "drizzle-orm";
import { getAuthUser } from "@/shared/lib/supabase/get-user";
import { db } from "@/shared/db";
import { userRoles } from "@/shared/db/schema/user";
import { HostSidebar } from "@/modules/host";

export default async function HostLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  // Server-side auth guard — defence-in-depth on top of proxy enforcement
  const {
    data: { user },
  } = await getAuthUser();

  if (!user) {
    redirect(`/${locale}/login`);
  }

  // Role check against userRoles DB table — second layer of defence after proxy.
  // proxy.ts checks app_metadata.role (JWT, set by service-role key on become-host).
  // This layout checks the DB directly so a stale JWT cannot bypass server-component guards.
  // Both sources must stay in sync: the become-host action must update BOTH app_metadata AND userRoles.
  const hostRole = await db
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(and(eq(userRoles.userId, user.id), eq(userRoles.role, "host")));

  if (hostRole.length === 0) {
    redirect(`/${locale}/account/become-host`);
  }

  const t = await getTranslations("host");

  return (
    <div className="min-h-screen flex bg-gray-50">
      <HostSidebar
        locale={locale}
        labels={{
          title: t("sidebar.title"),
          dashboard: t("sidebar.dashboard"),
          properties: t("sidebar.properties"),
          calendar: t("sidebar.calendar"),
          payouts: t("sidebar.payouts"),
        }}
      />
      <main className="flex-1 p-8 overflow-auto">{children}</main>
    </div>
  );
}
