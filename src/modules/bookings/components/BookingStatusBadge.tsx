import { getTranslations } from "next-intl/server";
import type { BookingStatus } from "@/shared/types";

// map แต่ละ status → Tailwind color classes เท่านั้น (label มาจาก i18n)
const STATUS_COLORS: Record<BookingStatus, { bg: string; text: string }> = {
  pending_approval: { bg: "bg-yellow-100", text: "text-yellow-800" },
  pending_payment: { bg: "bg-yellow-100", text: "text-yellow-800" },
  confirmed: { bg: "bg-green-100", text: "text-green-800" },
  checked_in: { bg: "bg-blue-100", text: "text-blue-800" },
  completed: { bg: "bg-gray-100", text: "text-gray-700" },
  cancelled: { bg: "bg-red-100", text: "text-red-800" },
  rejected: { bg: "bg-red-100", text: "text-red-800" },
};

type Props = {
  status: BookingStatus;
};

// Explicit key map — ถ้าเพิ่ม BookingStatus ใหม่ใน shared/types TypeScript จะ error ทันที
// ป้องกัน dynamic t(`status.${status}`) ที่ bypass type-check แล้วแสดง raw key ให้ user
const STATUS_KEYS = {
  pending_approval: "status.pending_approval",
  pending_payment: "status.pending_payment",
  confirmed: "status.confirmed",
  checked_in: "status.checked_in",
  completed: "status.completed",
  cancelled: "status.cancelled",
  rejected: "status.rejected",
} as const satisfies Record<BookingStatus, string>;

export async function BookingStatusBadge({ status }: Props) {
  const t = await getTranslations("bookings");
  const { bg, text } = STATUS_COLORS[status];

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${bg} ${text}`}
    >
      {t(STATUS_KEYS[status])}
    </span>
  );
}
