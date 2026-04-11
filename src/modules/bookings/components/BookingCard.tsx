import Image from "next/image";
import { getTranslations, getLocale } from "next-intl/server";
import { Link } from "@/shared/lib/i18n/routing";
import { clientEnv } from "@/config/env.client";
import { BookingStatusBadge } from "./BookingStatusBadge";
import type { GuestBooking } from "../types";

// Supabase Storage URL prefix — thumbnailUrl ต้องมาจาก domain นี้เท่านั้น
// ป้องกัน DB row ที่ถูก tamper ส่ง URL แปลกๆ ให้ next/image แล้ว crash
const SUPABASE_STORAGE_PREFIX = `${clientEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`;

function getSafeThumbnailUrl(url: string | null): string | null {
  if (!url) return null;
  return url.startsWith(SUPABASE_STORAGE_PREFIX) ? url : null;
}

type Props = {
  booking: GuestBooking;
};

// C-5+C-6: ไม่รับ locale เป็น prop — ใช้ getLocale() โดยตรงแทน prop drilling
export async function BookingCard({ booking }: Props) {
  const [t, locale] = await Promise.all([getTranslations("bookings"), getLocale()]);

  // ใช้ map แทน ternary — ถ้าเพิ่ม locale ใหม่ในอนาคต จะไม่ silently fallback ผิด
  const LOCALE_MAP: Record<string, string> = { th: "th-TH", en: "en-GB" };
  const localeCode = LOCALE_MAP[locale] ?? "en-GB";

  const fmt = (date: string) => {
    const d = new Date(date);
    // guard invalid date — ถ้า DB คืนค่าผิดพลาด แสดง fallback แทน crash
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString(localeCode, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  // C-3: guard NaN — ถ้า totalAmount เสียหาย ไม่แสดง "NaN THB" ให้ user
  const rawAmount = parseFloat(booking.totalAmount);
  const amount = isNaN(rawAmount)
    ? "—"
    : rawAmount.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 });

  const safeThumbnail = getSafeThumbnailUrl(booking.thumbnailUrl);

  return (
    <Link
      href={`/booking/${booking.id}`}
      aria-label={t("card.ariaLabel", { property: booking.propertyName })}
      className="flex gap-4 rounded-xl border border-gray-200 bg-white p-4 hover:shadow-md transition-shadow"
    >
      {/* Thumbnail */}
      <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded-lg bg-gray-100">
        {safeThumbnail ? (
          <Image
            src={safeThumbnail}
            alt={booking.propertyName}
            fill
            className="object-cover"
            sizes="128px"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-gray-400 text-xs">
            {t("card.noImage")}
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex flex-1 flex-col justify-between">
        <div>
          <p className="font-semibold text-gray-900 line-clamp-1">{booking.propertyName}</p>
          <p className="mt-1 text-sm text-gray-500">
            {t("card.checkIn")}: {fmt(booking.checkIn)} — {t("card.checkOut")}:{" "}
            {fmt(booking.checkOut)}
          </p>
        </div>
        <div className="flex items-center justify-between">
          <BookingStatusBadge status={booking.status} />
          <p className="text-sm font-medium text-gray-900">
            {amount} {booking.currency}
          </p>
        </div>
      </div>
    </Link>
  );
}
