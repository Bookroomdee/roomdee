import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/shared/db";
import { roomTypePricing } from "@/shared/db/schema/pricing";
import type { BasePricingData } from "@/modules/host/types";

/**
 * ดึงข้อมูลราคาพื้นฐานของ room type — คืน null ถ้ายังไม่เคยตั้งราคา
 * ไม่ต้อง check ownership ที่นี่ เพราะ page.tsx ตรวจสอบแล้ว
 */
export async function getBasePricing(roomTypeId: string): Promise<BasePricingData | null> {
  const rows = await db
    .select({
      id: roomTypePricing.id,
      roomTypeId: roomTypePricing.roomTypeId,
      nightlyRate: roomTypePricing.nightlyRate,
      weeklyDiscount: roomTypePricing.weeklyDiscount,
      monthlyDiscount: roomTypePricing.monthlyDiscount,
      depositPercentage: roomTypePricing.depositPercentage,
      currency: roomTypePricing.currency,
      updatedAt: roomTypePricing.updatedAt,
    })
    .from(roomTypePricing)
    .where(eq(roomTypePricing.roomTypeId, roomTypeId))
    .limit(1);

  if (rows.length === 0) return null;

  return rows[0] as BasePricingData;
}
