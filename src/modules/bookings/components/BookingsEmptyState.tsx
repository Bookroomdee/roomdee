import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";

// C-6: ไม่รับ locale เป็น prop แล้ว — ใช้ getLocale() โดยตรงแทน prop drilling
export async function BookingsEmptyState() {
  const [t, locale] = await Promise.all([getTranslations("bookings"), getLocale()]);

  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white px-6 py-16 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gray-100 text-4xl">
        🏨
      </div>
      <h3 className="mt-4 text-lg font-semibold text-gray-900">{t("empty.heading")}</h3>
      <p className="mt-2 text-sm text-gray-500">{t("empty.description")}</p>
      <Link
        href={`/${locale}`}
        className="mt-6 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 transition-colors"
      >
        {t("empty.cta")}
      </Link>
    </div>
  );
}
