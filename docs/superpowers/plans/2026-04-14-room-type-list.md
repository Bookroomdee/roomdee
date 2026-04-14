# Room Type List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a host-facing page that lists all room types for a given property, scoped to the logged-in host, with cursor-based pagination (20/page) and a skeleton loading state.

**Architecture:** Server Component + URL cursor pagination (`?cursor=base64`). All fetching happens in `page.tsx` (no client-side state). `loading.tsx` provides a Suspense-based skeleton during navigation. Ownership is verified at the DB layer via a JOIN chain so a host can never see another host's data.

**Tech Stack:** Next.js 16 App Router (Server Components), Drizzle ORM, next-intl, Tailwind CSS, Vitest

---

## File Map

| Action | Path                                                         | Responsibility                                 |
| ------ | ------------------------------------------------------------ | ---------------------------------------------- |
| Create | `src/modules/host/queries/get-room-types.ts`                 | Drizzle query + cursor encode/decode utilities |
| Create | `src/modules/host/__tests__/get-room-types.test.ts`          | Unit tests for cursor utilities + query        |
| Create | `src/modules/host/components/RoomTypeCard.tsx`               | Horizontal card UI component                   |
| Create | `app/[locale]/(host)/properties/[id]/room-types/page.tsx`    | Server Component page                          |
| Create | `app/[locale]/(host)/properties/[id]/room-types/loading.tsx` | Skeleton loading state                         |
| Modify | `src/modules/host/index.ts`                                  | Export `getRoomTypes`, `RoomTypeCard`          |
| Modify | `messages/en.json`                                           | Add `roomTypes` i18n namespace                 |
| Modify | `messages/th.json`                                           | Add `roomTypes` i18n namespace (Thai)          |

---

## Task 1: Add i18n keys

**Files:**

- Modify: `messages/en.json`
- Modify: `messages/th.json`

- [ ] **Step 1: Add `roomTypes` namespace to `messages/en.json`**

Open `messages/en.json` and add the following block **before the closing `}`** of the root object (after the `"settings"` block):

```json
  "roomTypes": {
    "title": "Room Types",
    "addRoomType": "Add Room Type",
    "edit": "Edit",
    "maxGuests": "{count} guests",
    "nightlyRate": "฿{rate} / night",
    "priceNotSet": "Price not set",
    "totalUnits": "{count} units",
    "empty": {
      "heading": "No room types yet",
      "description": "Add your first room type to get started"
    },
    "pagination": {
      "previous": "Previous",
      "next": "Next"
    }
  }
```

- [ ] **Step 2: Add `roomTypes` namespace to `messages/th.json`**

Open `messages/th.json` and add the following block **before the closing `}`** of the root object:

```json
  "roomTypes": {
    "title": "ประเภทห้อง",
    "addRoomType": "เพิ่มประเภทห้อง",
    "edit": "แก้ไข",
    "maxGuests": "{count} คน",
    "nightlyRate": "฿{rate} / คืน",
    "priceNotSet": "ยังไม่ได้กำหนดราคา",
    "totalUnits": "{count} ยูนิต",
    "empty": {
      "heading": "ยังไม่มีประเภทห้อง",
      "description": "เพิ่มประเภทห้องแรกของคุณเพื่อเริ่มต้น"
    },
    "pagination": {
      "previous": "ก่อนหน้า",
      "next": "ถัดไป"
    }
  }
```

- [ ] **Step 3: Commit**

```bash
git add messages/en.json messages/th.json
git commit -m "feat(i18n): add roomTypes namespace for room type list page"
```

---

## Task 2: Write the `getRoomTypes` query with tests

**Files:**

- Create: `src/modules/host/queries/get-room-types.ts`
- Create: `src/modules/host/__tests__/get-room-types.test.ts`

- [ ] **Step 1: Write the failing tests first**

Create `src/modules/host/__tests__/get-room-types.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.hoisted() runs before vi.mock() — required for variables used inside factories.
const { mockLimit, mockSelect } = vi.hoisted(() => {
  const mockLimit = vi.fn();
  // Fluent mock: every method returns the same object so the chain works regardless of order.
  const self: Record<string, unknown> = {};
  ["from", "innerJoin", "leftJoin", "where", "orderBy"].forEach((m) => {
    self[m] = vi.fn(() => self);
  });
  self["limit"] = mockLimit;
  const mockSelect = vi.fn(() => self);
  return { mockLimit, mockSelect };
});

vi.mock("@/shared/db", () => ({
  db: { select: mockSelect },
}));

import { encodeCursor, decodeCursor, getRoomTypes } from "../queries/get-room-types";

describe("encodeCursor / decodeCursor", () => {
  it("round-trips a valid cursor", () => {
    const cursor = encodeCursor(3, "abc-123");
    const decoded = decodeCursor(cursor);
    expect(decoded).toEqual({ sortOrder: 3, id: "abc-123" });
  });

  it("handles sortOrder = 0", () => {
    const cursor = encodeCursor(0, "uuid-000");
    const decoded = decodeCursor(cursor);
    expect(decoded).toEqual({ sortOrder: 0, id: "uuid-000" });
  });

  it("returns null for an invalid cursor string", () => {
    expect(decodeCursor("not-base64!!")).toBeNull();
  });

  it("returns null when cursor is missing the colon separator", () => {
    const bad = Buffer.from("noseparator").toString("base64url");
    expect(decodeCursor(bad)).toBeNull();
  });
});

describe("getRoomTypes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns empty result when DB returns no rows", async () => {
    mockLimit.mockResolvedValue([]);

    const result = await getRoomTypes({
      propertyId: "prop-1",
      userId: "user-1",
      locale: "en",
    });

    expect(result.items).toHaveLength(0);
    expect(result.hasNextPage).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it("returns items without hasNextPage when rows <= pageSize", async () => {
    const fakeRows = Array.from({ length: 5 }, (_, i) => ({
      id: `rt-${i}`,
      name: `Room ${i}`,
      maxGuests: 2,
      totalUnits: 1,
      sortOrder: i,
      thumbnailUrl: null,
      nightlyRate: "1200.00",
      currency: "THB",
    }));
    mockLimit.mockResolvedValue(fakeRows);

    const result = await getRoomTypes({
      propertyId: "prop-1",
      userId: "user-1",
      locale: "en",
    });

    expect(result.items).toHaveLength(5);
    expect(result.hasNextPage).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it("sets hasNextPage and nextCursor when DB returns pageSize + 1 rows", async () => {
    // 21 rows → hasNextPage = true, items = first 20
    const fakeRows = Array.from({ length: 21 }, (_, i) => ({
      id: `rt-${i}`,
      name: `Room ${i}`,
      maxGuests: 2,
      totalUnits: 1,
      sortOrder: i,
      thumbnailUrl: null,
      nightlyRate: null,
      currency: null,
    }));
    mockLimit.mockResolvedValue(fakeRows);

    const result = await getRoomTypes({
      propertyId: "prop-1",
      userId: "user-1",
      locale: "en",
    });

    expect(result.items).toHaveLength(20);
    expect(result.hasNextPage).toBe(true);
    expect(result.nextCursor).not.toBeNull();
    // nextCursor must decode to the 20th item (index 19)
    const decoded = decodeCursor(result.nextCursor!);
    expect(decoded).toEqual({ sortOrder: 19, id: "rt-19" });
  });

  it("returns items with null nightlyRate when pricing row is absent", async () => {
    mockLimit.mockResolvedValue([
      {
        id: "rt-0",
        name: "Standard",
        maxGuests: 2,
        totalUnits: 3,
        sortOrder: 0,
        thumbnailUrl: null,
        nightlyRate: null,
        currency: null,
      },
    ]);

    const result = await getRoomTypes({
      propertyId: "prop-1",
      userId: "user-1",
      locale: "en",
    });

    expect(result.items[0]?.nightlyRate).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests — expect them to FAIL**

```bash
pnpm test src/modules/host/__tests__/get-room-types.test.ts
```

Expected: FAIL with `Cannot find module '../queries/get-room-types'`

- [ ] **Step 3: Implement `get-room-types.ts`**

Create `src/modules/host/queries/get-room-types.ts`:

```typescript
import { eq, and, gt, or, asc } from "drizzle-orm";
import { db } from "@/shared/db";
import { roomTypes, roomTypeTranslations, roomTypePhotos } from "@/shared/db/schema/room-type";
import { roomTypePricing } from "@/shared/db/schema/pricing";
import { properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";

const DEFAULT_PAGE_SIZE = 20;

export type RoomTypeListItem = {
  id: string;
  name: string;
  maxGuests: number;
  totalUnits: number;
  sortOrder: number;
  thumbnailUrl: string | null; // null when no photo uploaded yet
  nightlyRate: string | null; // null when room_type_pricing row does not exist — parseFloat() before math
  currency: string | null;
};

export type GetRoomTypesResult = {
  items: RoomTypeListItem[];
  hasNextPage: boolean;
  nextCursor: string | null;
  prevCursor: string | null; // cursor of current page's first item — used by caller for Prev link
};

// Encode (sortOrder, id) pair to a URL-safe base64 string.
export function encodeCursor(sortOrder: number, id: string): string {
  return Buffer.from(`${sortOrder}:${id}`).toString("base64url");
}

// Decode cursor string back to { sortOrder, id }. Returns null on any parse error.
export function decodeCursor(cursor: string): { sortOrder: number; id: string } | null {
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf-8");
    const colonIdx = decoded.indexOf(":");
    if (colonIdx === -1) return null;
    const sortOrderStr = decoded.slice(0, colonIdx);
    const id = decoded.slice(colonIdx + 1);
    const sortOrder = parseInt(sortOrderStr, 10);
    if (isNaN(sortOrder) || !id) return null;
    return { sortOrder, id };
  } catch {
    return null;
  }
}

export async function getRoomTypes(input: {
  propertyId: string;
  userId: string; // from supabase.auth.getUser() — never trust client-sent userId
  locale: string;
  cursor?: string; // base64url encoded cursor; absent = first page
  pageSize?: number; // default 20
}): Promise<GetRoomTypesResult> {
  const pageSize = input.pageSize ?? DEFAULT_PAGE_SIZE;
  const limit = pageSize + 1; // fetch 1 extra to determine if next page exists

  const decoded = input.cursor ? decodeCursor(input.cursor) : null;

  // Cursor condition: fetch rows AFTER the cursor position (keyset pagination).
  // Using composite (sortOrder, id) to maintain stable ordering.
  // and() filters out undefined automatically in Drizzle.
  const cursorCondition = decoded
    ? or(
        gt(roomTypes.sortOrder, decoded.sortOrder),
        and(eq(roomTypes.sortOrder, decoded.sortOrder), gt(roomTypes.id, decoded.id))
      )
    : undefined;

  // Ownership chain JOIN:
  //   room_types → properties (must match propertyId)
  //   properties → host_profiles (hostId must link to a profile where userId = input.userId)
  // If the chain breaks (property belongs to a different host), 0 rows are returned.
  const rows = await db
    .select({
      id: roomTypes.id,
      name: roomTypeTranslations.name,
      maxGuests: roomTypes.maxGuests,
      totalUnits: roomTypes.totalUnits,
      sortOrder: roomTypes.sortOrder,
      // LEFT JOIN: thumbnailUrl is null when no photo has been uploaded yet.
      // Note: assumes sort_order=0 is unique per room type. If duplicate sort_order=0 photos
      // exist (bad data), this JOIN may produce duplicate rows for that room type.
      thumbnailUrl: roomTypePhotos.thumbnailUrl,
      // LEFT JOIN: nightlyRate is null when no room_type_pricing record exists.
      nightlyRate: roomTypePricing.nightlyRate,
      currency: roomTypePricing.currency,
    })
    .from(roomTypes)
    .innerJoin(
      roomTypeTranslations,
      and(
        eq(roomTypeTranslations.roomTypeId, roomTypes.id),
        eq(roomTypeTranslations.locale, input.locale)
      )
    )
    .leftJoin(
      roomTypePhotos,
      and(eq(roomTypePhotos.roomTypeId, roomTypes.id), eq(roomTypePhotos.sortOrder, 0))
    )
    .leftJoin(roomTypePricing, eq(roomTypePricing.roomTypeId, roomTypes.id))
    .innerJoin(properties, eq(properties.id, roomTypes.propertyId))
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, input.userId))
    )
    .where(and(eq(roomTypes.propertyId, input.propertyId), cursorCondition))
    .orderBy(asc(roomTypes.sortOrder), asc(roomTypes.id))
    .limit(limit);

  const hasNextPage = rows.length > pageSize;
  const items = (hasNextPage ? rows.slice(0, -1) : rows) as RoomTypeListItem[];

  const lastItem = items[items.length - 1];
  const firstItem = items[0];

  return {
    items,
    hasNextPage,
    nextCursor: hasNextPage && lastItem ? encodeCursor(lastItem.sortOrder, lastItem.id) : null,
    prevCursor: firstItem ? encodeCursor(firstItem.sortOrder, firstItem.id) : null,
  };
}
```

- [ ] **Step 4: Run tests — expect them to PASS**

```bash
pnpm test src/modules/host/__tests__/get-room-types.test.ts
```

Expected output:

```
✓ encodeCursor / decodeCursor > round-trips a valid cursor
✓ encodeCursor / decodeCursor > handles sortOrder = 0
✓ encodeCursor / decodeCursor > returns null for an invalid cursor string
✓ encodeCursor / decodeCursor > returns null when cursor is missing the colon separator
✓ getRoomTypes > returns empty result when DB returns no rows
✓ getRoomTypes > returns items without hasNextPage when rows <= pageSize
✓ getRoomTypes > sets hasNextPage and nextCursor when DB returns pageSize + 1 rows
✓ getRoomTypes > returns items with null nightlyRate when pricing row is absent

Test Files  1 passed (1)
Tests  8 passed (8)
```

- [ ] **Step 5: Commit**

```bash
git add src/modules/host/queries/get-room-types.ts src/modules/host/__tests__/get-room-types.test.ts
git commit -m "feat(host): add getRoomTypes query with cursor pagination"
```

---

## Task 3: Build `RoomTypeCard` component

**Files:**

- Create: `src/modules/host/components/RoomTypeCard.tsx`

- [ ] **Step 1: Create the component**

Create `src/modules/host/components/RoomTypeCard.tsx`:

```typescript
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { RoomTypeListItem } from "@/modules/host/queries/get-room-types";

type RoomTypeCardProps = {
  item: RoomTypeListItem;
  propertyId: string;
  locale: string;
};

// Server Component — no "use client" needed. getTranslations is cached per request.
export async function RoomTypeCard({ item, propertyId, locale }: RoomTypeCardProps): Promise<JSX.Element> {
  const t = await getTranslations("roomTypes");

  const nightlyRateLabel = item.nightlyRate
    ? t("nightlyRate", { rate: parseFloat(item.nightlyRate).toLocaleString("en-US") })
    : t("priceNotSet");

  return (
    <Link
      href={`/${locale}/properties/${propertyId}/room-types/${item.id}/edit`}
      className="flex items-center gap-4 p-4 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
      aria-label={item.name}
    >
      {/* Photo thumbnail or grey placeholder when no photo uploaded */}
      {item.thumbnailUrl ? (
        <Image
          src={item.thumbnailUrl}
          alt={item.name}
          width={80}
          height={80}
          className="rounded object-cover flex-shrink-0"
        />
      ) : (
        <div className="w-20 h-20 bg-gray-200 rounded flex-shrink-0" aria-hidden="true" />
      )}

      {/* Room type info */}
      <div className="flex-1 min-w-0">
        <h3 className="font-semibold text-gray-900 truncate">{item.name}</h3>
        <p className="text-sm text-gray-600 mt-0.5">
          {t("maxGuests", { count: item.maxGuests })}
          {" • "}
          {nightlyRateLabel}
        </p>
        <p className="text-sm text-gray-500 mt-0.5">
          {t("totalUnits", { count: item.totalUnits })}
        </p>
      </div>

      {/* Edit label */}
      <span className="text-sm text-blue-600 flex-shrink-0" aria-hidden="true">
        {t("edit")} →
      </span>
    </Link>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/components/RoomTypeCard.tsx
git commit -m "feat(host): add RoomTypeCard horizontal card component"
```

---

## Task 4: Build the `loading.tsx` skeleton

**Files:**

- Create: `app/[locale]/(host)/properties/[id]/room-types/loading.tsx`

- [ ] **Step 1: Create the loading skeleton**

Create the directory and file `app/[locale]/(host)/properties/[id]/room-types/loading.tsx`:

```typescript
// Skeleton shown by Next.js Suspense while the Server Component page is fetching.
// Matches RoomTypeCard dimensions (80px image + 3 lines of text).
export default function Loading(): JSX.Element {
  return (
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="flex items-center gap-4 p-4 bg-white border border-gray-200 rounded-lg animate-pulse"
          aria-hidden="true"
        >
          {/* Photo placeholder */}
          <div className="w-20 h-20 bg-gray-200 rounded flex-shrink-0" />
          {/* Text placeholders */}
          <div className="flex-1 space-y-2">
            <div className="h-4 bg-gray-200 rounded w-1/3" />
            <div className="h-3 bg-gray-200 rounded w-1/2" />
            <div className="h-3 bg-gray-200 rounded w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add "app/[locale]/(host)/properties/[id]/room-types/loading.tsx"
git commit -m "feat(host): add room type list loading skeleton"
```

---

## Task 5: Build the `page.tsx` Server Component

**Files:**

- Create: `app/[locale]/(host)/properties/[id]/room-types/page.tsx`

- [ ] **Step 1: Create the page**

Create `app/[locale]/(host)/properties/[id]/room-types/page.tsx`:

```typescript
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/shared/lib/supabase/server";
import { getRoomTypes } from "@/modules/host";
import { RoomTypeCard } from "@/modules/host";

type PageProps = {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ cursor?: string; prev?: string }>;
};

export default async function RoomTypeListPage({ params, searchParams }: PageProps): Promise<JSX.Element> {
  const { locale, id: propertyId } = await params;
  const { cursor, prev } = await searchParams;

  // Auth: always use getUser() — never getSession()
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/${locale}/login`);
  }

  const t = await getTranslations("roomTypes");

  const { items, hasNextPage, nextCursor } = await getRoomTypes({
    propertyId,
    userId: user.id,
    locale,
    cursor,
  });

  // Build pagination URLs.
  // Prev: use the ?prev param (set by Next link on previous page), or absent on first page.
  // Next: pass current cursor as ?prev so going back from next page returns here.
  const prevHref = prev
    ? `/${locale}/properties/${propertyId}/room-types?cursor=${prev}`
    : null;

  const nextHref = hasNextPage && nextCursor
    ? `/${locale}/properties/${propertyId}/room-types?cursor=${nextCursor}&prev=${cursor ?? ""}`
    : null;

  const addRoomTypeHref = `/${locale}/properties/${propertyId}/room-types/new`;

  return (
    <div className="max-w-3xl mx-auto">
      {/* Page header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{t("title")}</h1>
        <Link
          href={addRoomTypeHref}
          className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
        >
          + {t("addRoomType")}
        </Link>
      </div>

      {/* Empty state */}
      {items.length === 0 && (
        <div className="text-center py-16">
          <div className="text-5xl mb-4" aria-hidden="true">🏨</div>
          <h2 className="text-lg font-semibold text-gray-900 mb-1">{t("empty.heading")}</h2>
          <p className="text-sm text-gray-500 mb-6">{t("empty.description")}</p>
          <Link
            href={addRoomTypeHref}
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            + {t("addRoomType")}
          </Link>
        </div>
      )}

      {/* Room type list */}
      {items.length > 0 && (
        <>
          <div className="space-y-3">
            {items.map((item) => (
              <RoomTypeCard
                key={item.id}
                item={item}
                propertyId={propertyId}
                locale={locale}
              />
            ))}
          </div>

          {/* Pagination */}
          {(prevHref || nextHref) && (
            <div className="flex items-center justify-center gap-4 mt-8">
              {prevHref ? (
                <Link
                  href={prevHref}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  ← {t("pagination.previous")}
                </Link>
              ) : (
                <span className="px-4 py-2 text-sm font-medium text-gray-300 border border-gray-200 rounded-lg cursor-not-allowed">
                  ← {t("pagination.previous")}
                </span>
              )}

              {nextHref ? (
                <Link
                  href={nextHref}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  {t("pagination.next")} →
                </Link>
              ) : (
                <span className="px-4 py-2 text-sm font-medium text-gray-300 border border-gray-200 rounded-lg cursor-not-allowed">
                  {t("pagination.next")} →
                </span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add "app/[locale]/(host)/properties/[id]/room-types/page.tsx"
git commit -m "feat(host): add room type list page with cursor pagination"
```

---

## Task 6: Update module public API

**Files:**

- Modify: `src/modules/host/index.ts`

- [ ] **Step 1: Export the new query and component**

Open `src/modules/host/index.ts`. The current content is:

```typescript
export { becomeHost } from "./actions/become-host";
export { BecomeHostForm } from "./components/BecomeHostForm";
export type { BecomeHostInput } from "./validators/become-host";
```

Replace with:

```typescript
export { becomeHost } from "./actions/become-host";
export { BecomeHostForm } from "./components/BecomeHostForm";
export type { BecomeHostInput } from "./validators/become-host";

export { getRoomTypes } from "./queries/get-room-types";
export type { RoomTypeListItem, GetRoomTypesResult } from "./queries/get-room-types";
export { RoomTypeCard } from "./components/RoomTypeCard";
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/index.ts
git commit -m "feat(host): export getRoomTypes and RoomTypeCard from module index"
```

---

## Task 7: Verify build passes

- [ ] **Step 1: Run full test suite**

```bash
pnpm test
```

Expected: all tests pass (including the 8 new tests from Task 2).

- [ ] **Step 2: Run production build**

```bash
pnpm build
```

Expected: Build completes with no TypeScript errors or missing i18n key warnings. Look for the route `[locale]/(host)/properties/[id]/room-types` in the build output.

- [ ] **Step 3: If build fails, common fixes**

| Error                               | Fix                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------- |
| `Type error: JSX.Element` not found | Add `import type { JSX } from "react"` to the affected file                     |
| `Module not found: @/modules/host`  | Ensure `src/modules/host/index.ts` exports match the import names               |
| `Missing i18n key 'roomTypes.xxx'`  | Verify both `en.json` and `th.json` have the full `roomTypes` block from Task 1 |
| `Cannot find module '…/room-type'`  | Verify import paths in `get-room-types.ts` match actual schema file names       |

- [ ] **Step 4: Final commit (if any fixes were needed)**

```bash
git add -p   # stage only changed files
git commit -m "fix(host): resolve build issues in room type list"
```

---

## Acceptance Checklist

Before raising a PR, verify all items are met:

- [ ] Only shows room types for properties owned by the logged-in host (ownership chain JOIN)
- [ ] Displays `nightly_rate` if pricing exists; shows "Price not set" placeholder if not
- [ ] Renders grey `<div>` placeholder when room type has no photo (no broken `<img>`)
- [ ] Empty state rendered when no room types exist for the property
- [ ] Cursor-based pagination with page size 20
- [ ] Skeleton loading state shown during navigation via `loading.tsx`
- [ ] "Add Room Type" and "Edit" links present and pointing to correct URLs
- [ ] All visible strings come from i18n keys — no hardcoded English or Thai text
- [ ] `pnpm test` passes (8 tests)
- [ ] `pnpm build` passes
