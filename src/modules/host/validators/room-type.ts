import { z } from "zod";

// z.coerce.number() เพราะ FormData.get() คืนค่าเป็น string เสมอ
// ต้อง coerce ให้เป็น number ก่อน validate
const coercedInt = z.coerce.number().int();

// แปลง string ว่าง → null สำหรับ field ที่ optional
const emptyToNull = z.string().transform((v) => (v.trim() === "" ? null : v.trim()));

// แปลง string ว่าง → null สำหรับ maxStayNights (optional number)
const optionalInt = z
  .union([z.literal(""), z.coerce.number().int().min(1)])
  .transform((v) => (v === "" ? null : v));

export const createRoomTypeSchema = z
  .object({
    // ชื่อห้องพัก — ต้องกรอกทั้ง 2 ภาษา
    nameTh: z.string().min(1, "nameThRequired"),
    nameEn: z.string().min(1, "nameEnRequired"),

    // คำอธิบาย — ไม่บังคับ, ถ้าว่างจะเก็บเป็น null
    descriptionTh: emptyToNull,
    descriptionEn: emptyToNull,

    // ข้อมูลห้อง
    maxGuests: coercedInt.min(1, "maxGuestsMin"),
    bedrooms: coercedInt.min(0, "bedroomsMin"),
    bathrooms: coercedInt.min(0, "bathroomsMin"),
    totalUnits: coercedInt.min(1, "totalUnitsMin"),

    // จำนวนคืนขั้นต่ำ/สูงสุด
    minStayNights: coercedInt.min(1, "minStayMin"),
    maxStayNights: optionalInt,

    // ลำดับการแสดงผล
    sortOrder: coercedInt.min(0, "sortOrderMin"),

    // property ID — ส่งมาจาก hidden input (server component ดึงจาก URL)
    propertyId: z.string().uuid("invalidPropertyId"),
  })
  .refine((data) => data.maxStayNights === null || data.maxStayNights >= data.minStayNights, {
    message: "maxStayLessThanMin",
    path: ["maxStayNights"],
  });

export type CreateRoomTypeInput = z.infer<typeof createRoomTypeSchema>;
