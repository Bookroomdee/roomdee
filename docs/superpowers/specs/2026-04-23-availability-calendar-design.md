# Availability Calendar — Design Spec

**Issue:** [#39](https://github.com/Bookroomdee/roomdee/issues/39)
**Date:** 2026-04-23
**Branch:** `feat/availability-calendar` → PR into `feat/sub-project-3`
**Difficulty:** Medium | **Sprint:** Sprint 4

---

## Overview

A host-facing availability calendar for managing which dates are open or blocked for a specific room type. Hosts click two dates to select a range, then use a batch panel to block or unblock all dates in that range in one action.

---

## Key Design Decisions (from brainstorming)

| Decision        | Choice                                  | Reason                                                     |
| --------------- | --------------------------------------- | ---------------------------------------------------------- |
| Layout          | Single month + batch panel (Option A)   | Familiar, not cluttered                                    |
| Interaction     | Batch panel only — no immediate toggle  | Fewer network calls, prevents fat-finger mistakes          |
| Data loading    | Client-side state + server action fetch | Calendar is `"use client"` anyway; smooth month navigation |
| Range selection | Click start → click end (no drag)       | Mobile-safe, simpler to implement                          |
| Missing DB rows | Treat as "available"; upsert on save    | UX stays clean; host sees green by default                 |

---

## Architecture & Data Flow

```
URL: /[locale]/properties/[id]/room-types/[roomTypeId]/calendar
                          │
                          ▼
app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/calendar/
├── page.tsx          ← Server Component: auth + ownership check + initial month data
└── loading.tsx       ← Suspense skeleton

page.tsx passes initialData → AvailabilityCalendar (Client Component)
                          │
                          ▼
src/modules/host/components/AvailabilityCalendar.tsx
  ├── dynamic({ ssr: false }) wrapper — prevents window SSR crash
  ├── State: currentMonth, availabilityMap, selectedStart, selectedEnd, isPending
  ├── Month change → calls get-availability server action
  └── Block/Unblock → calls update-availability server action → refetch month

src/modules/host/queries/get-availability.ts      ← DB read (max 90-day window)
src/modules/host/actions/update-availability.ts   ← upsert status (max 365-day range)
src/modules/host/validators/availability.ts       ← Zod schemas
```

### Ownership Chain (verified on every request)

```
user.id
  → host_profiles.user_id = user.id
  → host_profiles.id = properties.host_id
  → properties.id = room_types.property_id
  → room_types.id = roomTypeId (from URL)
```

If any link breaks → query returns 0 rows → treat as not found (never expose 403).

---

## Files

| Action | Path                                                                               |
| ------ | ---------------------------------------------------------------------------------- |
| Create | `src/modules/host/queries/get-availability.ts`                                     |
| Create | `src/modules/host/actions/update-availability.ts`                                  |
| Create | `src/modules/host/validators/availability.ts`                                      |
| Create | `src/modules/host/components/AvailabilityCalendar.tsx`                             |
| Create | `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/calendar/page.tsx`    |
| Create | `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/calendar/loading.tsx` |
| Modify | `src/modules/host/index.ts`                                                        |
| Modify | `messages/en.json`                                                                 |
| Modify | `messages/th.json`                                                                 |

---

## Component Design

### `page.tsx` — Server Component

Layout:

```
┌─────────────────────────────────────────────────────┐
│  ← Room Types    [Room Type Name] — Availability    │
├─────────────────────────────────────────────────────┤
│  [AvailabilityCalendar]                             │
└─────────────────────────────────────────────────────┘
```

Responsibilities:

- Call `supabase.auth.getUser()` (never `getSession()`)
- Verify ownership chain via `get-availability.ts` — if room type doesn't belong to host, call `notFound()`
- Load initial month data (current month) and pass as `initialData` prop
- Fetch room type name (from `room_type_translations`) to display in page header

### `AvailabilityCalendar.tsx` — Client Component

Must be loaded via `dynamic(() => import('./AvailabilityCalendarInner'), { ssr: false })` to prevent SSR window crash.

UI layout:

```
┌─────────────────────────────────────────────────────┐
│          ‹  April 2026  ›                           │
├─────────────────────────────────────────────────────┤
│  Sun  Mon  Tue  Wed  Thu  Fri  Sat                  │
│                  1    2    3    4                    │
│   5    6   [7]  [8]  [9]  10   11   ← [x] = blocked │
│  ---  ---   14  {15} {16} {17}  18  ← --- = booked  │
│   19   20   21   22  [23]  24   25  ← {} = selected │
│   26   27   28   29   30                            │
├─────────────────────────────────────────────────────┤
│  🟢 Available  🔴 Blocked  ⚫ Fully booked          │
├─────────────────────────────────────────────────────┤
│  ✦ Selected: Apr 15–18  (4 dates)                   │
│  [🔒 Block all]  [✅ Unblock all]  [✕ Clear]        │
└─────────────────────────────────────────────────────┘
```

**Client State:**

| State             | Type                    | Description                           |
| ----------------- | ----------------------- | ------------------------------------- |
| `currentMonth`    | `Date`                  | Month currently displayed             |
| `availabilityMap` | `Map<string, AvailRow>` | Key = `"YYYY-MM-DD"`                  |
| `selectedStart`   | `string \| null`        | First clicked date                    |
| `selectedEnd`     | `string \| null`        | Second clicked date                   |
| `isPending`       | `boolean`               | True while server action is in-flight |

**Click logic:**

1. Date with `available_count = 0` → ignore click (read-only, visually distinct)
2. No `selectedStart` yet → set clicked date as start
3. `selectedStart` exists → set as end (if before start, swap them) → batch panel appears
4. `✕ Clear` → reset both to null

**Month navigation:**

- Click `‹` / `›` → update `currentMonth` state → call `get-availability` server action with new `startDate`/`endDate` → update `availabilityMap`
- Clear selection on month change (avoids cross-month range confusion)

**Missing DB rows:**

- Dates not in `availabilityMap` → render as "available" (green)
- On Block/Unblock → server action upserts all dates in range (creates rows that don't exist yet)

---

## Data Contracts

### `get-availability.ts`

```typescript
export type AvailabilityRow = {
  date: string; // "YYYY-MM-DD"
  availableCount: number;
  status: "available" | "blocked";
  source: "platform" | "channex";
};

export type GetAvailabilityInput = {
  roomTypeId: string;
  userId: string;
  startDate: string; // "YYYY-MM-DD"
  endDate: string; // "YYYY-MM-DD" — max 90 days from startDate
};

export async function getAvailability(input: GetAvailabilityInput): Promise<AvailabilityRow[]>;
```

- Returns all rows regardless of source (both `platform` and `channex`) — UI displays all dates, but only `platform` rows are editable
- Ownership chain verified inside query (returns `[]` if chain breaks)

### `update-availability.ts`

```typescript
// src/modules/host/actions/update-availability.ts
"use server";

export async function updateAvailability(rawInput: unknown): Promise<void>;
```

Flow:

1. `supabase.auth.getUser()` → get `userId`
2. Zod `.parse(rawInput)` using `UpdateAvailabilitySchema`
3. Verify ownership chain (roomTypeId → room_types → properties → host_profiles)
4. Filter out any dates where `available_count = 0` (cannot block fully-booked dates)
5. Filter out any dates where existing row has `source = 'channex'` (never touch channex rows)
6. Upsert remaining dates: `INSERT ... ON CONFLICT (room_type_id, date) DO UPDATE SET status = EXCLUDED.status`

### `validators/availability.ts`

```typescript
export const GetAvailabilitySchema = z
  .object({
    roomTypeId: z.string().uuid(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .refine(
    ({ startDate, endDate }) => {
      const diff = daysBetween(startDate, endDate);
      return diff >= 0 && diff <= 90;
    },
    { message: "Query window must be 0–90 days" }
  );

export const UpdateAvailabilitySchema = z
  .object({
    roomTypeId: z.string().uuid(),
    dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1),
    status: z.enum(["available", "blocked"]),
  })
  .refine(
    ({ dates }) => {
      // Max 365-day range: compare first and last date in array
      const sorted = [...dates].sort();
      return daysBetween(sorted[0], sorted[sorted.length - 1]) <= 365;
    },
    { message: "Batch update range must not exceed 365 days" }
  );
```

---

## Security

| Layer                   | Enforcement                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------- |
| Auth                    | `supabase.auth.getUser()` on every server action and page                          |
| Ownership               | Full chain verified in query: `user → host_profile → property → room_type`         |
| Channex protection      | Server action filters out `source = 'channex'` rows before upsert                  |
| Fully-booked protection | Server action skips dates where `available_count = 0`                              |
| Batch size              | Zod enforces max 365-day range on update, max 90-day window on query               |
| IDOR                    | Never trust `roomTypeId` from URL alone — always verify against authenticated user |

---

## Date Handling (Critical)

**Never use `new Date("2026-04-15")`** — parsed as UTC midnight, Thai timezone (UTC+7) shifts the date back by 1 day.

Always use:

```typescript
new Date(dateString + "T00:00:00"); // local time, no timezone shift
```

When sending dates to Postgres via Drizzle, pass as plain `"YYYY-MM-DD"` string — Drizzle's `date` column handles it correctly.

---

## i18n Keys

Add under `availability` namespace in both `messages/en.json` and `messages/th.json`:

```json
// en.json
"availability": {
  "title": "Availability",
  "legend": {
    "available": "Available",
    "blocked": "Blocked",
    "fullyBooked": "Fully booked (read-only)"
  },
  "batch": {
    "selected": "{count} dates selected ({start} – {end})",
    "blockAll": "Block all",
    "unblockAll": "Unblock all",
    "clear": "Clear selection"
  },
  "nav": {
    "prev": "Previous month",
    "next": "Next month"
  },
  "toast": {
    "success": "Availability updated",
    "error": "Failed to update availability"
  }
}

// th.json
"availability": {
  "title": "ปฏิทินความพร้อม",
  "legend": {
    "available": "ว่าง",
    "blocked": "ปิด",
    "fullyBooked": "เต็มแล้ว (แก้ไขไม่ได้)"
  },
  "batch": {
    "selected": "เลือก {count} วัน ({start} – {end})",
    "blockAll": "ปิดทั้งหมด",
    "unblockAll": "เปิดทั้งหมด",
    "clear": "ยกเลิกการเลือก"
  },
  "nav": {
    "prev": "เดือนก่อน",
    "next": "เดือนถัดไป"
  },
  "toast": {
    "success": "อัปเดตความพร้อมเรียบร้อย",
    "error": "อัปเดตไม่สำเร็จ กรุณาลองใหม่"
  }
}
```

---

## `loading.tsx` — Skeleton

Renders a pulsing grey calendar grid (7×5 cells) using Tailwind `animate-pulse` while the Server Component fetches initial data.

---

## Acceptance Criteria

- [ ] Route: `/properties/[id]/room-types/[roomTypeId]/calendar` (NOT `/properties/[id]/calendar`)
- [ ] Calendar renders current month with correct status per date
- [ ] Dates with `available_count = 0` are read-only (grey, click ignored)
- [ ] Click start date → click end date → batch panel appears with count + range label
- [ ] `Block all` / `Unblock all` upserts only `source = 'platform'` rows
- [ ] Fully-booked dates (`available_count = 0`) are skipped silently in batch update
- [ ] Month navigation fetches new data without page reload
- [ ] Selection clears on month change
- [ ] Missing DB rows displayed as "available" (green)
- [ ] Zod enforces max 365-day batch range server-side
- [ ] Zod enforces max 90-day query window server-side
- [ ] Date strings always use `"T00:00:00"` suffix to prevent timezone shift
- [ ] `AvailabilityCalendar` wrapped in `dynamic({ ssr: false })` to prevent SSR crash
- [ ] All strings through `next-intl` — no hardcoded text
- [ ] `pnpm build` passes

---

## Out of Scope

- Channex sync / real-time channel manager integration
- Bulk "open entire month" shortcut
- Price overrides per date (separate feature)
- Guest-facing calendar (separate feature)
