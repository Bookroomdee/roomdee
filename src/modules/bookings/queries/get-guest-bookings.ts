import "server-only";
import { db } from "@/shared/db";
import { bookings } from "@/shared/db/schema/booking";
import { properties, propertyTranslations, propertyPhotos } from "@/shared/db/schema/property";
import { eq, and, desc, count } from "drizzle-orm";
import type { GetGuestBookingsResult } from "../types";
import type { Locale } from "@/shared/types";

export async function getGuestBookings(
  userId: string,
  locale: Locale,
  page: number = 1,
  limit: number = 10
): Promise<GetGuestBookingsResult> {
  const offset = (page - 1) * limit;

  // C-8: รัน 2 queries ใน transaction เดียว ป้องกัน count เพี้ยนถ้ามี booking ใหม่
  // เกิดขึ้นระหว่าง 2 queries (TOCTOU race condition บน pagination count)
  return db.transaction(async (tx) => {
    // Query 1: ดึง bookings พร้อม join ข้อมูล property
    const rows = await tx
      .select({
        id: bookings.id,
        checkIn: bookings.checkIn,
        checkOut: bookings.checkOut,
        status: bookings.status,
        totalAmount: bookings.totalAmount,
        currency: bookings.currency,
        propertyId: properties.id,
        propertyName: propertyTranslations.name,
        thumbnailUrl: propertyPhotos.thumbnailUrl,
      })
      .from(bookings)
      .innerJoin(properties, eq(bookings.propertyId, properties.id))
      .innerJoin(
        propertyTranslations,
        and(
          eq(propertyTranslations.propertyId, properties.id),
          eq(propertyTranslations.locale, locale)
        )
      )
      .leftJoin(
        propertyPhotos,
        and(eq(propertyPhotos.propertyId, properties.id), eq(propertyPhotos.sortOrder, 0))
      )
      // ⚠️ IDOR guard (PRIMARY) — Drizzle ใช้ postgres superuser ซึ่ง bypass RLS
      // WHERE clause นี้คือ defense เดียวที่ป้องกัน user A เห็น booking ของ user B
      // ห้ามลบหรือ comment ออกเด็ดขาด — ถ้าจะ refactor ต้องมี security review ก่อน
      // RLS policy บน bookings table ถูก enable แล้ว แต่ protect เฉพาะ Supabase API (anon/authenticated role)
      .where(eq(bookings.guestId, userId))
      .orderBy(desc(bookings.createdAt))
      .limit(limit)
      .offset(offset);

    // Query 2: นับ total สำหรับ pagination (same transaction = consistent snapshot)
    const [{ total }] = await tx
      .select({ total: count() })
      .from(bookings)
      .where(eq(bookings.guestId, userId));

    return { bookings: rows, total };
  });
}
