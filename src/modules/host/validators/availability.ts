import { z } from "zod";

// ISO_DATE regex สำหรับ validate format YYYY-MM-DD
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// daysBetween — คำนวณจำนวนวันระหว่างวันสองวัน
// ⚠️ CRITICAL: ต้อง append "T00:00:00" (ไม่มี Z) เพื่อให้ parse เป็น local midnight
// ปัญหา: new Date("YYYY-MM-DD") ถูก JS spec parse เป็น UTC midnight
//        เมื่ออยู่ใน timezone Thai (UTC+7) วันจะเลื่อนไป -7 ชั่วโมง ทำให้ได้วันผิด
// solution: new Date("YYYY-MM-DDT00:00:00") parses as local midnight — ถูกต้องทุก timezone
function daysBetween(a: string, b: string): number {
  const msPerDay = 86_400_000; // milliseconds in one day
  return Math.round(
    (new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / msPerDay
  );
}

// GetAvailabilitySchema — สำหรับ query availability ในช่วงเวลา
// - roomTypeId: UUID ของ room type
// - userId: UUID ของ user (host) ที่ทำการ query
// - startDate & endDate: ต้องเป็น format YYYY-MM-DD
// - refine: ตรวจสอบว่าช่วงเวลาไม่เกิน 90 วัน (เหตุผล: ป้องกัน performance issue จากการ query ข้อมูลจำนวนมาก)
/**
 * NOTE: `userId` must ALWAYS be injected from `supabase.auth.getUser()` server-side.
 * Never pass a client-supplied userId — this schema validates shape, not trust.
 */
export const GetAvailabilitySchema = z
  .object({
    roomTypeId: z.string().uuid(),
    userId: z.string().uuid(),
    startDate: z.string().regex(ISO_DATE),
    endDate: z.string().regex(ISO_DATE),
  })
  .refine(
    ({ startDate, endDate }) => {
      const diff = daysBetween(startDate, endDate);
      return diff >= 0 && diff <= 90;
    },
    { message: "Query window must be 0–90 days" }
  );

// UpdateAvailabilitySchema — สำหรับ update availability status ในจำนวนวันหลายวัน
// - roomTypeId: UUID ของ room type
// - dates: array ของวันในรูปแบบ YYYY-MM-DD (ต้องมีอย่างน้อย 1 วัน)
// - status: "available" หรือ "blocked"
// - refine: ตรวจสอบว่าช่วงเวลาไม่เกิน 365 วัน (ป้องกันการอัปเดตข้อมูลจำนวนมากพร้อมกัน)
export const UpdateAvailabilitySchema = z
  .object({
    roomTypeId: z.string().uuid(),
    dates: z.array(z.string().regex(ISO_DATE)).min(1),
    status: z.enum(["available", "blocked"]),
  })
  .refine(
    ({ dates }) => {
      const sorted = [...dates].sort();
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      if (!first || !last) return true; // Edge case: if array is empty (shouldn't happen due to .min(1) above, but safe)
      return daysBetween(first, last) <= 365;
    },
    { message: "Batch update range must not exceed 365 days" }
  );

// Type exports สำหรับใช้งาน
export type GetAvailabilityInput = z.infer<typeof GetAvailabilitySchema>;
export type UpdateAvailabilityInput = z.infer<typeof UpdateAvailabilitySchema>;
