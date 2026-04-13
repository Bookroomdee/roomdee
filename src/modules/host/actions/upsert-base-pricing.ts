"use server";

import { eq, and } from "drizzle-orm";
import { db } from "@/shared/db";
import { roomTypePricing } from "@/shared/db/schema/pricing";
import { roomTypes } from "@/shared/db/schema/room-type";
import { properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { auditLog } from "@/shared/db/schema/audit";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { basePricingSchema } from "@/modules/host/validators/pricing";
import type { UpsertBasePricingResult } from "@/modules/host/types";

/**
 * ตรวจสอบว่า roomType นี้เป็นของ host ที่ login อยู่จริงหรือไม่
 * Ownership chain: room_type_id → room_types.property_id → properties.host_id → host_profiles.user_id = user.id
 */
async function verifyRoomTypeOwnership(roomTypeId: string, userId: string): Promise<boolean> {
  const result = await db
    .select({ id: roomTypes.id })
    .from(roomTypes)
    .innerJoin(properties, eq(roomTypes.propertyId, properties.id))
    .innerJoin(hostProfiles, eq(properties.hostId, hostProfiles.id))
    .where(and(eq(roomTypes.id, roomTypeId), eq(hostProfiles.userId, userId)))
    .limit(1);

  return result.length > 0;
}

export async function upsertBasePricing(
  roomTypeId: string,
  _prevState: UpsertBasePricingResult | null,
  formData: FormData
): Promise<UpsertBasePricingResult> {
  // 1. Authenticate — ใช้ getUser() เท่านั้น (ไม่ใช้ getSession ที่อ่านจาก cookie โดยไม่ verify JWT)
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "unauthenticated" };
  }

  // 2. Validate — ใช้ safeParse เพื่อส่ง fieldErrors กลับแสดงที่ form
  const raw = {
    nightlyRate: formData.get("nightlyRate"),
    weeklyDiscount: formData.get("weeklyDiscount"),
    monthlyDiscount: formData.get("monthlyDiscount"),
    depositPercentage: formData.get("depositPercentage"),
    currency: formData.get("currency"),
  };

  const parsed = basePricingSchema.safeParse(raw);

  if (!parsed.success) {
    // แปลง ZodError → Record<string, string> สำหรับแสดง error แต่ละ field
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (typeof key === "string" && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return { success: false, error: "validationError", fieldErrors };
  }

  const input = parsed.data;

  // 3. Authorize — roomTypeId มาจาก URL param (ไม่ใช่ form body) ป้องกัน IDOR
  const isOwner = await verifyRoomTypeOwnership(roomTypeId, user.id);
  if (!isOwner) {
    logger.warn({ userId: user.id, roomTypeId }, "Ownership check failed for upsert base pricing");
    return { success: false, error: "forbidden" };
  }

  // 4. Upsert — INSERT ... ON CONFLICT DO UPDATE
  try {
    await db
      .insert(roomTypePricing)
      .values({
        roomTypeId,
        nightlyRate: String(input.nightlyRate),
        weeklyDiscount: String(input.weeklyDiscount),
        monthlyDiscount: String(input.monthlyDiscount),
        depositPercentage: String(input.depositPercentage),
        currency: input.currency,
      })
      .onConflictDoUpdate({
        // ⚠️ DB-03: target ต้องเป็น roomTypeId — ถ้าใช้ id จะ silent no-op
        target: roomTypePricing.roomTypeId,
        set: {
          nightlyRate: String(input.nightlyRate),
          weeklyDiscount: String(input.weeklyDiscount),
          monthlyDiscount: String(input.monthlyDiscount),
          depositPercentage: String(input.depositPercentage),
          currency: input.currency,
          updatedAt: new Date(),
        },
      });

    // 5. Audit log — เก็บบันทึกทุกครั้งที่มีการเปลี่ยนราคา (financial compliance)
    await db.insert(auditLog).values({
      entityType: "room_type_pricing",
      entityId: roomTypeId,
      action: "pricing.base_upserted",
      newValue: {
        nightlyRate: input.nightlyRate,
        weeklyDiscount: input.weeklyDiscount,
        monthlyDiscount: input.monthlyDiscount,
        depositPercentage: input.depositPercentage,
        currency: input.currency,
      },
      performedBy: user.id,
    });

    logger.info({ userId: user.id, roomTypeId, currency: input.currency }, "Base pricing upserted");

    return { success: true };
  } catch (err) {
    logger.error({ err, userId: user.id, roomTypeId }, "Failed to upsert base pricing");
    return { success: false, error: "serverError" };
  }
}
