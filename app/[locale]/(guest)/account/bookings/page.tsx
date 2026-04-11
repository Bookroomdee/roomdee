import { redirect, notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/shared/lib/supabase/server";
import { getGuestBookings, BookingList, BookingsEmptyState } from "@/modules/bookings";
import { logger } from "@/shared/lib/logger";
import { LOCALES } from "@/shared/types";
import type { Locale } from "@/shared/types";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string }>;
};

const LIMIT = 10;

export default async function BookingsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { page: pageParam } = await searchParams;
  const t = await getTranslations("bookings");

  // Important #3 — locale validation guard (ป้องกัน invalid locale หลุดเข้ามา)
  if (!LOCALES.includes(locale as Locale)) notFound();

  // 1. Auth check
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/${locale}/login?next=/${locale}/account/bookings`);
  }

  // 2. Parse page number — ป้องกัน ?page=abc หรือ ?page=0
  const page = Math.max(1, parseInt(pageParam ?? "1", 10) || 1);

  // 3. Query bookings ของ user คนนี้เท่านั้น
  let bookings: Awaited<ReturnType<typeof getGuestBookings>>["bookings"] = [];
  let total = 0;
  try {
    const result = await getGuestBookings(user.id, locale as Locale, page, LIMIT);
    bookings = result.bookings;
    total = result.total;
  } catch {
    // log server-side, แสดง empty state ให้ user แทน crash
    logger.error("[BookingsPage] Failed to fetch bookings");
  }

  // Important #4 — ถ้า page เกิน range จริง (เช่น ?page=999) ให้กลับหน้า 1
  if (bookings.length === 0 && page > 1 && total > 0) {
    redirect(`/${locale}/account/bookings?page=1`);
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-bold text-gray-900">{t("title")}</h1>

      {bookings.length === 0 ? (
        <BookingsEmptyState />
      ) : (
        <BookingList bookings={bookings} total={total} page={page} limit={LIMIT} />
      )}
    </div>
  );
}
