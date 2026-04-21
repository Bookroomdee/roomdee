# Property List Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the host property list page showing all properties owned by the logged-in host, with cover photo, name, type, status badge, cursor-based pagination, and proper empty state.

**Architecture:** A Drizzle query (`getHostProperties`) performs a single JOIN across `properties → hostProfiles → propertyTranslations → propertyPhotos` — no N+1. Ownership is enforced by INNER JOIN through `hostProfiles.userId = userId` (IDOR prevention). A `PropertyCard` Server Component renders each item. The page is a Next.js App Router Server Component that reads `searchParams.cursor` for pagination.

**Tech Stack:** Drizzle ORM, Next.js 16 App Router (Server Components), next-intl, Tailwind CSS, Supabase Auth, Vitest

---

## File Map

| Action | Path                                                     | Responsibility                                                                                |
| ------ | -------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Modify | `messages/en.json`                                       | Add `propertyList` i18n namespace                                                             |
| Modify | `messages/th.json`                                       | Add `propertyList` i18n namespace (Thai)                                                      |
| Create | `src/modules/host/__tests__/get-host-properties.test.ts` | Unit tests: cursor codec, pagination, null fallbacks, malformed cursor                        |
| Create | `src/modules/host/queries/get-host-properties.ts`        | Drizzle query with IDOR-safe JOIN + cursor pagination                                         |
| Create | `src/modules/host/components/PropertyCard.tsx`           | Card UI: photo, name fallback, type, status badge                                             |
| Create | `app/[locale]/(host)/properties/page.tsx`                | Page: auth guard, query call, list + empty state                                              |
| Create | `app/[locale]/(host)/properties/new/page.tsx`            | Stub page — satisfies Next.js 16 typed-route validator until feat/create-property-form merges |
| Modify | `src/modules/host/index.ts`                              | Export new query, types, component                                                            |
| Modify | `next.config.ts`                                         | Broaden Supabase image pathname to cover `authenticated/` and direct bucket paths             |

---

## Task 1: Add i18n translation keys

**Files:**

- Modify: `messages/en.json`
- Modify: `messages/th.json`

- [ ] **Step 1: Add `propertyList` namespace to `messages/en.json`**

Open `messages/en.json`. Add the following as a new top-level key after the existing `"roomTypes"` block (before the final closing `}`):

```json
"propertyList": {
  "title": "My Properties",
  "createProperty": "+ Create Property",
  "edit": "Edit",
  "untitledProperty": "Untitled Property",
  "noPhoto": "No photo",
  "empty": {
    "heading": "No properties yet",
    "description": "Create your first property to start accepting bookings."
  },
  "status": {
    "draft": "Draft",
    "pending_review": "Pending Review",
    "active": "Active",
    "suspended": "Suspended",
    "archived": "Archived"
  },
  "type": {
    "hotel": "Hotel",
    "resort": "Resort",
    "condo": "Condo",
    "rental_house": "Rental House"
  },
  "pagination": {
    "next": "Next"
  }
}
```

- [ ] **Step 2: Add `propertyList` namespace to `messages/th.json`**

Open `messages/th.json`. Add the following as a new top-level key after the existing `"roomTypes"` block (before the final closing `}`):

```json
"propertyList": {
  "title": "ที่พักของฉัน",
  "createProperty": "+ สร้างที่พัก",
  "edit": "แก้ไข",
  "untitledProperty": "ที่พักไม่มีชื่อ",
  "noPhoto": "ไม่มีรูป",
  "empty": {
    "heading": "ยังไม่มีที่พัก",
    "description": "สร้างที่พักแรกของคุณเพื่อเริ่มรับการจอง"
  },
  "status": {
    "draft": "ฉบับร่าง",
    "pending_review": "รอการตรวจสอบ",
    "active": "เปิดรับจอง",
    "suspended": "ระงับชั่วคราว",
    "archived": "เก็บถาวร"
  },
  "type": {
    "hotel": "โรงแรม",
    "resort": "รีสอร์ท",
    "condo": "คอนโด",
    "rental_house": "บ้านเช่า"
  },
  "pagination": {
    "next": "ถัดไป"
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add messages/en.json messages/th.json
git commit -m "feat: add propertyList i18n namespace (en + th)"
```

---

## Task 2: Implement getHostProperties query (TDD)

**Files:**

- Test: `src/modules/host/__tests__/get-host-properties.test.ts`
- Create: `src/modules/host/queries/get-host-properties.ts`

- [ ] **Step 1: Write the failing test**

Create `src/modules/host/__tests__/get-host-properties.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockLimit, mockSelect } = vi.hoisted(() => {
  const mockLimit = vi.fn();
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

import { encodeCursor, decodeCursor, getHostProperties } from "../queries/get-host-properties";

describe("encodeCursor / decodeCursor", () => {
  it("round-trips a valid cursor", () => {
    const date = new Date("2026-04-20T10:00:00.000Z");
    const cursor = encodeCursor(date, "prop-abc-123");
    const decoded = decodeCursor(cursor);
    expect(decoded).toEqual({ createdAt: date, id: "prop-abc-123" });
  });

  it("returns null for an invalid cursor string", () => {
    expect(decodeCursor("not-valid!!")).toBeNull();
  });

  it("returns null when cursor is missing the pipe separator", () => {
    const bad = Buffer.from("noseparator").toString("base64url");
    expect(decodeCursor(bad)).toBeNull();
  });

  it("returns null when createdAt part is not a valid date", () => {
    const bad = Buffer.from("not-a-date|uuid-here").toString("base64url");
    expect(decodeCursor(bad)).toBeNull();
  });
});

describe("getHostProperties", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns empty result when DB returns no rows", async () => {
    mockLimit.mockResolvedValue([]);
    const result = await getHostProperties({ userId: "user-1", locale: "en" });
    expect(result.items).toHaveLength(0);
    expect(result.hasNextPage).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it("returns all items when rows count <= pageSize", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    const fakeRows = Array.from({ length: 5 }, (_, i) => ({
      id: `prop-${i}`,
      name: `Property ${i}`,
      type: "hotel" as const,
      status: "active" as const,
      thumbnailUrl: null,
      createdAt: now,
    }));
    mockLimit.mockResolvedValue(fakeRows);
    const result = await getHostProperties({ userId: "user-1", locale: "en" });
    expect(result.items).toHaveLength(5);
    expect(result.hasNextPage).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it("sets hasNextPage and nextCursor when DB returns pageSize + 1 rows", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    const fakeRows = Array.from({ length: 21 }, (_, i) => ({
      id: `prop-${i}`,
      name: `Property ${i}`,
      type: "condo" as const,
      status: "draft" as const,
      thumbnailUrl: "https://example.supabase.co/photo.webp",
      createdAt: now,
    }));
    mockLimit.mockResolvedValue(fakeRows);
    const result = await getHostProperties({ userId: "user-1", locale: "en" });
    expect(result.items).toHaveLength(20);
    expect(result.hasNextPage).toBe(true);
    expect(result.nextCursor).not.toBeNull();
  });

  it("returns null name when translation row is missing for the requested locale", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    mockLimit.mockResolvedValue([
      {
        id: "prop-no-trans",
        name: null,
        type: "hotel",
        status: "draft",
        thumbnailUrl: null,
        createdAt: now,
      },
    ]);
    const result = await getHostProperties({ userId: "user-1", locale: "en" });
    expect(result.items[0].name).toBeNull();
  });

  it("returns null thumbnailUrl when no photos exist for the property", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    mockLimit.mockResolvedValue([
      {
        id: "prop-no-photo",
        name: "My Resort",
        type: "resort",
        status: "pending_review",
        thumbnailUrl: null,
        createdAt: now,
      },
    ]);
    const result = await getHostProperties({ userId: "user-1", locale: "en" });
    expect(result.items[0].thumbnailUrl).toBeNull();
  });

  it("respects a custom pageSize", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    const fakeRows = Array.from({ length: 6 }, (_, i) => ({
      id: `prop-${i}`,
      name: `Property ${i}`,
      type: "hotel" as const,
      status: "active" as const,
      thumbnailUrl: null,
      createdAt: now,
    }));
    mockLimit.mockResolvedValue(fakeRows);
    const result = await getHostProperties({ userId: "user-1", locale: "en", pageSize: 5 });
    expect(result.items).toHaveLength(5);
    expect(result.hasNextPage).toBe(true);
  });

  it("treats a malformed cursor as first page (graceful fallback)", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    mockLimit.mockResolvedValue([
      {
        id: "prop-0",
        name: "Property 0",
        type: "hotel" as const,
        status: "active" as const,
        thumbnailUrl: null,
        createdAt: now,
      },
    ]);
    const result = await getHostProperties({ userId: "user-1", locale: "en", cursor: "INVALID!!" });
    expect(result.items).toHaveLength(1);
    expect(result.hasNextPage).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
pnpm test src/modules/host/__tests__/get-host-properties.test.ts
```

Expected: FAIL — `Cannot find module '../queries/get-host-properties'`

- [ ] **Step 3: Create the query implementation**

Create `src/modules/host/queries/get-host-properties.ts`:

```typescript
import { desc, asc, lt, gt, and, eq, or } from "drizzle-orm";
import { db } from "@/shared/db";
import { properties, propertyTranslations, propertyPhotos } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import type { Locale, PropertyStatus, PropertyType } from "@/shared/types";

const DEFAULT_PAGE_SIZE = 20;

export type PropertyListItem = {
  id: string;
  name: string | null; // null when no translation row exists for this locale
  type: PropertyType;
  status: PropertyStatus;
  thumbnailUrl: string | null; // null when no photos uploaded yet
  createdAt: Date;
};

export type GetHostPropertiesResult = {
  items: PropertyListItem[];
  hasNextPage: boolean;
  nextCursor: string | null;
  // Prev navigation omitted — use browser Back.
  // A full cursor stack would be needed for reliable multi-page backward nav.
};

// Separator is "|" (pipe) to avoid collision with ISO date colons.
export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString("base64url");
}

export function decodeCursor(cursor: string): { createdAt: Date; id: string } | null {
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf-8");
    const pipeIdx = decoded.indexOf("|");
    if (pipeIdx === -1) return null;
    const createdAtStr = decoded.slice(0, pipeIdx);
    const id = decoded.slice(pipeIdx + 1);
    const createdAt = new Date(createdAtStr);
    if (isNaN(createdAt.getTime()) || !id.trim()) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

export async function getHostProperties(input: {
  userId: string;
  locale: Locale;
  cursor?: string;
  pageSize?: number;
}): Promise<GetHostPropertiesResult> {
  const pageSize = input.pageSize ?? DEFAULT_PAGE_SIZE;
  const limit = pageSize + 1;

  const decoded = input.cursor ? decodeCursor(input.cursor) : null;

  // Sort: createdAt DESC, id ASC — UUID v4 tiebreaker must be ASC so gt/lt align with sort direction.
  // next page = items with earlier createdAt, OR same createdAt with lexicographically GREATER id (ASC tiebreaker).
  const cursorCondition = decoded
    ? or(
        lt(properties.createdAt, decoded.createdAt),
        and(eq(properties.createdAt, decoded.createdAt), gt(properties.id, decoded.id))
      )
    : undefined;

  const rows = await db
    .select({
      id: properties.id,
      name: propertyTranslations.name,
      type: properties.type,
      status: properties.status,
      thumbnailUrl: propertyPhotos.thumbnailUrl,
      createdAt: properties.createdAt,
    })
    .from(properties)
    // IDOR-safe ownership chain: only this user's properties are returned.
    // Never query by hostId alone — always verify hostProfiles.userId = authenticated user.
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, input.userId))
    )
    // LEFT JOIN: properties without a translation in this locale still appear (name = null).
    .leftJoin(
      propertyTranslations,
      and(
        eq(propertyTranslations.propertyId, properties.id),
        eq(propertyTranslations.locale, input.locale)
      )
    )
    // LEFT JOIN sortOrder = 0: picks the cover photo only — one row per property, no N+1.
    // Properties with no photos still appear (thumbnailUrl = null).
    .leftJoin(
      propertyPhotos,
      and(eq(propertyPhotos.propertyId, properties.id), eq(propertyPhotos.sortOrder, 0))
    )
    .where(cursorCondition)
    .orderBy(desc(properties.createdAt), asc(properties.id))
    .limit(limit);

  const hasNextPage = rows.length > pageSize;
  // Explicit annotation so TypeScript verifies the shape — avoids silent `as` casts.
  const items: PropertyListItem[] = hasNextPage ? rows.slice(0, -1) : rows;
  const lastItem = items[items.length - 1];

  return {
    items,
    hasNextPage,
    nextCursor: hasNextPage && lastItem ? encodeCursor(lastItem.createdAt, lastItem.id) : null,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
pnpm test src/modules/host/__tests__/get-host-properties.test.ts
```

Expected: All 11 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/host/__tests__/get-host-properties.test.ts src/modules/host/queries/get-host-properties.ts
git commit -m "feat: add getHostProperties query with cursor pagination and IDOR-safe ownership JOIN"
```

---

## Task 3: Implement PropertyCard component

**Files:**

- Create: `src/modules/host/components/PropertyCard.tsx`

- [ ] **Step 1: Create PropertyCard**

Create `src/modules/host/components/PropertyCard.tsx`:

```tsx
import Image from "next/image";
import { Link } from "@/shared/lib/i18n/routing";
import { getTranslations } from "next-intl/server";
import type { PropertyStatus } from "@/shared/types";
import type { PropertyListItem } from "../queries/get-host-properties";

type PropertyCardProps = {
  item: PropertyListItem;
};

// Tailwind classes for each status badge — defined as a Record to ensure all 5 statuses are covered.
const STATUS_STYLES: Record<PropertyStatus, string> = {
  draft: "bg-gray-100 text-gray-600",
  pending_review: "bg-amber-100 text-amber-700",
  active: "bg-green-100 text-green-700",
  suspended: "bg-red-100 text-red-700",
  archived: "bg-gray-200 text-gray-500",
};

export async function PropertyCard({ item }: PropertyCardProps) {
  const t = await getTranslations("propertyList");
  // Fallback when translation row is missing for the current locale
  const displayName = item.name ?? t("untitledProperty");

  return (
    <Link
      href={`/properties/${item.id}/edit`}
      className="flex gap-4 p-4 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
      aria-label={displayName}
    >
      {/* Cover photo — 96×96 px matching Booking.com/Agoda card thumbnail style */}
      <div className="relative w-24 h-24 flex-shrink-0 rounded overflow-hidden">
        {item.thumbnailUrl ? (
          <Image
            src={item.thumbnailUrl}
            alt={displayName}
            fill
            className="object-cover"
            sizes="96px"
          />
        ) : (
          // Explicit placeholder div — never render <Image> with a null src
          <div
            className="w-full h-full bg-gray-200 flex items-center justify-center"
            aria-hidden="true"
          >
            <span className="text-gray-400 text-xs text-center px-1">{t("noPhoto")}</span>
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <h3 className="font-semibold text-gray-900 truncate">{displayName}</h3>
        <p className="text-sm text-gray-500 mt-0.5">{t(`type.${item.type}`)}</p>
        <span
          className={`inline-block mt-2 px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLES[item.status]}`}
        >
          {t(`status.${item.status}`)}
        </span>
      </div>

      <span className="text-sm text-blue-600 flex-shrink-0 self-center" aria-hidden="true">
        {t("edit")} →
      </span>
    </Link>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/host/components/PropertyCard.tsx
git commit -m "feat: add PropertyCard component with cover photo, status badge, and fallback name"
```

---

## Task 4: Implement properties list page

**Files:**

- Create: `app/[locale]/(host)/properties/page.tsx`

- [ ] **Step 1: Create the page**

Create `app/[locale]/(host)/properties/page.tsx`:

```tsx
import type { Metadata } from "next";
import { redirect } from "@/shared/lib/i18n/routing";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { Link } from "@/shared/lib/i18n/routing";
import { createClient } from "@/shared/lib/supabase/server";
import { getHostProperties, PropertyCard } from "@/modules/host";
import { LOCALES } from "@/shared/types";

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ cursor?: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "propertyList" });
  return { title: t("title") };
}

export default async function PropertiesPage({ params, searchParams }: PageProps) {
  const { locale: rawLocale } = await params;
  const { cursor } = await searchParams;

  // Narrow locale to the literal union type — next-intl routing guarantees valid locales,
  // but Drizzle's typed column requires the narrowed type.
  const localeResult = z.enum(LOCALES).safeParse(rawLocale);
  if (!localeResult.success) redirect("/");
  const locale = localeResult.data;

  // Always use getUser() — never trust cookies directly for auth decisions.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const t = await getTranslations("propertyList");
  const { items, hasNextPage, nextCursor } = await getHostProperties({
    userId: user.id,
    locale,
    cursor,
  });

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{t("title")}</h1>
        <Link
          href="/properties/new"
          className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
        >
          {t("createProperty")}
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-5xl mb-4" aria-hidden="true">
            🏠
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-1">{t("empty.heading")}</h2>
          <p className="text-sm text-gray-500 mb-6">{t("empty.description")}</p>
          <Link
            href="/properties/new"
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            {t("createProperty")}
          </Link>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {items.map((item) => (
              <PropertyCard key={item.id} item={item} />
            ))}
          </div>

          {hasNextPage && nextCursor && (
            <div className="flex justify-center mt-8">
              <Link
                href={`/properties?cursor=${nextCursor}`}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
              >
                {t("pagination.next")} →
              </Link>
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
git add "app/[locale]/(host)/properties/page.tsx"
git commit -m "feat: add host property list page with auth guard, empty state, and cursor pagination"
```

---

## Task 4b: Create stub page for /properties/new

**Files:**

- Create: `app/[locale]/(host)/properties/new/page.tsx`

**Why this exists:** Next.js 16 typed-route validator requires every `href` referenced in JSX to have a corresponding `page.tsx`. The `+ Create Property` button links to `/properties/new`, but that page lives on the `feat/create-property-form` branch and hasn't merged yet. The stub satisfies the build check without shipping broken UI.

- [ ] **Step 1: Create the stub page**

Create `app/[locale]/(host)/properties/new/page.tsx`:

```tsx
// Stub page — replaced by the full create-property form when feat/create-property-form merges into SP3.
export default function CreatePropertyPage() {
  return null;
}
```

- [ ] **Step 2: Commit**

```bash
git add "app/[locale]/(host)/properties/new/page.tsx"
git commit -m "chore: add stub for /properties/new to unblock typed-route build check"
```

---

## Task 5: Update host module index.ts and final verification

**Files:**

- Modify: `src/modules/host/index.ts`

- [ ] **Step 1: Add new exports to `src/modules/host/index.ts`**

Open the file and add these three lines at the end:

```typescript
export { getHostProperties } from "./queries/get-host-properties";
export type { PropertyListItem, GetHostPropertiesResult } from "./queries/get-host-properties";
export { PropertyCard } from "./components/PropertyCard";
```

- [ ] **Step 2: Run the full test suite**

```bash
pnpm test
```

Expected: All tests PASS (including pre-existing tests for `get-room-types`)

- [ ] **Step 3: Run build check**

```bash
pnpm build
```

Expected: Build completes with zero TypeScript errors

- [ ] **Step 4: Commit**

```bash
git add src/modules/host/index.ts
git commit -m "feat: export getHostProperties and PropertyCard from host module"
```

---

## Task 6: Fix next/image Supabase hostname pattern

**Files:**

- Modify: `next.config.ts`

**Why:** The original `remotePatterns` allowed only `/storage/v1/object/public/**`, but Supabase Storage also serves images via `/storage/v1/object/authenticated/**` (RLS-protected buckets) and direct bucket paths like `/storage/v1/object/property-photos/**`. `next/image` throws a 500 for any unmatched pathname, crashing the page.

- [ ] **Step 1: Broaden the Supabase pathname pattern in `next.config.ts`**

Change both `*.supabase.co` and `*.supabase.in` entries:

```ts
// Before
pathname: "/storage/v1/object/public/**",

// After
pathname: "/storage/v1/object/**",
```

- [ ] **Step 2: Commit**

```bash
git add next.config.ts
git commit -m "fix: broaden Supabase image pathname to cover authenticated and bucket paths"
```

---

## Manual Acceptance Testing Checklist

After running `pnpm dev`, navigate to `http://localhost:3000/th/properties` (or `/en/properties`) as a logged-in host:

| #   | Check                          | Expected                                                                      |
| --- | ------------------------------ | ----------------------------------------------------------------------------- |
| 1   | Empty state (no properties)    | Shows 🏠 icon + "No properties yet" heading + "Create property" button        |
| 2   | Create button (header)         | Navigates to `/{locale}/properties/new` — locale prefix preserved             |
| 3   | Create button (empty state)    | Same as above                                                                 |
| 4   | Card with photo                | Shows thumbnail image (`object-cover` fills the 96×96 box)                    |
| 5   | Card without photo             | Shows gray placeholder `<div>` with "No photo" label — NOT a broken `<Image>` |
| 6   | Card with translation          | Shows property name                                                           |
| 7   | Card without translation       | Shows "Untitled Property" (EN) / "ที่พักไม่มีชื่อ" (TH)                       |
| 8   | Status badge: `draft`          | Gray badge                                                                    |
| 9   | Status badge: `pending_review` | Amber badge                                                                   |
| 10  | Status badge: `active`         | Green badge                                                                   |
| 11  | Status badge: `suspended`      | Red badge                                                                     |
| 12  | Status badge: `archived`       | Dark gray badge                                                               |
| 13  | Card click                     | Navigates to `/{locale}/properties/{id}/edit`                                 |
| 14  | Pagination (> 20 properties)   | "Next →" link appears; clicking loads the next page                           |
| 15  | Pagination (≤ 20 properties)   | No "Next" link rendered                                                       |
| 16  | Auth guard                     | Unauthenticated user is redirected to `/{locale}/login`                       |
| 17  | Locale switch (TH ↔ EN)        | All labels render in the correct language                                     |

---

## Post-Review Fixes (applied after code review)

> Issues found by senior code review — fixed before merge.

### Round 1 (self-review)

| #   | Severity | Fix                                                                                                                                                                                                                       |
| --- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Major    | **Cursor test gap** — exported `mockWhere` from `vi.hoisted` and added 2 tests: (a) no cursor → `where(undefined)`, (b) valid cursor → `where(mock.calls[0][0])`. Prevents silent removal of cursor condition from query. |
| 2   | Minor    | **Duplicate `aria-label`** — removed `aria-label={displayName}` from `<Link>` in `PropertyCard.tsx`; `<h3>` already provides the accessible name.                                                                         |
| 3   | Minor    | **Pagination link accessibility** — added `aria-label={t("pagination.nextLabel")}` to "Next →" link; added `pagination.nextLabel` key to `en.json` and `th.json`.                                                         |
| 4   | Minor    | **Tailwind canonical classes** — replaced `flex-shrink-0` → `shrink-0` in `PropertyCard.tsx` (Tailwind v3+ canonical form).                                                                                               |

### Round 2 (teammate PR review — @Witchaya-Dithiphan)

| #      | Severity | Fix                                                                                                                                                                                                               |
| ------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MAJ-01 | Major    | **No try/catch in getHostProperties** — wrapped DB query in try/catch; `logger.error({ err, userId, cursor })` on failure; returns `{ items: [], hasNextPage: false, nextCursor: null }` instead of throwing 500. |
| MAJ-02 | Major    | **next.config.ts pathname not broadened** — changed `/storage/v1/object/public/**` → `/storage/v1/object/**` (covers `authenticated/` paths for legacy DB records).                                               |
| MIN-01 | Minor    | **No authError check + no ?next= redirect** — destructure `error: authError` from `getUser()`; redirect to `/${locale}/login?next=/${locale}/properties` on error or missing user.                                |
| MIN-02 | Minor    | **DoS via long cursor** — added `if (cursor.length > 200) return null` guard in `decodeCursor`.                                                                                                                   |
| MIN-03 | Minor    | **aria-hidden on wrong element** — moved `aria-hidden="true"` from placeholder `<div>` to inner `<span>` so the div itself is accessible as a structural landmark.                                                |
| MIN-05 | Minor    | **Weak cursor condition assertion** — replaced `expect.anything()` with `mock.calls[0][0]` + `toBeDefined()` for a more intentional assertion.                                                                    |
| MIN-06 | Minor    | **Missing tests** — added: (a) cursor past last page → empty, (b) DB throws → graceful empty, (c) cursor length > 200 → null.                                                                                     |

### Round 2 — CI fix

| #   | Issue                        | Fix                                                                                                                                                                                                                                         |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **TypeScript build failure** | `redirect` from `@/shared/lib/i18n/routing` (next-intl v4) requires `{ href, locale }` object — not a plain string. Switched import to `next/navigation` (consistent with all layouts). Added explicit locale prefix to all redirect paths. |

---

## Security Review Notes

> Applied via security-reviewer and code-reviewer lenses.

| Layer                      | Check                                                                                             | Status |
| -------------------------- | ------------------------------------------------------------------------------------------------- | ------ |
| IDOR prevention            | `INNER JOIN hostProfiles WHERE userId = user.id` — no property can be queried by hostId alone     | ✅     |
| Auth check                 | `supabase.auth.getUser()` on every page render — never trusts client-sent user IDs                | ✅     |
| Cursor validation          | `decodeCursor()` returns `null` on malformed input — treated as first page, no crash or injection | ✅     |
| N+1 prevention             | Single JOIN query for all properties + translations + cover photo                                 | ✅     |
| i18n Link                  | `Link` from `@/shared/lib/i18n/routing` — never raw `next/link` which strips locale prefix        | ✅     |
| Null photo guard           | Renders `<div>` placeholder when `thumbnailUrl` is null — never passes null to `<Image>`          | ✅     |
| Unbounded query prevention | Cursor-based pagination with `DEFAULT_PAGE_SIZE = 20` and `LIMIT pageSize + 1`                    | ✅     |
