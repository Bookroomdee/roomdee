# Create Room Type Form — Design Spec

**Date:** 2026-04-13
**Sprint:** 3 (SP3)
**Branch:** `feat/create-room-type-form`
**Roadmap ref:** Task 5 in `docs/superpowers/plans/2026-04-05-sprint-roadmap.md`

---

## Overview

Form to create a new room type under a host's property. Bilingual (th/en) name and description. Room specs, stay limits, and display order. Server action with ownership verification and transactional insert.

---

## Route

`/[locale]/(host)/properties/[id]/room-types/new/`

---

## Files

| File                                                          | Type   | Purpose                                                         |
| ------------------------------------------------------------- | ------ | --------------------------------------------------------------- |
| `src/modules/host/validators/room-type.ts`                    | New    | Zod schema + inferred type                                      |
| `src/modules/host/actions/create-room-type.ts`                | New    | Server action: auth → ownership → validate → insert             |
| `src/modules/host/components/RoomTypeForm.tsx`                | New    | `"use client"` form with Tailwind styling + inline field errors |
| `app/[locale]/(host)/properties/[id]/room-types/new/page.tsx` | New    | Server Component page shell                                     |
| `src/modules/host/index.ts`                                   | Modify | Export new components/actions                                   |
| `messages/en.json`                                            | Modify | Add `roomType` i18n keys                                        |
| `messages/th.json`                                            | Modify | Add `roomType` i18n keys                                        |
| `src/shared/db/schema/room-type.ts`                           | Modify | Add `updatedAt` column to `roomTypes`                           |

---

## Form Fields

### Bilingual Section (th + en)

| Field           | Type   | Validation          |
| --------------- | ------ | ------------------- |
| `nameTh`        | string | Required, non-empty |
| `nameEn`        | string | Required, non-empty |
| `descriptionTh` | string | Optional, nullable  |
| `descriptionEn` | string | Optional, nullable  |

### Room Specs

| Field        | Type    | Validation |
| ------------ | ------- | ---------- |
| `maxGuests`  | integer | min 1      |
| `bedrooms`   | integer | min 0      |
| `bathrooms`  | integer | min 0      |
| `totalUnits` | integer | min 1      |

### Stay Limits

| Field           | Type    | Validation                                                         |
| --------------- | ------- | ------------------------------------------------------------------ |
| `minStayNights` | integer | min 1, default 1                                                   |
| `maxStayNights` | integer | nullable — null = no limit. If provided, must be ≥ `minStayNights` |

### Display

| Field       | Type    | Validation       |
| ----------- | ------- | ---------------- |
| `sortOrder` | integer | min 0, default 0 |

---

## Zod Schema

- Use `z.coerce.number()` for all numeric fields (FormData returns strings)
- Cross-field `.refine()`: if `maxStayNights` is provided, it must be ≥ `minStayNights`
- Empty string for optional fields (`descriptionTh`, `descriptionEn`) → transform to `null`
- Empty string for `maxStayNights` → transform to `null` (no limit)

---

## Server Action: `createRoomType`

Signature: `(prevState: CreateRoomTypeResult | null, formData: FormData) => Promise<CreateRoomTypeResult>`

### Flow

1. **Authenticate** — `supabase.auth.getUser()` (never `getSession()`)
2. **Extract** — `propertyId` from form hidden input (sourced from URL param on the page)
3. **Validate** — `createRoomTypeSchema.safeParse()` → return `fieldErrors` on failure
4. **Authorize** — Ownership chain: query `properties` joined to `host_profiles` where `host_profiles.user_id = user.id` and `properties.id = propertyId`. Reject if no match.
5. **Insert** — In a transaction: insert `room_types` row, then 2 `room_type_translations` rows (th, en)
6. **Return** — `{ success: true, roomTypeId }` on success

### Return Type

```ts
type CreateRoomTypeResult =
  | { success: true; roomTypeId: string }
  | { success: false; error: string; fieldErrors?: Record<string, string> };
```

### Error Handling

- Auth failure → `{ success: false, error: "unauthenticated" }`
- Validation failure → `{ success: false, error: "validationError", fieldErrors: { ... } }`
- Ownership failure → `{ success: false, error: "forbidden" }`
- DB error → `{ success: false, error: "serverError" }` (log specifics server-side)

---

## UI Design

- **Polished Tailwind** — styled labels, input groups, proper spacing
- **Inline field errors** — each field shows its own validation error below the input
- **Bilingual section** — two columns or tabs for th/en name and description
- **`useActionState`** — matches existing pattern from `LoginForm` / `RegisterForm`
- **`useFormStatus`** — disable submit button while pending
- **All strings via `next-intl`** — no hardcoded text
- **Redirect** — on success, redirect to the property's room types list page

---

## Security

- `supabase.auth.getUser()` on every mutation — never trust session cookies
- Ownership verified: `properties.host_id → host_profiles.user_id = user.id`
- `property_id` passed as hidden input from server-rendered page (not user-editable URL parsing on client)
- Generic errors to client, detailed errors to `logger`
- No `dangerouslySetInnerHTML`

---

## DB Schema Change

Add `updatedAt` to `roomTypes` table (review note DB-21):

```ts
updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
```

Requires `pnpm db:generate` after schema change.

---

## Acceptance Criteria

- [ ] Room type created with both `th` and `en` translations
- [ ] Validation rejects `max_stay_nights` < `min_stay_nights`
- [ ] Submitting with no max stay is valid and stores NULL in database
- [ ] `total_units` and `max_guests` must be ≥ 1
- [ ] Server action scoped to authenticated host (IDOR safe)
- [ ] Field-level errors displayed inline under each input
- [ ] All user-visible strings via `next-intl`
- [ ] `pnpm build` passes
