"use server";

import { eq, and } from "drizzle-orm";
import { db } from "@/shared/db";
import { properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { roomTypes, roomTypeTranslations } from "@/shared/db/schema/room-type";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { createRoomTypeSchema } from "@/modules/host/validators/room-type";
import type { CreateRoomTypeResult } from "@/modules/host/types";

/**
 * ฟังก์ชันตรวจสอบว่า property นี้เป็นของ host ที่ login อยู่จริงหรือไม่
 * Ownership chain: property_id → properties.host_id → host_profiles.user_id = user.id
 */
async function verifyPropertyOwnership(propertyId: string, userId: string): Promise<boolean> {
  const result = await db
    .select({ id: properties.id })
    .from(properties)
    .innerJoin(hostProfiles, eq(properties.hostId, hostProfiles.id))
    .where(and(eq(properties.id, propertyId), eq(hostProfiles.userId, userId)))
    .limit(1);

  return result.length > 0;
}

export async function createRoomType(
  _prevState: CreateRoomTypeResult | null,
  formData: FormData
): Promise<CreateRoomTypeResult> {
  // 1. Authenticate — ใช้ getUser() เท่านั้น (ไม่ใช้ getSession)
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "unauthenticated" };
  }

  // 2. Validate — ใช้ safeParse เพื่อส่ง fieldErrors กลับไปแสดงที่ form
  const raw = {
    nameTh: formData.get("nameTh"),
    nameEn: formData.get("nameEn"),
    descriptionTh: formData.get("descriptionTh"),
    descriptionEn: formData.get("descriptionEn"),
    maxGuests: formData.get("maxGuests"),
    bedrooms: formData.get("bedrooms"),
    bathrooms: formData.get("bathrooms"),
    totalUnits: formData.get("totalUnits"),
    minStayNights: formData.get("minStayNights"),
    maxStayNights: formData.get("maxStayNights"),
    sortOrder: formData.get("sortOrder"),
    propertyId: formData.get("propertyId"),
  };

  const parsed = createRoomTypeSchema.safeParse(raw);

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

  // 3. Authorize — ตรวจสอบว่า property นี้เป็นของ host คนนี้จริง
  const isOwner = await verifyPropertyOwnership(input.propertyId, user.id);
  if (!isOwner) {
    logger.warn(
      { userId: user.id, propertyId: input.propertyId },
      "Ownership check failed for create room type"
    );
    return { success: false, error: "forbidden" };
  }

  // 4. Insert — สร้าง room_types + 2 translations ใน transaction เดียวกัน
  try {
    const [roomType] = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(roomTypes)
        .values({
          propertyId: input.propertyId,
          maxGuests: input.maxGuests,
          bedrooms: input.bedrooms,
          bathrooms: input.bathrooms,
          totalUnits: input.totalUnits,
          minStayNights: input.minStayNights,
          maxStayNights: input.maxStayNights,
          sortOrder: input.sortOrder,
        })
        .returning({ id: roomTypes.id });

      const roomTypeId = inserted[0].id;

      // สร้าง 2 rows ใน room_type_translations (th + en)
      await tx.insert(roomTypeTranslations).values([
        {
          roomTypeId,
          locale: "th",
          name: input.nameTh,
          description: input.descriptionTh,
        },
        {
          roomTypeId,
          locale: "en",
          name: input.nameEn,
          description: input.descriptionEn,
        },
      ]);

      return inserted;
    });

    logger.info(
      { userId: user.id, roomTypeId: roomType.id, propertyId: input.propertyId },
      "Room type created"
    );

    return { success: true, roomTypeId: roomType.id };
  } catch (err) {
    logger.error(
      { err, userId: user.id, propertyId: input.propertyId },
      "Failed to create room type"
    );
    return { success: false, error: "serverError" };
  }
}
