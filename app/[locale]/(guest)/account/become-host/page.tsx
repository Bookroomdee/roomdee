import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { eq, and } from "drizzle-orm";
import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { userRoles } from "@/shared/db/schema/user";
import { BecomeHostForm } from "@/modules/host";

export default async function BecomeHostPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations("becomeHost");

  // 1. Must be logged in
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/${locale}/login`);
  }

  // 2. Already a host → redirect to dashboard
  const existingRole = await db
    .select()
    .from(userRoles)
    .where(and(eq(userRoles.userId, user.id), eq(userRoles.role, "host")));

  if (existingRole.length > 0) {
    redirect(`/${locale}/dashboard`);
  }

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-lg mx-auto">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">{t("pageTitle")}</h1>
        <BecomeHostForm locale={locale} />
      </div>
    </div>
  );
}
