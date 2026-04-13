# Create Room Type Form — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a form at `/[locale]/(host)/properties/[id]/room-types/new/` that creates a room type with bilingual translations under a host's property.

**Architecture:** Server Component page extracts `propertyId` from URL params and passes it to a `"use client"` form component. Form uses `useActionState` to call a server action that authenticates, validates with Zod (field-level errors), verifies property ownership, and inserts `room_types` + 2 `room_type_translations` rows in a transaction.

**Tech Stack:** Next.js 16 (App Router), Drizzle ORM, Zod, next-intl, Tailwind CSS, Supabase Auth

---

## File Map

| File                                                          | Action | Responsibility                                      |
| ------------------------------------------------------------- | ------ | --------------------------------------------------- |
| `src/shared/db/schema/room-type.ts`                           | Modify | Add `updatedAt` column to `roomTypes`               |
| `src/modules/host/types.ts`                                   | Create | `CreateRoomTypeResult` discriminated union          |
| `src/modules/host/validators/room-type.ts`                    | Create | Zod schema with coercion + cross-field refine       |
| `src/modules/host/actions/create-room-type.ts`                | Create | Server action: auth → ownership → validate → insert |
| `src/modules/host/components/RoomTypeForm.tsx`                | Create | Polished Tailwind form with inline field errors     |
| `app/[locale]/(host)/properties/[id]/room-types/new/page.tsx` | Create | Server Component page shell                         |
| `src/modules/host/index.ts`                                   | Modify | Re-export new public API                            |
| `messages/en.json`                                            | Modify | Add `roomType` i18n keys                            |
| `messages/th.json`                                            | Modify | Add `roomType` i18n keys                            |

---

### Task 1: Add `updatedAt` to `roomTypes` schema

**Files:**

- Modify: `src/shared/db/schema/room-type.ts`

- [ ] **Step 1: Add `updatedAt` column**

In `src/shared/db/schema/room-type.ts`, add `updatedAt` to the `roomTypes` table definition. Import `timestamp` is already present.

Add this line after the `createdAt` field (line 17):

```ts
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
```

- [ ] **Step 2: Generate migration**

Run:

```bash
pnpm db:generate
```

Expected: A new migration file is created in `src/shared/db/migrations/`.

- [ ] **Step 3: Push schema to dev database**

Run:

```bash
pnpm db:push
```

Expected: Schema applied successfully.

- [ ] **Step 4: Commit**

```bash
git add src/shared/db/schema/room-type.ts src/shared/db/migrations/
git commit -m "feat(schema): add updatedAt column to room_types table"
```

---

### Task 2: Create types file

**Files:**

- Create: `src/modules/host/types.ts`

- [ ] **Step 1: Create the result type**

Create `src/modules/host/types.ts`:

```ts
export type CreateRoomTypeResult =
  | { success: true; roomTypeId: string }
  | {
      success: false;
      error: "unauthenticated" | "validationError" | "forbidden" | "serverError";
      fieldErrors?: Record<string, string>;
    };
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/types.ts
git commit -m "feat(host): add CreateRoomTypeResult type"
```

---

### Task 3: Create Zod validator

**Files:**

- Create: `src/modules/host/validators/room-type.ts`

- [ ] **Step 1: Write the Zod schema**

Create `src/modules/host/validators/room-type.ts`:

```ts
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
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/validators/room-type.ts
git commit -m "feat(host): add Zod validator for create room type form"
```

---

### Task 4: Create server action

**Files:**

- Create: `src/modules/host/actions/create-room-type.ts`

- [ ] **Step 1: Write the server action**

Create `src/modules/host/actions/create-room-type.ts`:

```ts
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
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/actions/create-room-type.ts
git commit -m "feat(host): add createRoomType server action with ownership check"
```

---

### Task 5: Add i18n keys

**Files:**

- Modify: `messages/en.json`
- Modify: `messages/th.json`

- [ ] **Step 1: Add English i18n keys**

Add a `"roomType"` key to `messages/en.json` at the top level (after `"becomeHost"`):

```json
  "roomType": {
    "pageTitle": "Add Room Type",
    "sectionTranslations": "Room Name & Description",
    "sectionSpecs": "Room Specifications",
    "sectionStayLimits": "Stay Limits",
    "sectionDisplay": "Display Settings",
    "fields": {
      "nameTh": "Room Name (Thai)",
      "nameThPlaceholder": "e.g. ห้องดีลักซ์",
      "nameEn": "Room Name (English)",
      "nameEnPlaceholder": "e.g. Deluxe Room",
      "descriptionTh": "Description (Thai)",
      "descriptionThPlaceholder": "Optional description in Thai",
      "descriptionEn": "Description (English)",
      "descriptionEnPlaceholder": "Optional description in English",
      "maxGuests": "Max Guests",
      "bedrooms": "Bedrooms",
      "bathrooms": "Bathrooms",
      "totalUnits": "Total Units",
      "minStayNights": "Minimum Stay (nights)",
      "maxStayNights": "Maximum Stay (nights)",
      "maxStayNightsPlaceholder": "Leave empty for no limit",
      "sortOrder": "Display Order"
    },
    "buttons": {
      "submit": "Create Room Type",
      "submitting": "Creating..."
    },
    "validation": {
      "nameThRequired": "Thai room name is required",
      "nameEnRequired": "English room name is required",
      "maxGuestsMin": "At least 1 guest required",
      "bedroomsMin": "Bedrooms cannot be negative",
      "bathroomsMin": "Bathrooms cannot be negative",
      "totalUnitsMin": "At least 1 unit required",
      "minStayMin": "Minimum stay must be at least 1 night",
      "sortOrderMin": "Display order cannot be negative",
      "maxStayLessThanMin": "Maximum stay must be greater than or equal to minimum stay",
      "invalidPropertyId": "Invalid property"
    },
    "errors": {
      "unauthenticated": "Please log in to continue.",
      "forbidden": "You do not have permission to add room types to this property.",
      "validationError": "Please check your input and try again.",
      "serverError": "Something went wrong. Please try again."
    },
    "success": "Room type created successfully!"
  }
```

- [ ] **Step 2: Add Thai i18n keys**

Add a `"roomType"` key to `messages/th.json` at the top level (after `"becomeHost"`):

```json
  "roomType": {
    "pageTitle": "เพิ่มประเภทห้องพัก",
    "sectionTranslations": "ชื่อและคำอธิบายห้องพัก",
    "sectionSpecs": "ข้อมูลห้องพัก",
    "sectionStayLimits": "จำนวนคืนเข้าพัก",
    "sectionDisplay": "การตั้งค่าการแสดงผล",
    "fields": {
      "nameTh": "ชื่อห้องพัก (ภาษาไทย)",
      "nameThPlaceholder": "เช่น ห้องดีลักซ์",
      "nameEn": "ชื่อห้องพัก (ภาษาอังกฤษ)",
      "nameEnPlaceholder": "เช่น Deluxe Room",
      "descriptionTh": "คำอธิบาย (ภาษาไทย)",
      "descriptionThPlaceholder": "คำอธิบายภาษาไทย (ไม่บังคับ)",
      "descriptionEn": "คำอธิบาย (ภาษาอังกฤษ)",
      "descriptionEnPlaceholder": "คำอธิบายภาษาอังกฤษ (ไม่บังคับ)",
      "maxGuests": "จำนวนผู้เข้าพักสูงสุด",
      "bedrooms": "ห้องนอน",
      "bathrooms": "ห้องน้ำ",
      "totalUnits": "จำนวนห้องทั้งหมด",
      "minStayNights": "จำนวนคืนขั้นต่ำ",
      "maxStayNights": "จำนวนคืนสูงสุด",
      "maxStayNightsPlaceholder": "เว้นว่างหากไม่จำกัด",
      "sortOrder": "ลำดับการแสดงผล"
    },
    "buttons": {
      "submit": "สร้างประเภทห้องพัก",
      "submitting": "กำลังสร้าง..."
    },
    "validation": {
      "nameThRequired": "กรุณากรอกชื่อห้องพักภาษาไทย",
      "nameEnRequired": "กรุณากรอกชื่อห้องพักภาษาอังกฤษ",
      "maxGuestsMin": "ต้องมีผู้เข้าพักอย่างน้อย 1 คน",
      "bedroomsMin": "จำนวนห้องนอนต้องไม่ติดลบ",
      "bathroomsMin": "จำนวนห้องน้ำต้องไม่ติดลบ",
      "totalUnitsMin": "ต้องมีห้องอย่างน้อย 1 ห้อง",
      "minStayMin": "จำนวนคืนขั้นต่ำต้องอย่างน้อย 1 คืน",
      "sortOrderMin": "ลำดับการแสดงผลต้องไม่ติดลบ",
      "maxStayLessThanMin": "จำนวนคืนสูงสุดต้องมากกว่าหรือเท่ากับจำนวนคืนขั้นต่ำ",
      "invalidPropertyId": "ที่พักไม่ถูกต้อง"
    },
    "errors": {
      "unauthenticated": "กรุณาเข้าสู่ระบบเพื่อดำเนินการต่อ",
      "forbidden": "คุณไม่มีสิทธิ์เพิ่มประเภทห้องพักในที่พักนี้",
      "validationError": "กรุณาตรวจสอบข้อมูลและลองใหม่อีกครั้ง",
      "serverError": "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง"
    },
    "success": "สร้างประเภทห้องพักสำเร็จ!"
  }
```

- [ ] **Step 3: Commit**

```bash
git add messages/en.json messages/th.json
git commit -m "feat(i18n): add roomType translation keys for en and th"
```

---

### Task 6: Create RoomTypeForm component

**Files:**

- Create: `src/modules/host/components/RoomTypeForm.tsx`

- [ ] **Step 1: Write the form component**

Create `src/modules/host/components/RoomTypeForm.tsx`:

```tsx
"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { createRoomType } from "@/modules/host/actions/create-room-type";
import type { CreateRoomTypeResult } from "@/modules/host/types";

// ──────────────────────────────────────────────
// SubmitButton — แยก component เพราะ useFormStatus
// ใช้ได้เฉพาะใน child ของ <form> เท่านั้น
// ──────────────────────────────────────────────
function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("roomType");

  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
    >
      {pending ? t("buttons.submitting") : t("buttons.submit")}
    </button>
  );
}

// ──────────────────────────────────────────────
// FieldError — แสดง error ใต้ input แต่ละ field
// ──────────────────────────────────────────────
function FieldError({
  fieldErrors,
  name,
}: {
  fieldErrors: Record<string, string> | undefined;
  name: string;
}) {
  const t = useTranslations("roomType");
  if (!fieldErrors?.[name]) return null;

  return (
    <p className="mt-1 text-sm text-red-600" role="alert">
      {t(`validation.${fieldErrors[name]}`)}
    </p>
  );
}

// ──────────────────────────────────────────────
// Input helpers
// ──────────────────────────────────────────────
function inputClass(hasError: boolean) {
  return `block w-full rounded-lg border px-3 py-2 text-sm shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 ${
    hasError
      ? "border-red-400 focus:border-red-500 focus:ring-red-500"
      : "border-gray-300 focus:border-blue-500"
  }`;
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-base font-semibold text-gray-900 mb-4 pb-2 border-b border-gray-200">
      {children}
    </h2>
  );
}

// ──────────────────────────────────────────────
// RoomTypeForm — main component
// ──────────────────────────────────────────────
export default function RoomTypeForm({ propertyId }: { propertyId: string }) {
  const t = useTranslations("roomType");
  const [state, action] = useActionState<CreateRoomTypeResult | null, FormData>(
    createRoomType,
    null
  );

  const fieldErrors = state?.success === false ? state.fieldErrors : undefined;

  return (
    <form action={action} className="space-y-8 max-w-2xl">
      {/* Hidden: propertyId จาก URL param — ส่งผ่าน hidden input ไม่ให้ user แก้ */}
      <input type="hidden" name="propertyId" value={propertyId} />

      {/* ─── Section: ชื่อและคำอธิบาย 2 ภาษา ─── */}
      <section>
        <SectionHeading>{t("sectionTranslations")}</SectionHeading>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* ชื่อห้องพัก (ไทย) */}
          <div>
            <label htmlFor="nameTh" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.nameTh")}
            </label>
            <input
              id="nameTh"
              name="nameTh"
              type="text"
              placeholder={t("fields.nameThPlaceholder")}
              className={inputClass(!!fieldErrors?.nameTh)}
            />
            <FieldError fieldErrors={fieldErrors} name="nameTh" />
          </div>

          {/* ชื่อห้องพัก (อังกฤษ) */}
          <div>
            <label htmlFor="nameEn" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.nameEn")}
            </label>
            <input
              id="nameEn"
              name="nameEn"
              type="text"
              placeholder={t("fields.nameEnPlaceholder")}
              className={inputClass(!!fieldErrors?.nameEn)}
            />
            <FieldError fieldErrors={fieldErrors} name="nameEn" />
          </div>

          {/* คำอธิบาย (ไทย) */}
          <div>
            <label htmlFor="descriptionTh" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.descriptionTh")}
            </label>
            <textarea
              id="descriptionTh"
              name="descriptionTh"
              rows={3}
              placeholder={t("fields.descriptionThPlaceholder")}
              className={inputClass(false)}
            />
          </div>

          {/* คำอธิบาย (อังกฤษ) */}
          <div>
            <label htmlFor="descriptionEn" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.descriptionEn")}
            </label>
            <textarea
              id="descriptionEn"
              name="descriptionEn"
              rows={3}
              placeholder={t("fields.descriptionEnPlaceholder")}
              className={inputClass(false)}
            />
          </div>
        </div>
      </section>

      {/* ─── Section: ข้อมูลห้อง ─── */}
      <section>
        <SectionHeading>{t("sectionSpecs")}</SectionHeading>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <label htmlFor="maxGuests" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.maxGuests")}
            </label>
            <input
              id="maxGuests"
              name="maxGuests"
              type="number"
              min={1}
              defaultValue={2}
              className={inputClass(!!fieldErrors?.maxGuests)}
            />
            <FieldError fieldErrors={fieldErrors} name="maxGuests" />
          </div>

          <div>
            <label htmlFor="bedrooms" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.bedrooms")}
            </label>
            <input
              id="bedrooms"
              name="bedrooms"
              type="number"
              min={0}
              defaultValue={1}
              className={inputClass(!!fieldErrors?.bedrooms)}
            />
            <FieldError fieldErrors={fieldErrors} name="bedrooms" />
          </div>

          <div>
            <label htmlFor="bathrooms" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.bathrooms")}
            </label>
            <input
              id="bathrooms"
              name="bathrooms"
              type="number"
              min={0}
              defaultValue={1}
              className={inputClass(!!fieldErrors?.bathrooms)}
            />
            <FieldError fieldErrors={fieldErrors} name="bathrooms" />
          </div>

          <div>
            <label htmlFor="totalUnits" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.totalUnits")}
            </label>
            <input
              id="totalUnits"
              name="totalUnits"
              type="number"
              min={1}
              defaultValue={1}
              className={inputClass(!!fieldErrors?.totalUnits)}
            />
            <FieldError fieldErrors={fieldErrors} name="totalUnits" />
          </div>
        </div>
      </section>

      {/* ─── Section: จำนวนคืน ─── */}
      <section>
        <SectionHeading>{t("sectionStayLimits")}</SectionHeading>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="minStayNights" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.minStayNights")}
            </label>
            <input
              id="minStayNights"
              name="minStayNights"
              type="number"
              min={1}
              defaultValue={1}
              className={inputClass(!!fieldErrors?.minStayNights)}
            />
            <FieldError fieldErrors={fieldErrors} name="minStayNights" />
          </div>

          <div>
            <label htmlFor="maxStayNights" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.maxStayNights")}
            </label>
            <input
              id="maxStayNights"
              name="maxStayNights"
              type="number"
              min={1}
              placeholder={t("fields.maxStayNightsPlaceholder")}
              className={inputClass(!!fieldErrors?.maxStayNights)}
            />
            <FieldError fieldErrors={fieldErrors} name="maxStayNights" />
          </div>
        </div>
      </section>

      {/* ─── Section: การแสดงผล ─── */}
      <section>
        <SectionHeading>{t("sectionDisplay")}</SectionHeading>
        <div className="max-w-xs">
          <label htmlFor="sortOrder" className="block text-sm font-medium text-gray-700 mb-1">
            {t("fields.sortOrder")}
          </label>
          <input
            id="sortOrder"
            name="sortOrder"
            type="number"
            min={0}
            defaultValue={0}
            className={inputClass(!!fieldErrors?.sortOrder)}
          />
          <FieldError fieldErrors={fieldErrors} name="sortOrder" />
        </div>
      </section>

      {/* ─── Server error (non-field errors) ─── */}
      {state?.success === false && state.error !== "validationError" && (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {t(`errors.${state.error}`)}
        </p>
      )}

      {/* ─── Success message ─── */}
      {state?.success === true && (
        <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700" role="alert">
          {t("success")}
        </p>
      )}

      <SubmitButton />
    </form>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/components/RoomTypeForm.tsx
git commit -m "feat(host): add RoomTypeForm component with Tailwind styling and inline field errors"
```

---

### Task 7: Create page and update module exports

**Files:**

- Create: `app/[locale]/(host)/properties/[id]/room-types/new/page.tsx`
- Modify: `src/modules/host/index.ts`

- [ ] **Step 1: Create the page**

Create `app/[locale]/(host)/properties/[id]/room-types/new/page.tsx`:

```tsx
import { getTranslations } from "next-intl/server";
import RoomTypeForm from "@/modules/host/components/RoomTypeForm";

export default async function NewRoomTypePage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { id: propertyId } = await params;
  const t = await getTranslations("roomType");

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-8">{t("pageTitle")}</h1>
      <RoomTypeForm propertyId={propertyId} />
    </div>
  );
}
```

- [ ] **Step 2: Update module exports**

In `src/modules/host/index.ts`, add the new exports:

```ts
export { becomeHost } from "./actions/become-host";
export { BecomeHostForm } from "./components/BecomeHostForm";
export type { BecomeHostInput } from "./validators/become-host";

export { createRoomType } from "./actions/create-room-type";
export { default as RoomTypeForm } from "./components/RoomTypeForm";
export type { CreateRoomTypeInput } from "./validators/room-type";
export type { CreateRoomTypeResult } from "./types";
```

- [ ] **Step 3: Commit**

```bash
git add app/[locale]/(host)/properties/[id]/room-types/new/page.tsx src/modules/host/index.ts
git commit -m "feat(host): add create room type page and update module exports"
```

---

### Task 8: Build verification

- [ ] **Step 1: Run the build**

Run:

```bash
pnpm build
```

Expected: Build completes with no TypeScript errors.

- [ ] **Step 2: Fix any issues**

If the build fails, read the error output and fix the issues. Common things to check:

- Import paths are correct (all use `@/` alias)
- All i18n keys referenced in components exist in both `en.json` and `th.json`
- `useActionState` signature matches: `<CreateRoomTypeResult | null, FormData>`
- All Drizzle schema imports resolve

- [ ] **Step 3: Final commit (if fixes were needed)**

```bash
git add -A
git commit -m "fix(host): resolve build issues for create room type"
```
