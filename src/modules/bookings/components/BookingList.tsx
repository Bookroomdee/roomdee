import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BookingCard } from "./BookingCard";
import type { GuestBooking } from "../types";

type Props = {
  bookings: GuestBooking[];
  total: number;
  page: number;
  limit: number;
};

// Important #5 — แยก PaginationButton เพื่อ render <span> แทน <Link> ตอน disabled
// ป้องกัน keyboard user กด Enter แล้ว navigate ไป ?page=0 ได้
type PaginationButtonProps = {
  href: string;
  enabled: boolean;
  label: string;
};

function PaginationButton({ href, enabled, label }: PaginationButtonProps) {
  const base = "rounded-lg border px-4 py-2 text-sm font-medium transition-colors";
  if (enabled) {
    return (
      <Link href={href} className={`${base} border-gray-300 text-gray-700 hover:bg-gray-50`}>
        {label}
      </Link>
    );
  }
  return (
    <span
      className={`${base} border-gray-100 text-gray-300 cursor-not-allowed`}
      aria-disabled="true"
    >
      {label}
    </span>
  );
}

// C-5+C-6: ไม่รับ locale เป็น prop — BookingCard จัดการ locale เองผ่าน getLocale()
export async function BookingList({ bookings, total, page, limit }: Props) {
  const t = await getTranslations("bookings");
  const totalPages = Math.ceil(total / limit);
  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  return (
    <div className="space-y-4">
      {bookings.map((booking) => (
        <BookingCard key={booking.id} booking={booking} />
      ))}

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-4">
          <PaginationButton
            href={`?page=${page - 1}`}
            enabled={hasPrev}
            label={t("pagination.previous")}
          />
          <span className="text-sm text-gray-500">
            {t("pagination.pageOf", { page, total: totalPages })}
          </span>
          <PaginationButton
            href={`?page=${page + 1}`}
            enabled={hasNext}
            label={t("pagination.next")}
          />
        </div>
      )}
    </div>
  );
}
