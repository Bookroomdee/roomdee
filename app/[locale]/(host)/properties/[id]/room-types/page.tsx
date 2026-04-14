import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/shared/lib/supabase/server";
import { getRoomTypes } from "@/modules/host/queries/get-room-types";
import { RoomTypeCard } from "@/modules/host/components/RoomTypeCard";
import { LOCALES, type Locale } from "@/shared/types";

type PageProps = {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ cursor?: string; prev?: string }>;
};

export default async function RoomTypeListPage({ params, searchParams }: PageProps) {
  const { locale: rawLocale, id: propertyId } = await params;
  const { cursor, prev } = await searchParams;

  // next-intl routing already guarantees only valid locales reach here,
  // but we narrow the type explicitly so Drizzle's typed column is satisfied.
  if (!(LOCALES as readonly string[]).includes(rawLocale)) {
    redirect("/");
  }
  const locale = rawLocale as Locale;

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

  const prevHref = prev ? `/${locale}/properties/${propertyId}/room-types?cursor=${prev}` : null;

  const nextHref =
    hasNextPage && nextCursor
      ? `/${locale}/properties/${propertyId}/room-types?cursor=${nextCursor}&prev=${cursor ?? ""}`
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
          + {t("addRoomType")}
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
            + {t("addRoomType")}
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

          {(prevHref || nextHref) && (
            <div className="flex items-center justify-center gap-4 mt-8">
              {prevHref ? (
                <Link
                  href={prevHref}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  ← {t("pagination.previous")}
                </Link>
              ) : (
                <span className="px-4 py-2 text-sm font-medium text-gray-300 border border-gray-200 rounded-lg cursor-not-allowed">
                  ← {t("pagination.previous")}
                </span>
              )}

              {nextHref ? (
                <Link
                  href={nextHref}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  {t("pagination.next")} →
                </Link>
              ) : (
                <span className="px-4 py-2 text-sm font-medium text-gray-300 border border-gray-200 rounded-lg cursor-not-allowed">
                  {t("pagination.next")} →
                </span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
