# Base Pricing Form — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a form at `/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/pricing/` that lets hosts set or update base pricing (nightly rate, discounts, deposit, currency) for a room type using upsert semantics.

**Architecture:** Server Component page verifies ownership chain (roomType → property → hostProfile → user), fetches existing pricing, and passes it to a `"use client"` form. Form uses `useActionState` to call a server action that authenticates, validates with Zod (`z.coerce.number()` for FormData strings), re-verifies ownership, and upserts into `room_type_pricing`. Exclusive discount model — weekly (7+ nights) or monthly (30+ nights), never stacked.

**Tech Stack:** Next.js 16 (App Router), Drizzle ORM, Zod, next-intl, Tailwind CSS, Supabase Auth, sonner (toasts)

---

## File Map

| File                                                                           | Action | Responsibility                                              |
| ------------------------------------------------------------------------------ | ------ | ----------------------------------------------------------- |
| `src/shared/db/schema/pricing.ts`                                              | Modify | Add `updatedAt` column to `roomTypePricing`                 |
| `src/modules/host/types.ts`                                                    | Create | `UpsertBasePricingResult` discriminated union               |
| `src/modules/host/validators/pricing.ts`                                       | Create | Zod schema with `z.coerce.number()` + cross-field refine    |
| `src/modules/host/queries/get-base-pricing.ts`                                 | Create | Fetch existing pricing row or null                          |
| `src/modules/host/actions/upsert-base-pricing.ts`                              | Create | Server action: auth → validate → ownership → upsert + audit |
| `src/modules/host/components/BasePricingForm.tsx`                              | Create | Client form with `useActionState`, prefill, toast           |
| `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/pricing/page.tsx` | Create | Server Component page shell with ownership guard            |
| `src/modules/host/index.ts`                                                    | Modify | Re-export new public API                                    |
| `messages/en.json`                                                             | Modify | Add `pricing` i18n keys                                     |
| `messages/th.json`                                                             | Modify | Add `pricing` i18n keys                                     |

---

### Task 1: Add `updatedAt` to `roomTypePricing` schema

**Files:**

- Modify: `src/shared/db/schema/pricing.ts`

- [ ] **Step 1: Add `updatedAt` column**

In `src/shared/db/schema/pricing.ts`, add `updatedAt` to the `roomTypePricing` table definition. `timestamp` is already imported.

Add this line after the `currency` field (line 15), before the closing `});`:

```ts
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
```

The full `roomTypePricing` table should now look like:

```ts
export const roomTypePricing = pgTable("room_type_pricing", {
  id: uuid("id").primaryKey().defaultRandom(),
  roomTypeId: uuid("room_type_id")
    .unique()
    .notNull()
    .references(() => roomTypes.id, { onDelete: "cascade" }),
  nightlyRate: numeric("nightly_rate", { precision: 12, scale: 2 }).notNull(),
  weeklyDiscount: numeric("weekly_discount", { precision: 4, scale: 2 }).notNull().default("0.00"),
  monthlyDiscount: numeric("monthly_discount", { precision: 4, scale: 2 })
    .notNull()
    .default("0.00"),
  depositPercentage: numeric("deposit_percentage", { precision: 4, scale: 2 })
    .notNull()
    .default("0.00"),
  currency: text("currency", { enum: CURRENCIES }).notNull().default("THB"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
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
git add src/shared/db/schema/pricing.ts src/shared/db/migrations/
git commit -m "feat(schema): add updatedAt column to room_type_pricing table"
```

---

### Task 2: Create types file

**Files:**

- Create: `src/modules/host/types.ts`

Note: This file does not exist yet. If it was already created by the create-room-type task on a different branch, you still need to create it here — it will be reconciled at merge time.

- [ ] **Step 1: Create the result type**

Create `src/modules/host/types.ts`:

```ts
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
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/types.ts
git commit -m "feat(host): add UpsertBasePricingResult and BasePricingData types"
```

---

### Task 3: Create Zod validator

**Files:**

- Create: `src/modules/host/validators/pricing.ts`

- [ ] **Step 1: Write the Zod schema**

Create `src/modules/host/validators/pricing.ts`:

```ts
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
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/validators/pricing.ts
git commit -m "feat(host): add Zod validator for base pricing form"
```

---

### Task 4: Create query function

**Files:**

- Create: `src/modules/host/queries/get-base-pricing.ts`

- [ ] **Step 1: Write the query**

Create `src/modules/host/queries/get-base-pricing.ts`:

```ts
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
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/queries/get-base-pricing.ts
git commit -m "feat(host): add getBasePricing query"
```

---

### Task 5: Create server action

**Files:**

- Create: `src/modules/host/actions/upsert-base-pricing.ts`

- [ ] **Step 1: Write the server action**

Create `src/modules/host/actions/upsert-base-pricing.ts`:

```ts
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
```

**Important:** The server action signature uses `roomTypeId` as the first argument (bound via `.bind(null, roomTypeId)` in the component). This keeps `roomTypeId` out of FormData — it comes from the URL param, never from the client form body (QA-27).

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/actions/upsert-base-pricing.ts
git commit -m "feat(host): add upsertBasePricing server action with ownership chain verification"
```

---

### Task 6: Add i18n keys

**Files:**

- Modify: `messages/en.json`
- Modify: `messages/th.json`

- [ ] **Step 1: Add English i18n keys**

Add a `"pricing"` key to `messages/en.json` at the top level, before the closing `}`. Insert it after the `"settings"` block (line 231):

```json
  "pricing": {
    "pageTitle": "Base Pricing",
    "nightlyRate": "Nightly Rate",
    "nightlyRatePlaceholder": "e.g. 1500",
    "weeklyDiscount": "Weekly Discount (7+ nights)",
    "weeklyDiscountPlaceholder": "e.g. 10",
    "monthlyDiscount": "Monthly Discount (30+ nights)",
    "monthlyDiscountPlaceholder": "e.g. 20",
    "depositPercentage": "Deposit",
    "depositPercentagePlaceholder": "e.g. 30",
    "currency": "Currency",
    "currencyTHB": "Thai Baht (THB)",
    "currencyUSD": "US Dollar (USD)",
    "discountNote": "Discounts are exclusive — only one applies per booking based on stay length.",
    "save": "Save Pricing",
    "saving": "Saving...",
    "success": "Pricing saved successfully!",
    "validation": {
      "nightlyRateMin": "Nightly rate must be at least 1",
      "discountMin": "Discount cannot be negative",
      "discountMax": "Discount cannot exceed 100%",
      "discountTooHigh": "Discount cannot be 100% — this would make the rate zero",
      "depositMin": "Deposit cannot be negative",
      "depositMax": "Deposit cannot exceed 100%",
      "currencyInvalid": "Please select a currency"
    },
    "errors": {
      "unauthenticated": "Please log in to continue.",
      "forbidden": "You do not have permission to set pricing for this room type.",
      "validationError": "Please check your input and try again.",
      "serverError": "Something went wrong. Please try again."
    }
  }
```

- [ ] **Step 2: Add Thai i18n keys**

Add a `"pricing"` key to `messages/th.json` at the top level, same position:

```json
  "pricing": {
    "pageTitle": "ราคาพื้นฐาน",
    "nightlyRate": "ราคาต่อคืน",
    "nightlyRatePlaceholder": "เช่น 1500",
    "weeklyDiscount": "ส่วนลดรายสัปดาห์ (7+ คืน)",
    "weeklyDiscountPlaceholder": "เช่น 10",
    "monthlyDiscount": "ส่วนลดรายเดือน (30+ คืน)",
    "monthlyDiscountPlaceholder": "เช่น 20",
    "depositPercentage": "เงินมัดจำ",
    "depositPercentagePlaceholder": "เช่น 30",
    "currency": "สกุลเงิน",
    "currencyTHB": "บาท (THB)",
    "currencyUSD": "ดอลลาร์สหรัฐ (USD)",
    "discountNote": "ส่วนลดใช้แบบเลือกอย่างเดียว — แต่ละการจองจะได้ส่วนลดเดียวตามจำนวนคืนที่เข้าพัก",
    "save": "บันทึกราคา",
    "saving": "กำลังบันทึก...",
    "success": "บันทึกราคาเรียบร้อยแล้ว!",
    "validation": {
      "nightlyRateMin": "ราคาต่อคืนต้องมากกว่า 0",
      "discountMin": "ส่วนลดต้องไม่ติดลบ",
      "discountMax": "ส่วนลดต้องไม่เกิน 100%",
      "discountTooHigh": "ส่วนลดไม่สามารถเป็น 100% ได้ — จะทำให้ราคาเป็น 0",
      "depositMin": "เงินมัดจำต้องไม่ติดลบ",
      "depositMax": "เงินมัดจำต้องไม่เกิน 100%",
      "currencyInvalid": "กรุณาเลือกสกุลเงิน"
    },
    "errors": {
      "unauthenticated": "กรุณาเข้าสู่ระบบเพื่อดำเนินการต่อ",
      "forbidden": "คุณไม่มีสิทธิ์ตั้งราคาสำหรับห้องพักนี้",
      "validationError": "กรุณาตรวจสอบข้อมูลแล้วลองอีกครั้ง",
      "serverError": "เกิดข้อผิดพลาด กรุณาลองอีกครั้ง"
    }
  }
```

- [ ] **Step 3: Commit**

```bash
git add messages/en.json messages/th.json
git commit -m "feat(i18n): add pricing namespace keys for en and th"
```

---

### Task 7: Create BasePricingForm component

**Files:**

- Create: `src/modules/host/components/BasePricingForm.tsx`

- [ ] **Step 1: Write the form component**

Create `src/modules/host/components/BasePricingForm.tsx`:

```tsx
"use client";

import { useActionState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { upsertBasePricing } from "@/modules/host/actions/upsert-base-pricing";
import type { UpsertBasePricingResult } from "@/modules/host/types";
import type { BasePricingData } from "@/modules/host/types";

type Props = {
  roomTypeId: string;
  initialData: BasePricingData | null;
};

export function BasePricingForm({ roomTypeId, initialData }: Props) {
  const t = useTranslations("pricing");

  // .bind(null, roomTypeId) — ผูก roomTypeId เป็น arg แรกของ server action
  // ทำให้ roomTypeId ไม่อยู่ใน FormData → ป้องกัน client แก้ไขค่า (QA-27)
  const boundAction = upsertBasePricing.bind(null, roomTypeId);

  const [state, action, pending] = useActionState<UpsertBasePricingResult | null, FormData>(
    boundAction,
    null
  );

  // แสดง toast เมื่อบันทึกสำเร็จ
  useEffect(() => {
    if (state?.success) {
      toast.success(t("success"));
    }
  }, [state, t]);

  // ค่าเริ่มต้น — ถ้ามีข้อมูลเดิมจาก DB ให้ใช้ parseFloat() แปลง string → number
  // Drizzle คืน numeric columns เป็น string เสมอ (เช่น "1500.00")
  const defaults = {
    nightlyRate: initialData ? parseFloat(initialData.nightlyRate) : undefined,
    weeklyDiscount: initialData ? parseFloat(initialData.weeklyDiscount) : 0,
    monthlyDiscount: initialData ? parseFloat(initialData.monthlyDiscount) : 0,
    depositPercentage: initialData ? parseFloat(initialData.depositPercentage) : 0,
    currency: initialData?.currency ?? "THB",
  };

  // Helper: ดึง field error จาก state (ถ้ามี)
  const fieldError = (field: string): string | undefined => {
    if (!state || state.success) return undefined;
    if (state.error === "validationError" && state.fieldErrors?.[field]) {
      return t(`validation.${state.fieldErrors[field]}`);
    }
    return undefined;
  };

  return (
    <div className="max-w-lg">
      <h1 className="text-2xl font-bold text-gray-900">{t("pageTitle")}</h1>
      <p className="mt-1 text-sm text-gray-500">{t("discountNote")}</p>

      <form action={action} className="mt-6 space-y-5">
        {/* ราคาต่อคืน */}
        <div>
          <label htmlFor="nightlyRate" className="block text-sm font-medium text-gray-700">
            {t("nightlyRate")}
          </label>
          <input
            type="number"
            id="nightlyRate"
            name="nightlyRate"
            step="0.01"
            min="1"
            defaultValue={defaults.nightlyRate}
            placeholder={t("nightlyRatePlaceholder")}
            className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            required
          />
          {fieldError("nightlyRate") && (
            <p className="mt-1 text-sm text-red-600">{fieldError("nightlyRate")}</p>
          )}
        </div>

        {/* สกุลเงิน */}
        <div>
          <label htmlFor="currency" className="block text-sm font-medium text-gray-700">
            {t("currency")}
          </label>
          <select
            id="currency"
            name="currency"
            defaultValue={defaults.currency}
            className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          >
            <option value="THB">{t("currencyTHB")}</option>
            <option value="USD">{t("currencyUSD")}</option>
          </select>
          {fieldError("currency") && (
            <p className="mt-1 text-sm text-red-600">{fieldError("currency")}</p>
          )}
        </div>

        {/* ส่วนลดรายสัปดาห์ */}
        <div>
          <label htmlFor="weeklyDiscount" className="block text-sm font-medium text-gray-700">
            {t("weeklyDiscount")}
          </label>
          <div className="relative mt-1.5">
            <input
              type="number"
              id="weeklyDiscount"
              name="weeklyDiscount"
              step="0.01"
              min="0"
              max="99.99"
              defaultValue={defaults.weeklyDiscount}
              placeholder={t("weeklyDiscountPlaceholder")}
              className="block w-full rounded-lg border border-gray-300 px-3 py-2.5 pr-8 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">
              %
            </span>
          </div>
          {fieldError("weeklyDiscount") && (
            <p className="mt-1 text-sm text-red-600">{fieldError("weeklyDiscount")}</p>
          )}
        </div>

        {/* ส่วนลดรายเดือน */}
        <div>
          <label htmlFor="monthlyDiscount" className="block text-sm font-medium text-gray-700">
            {t("monthlyDiscount")}
          </label>
          <div className="relative mt-1.5">
            <input
              type="number"
              id="monthlyDiscount"
              name="monthlyDiscount"
              step="0.01"
              min="0"
              max="99.99"
              defaultValue={defaults.monthlyDiscount}
              placeholder={t("monthlyDiscountPlaceholder")}
              className="block w-full rounded-lg border border-gray-300 px-3 py-2.5 pr-8 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">
              %
            </span>
          </div>
          {fieldError("monthlyDiscount") && (
            <p className="mt-1 text-sm text-red-600">{fieldError("monthlyDiscount")}</p>
          )}
        </div>

        {/* เงินมัดจำ */}
        <div>
          <label htmlFor="depositPercentage" className="block text-sm font-medium text-gray-700">
            {t("depositPercentage")}
          </label>
          <div className="relative mt-1.5">
            <input
              type="number"
              id="depositPercentage"
              name="depositPercentage"
              step="0.01"
              min="0"
              max="100"
              defaultValue={defaults.depositPercentage}
              placeholder={t("depositPercentagePlaceholder")}
              className="block w-full rounded-lg border border-gray-300 px-3 py-2.5 pr-8 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">
              %
            </span>
          </div>
          {fieldError("depositPercentage") && (
            <p className="mt-1 text-sm text-red-600">{fieldError("depositPercentage")}</p>
          )}
        </div>

        {/* Server error (ไม่ใช่ field-level) */}
        {state && !state.success && state.error !== "validationError" && (
          <p className="text-sm text-red-600">{t(`errors.${state.error}`)}</p>
        )}

        {/* ปุ่มบันทึก */}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {pending ? t("saving") : t("save")}
        </button>
      </form>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/components/BasePricingForm.tsx
git commit -m "feat(host): add BasePricingForm component with useActionState and prefill"
```

---

### Task 8: Create pricing page

**Files:**

- Create: `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/pricing/page.tsx`

- [ ] **Step 1: Write the page component**

Create `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/pricing/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { eq, and } from "drizzle-orm";
import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { roomTypes } from "@/shared/db/schema/room-type";
import { properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { getBasePricing } from "@/modules/host/queries/get-base-pricing";
import { BasePricingForm } from "@/modules/host/components/BasePricingForm";

type Props = {
  params: Promise<{
    locale: string;
    id: string; // property ID
    roomTypeId: string;
  }>;
};

export default async function PricingPage({ params }: Props) {
  const { locale, id: propertyId, roomTypeId } = await params;

  // 1. Auth — ดึง user จาก Supabase (host layout ทำ guard แล้ว แต่ต้อง double-check)
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/${locale}/login`);
  }

  // 2. Ownership chain — roomType → property → hostProfile → user
  // ตรวจสอบว่า room type นี้อยู่ใน property ที่เป็นของ host คนนี้จริง
  const ownershipCheck = await db
    .select({ roomTypeId: roomTypes.id })
    .from(roomTypes)
    .innerJoin(properties, eq(roomTypes.propertyId, properties.id))
    .innerJoin(hostProfiles, eq(properties.hostId, hostProfiles.id))
    .where(
      and(
        eq(roomTypes.id, roomTypeId),
        eq(roomTypes.propertyId, propertyId),
        eq(hostProfiles.userId, user.id)
      )
    )
    .limit(1);

  if (ownershipCheck.length === 0) {
    // Redirect แทน 403 — ไม่ leak ว่า resource มีอยู่จริงหรือไม่
    redirect(`/${locale}/dashboard`);
  }

  // 3. Fetch existing pricing — อาจเป็น null ถ้ายังไม่เคยตั้งราคา
  const initialData = await getBasePricing(roomTypeId);

  return <BasePricingForm roomTypeId={roomTypeId} initialData={initialData} />;
}
```

- [ ] **Step 2: Commit**

```bash
git add "app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/pricing/page.tsx"
git commit -m "feat(host): add pricing page with ownership verification"
```

---

### Task 9: Update module exports

**Files:**

- Modify: `src/modules/host/index.ts`

- [ ] **Step 1: Add new exports**

Update `src/modules/host/index.ts` to export the new public API. The file currently contains:

```ts
export { becomeHost } from "./actions/become-host";
export { BecomeHostForm } from "./components/BecomeHostForm";
export type { BecomeHostInput } from "./validators/become-host";
```

Add these lines at the end:

```ts
export { upsertBasePricing } from "./actions/upsert-base-pricing";
export { getBasePricing } from "./queries/get-base-pricing";
export { BasePricingForm } from "./components/BasePricingForm";
export type { BasePricingInput } from "./validators/pricing";
export type { UpsertBasePricingResult, BasePricingData } from "./types";
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/index.ts
git commit -m "feat(host): export base pricing public API from module index"
```

---

### Task 10: Build verification

- [ ] **Step 1: Run build**

```bash
pnpm build
```

Expected: Build passes with no TypeScript errors.

- [ ] **Step 2: Fix any type errors**

If there are errors, fix them before proceeding.

- [ ] **Step 3: Final commit (if fixes were needed)**

```bash
git add -A
git commit -m "fix: resolve build errors in base pricing form"
```
