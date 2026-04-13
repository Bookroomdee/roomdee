// ผลลัพธ์ของ upsert base pricing — discriminated union
// success: true → บันทึกสำเร็จ
// success: false → error code บอกว่าผิดพลาดตรงไหน
export type UpsertBasePricingResult =
  | { success: true }
  | {
      success: false;
      error: "unauthenticated" | "validationError" | "forbidden" | "serverError";
      fieldErrors?: Record<string, string>;
    };

// ข้อมูลราคาพื้นฐานที่ดึงจาก DB — ใช้ส่งให้ form prefill
// Drizzle คืนค่า numeric เป็น string เสมอ → ต้อง parseFloat() ก่อนแสดง
export type BasePricingData = {
  id: string;
  roomTypeId: string;
  nightlyRate: string;
  weeklyDiscount: string;
  monthlyDiscount: string;
  depositPercentage: string;
  currency: "THB" | "USD";
  updatedAt: Date;
};
