import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { Link } from "@/shared/lib/i18n/routing";
import { createClient } from "@/shared/lib/supabase/server";
import { getHostProperties, PropertyCard } from "@/modules/host";
import { LOCALES } from "@/shared/types";

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ cursor?: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "propertyList" });
  return { title: t("title") };
}

export default async function PropertiesPage({ params, searchParams }: PageProps) {
  const { locale: rawLocale } = await params;
  const { cursor } = await searchParams;

  // Narrow locale to the literal union type — next-intl routing guarantees valid locales,
  // but Drizzle's typed column requires the narrowed type.
  const localeResult = z.enum(LOCALES).safeParse(rawLocale);
  if (!localeResult.success) redirect("/th");
  const locale = localeResult.data;

  // Always use getUser() — never trust cookies directly for auth decisions.
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect(`/${locale}/login?next=/${locale}/properties`);
  }

  const t = await getTranslations("propertyList");
  const { items, hasNextPage, nextCursor } = await getHostProperties({
    userId: user.id,
    locale,
    cursor,
  });

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{t("title")}</h1>
        <Link
          href="/properties/new"
          className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
        >
          {t("createProperty")}
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-5xl mb-4" aria-hidden="true">
            🏠
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-1">{t("empty.heading")}</h2>
          <p className="text-sm text-gray-500 mb-6">{t("empty.description")}</p>
          <Link
            href="/properties/new"
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            {t("createProperty")}
          </Link>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {items.map((item) => (
              <PropertyCard key={item.id} item={item} />
            ))}
          </div>

          {hasNextPage && nextCursor && (
            <div className="flex justify-center mt-8">
              <Link
                href={`/properties?cursor=${nextCursor}`}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                aria-label={t("pagination.nextLabel")}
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
