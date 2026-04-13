# Base Pricing Form — Design Spec

**Date:** 2026-04-13
**Sprint:** 3 (SP3)
**Task:** Task 6 — Base Pricing Form
**Branch:** `base-pricing-form`

---

## Overview

Form for hosts to set base pricing for a room type. Uses upsert semantics — creates a `room_type_pricing` row on first save, updates on subsequent saves. Accessible at `/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/pricing/`.

---

## Architecture

### Page (Server Component)

`app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/pricing/page.tsx`

Responsibilities:

1. Authenticate via `supabase.auth.getUser()`
2. Verify ownership chain: `roomTypeId → roomTypes.propertyId → properties.hostId → hostProfiles.userId === user.id`
3. Fetch existing pricing via `getBasePricing(roomTypeId)` — returns row or `null`
4. Render `<BasePricingForm initialData={...} roomTypeId={...} />`

If ownership verification fails, redirect to `/dashboard` (not a 403 — don't leak resource existence).

### Form (Client Component)

`src/modules/host/components/BasePricingForm.tsx`

- Prefills all fields from `initialData` if it exists (using `parseFloat()` on money strings from Drizzle)
- Currency defaults to `THB` when no existing data
- Uses `useActionState` for form submission
- Calls `upsertBasePricing` server action on submit
- Shows success toast via `sonner` on success, inline error on failure
- Stays on the same page after save (no redirect)

### Fields

| Field               | Type     | Default | Validation            |
| ------------------- | -------- | ------- | --------------------- |
| `nightlyRate`       | number   | —       | min 1                 |
| `weeklyDiscount`    | number % | 0       | min 0, max 100        |
| `monthlyDiscount`   | number % | 0       | min 0, max 100        |
| `depositPercentage` | number % | 0       | min 0, max 100        |
| `currency`          | select   | THB     | enum `['THB', 'USD']` |

---

## Discount Model

**Exclusive:** Weekly discount applies to stays of 7+ nights, monthly discount applies to stays of 30+ nights. Only the qualifying tier applies — they do not stack.

This is stored metadata only. Actual discount computation happens at booking time. The form stores percentages (e.g., `10.00` = 10%).

Cross-field validation: no single discount field may be 100 (which would make the effective rate zero).

---

## Server Action: `upsertBasePricing`

`src/modules/host/actions/upsert-base-pricing.ts`

```
"use server"
1. Authenticate — supabase.auth.getUser()
2. Validate — Zod .parse() with z.coerce.number() for all numeric fields
3. Authorize — ownership chain: roomTypeId (from param) → property → hostProfile → user.id
4. Upsert — db.insert(roomTypePricing).values(...).onConflictDoUpdate({
     target: roomTypePricing.roomTypeId,  // ⚠️ DB-03: must be roomTypeId, not id
     set: { nightlyRate, weeklyDiscount, monthlyDiscount, depositPercentage, currency, updatedAt }
   })
5. Audit log — insert into auditLog for financial compliance
6. Return { error?: string }
```

**Security:**

- `roomTypeId` comes from the URL param, NOT from form body (QA-27)
- Ownership chain verified before any mutation
- Generic error messages to client; specifics logged server-side

---

## Query: `getBasePricing`

`src/modules/host/queries/get-base-pricing.ts`

```ts
// ดึงข้อมูลราคาพื้นฐานของประเภทห้อง — returns row or null
async function getBasePricing(roomTypeId: string): Promise<BasePricingData | null>;
```

Simple `SELECT` from `roomTypePricing` where `roomTypeId` matches. No ownership check needed here because the page already verified ownership before calling this.

---

## Zod Validator

`src/modules/host/validators/pricing.ts`

```ts
const basePricingSchema = z
  .object({
    nightlyRate: z.coerce.number().min(1),
    weeklyDiscount: z.coerce.number().min(0).max(100),
    monthlyDiscount: z.coerce.number().min(0).max(100),
    depositPercentage: z.coerce.number().min(0).max(100),
    currency: z.enum(CURRENCIES),
  })
  .refine(
    // ไม่มีส่วนลดตัวไหนที่ทำให้ราคาเป็น 0
    (d) => d.weeklyDiscount < 100 && d.monthlyDiscount < 100,
    { message: "discountTooHigh" }
  );
```

Uses `z.coerce.number()` because `formData.get()` returns strings (NR-07).

---

## Schema Change

Per review note DB-16, add `updatedAt` column to `roomTypePricing`:

```ts
updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
```

Requires: `pnpm db:generate` then `pnpm db:push`.

The upsert `set` clause must include `updatedAt: new Date()` to track when pricing was last modified.

---

## i18n Keys

New `"pricing"` namespace in both `messages/en.json` and `messages/th.json`:

- `pricing.title` — page title
- `pricing.nightlyRate` — field label
- `pricing.weeklyDiscount` — field label
- `pricing.monthlyDiscount` — field label
- `pricing.depositPercentage` — field label
- `pricing.currency` — field label
- `pricing.save` — button text
- `pricing.saving` — button loading text
- `pricing.success` — toast message
- `pricing.errors.generic` — generic error
- `pricing.errors.discountTooHigh` — discount validation error
- `pricing.errors.unauthorized` — not your room type
- `pricing.currencyTHB` — "Thai Baht (THB)"
- `pricing.currencyUSD` — "US Dollar (USD)"

---

## Files Summary

| Action | Path                                                                           |
| ------ | ------------------------------------------------------------------------------ |
| Create | `src/modules/host/validators/pricing.ts`                                       |
| Create | `src/modules/host/actions/upsert-base-pricing.ts`                              |
| Create | `src/modules/host/queries/get-base-pricing.ts`                                 |
| Create | `src/modules/host/components/BasePricingForm.tsx`                              |
| Create | `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/pricing/page.tsx` |
| Modify | `src/modules/host/index.ts` — export new components/actions                    |
| Modify | `src/shared/db/schema/pricing.ts` — add `updatedAt` to `roomTypePricing`       |
| Modify | `messages/en.json` — add `pricing` namespace                                   |
| Modify | `messages/th.json` — add `pricing` namespace                                   |
| Run    | `pnpm db:generate` + `pnpm db:push` after schema change                        |

---

## Acceptance Criteria

- [ ] Form prefills existing pricing if row exists
- [ ] Upsert creates row on first save, updates on subsequent saves
- [ ] Save twice → only one row in `room_type_pricing` (QA-11)
- [ ] Discount fields validated between 0–100; no discount can be 100% (QA-12)
- [ ] `parseFloat()` used before any arithmetic on money values from Drizzle
- [ ] Currency defaults to THB
- [ ] `roomTypeId` read from URL param, not form body (QA-27)
- [ ] Ownership chain verified before upsert
- [ ] Audit log inserted on pricing change
- [ ] `updatedAt` set on every upsert (DB-16)
- [ ] i18n keys in both en.json and th.json (QA-18)
- [ ] `pnpm build` passes with no TypeScript errors
