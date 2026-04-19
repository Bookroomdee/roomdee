import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/shared/lib/supabase/server";
import { getRoomTypes, RoomTypeCard } from "@/modules/host";
import { LOCALES, type Locale } from "@/shared/types";

type PageProps = {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ cursor?: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "roomTypes" });
  return { title: t("title") };
}

export default async function RoomTypeListPage({ params, searchParams }: PageProps) {
  const { locale: rawLocale, id: propertyId } = await params;
  const { cursor } = await searchParams;

  const idResult = z.uuid().safeParse(propertyId);
  if (!idResult.success) notFound();

  // next-intl routing already guarantees only valid locales reach here,
  // but we narrow the type explicitly so Drizzle's typed column is satisfied.
  const localeResult = z.enum(LOCALES).safeParse(rawLocale);
  if (!localeResult.success) redirect("/");
  const locale = localeResult.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/${locale}/login`);
  }

  const t = await getTranslations("roomTypes");

  const { items, hasNextPage, nextCursor } = await getRoomTypes({
    propertyId,
    userId: user.id,
    locale,
    cursor,
  });

  // Prev navigation removed — use browser Back. A full cursor stack would be
  // needed for reliable multi-page backward nav (tracked as future improvement).
  const nextHref =
    hasNextPage && nextCursor
      ? `/${locale}/properties/${propertyId}/room-types?cursor=${nextCursor}`
      : null;

  const addRoomTypeHref = `/${locale}/properties/${propertyId}/room-types/new`;

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{t("title")}</h1>
        <Link
          href={addRoomTypeHref}
          className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
        >
          {t("addRoomType")}
        </Link>
      </div>

      {items.length === 0 && (
        <div className="text-center py-16">
          <div className="text-5xl mb-4" aria-hidden="true">
            🏨
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-1">{t("empty.heading")}</h2>
          <p className="text-sm text-gray-500 mb-6">{t("empty.description")}</p>
          <Link
            href={addRoomTypeHref}
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            {t("addRoomType")}
          </Link>
        </div>
      )}

      {items.length > 0 && (
        <>
          <div className="space-y-3">
            {items.map((item) => (
              <RoomTypeCard key={item.id} item={item} propertyId={propertyId} locale={locale} />
            ))}
          </div>

          {nextHref && (
            <div className="flex items-center justify-center mt-8">
              <Link
                href={nextHref}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
              >
                {t("pagination.next")} →
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
