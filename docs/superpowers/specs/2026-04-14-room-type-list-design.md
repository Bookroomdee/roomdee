# Room Type List Page — Design Spec

**Issue:** [#30](https://github.com/Bookroomdee/roomdee/issues/30)
**Date:** 2026-04-14
**Branch:** `feat/room-type-list` → PR into `feat/sub-project-3`
**Difficulty:** Easy | **Sprint:** Sprint 3

---

## Overview

A host-facing page listing all room types for a given property. Scoped to the logged-in host — a host can only see room types for properties they own. Supports cursor-based pagination (20 items/page) and gracefully handles empty state.

---

## Architecture & Data Flow

### Approach: Server Component + URL cursor pagination + `loading.tsx`

All data fetching happens in a Server Component. Pagination uses URL search params (`?cursor=xxx`). Next.js `loading.tsx` (Suspense) provides a skeleton UI during navigation — no client-side state required.

```
URL: /[locale]/properties/[id]/room-types?cursor=xxx
         │
         ▼
app/[locale]/(host)/properties/[id]/room-types/
├── page.tsx          ← Server Component (fetch + render)
└── loading.tsx       ← Suspense skeleton (shown during navigation)
         │
         ▼
src/modules/host/queries/get-room-types.ts
  └── Single Drizzle JOIN query:
      room_types
        JOIN room_type_translations  (locale-aware, WHERE locale = currentLocale)
        LEFT JOIN room_type_photos   (WHERE sort_order = 0, first photo only)
        LEFT JOIN room_type_pricing  (nightly_rate)
      WHERE ownership chain verified (see Security section)
      ORDER BY sort_order ASC, created_at ASC
      LIMIT 21  (fetch 21, display 20 → if 21 returned, hasNextPage = true)
         │
         ▼
src/modules/host/components/RoomTypeCard.tsx
  └── Horizontal card: thumbnail | name + max_guests + nightly_rate + total_units
```

### Cursor Strategy

Use a composite cursor of `(sort_order, id)` encoded as a base64 string in the URL. This is stable and does not drift when rows are inserted or deleted, unlike offset-based pagination.

- **First page:** no cursor param
- **Next page:** `?cursor=<base64(sort_order:id)>`
- **Prev page:** tracked via a cursor stack in URL params (`?prev=<base64>`)

---

## Files

| Action | Path                                                         |
| ------ | ------------------------------------------------------------ |
| Create | `src/modules/host/queries/get-room-types.ts`                 |
| Create | `src/modules/host/components/RoomTypeCard.tsx`               |
| Create | `app/[locale]/(host)/properties/[id]/room-types/page.tsx`    |
| Create | `app/[locale]/(host)/properties/[id]/room-types/loading.tsx` |
| Modify | `src/modules/host/index.ts`                                  |
| Modify | `messages/en.json`                                           |
| Modify | `messages/th.json`                                           |

---

## Component Design

### `RoomTypeCard.tsx`

Horizontal card layout (image left, info right):

```
┌─────────────────────────────────────────────────────────┐
│  ┌──────────┐  Standard Room                    [Edit →] │
│  │  [photo] │  👥 2 guests  •  💰 ฿1,200 / night        │
│  │  80×80px │  📦 5 units                                │
│  └──────────┘                                            │
└─────────────────────────────────────────────────────────┘
```

- **Photo:** `next/image` 80×80px using `thumbnailUrl`. If `thumbnailUrl` is null (LEFT JOIN miss) → render grey `<div>` placeholder (never a broken `<img>`)
- **Name:** from `room_type_translations` for current locale
- **nightly_rate:** formatted as `฿X,XXX / night`. If no `room_type_pricing` record exists → display i18n key `roomTypes.priceNotSet`
- **Entire card is clickable** → navigates to `/properties/[id]/room-types/[roomTypeId]/edit`

### `page.tsx` — Room Type List Page

```
┌─────────────────────────────────────────────────────────┐
│  Room Types                          [+ Add Room Type]   │
├─────────────────────────────────────────────────────────┤
│  [RoomTypeCard]                                          │
│  [RoomTypeCard]                                          │
│  ...                                                     │
├─────────────────────────────────────────────────────────┤
│                    [← Prev]  [Next →]                    │
└─────────────────────────────────────────────────────────┘
```

- **"Add Room Type" button** → links to `/properties/[id]/room-types/new` (page not yet built — link is present)
- **Pagination controls:** Prev/Next links update the `?cursor=` and `?prev=` URL params
- **Prev button** hidden on first page; **Next button** hidden when `hasNextPage = false`

### Empty State

Rendered when query returns 0 results:

```
┌─────────────────────────────────────────────────────────┐
│              🏨                                          │
│         No room types yet                                │
│    Add your first room type to get started               │
│              [+ Add Room Type]                           │
└─────────────────────────────────────────────────────────┘
```

### `loading.tsx` — Skeleton

Renders 3 skeleton cards (grey pulsing `<div>` blocks, same dimensions as real cards) while the Server Component is fetching. Uses Tailwind `animate-pulse`.

---

## Query Signature

```typescript
// src/modules/host/queries/get-room-types.ts

export type RoomTypeListItem = {
  id: string;
  name: string;
  maxGuests: number;
  totalUnits: number;
  sortOrder: number;
  thumbnailUrl: string | null; // null when no photo exists
  nightlyRate: string | null; // null when no pricing record exists; parseFloat() before math
  currency: string | null;
};

export type GetRoomTypesResult = {
  items: RoomTypeListItem[];
  hasNextPage: boolean;
  nextCursor: string | null; // base64(sort_order:id) of last item
};

export async function getRoomTypes(input: {
  propertyId: string;
  userId: string;
  locale: string;
  cursor?: string; // base64 encoded, optional
  pageSize?: number; // default 20
}): Promise<GetRoomTypesResult>;
```

---

## Security

### IDOR Prevention — Ownership Chain Verification

The query must verify the full ownership chain before returning data. The URL param `[id]` alone is not trusted.

```
user.id (from supabase.auth.getUser())
  → host_profiles.user_id = user.id
  → host_profiles.id = properties.host_id
  → properties.id = room_types.property_id
```

If any link in this chain breaks (e.g., the property belongs to a different host), the query returns 0 rows. The page renders the empty state — it does **not** throw a 403, which would leak the existence of the property.

### Auth in page.tsx

`supabase.auth.getUser()` is called in `page.tsx` (never `getSession()`). The host layout already verifies the host role, but `page.tsx` still calls `getUser()` to obtain `user.id` for the ownership-scoped query.

### N+1 Prevention

The query uses a single SQL statement with JOINs. No per-room-type sub-queries are issued.

---

## i18n Keys

Add to both `messages/en.json` and `messages/th.json` under the `roomTypes` namespace:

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

Thai translations (`messages/th.json`):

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

---

## Acceptance Criteria

- [ ] Only shows room types for properties owned by the logged-in host
- [ ] Displays `nightly_rate` if pricing exists; shows "Price not set" placeholder if not
- [ ] Renders grey placeholder `<div>` when room type has no photo (never a broken image)
- [ ] Empty state rendered when no room types exist
- [ ] Cursor-based pagination with page size 20
- [ ] Skeleton loading state via `loading.tsx`
- [ ] "Add Room Type" and "Edit" links present and pointing to correct URLs
- [ ] All strings use i18n keys (no hardcoded text)
- [ ] `pnpm build` passes

---

## Out of Scope

- Edit page (`/properties/[id]/room-types/[roomTypeId]/edit`) — future ticket
- New room type page (`/properties/[id]/room-types/new`) — future ticket
- RLS policies — tracked separately in security backlog
