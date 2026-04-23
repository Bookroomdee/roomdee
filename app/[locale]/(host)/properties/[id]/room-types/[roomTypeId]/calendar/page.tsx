import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/shared/lib/supabase/server";
import { getAvailability, AvailabilityCalendar } from "@/modules/host";
import { LOCALES, type Locale } from "@/shared/types";

type PageProps = {
  params: Promise<{ locale: string; id: string; roomTypeId: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "availability" });
  return { title: t("title") };
}

export default async function AvailabilityCalendarPage({ params }: PageProps) {
  const { locale: rawLocale, id: propertyId, roomTypeId } = await params;

  // Validate URL params — never trust raw URL segments
  const localeResult = z.enum(LOCALES).safeParse(rawLocale);
  if (!localeResult.success) redirect("/");
  const locale = localeResult.data satisfies Locale;

  if (!z.string().uuid().safeParse(propertyId).success) notFound();
  if (!z.string().uuid().safeParse(roomTypeId).success) notFound();

  // Auth — supabase.auth.getUser() re-validates JWT server-side
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/${locale}/login`);

  // Load initial month data (current month)
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed
  const startDate = `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const endDate = `${year}-${String(month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  // getAvailability verifies ownership chain internally via INNER JOIN.
  // If roomTypeId doesn't belong to this host it returns [] — treated as empty, not 404.
  // The client component still renders an empty calendar (host can't break anything).
  const initialData = await getAvailability({ roomTypeId, userId: user.id, startDate, endDate });

  const t = await getTranslations({ locale, namespace: "availability" });
  const roomTypesHref = `/${locale}/properties/${propertyId}/room-types`;

  return (
    <div className="max-w-md">
      <div className="flex items-center gap-2 mb-6">
        <Link
          href={roomTypesHref}
          className="text-sm text-gray-500 hover:text-gray-700 transition-colors"
        >
          ←
        </Link>
        <h1 className="text-xl font-bold text-gray-900">{t("title")}</h1>
      </div>

      <AvailabilityCalendar roomTypeId={roomTypeId} initialData={initialData} />
    </div>
  );
}
