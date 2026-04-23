# Availability Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a host-facing calendar page at `/properties/[id]/room-types/[roomTypeId]/calendar` where hosts view, select a date range, and batch block/unblock availability for a room type.

**Architecture:** Server Component (`page.tsx`) handles auth + initial data fetch, then hands off to a `"use client"` Calendar component loaded via `dynamic({ ssr: false })` to prevent window SSR crash. Month navigation and Block/Unblock actions call server actions from the client. All writes are upserts — dates missing from the DB are treated as "available" and created on first save.

**Tech Stack:** Next.js 16 App Router, Drizzle ORM, Supabase Auth, Zod, Tailwind CSS, next-intl, Vitest

---

## File Map

| Action | File                                                                               | Responsibility                                  |
| ------ | ---------------------------------------------------------------------------------- | ----------------------------------------------- |
| Create | `src/modules/host/validators/availability.ts`                                      | Zod schemas + `daysBetween` helper              |
| Create | `src/modules/host/queries/get-availability.ts`                                     | DB read, ownership chain, 90-day window         |
| Create | `src/modules/host/actions/fetch-availability.ts`                                   | Server action wrapper for client-side month nav |
| Create | `src/modules/host/actions/update-availability.ts`                                  | Server action: auth → validate → upsert         |
| Create | `src/modules/host/__tests__/availability-validators.test.ts`                       | Validator unit tests                            |
| Create | `src/modules/host/__tests__/get-availability.test.ts`                              | Query unit tests                                |
| Create | `src/modules/host/__tests__/update-availability.test.ts`                           | Action unit tests                               |
| Create | `src/modules/host/components/AvailabilityCalendarInner.tsx`                        | Full calendar UI + state logic                  |
| Create | `src/modules/host/components/AvailabilityCalendar.tsx`                             | `dynamic({ ssr: false })` wrapper               |
| Create | `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/calendar/page.tsx`    | Server Component: auth + initial data           |
| Create | `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/calendar/loading.tsx` | Suspense skeleton                               |
| Modify | `src/modules/host/index.ts`                                                        | Export new types + functions                    |
| Modify | `messages/en.json`                                                                 | Add `availability` namespace                    |
| Modify | `messages/th.json`                                                                 | Add `availability` namespace (Thai)             |

---

## Task 1: Zod Validators + `daysBetween` Helper

**Files:**

- Create: `src/modules/host/validators/availability.ts`
- Create: `src/modules/host/__tests__/availability-validators.test.ts`

- [ ] **Step 1.1: Write failing tests**

```typescript
// src/modules/host/__tests__/availability-validators.test.ts
import { describe, it, expect } from "vitest";
import { GetAvailabilitySchema, UpdateAvailabilitySchema } from "../validators/availability";

const ROOM_TYPE_ID = "00000000-0000-0000-0000-000000000001";

describe("GetAvailabilitySchema", () => {
  it("accepts a valid 30-day window", () => {
    expect(() =>
      GetAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        userId: "00000000-0000-0000-0000-000000000002",
        startDate: "2026-04-01",
        endDate: "2026-04-30",
      })
    ).not.toThrow();
  });

  it("rejects when endDate is more than 90 days after startDate", () => {
    expect(() =>
      GetAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        userId: "00000000-0000-0000-0000-000000000002",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      })
    ).toThrow();
  });

  it("rejects a non-uuid roomTypeId", () => {
    expect(() =>
      GetAvailabilitySchema.parse({
        roomTypeId: "not-a-uuid",
        userId: "00000000-0000-0000-0000-000000000002",
        startDate: "2026-04-01",
        endDate: "2026-04-30",
      })
    ).toThrow();
  });

  it("rejects an invalid date format", () => {
    expect(() =>
      GetAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        userId: "00000000-0000-0000-0000-000000000002",
        startDate: "April 1, 2026",
        endDate: "2026-04-30",
      })
    ).toThrow();
  });
});

describe("UpdateAvailabilitySchema", () => {
  it("accepts dates within 365-day range", () => {
    expect(() =>
      UpdateAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        dates: ["2026-04-15", "2026-04-16", "2026-04-17"],
        status: "blocked",
      })
    ).not.toThrow();
  });

  it("rejects when date range exceeds 365 days", () => {
    expect(() =>
      UpdateAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        dates: ["2026-01-01", "2027-12-31"],
        status: "blocked",
      })
    ).toThrow();
  });

  it("rejects empty dates array", () => {
    expect(() =>
      UpdateAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        dates: [],
        status: "blocked",
      })
    ).toThrow();
  });

  it("rejects invalid status value", () => {
    expect(() =>
      UpdateAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        dates: ["2026-04-15"],
        status: "booked",
      })
    ).toThrow();
  });
});
```

- [ ] **Step 1.2: Run tests to verify they fail**

```bash
pnpm vitest run src/modules/host/__tests__/availability-validators.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 1.3: Create the validators file**

```typescript
// src/modules/host/validators/availability.ts
import { z } from "zod";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function daysBetween(a: string, b: string): number {
  const msPerDay = 86_400_000;
  return Math.round(
    (new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / msPerDay
  );
}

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
      if (!first || !last) return true;
      return daysBetween(first, last) <= 365;
    },
    { message: "Batch update range must not exceed 365 days" }
  );

export type GetAvailabilityInput = z.infer<typeof GetAvailabilitySchema>;
export type UpdateAvailabilityInput = z.infer<typeof UpdateAvailabilitySchema>;
```

- [ ] **Step 1.4: Run tests to verify they pass**

```bash
pnpm vitest run src/modules/host/__tests__/availability-validators.test.ts
```

Expected: All tests PASS

- [ ] **Step 1.5: Commit**

```bash
git add src/modules/host/validators/availability.ts src/modules/host/__tests__/availability-validators.test.ts
git commit -m "feat(availability): Zod validators with 90-day query and 365-day batch limits"
```

---

## Task 2: `get-availability.ts` Query

**Files:**

- Create: `src/modules/host/queries/get-availability.ts`
- Create: `src/modules/host/__tests__/get-availability.test.ts`

- [ ] **Step 2.1: Write failing tests**

```typescript
// src/modules/host/__tests__/get-availability.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockWhere, mockSelect } = vi.hoisted(() => {
  const mockWhere = vi.fn();
  const self: Record<string, unknown> = {};
  ["from", "innerJoin", "where"].forEach((m) => {
    self[m] = vi.fn(() => self);
  });
  self["where"] = mockWhere;
  const mockSelect = vi.fn(() => self);
  return { mockWhere, mockSelect };
});

vi.mock("@/shared/db", () => ({
  db: { select: mockSelect },
}));

import { getAvailability } from "../queries/get-availability";

const INPUT = {
  roomTypeId: "00000000-0000-0000-0000-000000000001",
  userId: "00000000-0000-0000-0000-000000000002",
  startDate: "2026-04-01",
  endDate: "2026-04-30",
};

describe("getAvailability", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns empty array when DB returns no rows", async () => {
    mockWhere.mockResolvedValue([]);
    const result = await getAvailability(INPUT);
    expect(result).toEqual([]);
  });

  it("returns rows with correct shape", async () => {
    const fakeRows = [
      { date: "2026-04-07", availableCount: 0, status: "available", source: "platform" },
      { date: "2026-04-08", availableCount: 2, status: "blocked", source: "platform" },
    ];
    mockWhere.mockResolvedValue(fakeRows);
    const result = await getAvailability(INPUT);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ date: "2026-04-07", status: "available" });
    expect(result[1]).toMatchObject({ date: "2026-04-08", status: "blocked" });
  });

  it("returns empty array when ownership chain fails (DB returns nothing)", async () => {
    mockWhere.mockResolvedValue([]);
    const result = await getAvailability({
      ...INPUT,
      userId: "00000000-0000-0000-0000-000000000099",
    });
    expect(result).toEqual([]);
  });
});
```

- [ ] **Step 2.2: Run tests to verify they fail**

```bash
pnpm vitest run src/modules/host/__tests__/get-availability.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 2.3: Create the query file**

```typescript
// src/modules/host/queries/get-availability.ts
import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/shared/db";
import { availability } from "@/shared/db/schema/availability";
import { roomTypes } from "@/shared/db/schema/room-type";
import { properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";

export type AvailabilityRow = {
  date: string;
  availableCount: number;
  status: "available" | "blocked";
  source: "platform" | "channex";
};

export async function getAvailability(input: {
  roomTypeId: string;
  userId: string;
  startDate: string;
  endDate: string;
}): Promise<AvailabilityRow[]> {
  return db
    .select({
      date: availability.date,
      availableCount: availability.availableCount,
      status: availability.status,
      source: availability.source,
    })
    .from(availability)
    .innerJoin(roomTypes, eq(roomTypes.id, availability.roomTypeId))
    .innerJoin(properties, eq(properties.id, roomTypes.propertyId))
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, input.userId))
    )
    .where(
      and(
        eq(availability.roomTypeId, input.roomTypeId),
        gte(availability.date, input.startDate),
        lte(availability.date, input.endDate)
      )
    );
}
```

- [ ] **Step 2.4: Run tests to verify they pass**

```bash
pnpm vitest run src/modules/host/__tests__/get-availability.test.ts
```

Expected: All tests PASS

- [ ] **Step 2.5: Commit**

```bash
git add src/modules/host/queries/get-availability.ts src/modules/host/__tests__/get-availability.test.ts
git commit -m "feat(availability): getAvailability query with ownership chain"
```

---

## Task 3: `fetch-availability.ts` Server Action (Client-Side Month Nav)

**Files:**

- Create: `src/modules/host/actions/fetch-availability.ts`

No unit test for this thin wrapper — it is auth glue only; the underlying query is already tested.

- [ ] **Step 3.1: Create the server action**

```typescript
// src/modules/host/actions/fetch-availability.ts
"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { getAvailability, type AvailabilityRow } from "@/modules/host/queries/get-availability";
import { GetAvailabilitySchema } from "@/modules/host/validators/availability";

export async function fetchAvailabilityAction(rawInput: unknown): Promise<AvailabilityRow[]> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error("UNAUTHORIZED");

  const input = GetAvailabilitySchema.parse({ ...(rawInput as object), userId: user.id });

  return getAvailability(input);
}
```

- [ ] **Step 3.2: Verify TypeScript compiles**

```bash
pnpm build 2>&1 | head -30
```

Expected: no TypeScript errors in the new file (full build may fail on unbuilt pages — that's OK for now)

- [ ] **Step 3.3: Commit**

```bash
git add src/modules/host/actions/fetch-availability.ts
git commit -m "feat(availability): fetchAvailabilityAction server action for client-side month nav"
```

---

## Task 4: `update-availability.ts` Server Action

**Files:**

- Create: `src/modules/host/actions/update-availability.ts`
- Create: `src/modules/host/__tests__/update-availability.test.ts`

- [ ] **Step 4.1: Write failing tests**

```typescript
// src/modules/host/__tests__/update-availability.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockGetUser = vi.fn();
const mockInsert = vi.fn();
const mockOnConflict = vi.fn();
const mockSelect = vi.fn();

vi.mock("@/shared/lib/supabase/server", () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
  })),
}));

vi.mock("@/shared/db", () => {
  const self: Record<string, unknown> = {};
  const insertChain: Record<string, unknown> = {};
  insertChain["values"] = vi.fn(() => insertChain);
  insertChain["onConflictDoUpdate"] = mockOnConflict;
  mockInsert.mockReturnValue(insertChain);

  ["from", "innerJoin", "where", "limit"].forEach((m) => {
    self[m] = vi.fn(() => self);
  });
  self["select"] = mockSelect;

  return { db: { select: mockSelect, insert: mockInsert } };
});

import { updateAvailability } from "../actions/update-availability";

const VALID_INPUT = {
  roomTypeId: "00000000-0000-0000-0000-000000000001",
  dates: ["2026-04-15", "2026-04-16"],
  status: "blocked",
};

describe("updateAvailability", () => {
  beforeEach(() => vi.clearAllMocks());

  it("throws UNAUTHORIZED when not logged in", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: new Error("no session") });
    await expect(updateAvailability(VALID_INPUT)).rejects.toThrow("UNAUTHORIZED");
  });

  it("throws ZodError when input is invalid", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    await expect(
      updateAvailability({ roomTypeId: "not-a-uuid", dates: [], status: "blocked" })
    ).rejects.toThrow();
  });

  it("throws NOT_FOUND when room type does not belong to host", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    // ownership query returns empty (no match)
    mockSelect.mockReturnValueOnce({
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([]),
    });
    await expect(updateAvailability(VALID_INPUT)).rejects.toThrow("NOT_FOUND");
  });

  it("calls onConflictDoUpdate with only status in set (preserves availableCount)", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });

    // ownership query returns a match with totalUnits
    const ownershipChain = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([{ id: "rt-1", totalUnits: 5 }]),
    };
    // existing rows query returns no channex or fully-booked rows
    const existingChain = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockResolvedValue([]),
    };
    mockSelect.mockReturnValueOnce(ownershipChain).mockReturnValueOnce(existingChain);

    mockOnConflict.mockResolvedValue([]);

    await updateAvailability(VALID_INPUT);

    expect(mockOnConflict).toHaveBeenCalledWith(
      expect.objectContaining({
        set: expect.objectContaining({ status: "blocked" }),
      })
    );
  });

  it("skips fully-booked dates (available_count = 0)", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });

    const ownershipChain = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([{ id: "rt-1", totalUnits: 5 }]),
    };
    // Both dates are fully booked
    const existingChain = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockResolvedValue([
        { date: "2026-04-15", availableCount: 0, source: "platform" },
        { date: "2026-04-16", availableCount: 0, source: "platform" },
      ]),
    };
    mockSelect.mockReturnValueOnce(ownershipChain).mockReturnValueOnce(existingChain);

    await updateAvailability(VALID_INPUT);

    // No upsert called because all dates are filtered out
    expect(mockInsert).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 4.2: Run tests to verify they fail**

```bash
pnpm vitest run src/modules/host/__tests__/update-availability.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 4.3: Create the server action**

```typescript
// src/modules/host/actions/update-availability.ts
"use server";

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/shared/db";
import { availability } from "@/shared/db/schema/availability";
import { roomTypes } from "@/shared/db/schema/room-type";
import { properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { UpdateAvailabilitySchema } from "@/modules/host/validators/availability";

export async function updateAvailability(rawInput: unknown): Promise<void> {
  // 1. Auth
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error("UNAUTHORIZED");

  // 2. Validate
  const input = UpdateAvailabilitySchema.parse(rawInput);

  // 3. Verify ownership chain + fetch totalUnits for new row inserts
  const [owned] = await db
    .select({ id: roomTypes.id, totalUnits: roomTypes.totalUnits })
    .from(roomTypes)
    .innerJoin(properties, eq(properties.id, roomTypes.propertyId))
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
    )
    .where(eq(roomTypes.id, input.roomTypeId))
    .limit(1);

  if (!owned) throw new Error("NOT_FOUND");

  // 4. Fetch existing rows to identify fully-booked and channex dates
  const existingRows = await db
    .select({
      date: availability.date,
      availableCount: availability.availableCount,
      source: availability.source,
    })
    .from(availability)
    .where(
      and(eq(availability.roomTypeId, input.roomTypeId), inArray(availability.date, input.dates))
    );

  const fullyBookedDates = new Set(
    existingRows.filter((r) => r.availableCount === 0).map((r) => r.date)
  );
  const channexDates = new Set(
    existingRows.filter((r) => r.source === "channex").map((r) => r.date)
  );

  const datesToUpdate = input.dates.filter((d) => !fullyBookedDates.has(d) && !channexDates.has(d));

  if (datesToUpdate.length === 0) return;

  // 5. Upsert: INSERT new rows with totalUnits as availableCount,
  //    ON CONFLICT only update status — preserves existing availableCount
  await db
    .insert(availability)
    .values(
      datesToUpdate.map((date) => ({
        roomTypeId: input.roomTypeId,
        date,
        availableCount: owned.totalUnits,
        status: input.status,
        source: "platform" as const,
      }))
    )
    .onConflictDoUpdate({
      target: [availability.roomTypeId, availability.date],
      set: { status: input.status },
    });

  logger.info(
    {
      userId: user.id,
      roomTypeId: input.roomTypeId,
      datesCount: datesToUpdate.length,
      status: input.status,
    },
    "availability.updated"
  );
}
```

- [ ] **Step 4.4: Run tests to verify they pass**

```bash
pnpm vitest run src/modules/host/__tests__/update-availability.test.ts
```

Expected: All tests PASS

- [ ] **Step 4.5: Commit**

```bash
git add src/modules/host/actions/update-availability.ts src/modules/host/__tests__/update-availability.test.ts
git commit -m "feat(availability): updateAvailability server action with channex + fully-booked guards"
```

---

## Task 5: `AvailabilityCalendarInner.tsx` — Calendar UI

**Files:**

- Create: `src/modules/host/components/AvailabilityCalendarInner.tsx`

> ⚠️ No unit tests for the React component — interaction is verified manually against acceptance criteria. The server actions backing it are already tested.

- [ ] **Step 5.1: Create the inner calendar component**

```tsx
// src/modules/host/components/AvailabilityCalendarInner.tsx
"use client";

import { useState, useTransition, useCallback } from "react";
import { useTranslations } from "next-intl";
import { fetchAvailabilityAction } from "@/modules/host/actions/fetch-availability";
import { updateAvailability } from "@/modules/host/actions/update-availability";
import type { AvailabilityRow } from "@/modules/host/queries/get-availability";

// ─── Date helpers (never use new Date("YYYY-MM-DD") — UTC midnight shifts date in UTC+7) ───

function toLocalDate(dateStr: string): Date {
  return new Date(dateStr + "T00:00:00");
}

function formatYYYYMM(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}

function getDatesInMonth(year: number, month: number): string[] {
  const dates: string[] = [];
  const d = new Date(year, month, 1);
  while (d.getMonth() === month) {
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    dates.push(`${d.getFullYear()}-${m}-${day}`);
    d.setDate(d.getDate() + 1);
  }
  return dates;
}

function getMonthStart(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

function getMonthEnd(year: number, month: number): string {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

function getSelectedDates(start: string, end: string): string[] {
  const [s, e] = start <= end ? [start, end] : [end, start];
  const dates: string[] = [];
  const d = toLocalDate(s);
  const endDate = toLocalDate(e);
  while (d <= endDate) {
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    dates.push(`${d.getFullYear()}-${m}-${day}`);
    d.setDate(d.getDate() + 1);
  }
  return dates;
}

function formatDisplayDate(dateStr: string): string {
  return toLocalDate(dateStr).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

// ─── Types ───

type Props = {
  roomTypeId: string;
  initialData: AvailabilityRow[];
};

type DayStatus = "available" | "blocked" | "booked" | "channex-blocked";

// ─── Component ───

export function AvailabilityCalendarInner({ roomTypeId, initialData }: Props) {
  const t = useTranslations("availability");

  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth()); // 0-indexed

  const [availMap, setAvailMap] = useState<Map<string, AvailabilityRow>>(
    () => new Map(initialData.map((r) => [r.date, r]))
  );

  const [selectedStart, setSelectedStart] = useState<string | null>(null);
  const [selectedEnd, setSelectedEnd] = useState<string | null>(null);
  const [isFetching, startFetchTransition] = useTransition();
  const [isUpdating, startUpdateTransition] = useTransition();
  const [toastMsg, setToastMsg] = useState<{ text: string; ok: boolean } | null>(null);

  // ─── Helpers ───

  const getDayStatus = useCallback(
    (dateStr: string): DayStatus => {
      const row = availMap.get(dateStr);
      if (!row) return "available";
      if (row.availableCount === 0) return "booked";
      if (row.source === "channex" && row.status === "blocked") return "channex-blocked";
      return row.status;
    },
    [availMap]
  );

  const isInRange = useCallback(
    (dateStr: string): boolean => {
      if (!selectedStart || !selectedEnd) return dateStr === selectedStart;
      const [s, e] =
        selectedStart <= selectedEnd ? [selectedStart, selectedEnd] : [selectedEnd, selectedStart];
      return dateStr >= s && dateStr <= e;
    },
    [selectedStart, selectedEnd]
  );

  // ─── Month navigation ───

  function navigateMonth(delta: number) {
    const d = new Date(year, month + delta, 1);
    const newYear = d.getFullYear();
    const newMonth = d.getMonth();
    setYear(newYear);
    setMonth(newMonth);
    setSelectedStart(null);
    setSelectedEnd(null);

    startFetchTransition(async () => {
      try {
        const rows = await fetchAvailabilityAction({
          roomTypeId,
          startDate: getMonthStart(newYear, newMonth),
          endDate: getMonthEnd(newYear, newMonth),
        });
        setAvailMap(new Map(rows.map((r) => [r.date, r])));
      } catch {
        // Keep existing map on error
      }
    });
  }

  // ─── Date click ───

  function handleDayClick(dateStr: string) {
    const status = getDayStatus(dateStr);
    if (status === "booked") return; // read-only

    if (!selectedStart) {
      setSelectedStart(dateStr);
      setSelectedEnd(null);
      return;
    }
    if (!selectedEnd) {
      setSelectedEnd(dateStr);
      return;
    }
    // Reset and start new selection
    setSelectedStart(dateStr);
    setSelectedEnd(null);
  }

  // ─── Batch action ───

  function handleBatch(status: "available" | "blocked") {
    if (!selectedStart) return;
    const end = selectedEnd ?? selectedStart;
    const dates = getSelectedDates(selectedStart, end);

    startUpdateTransition(async () => {
      try {
        await updateAvailability({ roomTypeId, dates, status });
        // Refetch month to reflect DB truth
        const rows = await fetchAvailabilityAction({
          roomTypeId,
          startDate: getMonthStart(year, month),
          endDate: getMonthEnd(year, month),
        });
        setAvailMap(new Map(rows.map((r) => [r.date, r])));
        setSelectedStart(null);
        setSelectedEnd(null);
        setToastMsg({ text: t("toast.success"), ok: true });
      } catch {
        setToastMsg({ text: t("toast.error"), ok: false });
      } finally {
        setTimeout(() => setToastMsg(null), 3000);
      }
    });
  }

  // ─── Calendar grid ───

  const dates = getDatesInMonth(year, month);
  const firstDow = toLocalDate(dates[0]!).getDay(); // 0 = Sun
  const monthLabel = toLocalDate(getMonthStart(year, month)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });

  const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  const selectedDates =
    selectedStart && selectedEnd
      ? new Set(getSelectedDates(selectedStart, selectedEnd))
      : selectedStart
        ? new Set([selectedStart])
        : new Set<string>();

  const selCount = selectedDates.size;
  const selStartDisplay = selectedStart ? formatDisplayDate(selectedStart) : "";
  const selEndDisplay = selectedEnd ? formatDisplayDate(selectedEnd) : "";

  function dayClass(dateStr: string, status: DayStatus): string {
    const inSel = selectedDates.has(dateStr);
    const base =
      "w-9 h-9 rounded-lg text-sm font-medium flex items-center justify-center cursor-pointer select-none transition-colors";
    if (inSel) return `${base} bg-blue-100 text-blue-800 ring-2 ring-blue-400`;
    if (status === "booked") return `${base} bg-gray-100 text-gray-400 cursor-not-allowed`;
    if (status === "blocked") return `${base} bg-red-100 text-red-700 line-through`;
    if (status === "channex-blocked")
      return `${base} bg-orange-100 text-orange-700 cursor-not-allowed`;
    return `${base} bg-green-100 text-green-800 hover:bg-green-200`;
  }

  const isPending = isFetching || isUpdating;

  return (
    <div className="max-w-md">
      {/* Toast */}
      {toastMsg && (
        <div
          className={`mb-4 px-4 py-2 rounded-lg text-sm font-medium ${
            toastMsg.ok ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
          }`}
        >
          {toastMsg.text}
        </div>
      )}

      {/* Calendar card */}
      <div
        className={`bg-white border border-gray-200 rounded-xl shadow-sm ${isPending ? "opacity-60 pointer-events-none" : ""}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <button
            onClick={() => navigateMonth(-1)}
            aria-label={t("nav.prev")}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600"
          >
            ‹
          </button>
          <span className="font-semibold text-gray-900">{monthLabel}</span>
          <button
            onClick={() => navigateMonth(1)}
            aria-label={t("nav.next")}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600"
          >
            ›
          </button>
        </div>

        {/* Day names */}
        <div className="grid grid-cols-7 gap-1 px-3 pt-2">
          {DAY_NAMES.map((d) => (
            <div key={d} className="text-center text-xs font-semibold text-gray-400 py-1">
              {d}
            </div>
          ))}

          {/* Empty cells before month start */}
          {Array.from({ length: firstDow }).map((_, i) => (
            <div key={`empty-${i}`} />
          ))}

          {/* Date cells */}
          {dates.map((dateStr) => {
            const status = getDayStatus(dateStr);
            return (
              <div
                key={dateStr}
                className={dayClass(dateStr, status)}
                onClick={() => handleDayClick(dateStr)}
                title={dateStr}
              >
                {parseInt(dateStr.slice(8), 10)}
              </div>
            );
          })}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-3 px-3 py-3 border-t border-gray-100 mt-2">
          {[
            { color: "bg-green-100 text-green-800", label: t("legend.available") },
            { color: "bg-red-100 text-red-700", label: t("legend.blocked") },
            { color: "bg-gray-100 text-gray-400", label: t("legend.fullyBooked") },
          ].map(({ color, label }) => (
            <span key={label} className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className={`w-3 h-3 rounded ${color}`} />
              {label}
            </span>
          ))}
        </div>

        {/* Batch panel */}
        {selectedStart && (
          <div className="border-t border-gray-100 px-3 py-3 bg-blue-50 rounded-b-xl">
            <p className="text-sm text-blue-800 font-medium mb-2">
              {selCount === 1
                ? `${selStartDisplay}`
                : `${selStartDisplay} – ${selEndDisplay} (${selCount})`}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => handleBatch("blocked")}
                className="px-3 py-1.5 bg-red-100 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-200 transition-colors"
              >
                {t("batch.blockAll")}
              </button>
              <button
                onClick={() => handleBatch("available")}
                className="px-3 py-1.5 bg-green-100 text-green-800 text-xs font-semibold rounded-lg hover:bg-green-200 transition-colors"
              >
                {t("batch.unblockAll")}
              </button>
              <button
                onClick={() => {
                  setSelectedStart(null);
                  setSelectedEnd(null);
                }}
                className="ml-auto px-3 py-1.5 text-gray-500 text-xs hover:text-gray-700 transition-colors"
              >
                {t("batch.clear")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 5.2: Commit**

```bash
git add src/modules/host/components/AvailabilityCalendarInner.tsx
git commit -m "feat(availability): AvailabilityCalendarInner component with date selection and batch panel"
```

---

## Task 6: `AvailabilityCalendar.tsx` — SSR-Safe Wrapper

**Files:**

- Create: `src/modules/host/components/AvailabilityCalendar.tsx`

- [ ] **Step 6.1: Create the dynamic wrapper**

```tsx
// src/modules/host/components/AvailabilityCalendar.tsx
import dynamic from "next/dynamic";
import type { AvailabilityRow } from "@/modules/host/queries/get-availability";

type Props = {
  roomTypeId: string;
  initialData: AvailabilityRow[];
};

// dynamic({ ssr: false }) prevents window-access crash during SSR.
// The calendar relies on Date APIs that behave differently server-side.
const AvailabilityCalendarInner = dynamic(
  () =>
    import("./AvailabilityCalendarInner").then((mod) => ({
      default: mod.AvailabilityCalendarInner,
    })),
  { ssr: false, loading: () => <CalendarSkeleton /> }
);

function CalendarSkeleton() {
  return (
    <div className="max-w-md animate-pulse">
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-4">
        <div className="h-6 bg-gray-200 rounded w-40 mx-auto mb-4" />
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 35 }).map((_, i) => (
            <div key={i} className="w-9 h-9 bg-gray-100 rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function AvailabilityCalendar(props: Props) {
  return <AvailabilityCalendarInner {...props} />;
}
```

- [ ] **Step 6.2: Commit**

```bash
git add src/modules/host/components/AvailabilityCalendar.tsx
git commit -m "feat(availability): AvailabilityCalendar SSR-safe dynamic wrapper"
```

---

## Task 7: Export from `index.ts`

**Files:**

- Modify: `src/modules/host/index.ts`

> Must be done before Task 8 — `page.tsx` imports from `@/modules/host`

- [ ] **Step 7.1: Add exports**

Add the following lines to `src/modules/host/index.ts`:

```typescript
export { getAvailability } from "./queries/get-availability";
export type { AvailabilityRow } from "./queries/get-availability";
export { fetchAvailabilityAction } from "./actions/fetch-availability";
export { updateAvailability } from "./actions/update-availability";
export { AvailabilityCalendar } from "./components/AvailabilityCalendar";
```

- [ ] **Step 7.2: Commit**

```bash
git add src/modules/host/index.ts
git commit -m "feat(availability): export availability module public API"
```

---

## Task 8: `page.tsx` + `loading.tsx`

**Files:**

- Create: `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/calendar/page.tsx`
- Create: `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/calendar/loading.tsx`

- [ ] **Step 7.1: Create `loading.tsx`**

```tsx
// app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/calendar/loading.tsx
export default function CalendarLoading() {
  return (
    <div className="max-w-md animate-pulse">
      <div className="h-7 bg-gray-200 rounded w-56 mb-6" />
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-4">
        <div className="h-6 bg-gray-200 rounded w-40 mx-auto mb-4" />
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 35 }).map((_, i) => (
            <div key={i} className="w-9 h-9 bg-gray-100 rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 7.2: Create `page.tsx`**

```tsx
// app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/calendar/page.tsx
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/shared/lib/supabase/server";
import { getAvailability, AvailabilityCalendar } from "@/modules/host";
import { LOCALES, type Locale } from "@/shared/types";

type PageProps = {
  params: Promise<{ locale: string; id: string; roomTypeId: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "availability" });
  return { title: t("title") };
}

export default async function AvailabilityCalendarPage({ params }: PageProps) {
  const { locale: rawLocale, id: propertyId, roomTypeId } = await params;

  // Validate URL params
  const localeResult = z.enum(LOCALES).safeParse(rawLocale);
  if (!localeResult.success) redirect("/");
  const locale = localeResult.data satisfies Locale;

  if (!z.string().uuid().safeParse(propertyId).success) notFound();
  if (!z.string().uuid().safeParse(roomTypeId).success) notFound();

  // Auth
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/${locale}/login`);

  // Load initial month data (current month)
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed
  const startDate = `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const endDate = `${year}-${String(month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  const initialData = await getAvailability({
    roomTypeId,
    userId: user.id,
    startDate,
    endDate,
  });

  // If initialData is empty AND ownership fails, getAvailability returns [].
  // We can't distinguish "no rows" from "not owned" here — that's OK.
  // The Calendar will display empty state; the host can't break anything.

  const t = await getTranslations("availability");
  const roomTypesHref = `/${locale}/properties/${propertyId}/room-types`;

  return (
    <div className="max-w-md">
      <div className="flex items-center gap-2 mb-6">
        <Link
          href={roomTypesHref}
          className="text-sm text-gray-500 hover:text-gray-700 transition-colors"
        >
          ← {/* back arrow */}
        </Link>
        <h1 className="text-xl font-bold text-gray-900">{t("title")}</h1>
      </div>

      <AvailabilityCalendar roomTypeId={roomTypeId} initialData={initialData} />
    </div>
  );
}
```

- [ ] **Step 7.3: Commit**

```bash
git add "app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/calendar/page.tsx" \
        "app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/calendar/loading.tsx"
git commit -m "feat(availability): calendar page Server Component + loading skeleton"
```

---

## Task 8: i18n Keys

**Files:**

- Modify: `messages/en.json`
- Modify: `messages/th.json`

- [ ] **Step 8.1: Add `availability` namespace to `messages/en.json`**

Open `messages/en.json` and add inside the top-level object (after the last existing key):

```json
"availability": {
  "title": "Availability",
  "legend": {
    "available": "Available",
    "blocked": "Blocked",
    "fullyBooked": "Fully booked (read-only)"
  },
  "batch": {
    "blockAll": "Block all",
    "unblockAll": "Unblock all",
    "clear": "Clear"
  },
  "nav": {
    "prev": "Previous month",
    "next": "Next month"
  },
  "toast": {
    "success": "Availability updated",
    "error": "Failed to update. Please try again."
  }
}
```

- [ ] **Step 8.2: Add `availability` namespace to `messages/th.json`**

Open `messages/th.json` and add the same key:

```json
"availability": {
  "title": "ปฏิทินความพร้อม",
  "legend": {
    "available": "ว่าง",
    "blocked": "ปิด",
    "fullyBooked": "เต็มแล้ว (แก้ไขไม่ได้)"
  },
  "batch": {
    "blockAll": "ปิดทั้งหมด",
    "unblockAll": "เปิดทั้งหมด",
    "clear": "ยกเลิก"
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

- [ ] **Step 8.3: Commit**

```bash
git add messages/en.json messages/th.json
git commit -m "feat(availability): add availability i18n keys (en + th)"
```

---

## Task 9: Export from `index.ts`

**Files:**

- Modify: `src/modules/host/index.ts`

- [ ] **Step 9.1: Add exports**

Add the following lines to `src/modules/host/index.ts`:

```typescript
export { getAvailability } from "./queries/get-availability";
export type { AvailabilityRow } from "./queries/get-availability";
export { fetchAvailabilityAction } from "./actions/fetch-availability";
export { updateAvailability } from "./actions/update-availability";
export { AvailabilityCalendar } from "./components/AvailabilityCalendar";
```

- [ ] **Step 9.2: Run all tests**

```bash
pnpm vitest run
```

Expected: All existing tests + new tests PASS

- [ ] **Step 9.3: Build**

```bash
pnpm build
```

Expected: Build succeeds with no TypeScript errors

- [ ] **Step 9.4: Commit**

```bash
git add src/modules/host/index.ts
git commit -m "feat(availability): export availability module public API"
```

---

## Task 10: Manual Acceptance Testing

Start the dev server:

```bash
pnpm dev
```

Navigate to: `http://localhost:3000/en/properties/<propertyId>/room-types/<roomTypeId>/calendar`

- [ ] Calendar renders current month with correct colours for available/blocked/fully-booked dates
- [ ] Click one date → it highlights blue as start
- [ ] Click a second date → range highlights + batch panel appears with correct count
- [ ] Click "Block all" → selected dates turn red, toast "Availability updated" appears
- [ ] Click "Unblock all" → selected dates turn green
- [ ] Dates with `available_count = 0` (fully booked) cannot be clicked
- [ ] Navigate to next month → calendar refetches and shows new month data; selection clears
- [ ] All text is in English on `/en/` and Thai on `/th/`
- [ ] `pnpm build` still passes after manual testing
