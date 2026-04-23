"use server";

// update-availability.ts — Server action สำหรับ host อัปเดต status ของวันพัก
// Security layers:
//   1. Auth — supabase.auth.getUser() เสมอ (ห้าม getSession)
//   2. Validate — Zod parse ตรวจ input
//   3. Ownership — INNER JOIN chain: room_types → properties → host_profiles.userId = user.id
//   4. Business guards — ห้ามแก้ไขวันที่ fully-booked (availableCount=0) หรือ channex rows
//   5. Upsert safety — ON CONFLICT แก้เฉพาะ status ไม่แตะ availableCount

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/shared/db";
import { availability } from "@/shared/db/schema/availability";
import { roomTypes } from "@/shared/db/schema/room-type";
import { properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { UpdateAvailabilitySchema } from "@/modules/host/validators/availability";

export async function updateAvailability(rawInput: unknown): Promise<void> {
  // ─── 1. Auth ──────────────────────────────────────────────────────────────
  // ใช้ getUser() เสมอ — อ่านจาก Supabase server และ re-validate JWT ทุกครั้ง
  // ห้ามใช้ getSession() เพราะแค่อ่าน cookie โดยไม่ re-validate (security risk)
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error("UNAUTHORIZED");

  // ─── 2. Validate ──────────────────────────────────────────────────────────
  // Zod .parse() — throws ZodError ถ้า input ไม่ถูกต้อง (ไม่ใช้ .safeParse() ตาม convention)
  const input = UpdateAvailabilitySchema.parse(rawInput);

  // ─── 3. Verify ownership chain + fetch totalUnits ─────────────────────────
  // INNER JOIN ตลอดสาย: room_types → properties → host_profiles → user
  // ถ้า JOIN ไม่ได้ = room type นี้ไม่ใช่ของ host คนนี้ → throw NOT_FOUND
  // ดึง totalUnits ด้วย เพราะต้องใส่เป็น availableCount เวลา INSERT row ใหม่
  const [owned] = await db
    .select({ id: roomTypes.id, totalUnits: roomTypes.totalUnits })
    .from(roomTypes)
    .innerJoin(properties, eq(properties.id, roomTypes.propertyId))
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
    )
    .where(eq(roomTypes.id, input.roomTypeId))
    .limit(1);

  if (!owned) throw new Error("NOT_FOUND");

  // ─── 4. Fetch existing rows เพื่อ filter วันที่ห้ามแก้ไข ──────────────────
  const existingRows = await db
    .select({
      date: availability.date,
      availableCount: availability.availableCount,
      source: availability.source,
    })
    .from(availability)
    .where(
      and(eq(availability.roomTypeId, input.roomTypeId), inArray(availability.date, input.dates))
    );

  // วันที่ fully-booked = availableCount = 0 → ระบบจองเต็มแล้ว host ห้ามแก้
  const fullyBookedDates = new Set(
    existingRows.filter((r) => r.availableCount === 0).map((r) => r.date)
  );

  // วันที่ source = channex = มาจาก channel manager ภายนอก → ห้ามแก้ผ่าน platform
  const channexDates = new Set(
    existingRows.filter((r) => r.source === "channex").map((r) => r.date)
  );

  // กรองเฉพาะวันที่ปลอดภัยจะแก้ไขได้
  const datesToUpdate = input.dates.filter((d) => !fullyBookedDates.has(d) && !channexDates.has(d));

  // ถ้าทุกวันถูก filter ออกหมด ไม่ต้องทำอะไร
  if (datesToUpdate.length === 0) {
    logger.info(
      { userId: user.id, roomTypeId: input.roomTypeId, reason: "all_dates_protected" },
      "availability.update.skipped"
    );
    return;
  }

  // ─── 5. Upsert — INSERT or UPDATE status only ─────────────────────────────
  // INSERT ใหม่: ใส่ availableCount = totalUnits (ไม่ใส่ 0 เพราะจะเข้าใจผิดว่าเต็ม)
  // ON CONFLICT (room_type_id, date): อัปเดตแค่ status — ห้ามแตะ availableCount
  //   เหตุผล: availableCount ถูกจัดการโดย booking system เท่านั้น
  //           host มีสิทธิ์แก้แค่ status (available/blocked)
  await db
    .insert(availability)
    .values(
      datesToUpdate.map((date) => ({
        roomTypeId: input.roomTypeId,
        date,
        availableCount: owned.totalUnits,
        status: input.status,
        source: "platform" as const,
      }))
    )
    .onConflictDoUpdate({
      target: [availability.roomTypeId, availability.date],
      set: { status: input.status },
    });

  // ─── 6. Audit log ─────────────────────────────────────────────────────────
  logger.info(
    {
      userId: user.id,
      roomTypeId: input.roomTypeId,
      datesCount: datesToUpdate.length,
      status: input.status,
    },
    "availability.updated"
  );
}
