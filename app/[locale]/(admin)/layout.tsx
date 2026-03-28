import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { eq, and } from "drizzle-orm";
import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { userRoles } from "@/shared/db/schema/user";

export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  // Server-side auth guard — defence-in-depth on top of proxy enforcement
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/${locale}/login`);
  }

  const adminRole = await db
    .select()
    .from(userRoles)
    .where(and(eq(userRoles.userId, user.id), eq(userRoles.role, "admin")));

  if (adminRole.length === 0) {
    redirect(`/${locale}`);
  }

  const t = await getTranslations("admin");

  return (
    <div className="min-h-screen flex">
      <aside className="w-64 bg-red-900 text-white p-6">
        <h2 className="text-lg font-bold mb-6">{t("dashboard")}</h2>
        <nav className="flex flex-col gap-2">
          <span className="text-sm text-gray-300">{t("users")}</span>
          <span className="text-sm text-gray-300">{t("properties")}</span>
          <span className="text-sm text-gray-300">{t("bookings")}</span>
          <span className="text-sm text-gray-300">{t("finance")}</span>
        </nav>
      </aside>
      <main className="flex-1 p-8">{children}</main>
    </div>
  );
}
