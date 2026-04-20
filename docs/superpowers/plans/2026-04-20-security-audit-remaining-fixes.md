# Security Audit Remaining Fixes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix 4 open bugs (FIND-004, FIND-005, FIND-007, FIND-008) from the 2026-04-20 security audit, fix broken existing tests caused by the FIND-001 schema change, and add 6 missing test cases.

**Architecture:** Pure bug fixes — no new files, no new features. Each task touches exactly one file. All fixes are additive (try/catch, ref pattern, cancellation flag) or subtractive (remove type cast hack, remove stale field from test fixture).

**Tech Stack:** Next.js 16 App Router, React 18, Leaflet, Vitest, Drizzle ORM, Zod

**Branch:** `feat/create-property-form` (continue on existing branch)

---

## File Map

| File                                                       | Change | Reason                                                                        |
| ---------------------------------------------------------- | ------ | ----------------------------------------------------------------------------- |
| `src/modules/host/components/steps/PhotoStep.tsx`          | Modify | FIND-004: add cancellation flag + fix `null as unknown as string` cast        |
| `src/modules/host/components/LocationPicker.tsx`           | Modify | FIND-005: decouple map init from `onChange` via ref                           |
| `src/modules/host/queries/get-amenities.ts`                | Modify | FIND-007: add try/catch so DB error returns `[]` instead of crashing          |
| `src/modules/host/components/PropertyForm.tsx`             | Modify | FIND-008: validate localStorage propertyId is a UUID before restoring         |
| `src/modules/host/__tests__/photo-actions.test.ts`         | Modify | Fix broken `savePropertyPhoto` tests (removed `url` field) + 3 new test cases |
| `src/modules/host/__tests__/create-property-draft.test.ts` | Modify | 2 new test cases: HOST_PROFILE_NOT_FOUND + transaction failure                |
| `src/modules/host/__tests__/get-amenities.test.ts`         | Modify | 1 new test case: DB error → returns `[]`                                      |

---

## Task 1: Fix PhotoStep — cancellation flag + clean up null cast (FIND-002 + FIND-004)

**Files:**

- Modify: `src/modules/host/components/steps/PhotoStep.tsx:40-65`

**Context:** Two problems in the same `useEffect`:

1. `setPropertyId(null as unknown as string)` — a type cast hack from when we fixed FIND-002. The prop type is now `(id: string | null) => void` so the cast is unnecessary.
2. No cancellation — if the user navigates step 5 → 4 → 5 quickly, two requests are in-flight and both call `onPhotosChange`. A boolean `cancelled` flag prevents the stale response from applying.

- [ ] **Step 1: Replace the useEffect in PhotoStep.tsx**

Open `src/modules/host/components/steps/PhotoStep.tsx` and replace lines 40–65 (the restore effect) with:

```tsx
useEffect(() => {
  if (!propertyId) return;
  let cancelled = false;

  getPropertyPhotos(propertyId).then((result) => {
    if (cancelled) return;
    if (!result.success) {
      if (result.error === "NOT_FOUND") setPropertyId(null);
      return;
    }
    if (result.photos.length === 0) return;
    type PhotoWithUrl = (typeof result.photos)[number] & { signedUrl: string };
    const restored: UploadedPhoto[] = result.photos
      .filter((p): p is PhotoWithUrl => p.signedUrl !== null)
      .map((p) => ({
        id: p.id,
        dbId: p.id,
        preview: p.signedUrl,
        status: "done" as const,
        storagePath: p.storagePath,
        url: p.url,
        sortOrder: p.sortOrder,
      }));
    onPhotosChange((prev) => (prev.length > 0 ? prev : restored));
  });

  return () => {
    cancelled = true;
  };
}, [propertyId, onPhotosChange]);
```

- [ ] **Step 2: Verify TypeScript compiles with no errors**

```bash
pnpm build 2>&1 | grep -E "error TS|PhotoStep"
```

Expected: no TypeScript errors for PhotoStep.tsx

- [ ] **Step 3: Commit**

```bash
git add src/modules/host/components/steps/PhotoStep.tsx
git commit -m "fix(host): add cancellation flag to getPropertyPhotos + clean up null cast (FIND-002/FIND-004)"
```

---

## Task 2: Fix LocationPicker — decouple map init from onChange (FIND-005)

**Files:**

- Modify: `src/modules/host/components/LocationPicker.tsx`

**Context:** `useEffect([onChange])` causes the Leaflet map to be destroyed and recreated every time the `onChange` prop reference changes. Currently safe because the parent uses `useCallback`, but fragile — any parent refactor breaks this silently (the host loses their selected location with no error).

The fix: store `onChange` in a ref (always up-to-date, but stable identity), and change the map init effect's deps to `[]` so it runs exactly once.

- [ ] **Step 1: Replace LocationPicker.tsx with the fixed version**

Replace the entire file content:

```tsx
"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import L from "leaflet";

// Turbopack does not return StaticImageData from node_modules PNG imports at runtime.
// Copy marker PNGs to public/leaflet/ and reference as static URL strings instead.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: "/leaflet/marker-icon.png",
  iconRetinaUrl: "/leaflet/marker-icon-2x.png",
  shadowUrl: "/leaflet/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

type Props = {
  latitude: number | null;
  longitude: number | null;
  onChange: (lat: number, lng: number) => void;
};

export function LocationPicker({ latitude, longitude, onChange }: Props) {
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletMap = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  // Always holds the latest onChange — map click handler reads from ref so we never
  // need onChange in the map init effect's deps (which would teardown/recreate the map).
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    if (!mapRef.current || leafletMap.current) return;

    const DEFAULT_CENTER: [number, number] = [13.7563, 100.5018]; // Bangkok
    const map = L.map(mapRef.current).setView(DEFAULT_CENTER, 11);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
    }).addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        markerRef.current = L.marker([lat, lng]).addTo(map);
      }
      onChangeRef.current(parseFloat(lat.toFixed(6)), parseFloat(lng.toFixed(6)));
    });

    leafletMap.current = map;
    return () => {
      map.remove();
      leafletMap.current = null;
      markerRef.current = null;
    };
  }, []); // deps=[] — map init runs once; onChange decoupled via onChangeRef

  // Sync marker when lat/lng controlled externally (e.g. from manual input fields)
  useEffect(() => {
    if (!leafletMap.current || latitude === null || longitude === null) return;
    if (markerRef.current) {
      markerRef.current.setLatLng([latitude, longitude]);
    } else {
      markerRef.current = L.marker([latitude, longitude]).addTo(leafletMap.current);
    }
    leafletMap.current.setView([latitude, longitude], leafletMap.current.getZoom());
  }, [latitude, longitude]);

  return <div ref={mapRef} style={{ height: "350px", width: "100%", borderRadius: "8px" }} />;
}
```

- [ ] **Step 2: Verify TypeScript compiles with no errors**

```bash
pnpm build 2>&1 | grep -E "error TS|LocationPicker"
```

Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add src/modules/host/components/LocationPicker.tsx
git commit -m "fix(host): decouple LocationPicker map init from onChange via ref (FIND-005)"
```

---

## Task 3: Fix getAmenities — add try/catch (FIND-007)

**Files:**

- Modify: `src/modules/host/queries/get-amenities.ts`

**Context:** `getAmenities` is called in a Next.js server component page. If the DB is down, the function throws unhandled, triggering Next.js's error boundary and showing an error page to the host. A try/catch returns `[]` gracefully instead — the amenities step renders empty, and the host can still proceed.

- [ ] **Step 1: Wrap the DB calls in try/catch**

Replace the entire file:

```ts
import { eq, and, count as countFn } from "drizzle-orm";
import { db } from "@/shared/db";
import { amenities, amenityTranslations } from "@/shared/db/schema/property";
import { logger } from "@/shared/lib/logger";
import type { Locale } from "@/shared/types";

export type AmenityWithTranslation = {
  id: string;
  slug: string;
  icon: string;
  name: string;
};

export async function getAmenities(locale: Locale): Promise<AmenityWithTranslation[]> {
  try {
    const rows = await db
      .select({
        id: amenities.id,
        slug: amenities.slug,
        icon: amenities.icon,
        name: amenityTranslations.name,
      })
      .from(amenities)
      .innerJoin(
        amenityTranslations,
        and(eq(amenityTranslations.amenityId, amenities.id), eq(amenityTranslations.locale, locale))
      )
      .orderBy(amenities.slug);

    // Warn when innerJoin drops amenities that lack a translation for this locale — fix at seed time
    const [total] = await db.select({ count: countFn() }).from(amenities);
    if (rows.length < Number(total?.count ?? 0)) {
      logger.warn(
        { locale, returned: rows.length, total: Number(total?.count ?? 0) },
        "getAmenities: some amenities have no translation for this locale — check seed data"
      );
    }

    return rows;
  } catch (err) {
    logger.error({ err, locale }, "getAmenities: DB query failed");
    return [];
  }
}
```

- [ ] **Step 2: Run the existing get-amenities tests to confirm nothing broke**

```bash
pnpm test src/modules/host/__tests__/get-amenities.test.ts
```

Expected: 3 tests pass

- [ ] **Step 3: Commit**

```bash
git add src/modules/host/queries/get-amenities.ts
git commit -m "fix(host): add try/catch to getAmenities — DB error returns [] instead of crashing (FIND-007)"
```

---

## Task 4: Fix PropertyForm — validate localStorage propertyId as UUID (FIND-008)

**Files:**

- Modify: `src/modules/host/components/PropertyForm.tsx:102-111`

**Context:** `savedPropertyId as string` bypasses TypeScript safety. If localStorage is tampered (devtools), `propertyId` could be set to a non-string value. All server actions validate it downstream as UUID, so there's no security impact — but we should validate it here too for type safety and to fail fast.

- [ ] **Step 1: Add Zod import and replace the restore line**

In `src/modules/host/components/PropertyForm.tsx`, add `z` to the import at the top of the file. There should already be a Zod import for `UploadedPhoto` types — if not, add:

```ts
import { z } from "zod";
```

Then find the localStorage restore block (around line 102–111) and replace the `if (savedPropertyId)` line:

```ts
// Before:
if (savedPropertyId) setPropertyId(savedPropertyId as string);

// After:
if (typeof savedPropertyId === "string" && z.string().uuid().safeParse(savedPropertyId).success) {
  setPropertyId(savedPropertyId);
}
```

- [ ] **Step 2: Verify TypeScript compiles with no errors**

```bash
pnpm build 2>&1 | grep -E "error TS|PropertyForm"
```

Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add src/modules/host/components/PropertyForm.tsx
git commit -m "fix(host): validate localStorage propertyId is UUID before restoring (FIND-008)"
```

---

## Task 5: Fix broken savePropertyPhoto tests (url removed from schema)

**Files:**

- Modify: `src/modules/host/__tests__/photo-actions.test.ts`

**Context:** Task 1 of the previous round (FIND-001 fix) removed `url` from `savePropertyPhotoSchema` and from the action's input type. The existing tests have `VALID_INPUT` that still includes `url: "https://example.com/photo.jpg"`, and the INVALID_INPUT test sends `url: "not-url"`. These tests now pass a field that the schema ignores — the INVALID_INPUT test in particular would fail to detect the `url` validation that no longer exists.

- [ ] **Step 1: Update VALID_INPUT — remove url field**

In `src/modules/host/__tests__/photo-actions.test.ts`, find the `savePropertyPhoto` describe block and update `VALID_INPUT`:

```ts
// Before:
const VALID_INPUT = {
  propertyId: PROPERTY_ID,
  storagePath: VALID_STORAGE_PATH,
  url: "https://example.com/photo.jpg",
  sortOrder: 0,
};

// After:
const VALID_INPUT = {
  propertyId: PROPERTY_ID,
  storagePath: VALID_STORAGE_PATH,
  sortOrder: 0,
};
```

- [ ] **Step 2: Update the INVALID_INPUT test — remove url field**

Find the test `"returns INVALID_INPUT on bad input"` and update the call:

```ts
// Before:
const result = await savePropertyPhoto({
  propertyId: "bad",
  storagePath: "",
  url: "not-url",
  sortOrder: -1,
});

// After:
const result = await savePropertyPhoto({
  propertyId: "bad",
  storagePath: "",
  sortOrder: -1,
});
```

- [ ] **Step 3: Update the "returns success" test — remove url from assertion context**

The success test calls `savePropertyPhoto(VALID_INPUT)` which already has `url` removed from step 1. No additional changes needed for the success test.

- [ ] **Step 4: Run savePropertyPhoto tests**

```bash
pnpm test src/modules/host/__tests__/photo-actions.test.ts 2>&1 | grep -E "PASS|FAIL|savePropertyPhoto"
```

Expected: all `savePropertyPhoto` tests pass

- [ ] **Step 5: Commit**

```bash
git add src/modules/host/__tests__/photo-actions.test.ts
git commit -m "test(host): remove url field from savePropertyPhoto test fixtures (schema no longer accepts it)"
```

---

## Task 6: Add missing tests — createPropertyDraft

**Files:**

- Modify: `src/modules/host/__tests__/create-property-draft.test.ts`

**Context:** Two branches in `createPropertyDraft` have no test coverage:

1. `getHostProfileOrThrow` throws `HOST_PROFILE_NOT_FOUND` (guest user with no host profile)
2. `db.transaction` throws (DB timeout/failure → returns `DRAFT_FAILED`)

- [ ] **Step 1: Add HOST_PROFILE_NOT_FOUND test**

Inside the `describe("createPropertyDraft")` block, after the existing `"returns error when not authenticated"` test, add:

```ts
it("returns HOST_PROFILE_NOT_FOUND when user has no host profile", async () => {
  vi.mocked(createClient).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }) },
  } as any);
  // getHostProfileOrThrow uses db.select — empty result triggers throw
  vi.mocked(db.select).mockReturnValue({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue([]),
    }),
  } as any);

  const result = await createPropertyDraft(VALID_INPUT);
  expect(result).toMatchObject({
    success: false,
    fieldErrors: { _root: ["HOST_PROFILE_NOT_FOUND"] },
  });
});
```

- [ ] **Step 2: Add DB transaction failure test**

After the HOST_PROFILE_NOT_FOUND test, add:

```ts
it("returns DRAFT_FAILED when db.transaction throws", async () => {
  vi.mocked(createClient).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }) },
  } as any);
  // getHostProfileOrThrow succeeds — returns host profile
  vi.mocked(db.select).mockReturnValue({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue([{ id: "host-1" }]),
    }),
  } as any);
  // Transaction itself fails
  vi.mocked(db.transaction).mockRejectedValue(new Error("DB timeout"));

  const result = await createPropertyDraft(VALID_INPUT);
  expect(result).toMatchObject({
    success: false,
    fieldErrors: { _root: ["DRAFT_FAILED"] },
  });
});
```

- [ ] **Step 3: Run createPropertyDraft tests**

```bash
pnpm test src/modules/host/__tests__/create-property-draft.test.ts
```

Expected: 6 tests pass (4 existing + 2 new)

- [ ] **Step 4: Commit**

```bash
git add src/modules/host/__tests__/create-property-draft.test.ts
git commit -m "test(host): add HOST_PROFILE_NOT_FOUND + transaction failure cases for createPropertyDraft"
```

---

## Task 7: Add missing tests — photo-actions (3 cases)

**Files:**

- Modify: `src/modules/host/__tests__/photo-actions.test.ts`

**Context:** Three error branches in photo actions have no test coverage:

1. `savePropertyPhoto` — `db.insert().returning()` returns `[]` (INSERT_FAILED path, line 73–79 in save-property-photo.ts)
2. `getPropertyPhotoSignedUrl` — ownership `db.select` throws (DB_ERROR path, lines 66–72)
3. `getPropertyPhotos` — photos fetch `db.select` throws after ownership succeeds (DB_ERROR path, lines 64–67)

- [ ] **Step 1: Add INSERT_FAILED test to savePropertyPhoto describe block**

After the existing `"returns DB_INSERT_FAILED when DB insert throws"` test, add:

```ts
it("returns INSERT_FAILED when db.insert returns empty array", async () => {
  mockAuth();
  mockOwnership(true);
  vi.mocked(db.insert).mockReturnValue({
    values: vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue([]), // empty array → no row inserted
    }),
  } as any);

  const result = await savePropertyPhoto(VALID_INPUT);
  expect(result).toEqual({ success: false, error: "INSERT_FAILED" });
});
```

- [ ] **Step 2: Add DB_ERROR test to getPropertyPhotoSignedUrl describe block**

After the existing `"returns PROPERTY_NOT_FOUND when property does not belong to host"` test, add:

```ts
it("returns DB_ERROR when ownership check throws", async () => {
  mockAuth();
  vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
  vi.mocked(db.select).mockReturnValue({
    from: vi.fn().mockReturnValue({
      innerJoin: vi.fn().mockReturnValue({
        where: vi.fn().mockRejectedValue(new Error("DB timeout")),
      }),
    }),
  } as any);

  const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
  expect(result).toEqual({ success: false, error: "DB_ERROR" });
});
```

- [ ] **Step 3: Add DB_ERROR test to getPropertyPhotos describe block**

After the existing `"returns NOT_FOUND when property does not belong to host"` test, add:

```ts
it("returns DB_ERROR when photos fetch throws after ownership succeeds", async () => {
  mockAuthForGetPhotos();
  vi.mocked(db.select)
    // First call: ownership check succeeds
    .mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([{ id: PROPERTY_ID }]),
        }),
      }),
    } as any)
    // Second call: photos fetch throws
    .mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          orderBy: vi.fn().mockRejectedValue(new Error("DB timeout")),
        }),
      }),
    } as any);

  const result = await getPropertyPhotos(PROPERTY_ID);
  expect(result).toEqual({ success: false, error: "DB_ERROR" });
});
```

- [ ] **Step 4: Run all photo-actions tests**

```bash
pnpm test src/modules/host/__tests__/photo-actions.test.ts
```

Expected: all tests pass (existing + 3 new)

- [ ] **Step 5: Commit**

```bash
git add src/modules/host/__tests__/photo-actions.test.ts
git commit -m "test(host): add INSERT_FAILED + DB_ERROR coverage for savePropertyPhoto, getPropertyPhotoSignedUrl, getPropertyPhotos"
```

---

## Task 8: Add missing test — getAmenities DB error

**Files:**

- Modify: `src/modules/host/__tests__/get-amenities.test.ts`

**Context:** Task 3 of this plan added a try/catch to `getAmenities`. The new error branch (DB throws → returns `[]` + `logger.error`) has no test coverage yet.

- [ ] **Step 1: Add the DB error test**

Inside the `describe("getAmenities")` block, after the last existing test, add:

```ts
it("returns empty array and logs error when DB query throws", async () => {
  vi.mocked(db.select).mockReturnValue({
    from: vi.fn().mockReturnValue({
      innerJoin: vi.fn().mockReturnValue({
        orderBy: vi.fn().mockRejectedValue(new Error("DB timeout")),
      }),
    }),
  } as any);

  const result = await getAmenities("en");
  expect(result).toEqual([]);
  expect(logger.error).toHaveBeenCalledOnce();
});
```

- [ ] **Step 2: Run all get-amenities tests**

```bash
pnpm test src/modules/host/__tests__/get-amenities.test.ts
```

Expected: 4 tests pass (3 existing + 1 new)

- [ ] **Step 3: Run the full test suite to confirm nothing regressed**

```bash
pnpm test
```

Expected: all tests pass

- [ ] **Step 4: Commit**

```bash
git add src/modules/host/__tests__/get-amenities.test.ts
git commit -m "test(host): add DB error coverage for getAmenities"
```

---

## Self-Review

**Spec coverage check:**

- FIND-004 (AbortController) → Task 1 ✅
- FIND-005 (LocationPicker onChange) → Task 2 ✅
- FIND-007 (getAmenities try/catch) → Task 3 ✅
- FIND-008 (localStorage UUID validation) → Task 4 ✅
- Broken savePropertyPhoto tests → Task 5 ✅
- Missing createPropertyDraft tests (2) → Task 6 ✅
- Missing photo-actions tests (3) → Task 7 ✅
- Missing getAmenities error test → Task 8 ✅

**No placeholders:** All steps contain complete code. ✅

**Type consistency:**

- `setPropertyId(null)` — prop is typed as `(id: string | null) => void` after FIND-002 fix ✅
- `VALID_INPUT` in Task 5 matches updated `savePropertyPhotoSchema` (no `url`) ✅
- `mockOwnership` helper in photo-actions.test.ts matches the inner join chain used in `savePropertyPhoto` ✅
