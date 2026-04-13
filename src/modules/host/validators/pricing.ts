import { z } from "zod";
import { CURRENCIES } from "@/shared/types";

// z.coerce.number() เพราะ FormData.get() คืนค่าเป็น string เสมอ
// ถ้าใช้ z.number() ตรง ๆ จะ fail ทันที (NR-07)
export const basePricingSchema = z
  .object({
    // ราคาต่อคืน — ขั้นต่ำ 1 (ห้ามเป็น 0 หรือติดลบ)
    nightlyRate: z.coerce.number().min(1, "nightlyRateMin"),

    // ส่วนลดรายสัปดาห์ (7+ คืน) — เก็บเป็น % เช่น 10.00 = ลด 10%
    weeklyDiscount: z.coerce.number().min(0, "discountMin").max(100, "discountMax"),

    // ส่วนลดรายเดือน (30+ คืน) — exclusive กับ weekly (ใช้แค่ตัวเดียว)
    monthlyDiscount: z.coerce.number().min(0, "discountMin").max(100, "discountMax"),

    // เงินมัดจำ — เก็บเป็น % ของยอดรวม
    depositPercentage: z.coerce.number().min(0, "depositMin").max(100, "depositMax"),

    // สกุลเงิน — THB หรือ USD
    currency: z.enum(CURRENCIES, { message: "currencyInvalid" }),
  })
  .refine(
    // ห้ามส่วนลดเท่ากับ 100% — จะทำให้ราคาสุทธิเป็น 0
    (data) => data.weeklyDiscount < 100 && data.monthlyDiscount < 100,
    {
      message: "discountTooHigh",
      path: ["weeklyDiscount"],
    }
  );

export type BasePricingInput = z.infer<typeof basePricingSchema>;
