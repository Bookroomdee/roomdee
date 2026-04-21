# Create Property Form — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Build a 6-step wizard for hosts to create a property listing — bilingual content, PostGIS location, amenity selection, and parallel photo upload to Supabase Storage.

**Architecture:** Multi-step wizard (React client) + localStorage persistence (steps 1–4) + Draft-first DB save at step 5 (createPropertyDraft returns propertyId before signed URLs are issued). Photos upload in parallel via signed URLs directly to Supabase Storage. All server actions use `.safeParse()` + return `fieldErrors` — never `.parse()`.

**Tech Stack:** Next.js 16 App Router, Drizzle ORM, Supabase Auth + Storage, Zod, next-intl, Tailwind CSS, Leaflet (dynamic import ssr:false), browser-image-compression, nanoid

**Design Spec:** `docs/superpowers/plans/2026-04-16-create-property-form-design.md`

---

## File Map

| File                                                         | Status         | Responsibility                                                                                 |
| ------------------------------------------------------------ | -------------- | ---------------------------------------------------------------------------------------------- |
| `src/modules/host/validators/property.ts`                    | Create         | Zod schemas: draft, signedUrl, savePhoto                                                       |
| `src/modules/host/queries/get-host-profile-or-throw.ts`      | Create         | userId → host_profiles.id (throws if missing)                                                  |
| `src/modules/host/queries/get-amenities.ts`                  | Create         | Fetch amenities + translations                                                                 |
| `src/modules/host/actions/create-property-draft.ts`          | Create         | Main tx: INSERT property + translations + amenities + PostGIS                                  |
| `src/modules/host/actions/get-property-photo-signed-url.ts`  | Create         | Auth + validate + issue Supabase signed URL                                                    |
| `src/modules/host/actions/save-property-photo.ts`            | Create         | Verify storage path + INSERT property_photos                                                   |
| `src/modules/host/actions/get-property-photos.ts`            | Create (fix)   | Fetch existing photos on reload so user doesn't re-upload duplicates                           |
| `src/shared/components/BilingualInput.tsx`                   | Create         | TH/EN tab switcher input                                                                       |
| `src/modules/host/components/PropertyForm.tsx`               | Create         | Wizard shell: step state + localStorage                                                        |
| `src/modules/host/components/steps/BasicInfoStep.tsx`        | Create         | Step 1                                                                                         |
| `src/modules/host/components/steps/BilingualContentStep.tsx` | Create         | Step 2                                                                                         |
| `src/modules/host/components/steps/LocationStep.tsx`         | Create         | Step 3                                                                                         |
| `src/modules/host/components/steps/AmenitiesStep.tsx`        | Create         | Step 4                                                                                         |
| `src/modules/host/components/steps/PhotoStep.tsx`            | Create         | Step 5 — triggers draft creation                                                               |
| `src/modules/host/components/steps/ReviewStep.tsx`           | Create         | Step 6 — summary + submit                                                                      |
| `src/modules/host/components/LocationPicker.tsx`             | Create         | Leaflet map (dynamic, ssr:false)                                                               |
| `src/modules/host/components/AmenitiesPicker.tsx`            | Create         | Amenity checkbox grid                                                                          |
| `src/modules/host/components/PropertyPhotoUpload.tsx`        | Create         | Parallel upload + per-photo progress                                                           |
| `app/[locale]/(host)/properties/new/page.tsx`                | Create         | Server Component: auth + amenities                                                             |
| `src/modules/host/__tests__/property-validators.test.ts`     | Create         | Validator unit tests                                                                           |
| `src/modules/host/__tests__/create-property-draft.test.ts`   | Create         | Action unit tests                                                                              |
| `src/modules/host/__tests__/photo-actions.test.ts`           | Create         | Photo action unit tests                                                                        |
| `src/modules/host/index.ts`                                  | Modify         | Add new exports                                                                                |
| `messages/en.json`                                           | Modify         | Add `host.createProperty.*` keys                                                               |
| `messages/th.json`                                           | Modify         | Add `host.createProperty.*` keys                                                               |
| `next.config.ts`                                             | Modify         | CSP: add OpenStreetMap domains                                                                 |
| `src/types/images.d.ts`                                      | **Not needed** | Turbopack handles `.png` imports natively — no declaration file required                       |
| `public/leaflet/marker-icon.png`                             | Create         | Copied from node_modules/leaflet/dist/images/ — Turbopack can't use .src on PNG module imports |
| `public/leaflet/marker-icon-2x.png`                          | Create         | Same as above                                                                                  |
| `public/leaflet/marker-shadow.png`                           | Create         | Same as above                                                                                  |

---

## Sub-PR 3a — Validators + Server Action + Form Shell + Basic Steps

Branch: `feat/create-property-3a` from `feat/create-property`

---

### Task 1: Install Dependencies + Test Setup

**Files:** `package.json`, `vitest.config.ts`, `src/test-setup.ts`

- [x] **Step 1: Install packages**

```bash
pnpm add nanoid browser-image-compression
pnpm add -D vitest @vitejs/plugin-react @testing-library/react happy-dom
```

- [x] **Step 2: Check if vitest is already configured**

```bash
ls vitest.config.ts 2>/dev/null && echo "EXISTS" || echo "MISSING"
```

If MISSING, create `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "happy-dom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
```

Create `src/test-setup.ts`:

```ts
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
afterEach(() => cleanup());
```

Add to `package.json` scripts section:

```json
"test": "vitest run",
"test:watch": "vitest"
```

- [x] **Step 3: Verify test runner**

```bash
pnpm test
```

Expected: "No test files found" or existing tests pass — exits 0.

- [x] **Step 4: Commit**

```bash
git add vitest.config.ts src/test-setup.ts package.json pnpm-lock.yaml
git commit -m "chore: add Vitest + browser-image-compression + nanoid"
```

---

### Task 2: Zod Validators

**Files:**

- Create: `src/modules/host/validators/property.ts`
- Create: `src/modules/host/__tests__/property-validators.test.ts`

- [x] **Step 1: Write failing tests**

`src/modules/host/__tests__/property-validators.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  createPropertyDraftSchema,
  photoSignedUrlSchema,
  savePropertyPhotoSchema,
} from "../validators/property";

const validDraft = {
  type: "hotel" as const,
  bookingMode: "instant" as const,
  paymentPolicy: "full_upfront" as const,
  cancellationPolicy: "flexible" as const,
  petFriendly: false,
  latitude: 13.7563,
  longitude: 100.5018,
  translations: {
    th: {
      name: "โรงแรมทดสอบ",
      description: "คำอธิบาย",
      address: "123 ถนน",
      city: "กรุงเทพ",
      province: "กรุงเทพมหานคร",
    },
    en: {
      name: "Test Hotel",
      description: "Desc",
      address: "123 St",
      city: "Bangkok",
      province: "Bangkok",
    },
  },
  amenityIds: [],
};

describe("createPropertyDraftSchema", () => {
  it("accepts valid input", () => {
    expect(createPropertyDraftSchema.safeParse(validDraft).success).toBe(true);
  });

  it("rejects invalid property type", () => {
    expect(createPropertyDraftSchema.safeParse({ ...validDraft, type: "mansion" }).success).toBe(
      false
    );
  });

  it("rejects null latitude (must not coerce null → 0)", () => {
    // z.number() (not z.coerce) — null must fail, not silently become 0 (Gulf of Guinea bug)
    expect(createPropertyDraftSchema.safeParse({ ...validDraft, latitude: null }).success).toBe(
      false
    );
  });

  it("rejects string latitude (must be a number on the wire, not a string)", () => {
    expect(
      createPropertyDraftSchema.safeParse({ ...validDraft, latitude: "13.7563" }).success
    ).toBe(false);
  });

  it("rejects latitude > 90", () => {
    expect(createPropertyDraftSchema.safeParse({ ...validDraft, latitude: 91 }).success).toBe(
      false
    );
  });

  it("rejects longitude > 180", () => {
    expect(createPropertyDraftSchema.safeParse({ ...validDraft, longitude: 181 }).success).toBe(
      false
    );
  });

  it("rejects empty translation name", () => {
    const bad = {
      ...validDraft,
      translations: { ...validDraft.translations, en: { ...validDraft.translations.en, name: "" } },
    };
    expect(createPropertyDraftSchema.safeParse(bad).success).toBe(false);
  });

  it("accepts empty amenityIds", () => {
    expect(createPropertyDraftSchema.safeParse({ ...validDraft, amenityIds: [] }).success).toBe(
      true
    );
  });

  it("rejects non-uuid in amenityIds", () => {
    expect(
      createPropertyDraftSchema.safeParse({ ...validDraft, amenityIds: ["not-a-uuid"] }).success
    ).toBe(false);
  });
});

describe("photoSignedUrlSchema", () => {
  const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

  it("accepts valid jpeg", () => {
    expect(
      photoSignedUrlSchema.safeParse({
        propertyId: VALID_UUID,
        mimeType: "image/jpeg",
        fileSizeBytes: 1024,
      }).success
    ).toBe(true);
  });

  it("rejects file over 10MB", () => {
    expect(
      photoSignedUrlSchema.safeParse({
        propertyId: VALID_UUID,
        mimeType: "image/jpeg",
        fileSizeBytes: 11 * 1024 * 1024,
      }).success
    ).toBe(false);
  });

  it("rejects gif MIME type", () => {
    expect(
      photoSignedUrlSchema.safeParse({
        propertyId: VALID_UUID,
        mimeType: "image/gif",
        fileSizeBytes: 1024,
      }).success
    ).toBe(false);
  });
});

describe("savePropertyPhotoSchema", () => {
  const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

  it("accepts valid input", () => {
    expect(
      savePropertyPhotoSchema.safeParse({
        propertyId: VALID_UUID,
        storagePath: "property-photos/user/prop/abc.jpg",
        url: "https://example.com/photo.jpg",
        sortOrder: 0,
      }).success
    ).toBe(true);
  });

  it("rejects negative sortOrder", () => {
    expect(
      savePropertyPhotoSchema.safeParse({
        propertyId: VALID_UUID,
        storagePath: "path",
        url: "https://example.com/photo.jpg",
        sortOrder: -1,
      }).success
    ).toBe(false);
  });
});
```

- [x] **Step 2: Run — expect FAIL**

```bash
pnpm test src/modules/host/__tests__/property-validators.test.ts
```

Expected: FAIL — module not found.

- [x] **Step 3: Create validator**

`src/modules/host/validators/property.ts`:

```ts
import { z } from "zod";
import {
  PROPERTY_TYPES,
  BOOKING_MODES,
  PAYMENT_POLICIES,
  CANCELLATION_POLICIES,
} from "@/shared/types";

const bilingualFieldSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  address: z.string().min(1),
  city: z.string().min(1),
  province: z.string().min(1),
});

export const createPropertyDraftSchema = z.object({
  type: z.enum(PROPERTY_TYPES),
  bookingMode: z.enum(BOOKING_MODES),
  paymentPolicy: z.enum(PAYMENT_POLICIES),
  cancellationPolicy: z.enum(CANCELLATION_POLICIES),
  petFriendly: z.boolean(),
  // z.number() NOT z.coerce.number() — coerce silently turns null → 0 (Gulf of Guinea bug).
  // Server Action receives lat/lng as JSON numbers (never strings), so coercion adds no value.
  // Null lat/lng must fail validation; the wizard enforces location before step 5.
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  translations: z.object({
    th: bilingualFieldSchema,
    en: bilingualFieldSchema,
  }),
  amenityIds: z.array(z.string().uuid()),
});

export const photoSignedUrlSchema = z.object({
  propertyId: z.string().uuid(),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  fileSizeBytes: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024),
});

export const savePropertyPhotoSchema = z.object({
  propertyId: z.string().uuid(),
  storagePath: z.string().min(1),
  url: z.string().url(),
  sortOrder: z.number().int().min(0),
});

export type CreatePropertyDraftInput = z.infer<typeof createPropertyDraftSchema>;
export type PhotoSignedUrlInput = z.infer<typeof photoSignedUrlSchema>;
export type SavePropertyPhotoInput = z.infer<typeof savePropertyPhotoSchema>;
```

- [x] **Step 4: Run — expect PASS**

```bash
pnpm test src/modules/host/__tests__/property-validators.test.ts
```

- [x] **Step 5: Commit**

```bash
git add src/modules/host/validators/property.ts src/modules/host/__tests__/property-validators.test.ts
git commit -m "feat: add property Zod validators with tests"
```

---

### Task 3: getHostProfileOrThrow

**Files:**

- Create: `src/modules/host/queries/get-host-profile-or-throw.ts`
- Create: `src/modules/host/__tests__/create-property-draft.test.ts` (setup only)

- [x] **Step 1: Write failing test**

`src/modules/host/__tests__/create-property-draft.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/shared/db", () => ({
  db: { select: vi.fn(), transaction: vi.fn(), execute: vi.fn() },
}));
vi.mock("@/shared/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));
vi.mock("@/shared/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { db } from "@/shared/db";
import { getHostProfileOrThrow } from "../queries/get-host-profile-or-throw";

describe("getHostProfileOrThrow", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns id when host profile exists", async () => {
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([{ id: "host-123" }]),
      }),
    } as any);

    const result = await getHostProfileOrThrow("user-1");
    expect(result.id).toBe("host-123");
  });

  it("throws HOST_PROFILE_NOT_FOUND when missing", async () => {
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    } as any);

    await expect(getHostProfileOrThrow("user-1")).rejects.toThrow("HOST_PROFILE_NOT_FOUND");
  });
});
```

- [x] **Step 2: Run — expect FAIL**

```bash
pnpm test src/modules/host/__tests__/create-property-draft.test.ts
```

- [x] **Step 3: Create helper**

`src/modules/host/queries/get-host-profile-or-throw.ts`:

```ts
import { eq } from "drizzle-orm";
import { db } from "@/shared/db";
import { hostProfiles } from "@/shared/db/schema/user";

export async function getHostProfileOrThrow(userId: string): Promise<{ id: string }> {
  const rows = await db
    .select({ id: hostProfiles.id })
    .from(hostProfiles)
    .where(eq(hostProfiles.userId, userId));

  if (rows.length === 0 || !rows[0]) {
    throw new Error("HOST_PROFILE_NOT_FOUND");
  }
  return { id: rows[0].id };
}
```

- [x] **Step 4: Run — expect PASS**

```bash
pnpm test src/modules/host/__tests__/create-property-draft.test.ts
```

- [x] **Step 5: Commit**

```bash
git add src/modules/host/queries/get-host-profile-or-throw.ts src/modules/host/__tests__/create-property-draft.test.ts
git commit -m "feat: add getHostProfileOrThrow query with tests"
```

---

### Task 4: createPropertyDraft Server Action

**Files:**

- Create: `src/modules/host/actions/create-property-draft.ts`
- Modify: `src/modules/host/__tests__/create-property-draft.test.ts`

- [x] **Step 1: Add action tests**

Append to `src/modules/host/__tests__/create-property-draft.test.ts`:

```ts
import { createClient } from "@/shared/lib/supabase/server";
import { createPropertyDraft } from "../actions/create-property-draft";

const VALID_INPUT = {
  type: "hotel",
  bookingMode: "instant",
  paymentPolicy: "full_upfront",
  cancellationPolicy: "flexible",
  petFriendly: false,
  latitude: 13.7563,
  longitude: 100.5018,
  translations: {
    th: {
      name: "โรงแรม",
      description: "คำอธิบาย",
      address: "123 ถนน",
      city: "กรุงเทพ",
      province: "กรุงเทพมหานคร",
    },
    en: {
      name: "Hotel",
      description: "Desc",
      address: "123 St",
      city: "Bangkok",
      province: "Bangkok",
    },
  },
  amenityIds: [],
};

describe("createPropertyDraft", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns fieldErrors on invalid input", async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }) },
    } as any);

    const result = await createPropertyDraft({ type: "invalid" });
    expect(result).toMatchObject({ success: false, fieldErrors: expect.any(Object) });
  });

  it("returns error when not authenticated", async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: {
        getUser: vi
          .fn()
          .mockResolvedValue({ data: { user: null }, error: new Error("no session") }),
      },
    } as any);

    const result = await createPropertyDraft(VALID_INPUT);
    expect(result).toMatchObject({ success: false });
  });

  it("returns error when amenity IDs do not exist in DB", async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }) },
    } as any);
    // getHostProfileOrThrow returns host-1
    vi.mocked(db.select).mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([{ id: "host-1" }]),
      }),
    } as any);
    // amenity lookup returns 0 rows (none found)
    vi.mocked(db.select).mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    } as any);

    const result = await createPropertyDraft({
      ...VALID_INPUT,
      amenityIds: ["550e8400-e29b-41d4-a716-446655440000"],
    });
    expect(result).toMatchObject({
      success: false,
      fieldErrors: { amenityIds: expect.any(Array) },
    });
  });

  it("returns propertyId on success", async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }) },
    } as any);

    // getHostProfileOrThrow lookup
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([{ id: "host-1" }]),
      }),
    } as any);

    const mockTx = {
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "prop-999" }]),
        }),
      }),
      execute: vi.fn().mockResolvedValue([]),
    };
    vi.mocked(db.transaction).mockImplementation(async (fn: any) => fn(mockTx));

    const result = await createPropertyDraft(VALID_INPUT);
    expect(result).toEqual({ success: true, propertyId: "prop-999" });
  });
});
```

- [x] **Step 2: Run — expect FAIL**

```bash
pnpm test src/modules/host/__tests__/create-property-draft.test.ts
```

- [x] **Step 3: Create server action**

`src/modules/host/actions/create-property-draft.ts`:

```ts
"use server";

import { inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { revalidatePath } from "next/cache";
import { db } from "@/shared/db";
import {
  properties,
  propertyTranslations,
  propertyAmenities,
  amenities,
} from "@/shared/db/schema/property";
import { auditLog } from "@/shared/db/schema/audit";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { createPropertyDraftSchema } from "@/modules/host/validators/property";
import { getHostProfileOrThrow } from "@/modules/host/queries/get-host-profile-or-throw";

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

type Result =
  | { success: true; propertyId: string }
  | { success: false; fieldErrors: Record<string, string[]> };

export async function createPropertyDraft(raw: unknown): Promise<Result> {
  // 1. Authenticate
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { success: false, fieldErrors: {} };

  // 2. Validate — safeParse to avoid unhandled ZodError → 500
  const parsed = createPropertyDraftSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }
  const input = parsed.data;

  // 3. host_id = host_profiles.id (NOT user.id) — narrow catch like page.tsx to avoid swallowing DB errors
  let hostProfileId: string;
  try {
    hostProfileId = (await getHostProfileOrThrow(user.id)).id;
  } catch (err) {
    if (err instanceof Error && err.message === "HOST_PROFILE_NOT_FOUND") {
      return { success: false, fieldErrors: { _root: ["HOST_PROFILE_NOT_FOUND"] } };
    }
    throw err; // unexpected DB error — propagate (caught by outer try/catch → returns DRAFT_FAILED)
  }

  // 4. Verify amenity IDs exist before transaction (prevent FK timing oracle)
  if (input.amenityIds.length > 0) {
    const found = await db
      .select({ id: amenities.id })
      .from(amenities)
      .where(inArray(amenities.id, input.amenityIds));
    if (found.length !== input.amenityIds.length) {
      return { success: false, fieldErrors: { amenityIds: ["INVALID_AMENITY_IDS"] } };
    }
  }

  // Guard: if en.name becomes empty after slugify (e.g. all-special-char name), fall back to nanoid-only
  const rawSlug = slugify(input.translations.en.name);
  const slug = rawSlug ? `${rawSlug}-${nanoid(6)}` : nanoid(10);

  try {
    const propertyId = await db.transaction(async (tx) => {
      // 5a. INSERT property row
      const [inserted] = await tx
        .insert(properties)
        .values({
          hostId: hostProfileId,
          slug,
          type: input.type,
          status: "draft",
          bookingMode: input.bookingMode,
          paymentPolicy: input.paymentPolicy,
          cancellationPolicy: input.cancellationPolicy,
          petFriendly: input.petFriendly,
          latitude: String(input.latitude),
          longitude: String(input.longitude),
        })
        .returning({ id: properties.id });

      if (!inserted) throw new Error("INSERT_FAILED");
      const id = inserted.id;

      // 5b. UPDATE PostGIS geography — MUST be in same tx (DB-07 BLOCKER)
      await tx.execute(
        sql`UPDATE properties SET location = ST_SetSRID(ST_MakePoint(${input.longitude}, ${input.latitude}), 4326)::geography WHERE id = ${id}`
      );

      // 5c. INSERT bilingual translations
      await tx.insert(propertyTranslations).values([
        { propertyId: id, locale: "th", ...input.translations.th },
        { propertyId: id, locale: "en", ...input.translations.en },
      ]);

      // 5d. INSERT amenities (many-to-many)
      if (input.amenityIds.length > 0) {
        await tx
          .insert(propertyAmenities)
          .values(input.amenityIds.map((amenityId) => ({ propertyId: id, amenityId })));
      }

      // 5e. Audit log
      await tx.insert(auditLog).values({
        entityType: "property",
        entityId: id,
        action: "property.created",
        newValue: { slug, type: input.type, hostId: hostProfileId },
        performedBy: user.id,
      });

      return id;
    });

    // revalidate both locale variants (route groups like (host) are NOT in the URL)
    revalidatePath("/en/properties", "page");
    revalidatePath("/th/properties", "page");
    logger.info(
      { userId: user.id, propertyId, action: "property.draft.created" },
      "Property draft created"
    );
    return { success: true, propertyId };
  } catch (err) {
    logger.error({ err, userId: user.id }, "createPropertyDraft failed");
    return { success: false, fieldErrors: { _root: ["DRAFT_FAILED"] } };
  }
}
```

- [x] **Step 4: Run — expect PASS**

```bash
pnpm test src/modules/host/__tests__/create-property-draft.test.ts
```

- [x] **Step 5: Commit**

```bash
git add src/modules/host/actions/create-property-draft.ts
git commit -m "feat: add createPropertyDraft server action with PostGIS + audit log"
```

---

### Task 5: BilingualInput Shared Component

**Files:**

- Create: `src/shared/components/BilingualInput.tsx`

- [x] **Step 1: Create component**

`src/shared/components/BilingualInput.tsx`:

```tsx
"use client";

import { useState } from "react";

export type BilingualInputProps = {
  label: string;
  fieldName: string;
  valueTh: string;
  valueEn: string;
  onChange: (lang: "th" | "en", value: string) => void;
  multiline?: boolean;
  required?: boolean;
};

export function BilingualInput({
  label,
  fieldName,
  valueTh,
  valueEn,
  onChange,
  multiline = false,
  required = false,
}: BilingualInputProps) {
  const [activeTab, setActiveTab] = useState<"th" | "en">("th");
  const value = activeTab === "th" ? valueTh : valueEn;

  const sharedProps = {
    id: `${fieldName}-${activeTab}`,
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange(activeTab, e.target.value),
    required,
    className:
      "w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500",
  };

  return (
    <div className="space-y-1">
      <label
        htmlFor={`${fieldName}-${activeTab}`}
        className="block text-sm font-medium text-gray-700"
      >
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>

      <div className="flex gap-1 rounded-md bg-gray-100 p-1 w-fit">
        {(["th", "en"] as const).map((lang) => (
          <button
            key={lang}
            type="button"
            onClick={() => setActiveTab(lang)}
            className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
              activeTab === lang
                ? "bg-white text-gray-900 shadow-sm"
                : "text-gray-500 hover:text-gray-700"
            }`}
          >
            {lang === "th" ? "TH" : "EN"}
          </button>
        ))}
      </div>

      {multiline ? <textarea {...sharedProps} rows={4} /> : <input {...sharedProps} type="text" />}

      <div className="flex gap-2 text-xs text-gray-400">
        <span className={valueTh ? "text-green-600" : ""}>TH {valueTh ? "✓" : "○"}</span>
        <span className={valueEn ? "text-green-600" : ""}>EN {valueEn ? "✓" : "○"}</span>
      </div>
    </div>
  );
}
```

- [x] **Step 2: Commit**

```bash
git add src/shared/components/BilingualInput.tsx
git commit -m "feat: add BilingualInput shared component (TH/EN tab switcher)"
```

---

### Task 6: PropertyForm Wizard Shell

**Files:**

- Create: `src/modules/host/components/PropertyForm.tsx`

- [x] **Step 1: Create wizard shell**

`src/modules/host/components/PropertyForm.tsx`:

```tsx
"use client";

import { useState, useEffect, useCallback } from "react";
import { useTranslations } from "next-intl";
import type {
  PropertyType,
  BookingMode,
  PaymentPolicy,
  CancellationPolicy,
  Locale,
} from "@/shared/types";
import { BasicInfoStep } from "./steps/BasicInfoStep";
import { BilingualContentStep } from "./steps/BilingualContentStep";
import { LocationStep } from "./steps/LocationStep";
import { AmenitiesStep } from "./steps/AmenitiesStep";
import { PhotoStep } from "./steps/PhotoStep";
import { ReviewStep } from "./steps/ReviewStep";
import type { AmenityWithTranslation } from "@/modules/host/queries/get-amenities";
import type { UploadedPhoto } from "./PropertyPhotoUpload";

export type BilingualFields = {
  name: string;
  description: string;
  address: string;
  city: string;
  province: string;
};

export type PropertyFormData = {
  type: PropertyType | "";
  bookingMode: BookingMode | "";
  paymentPolicy: PaymentPolicy | "";
  cancellationPolicy: CancellationPolicy | "";
  petFriendly: boolean;
  translations: { th: BilingualFields; en: BilingualFields };
  latitude: number | null;
  longitude: number | null;
  amenityIds: string[];
};

const EMPTY_BILINGUAL: BilingualFields = {
  name: "",
  description: "",
  address: "",
  city: "",
  province: "",
};
const DEFAULT_FORM: PropertyFormData = {
  type: "",
  bookingMode: "",
  paymentPolicy: "",
  cancellationPolicy: "",
  petFriendly: false,
  translations: { th: { ...EMPTY_BILINGUAL }, en: { ...EMPTY_BILINGUAL } },
  latitude: null,
  longitude: null,
  amenityIds: [],
};
const STORAGE_KEY = "property-draft-form";
// DRAFT_VERSION: module-level constant — increment to invalidate stale localStorage drafts on schema changes
const DRAFT_VERSION = "1";

type Props = { amenities: AmenityWithTranslation[]; locale: Locale };

export function PropertyForm({ amenities, locale }: Props) {
  const t = useTranslations("host.createProperty");
  const [step, setStep] = useState(1);
  // Always start with DEFAULT_FORM so server and client render the same HTML (no hydration mismatch).
  // ⚠️ HYDRATION BUG: lazy-initializer with typeof window guard caused hydration mismatch —
  // server renders DEFAULT_FORM but client sees localStorage data on first render, React detects
  // the diff and logs "A tree hydrated but some attributes didn't match".
  // FIX: use DEFAULT_FORM always, restore from localStorage in a useEffect (runs after hydration).
  const [formData, setFormData] = useState<PropertyFormData>(DEFAULT_FORM);
  const [propertyId, setPropertyId] = useState<string | null>(null);
  // Lifted from PhotoStep so photos survive step transitions (Back from Review → Photos)
  // File objects can't be serialized to localStorage — kept in React state only (in-memory)
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);

  // Restore from localStorage after hydration — runs client-only, after first render completes.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (parsed.__version !== DRAFT_VERSION) {
        localStorage.removeItem(STORAGE_KEY);
        return;
      }
      if (typeof parsed.type !== "undefined" && typeof parsed.bookingMode !== "undefined") {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { __version: _, propertyId: savedPropertyId, ...formFields } = parsed;
        // eslint-disable-next-line react-hooks/set-state-in-effect
        // Safe: single-run effect (deps=[]), client-only localStorage restore after hydration.
        setFormData(formFields as PropertyFormData);
        // Restore propertyId so re-entering step 5 after reload doesn't create a duplicate draft
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (savedPropertyId) setPropertyId(savedPropertyId as string);
      }
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  // Persist on every change — include propertyId so page reload on step 5 restores draft ID
  // and ensureDraftCreated() skips creating a second property row.
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...formData, propertyId, __version: DRAFT_VERSION })
      );
    } catch {
      /* ignore — storage full or private browsing */
    }
  }, [formData, propertyId]);

  const updateField = useCallback(
    <K extends keyof PropertyFormData>(key: K, value: PropertyFormData[K]) => {
      setFormData((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const updateTranslation = useCallback(
    (lang: "th" | "en", field: keyof BilingualFields, value: string) => {
      setFormData((prev) => ({
        ...prev,
        translations: {
          ...prev.translations,
          [lang]: { ...prev.translations[lang], [field]: value },
        },
      }));
    },
    []
  );

  const clearDraft = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  // i18n step labels — must NOT be hardcoded English (Thai users see Thai UI)
  const STEP_LABELS = [
    t("steps.basicInfo"),
    t("steps.content"),
    t("steps.location"),
    t("steps.amenities"),
    t("steps.photos"),
    t("steps.review"),
  ];

  const stepProps = { formData, updateField, updateTranslation };

  // Render only the active step (not all 6) — avoids creating unused JSX every render
  function renderCurrentStep() {
    switch (step) {
      case 1:
        return <BasicInfoStep {...stepProps} onNext={() => setStep(2)} />;
      case 2:
        return (
          <BilingualContentStep
            {...stepProps}
            onNext={() => setStep(3)}
            onBack={() => setStep(1)}
          />
        );
      case 3:
        return <LocationStep {...stepProps} onNext={() => setStep(4)} onBack={() => setStep(2)} />;
      case 4:
        return (
          <AmenitiesStep
            {...stepProps}
            amenities={amenities}
            locale={locale}
            onNext={() => setStep(5)}
            onBack={() => setStep(3)}
          />
        );
      case 5:
        return (
          <PhotoStep
            formData={formData}
            propertyId={propertyId}
            setPropertyId={setPropertyId}
            photos={photos}
            onPhotosChange={(updater) => setPhotos(updater)}
            onNext={() => {
              // TS-03: Guard navigation to step 6 — propertyId must exist before ReviewStep renders
              if (!propertyId) return;
              setStep(6);
            }}
            onBack={() => setStep(4)}
          />
        );
      case 6:
        return propertyId ? (
          <ReviewStep
            formData={formData}
            propertyId={propertyId}
            amenities={amenities}
            locale={locale}
            clearDraft={clearDraft}
            onBack={() => setStep(5)}
          />
        ) : null;
      default:
        return null;
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      {/* Step progress bar */}
      <div className="mb-8 flex items-center">
        {STEP_LABELS.map((label, i) => (
          <div key={i} className="flex items-center">
            <div className="flex flex-col items-center">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
                  i + 1 === step
                    ? "bg-blue-600 text-white"
                    : i + 1 < step
                      ? "bg-green-500 text-white"
                      : "bg-gray-200 text-gray-500"
                }`}
              >
                {i + 1 < step ? "✓" : i + 1}
              </div>
              <span className="mt-1 hidden text-xs text-gray-500 sm:block">{label}</span>
            </div>
            {i < STEP_LABELS.length - 1 && (
              <div className={`mx-1 h-0.5 w-8 ${i + 1 < step ? "bg-green-500" : "bg-gray-200"}`} />
            )}
          </div>
        ))}
      </div>

      {renderCurrentStep()}
    </div>
  );
}
```

- [x] **Step 2: Commit**

```bash
git add src/modules/host/components/PropertyForm.tsx
git commit -m "feat: add PropertyForm wizard shell with localStorage persistence"
```

---

### Task 7: BasicInfoStep + BilingualContentStep

**Files:**

- Create: `src/modules/host/components/steps/BasicInfoStep.tsx`
- Create: `src/modules/host/components/steps/BilingualContentStep.tsx`

- [x] **Step 1: Create BasicInfoStep**

`src/modules/host/components/steps/BasicInfoStep.tsx`:

```tsx
"use client";

import { useTranslations } from "next-intl";
import {
  PROPERTY_TYPES,
  BOOKING_MODES,
  PAYMENT_POLICIES,
  CANCELLATION_POLICIES,
} from "@/shared/types";
import type { PropertyFormData } from "../PropertyForm";

type Props = {
  formData: PropertyFormData;
  updateField: <K extends keyof PropertyFormData>(key: K, value: PropertyFormData[K]) => void;
  onNext: () => void;
};

export function BasicInfoStep({ formData, updateField, onNext }: Props) {
  const t = useTranslations("host.createProperty");

  const isValid =
    formData.type !== "" &&
    formData.bookingMode !== "" &&
    formData.paymentPolicy !== "" &&
    formData.cancellationPolicy !== "";

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">{t("steps.basicInfo")}</h2>

      {/* Property Type */}
      <div className="space-y-1">
        <label className="block text-sm font-medium text-gray-700">{t("basicInfo.type")} *</label>
        <select
          value={formData.type}
          onChange={(e) => updateField("type", e.target.value as PropertyFormData["type"])}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">—</option>
          {PROPERTY_TYPES.map((v) => (
            <option key={v} value={v}>
              {t(`basicInfo.types.${v}`)}
            </option>
          ))}
        </select>
      </div>

      {/* Booking Mode */}
      <div className="space-y-1">
        <label className="block text-sm font-medium text-gray-700">
          {t("basicInfo.bookingMode")} *
        </label>
        <div className="flex gap-4">
          {BOOKING_MODES.map((v) => (
            <label key={v} className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="bookingMode"
                value={v}
                checked={formData.bookingMode === v}
                onChange={() => updateField("bookingMode", v)}
              />
              <span className="text-sm">{t(`basicInfo.bookingModes.${v}`)}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Payment Policy */}
      <div className="space-y-1">
        <label className="block text-sm font-medium text-gray-700">
          {t("basicInfo.paymentPolicy")} *
        </label>
        <div className="flex flex-col gap-2">
          {PAYMENT_POLICIES.map((v) => (
            <label key={v} className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="paymentPolicy"
                value={v}
                checked={formData.paymentPolicy === v}
                onChange={() => updateField("paymentPolicy", v)}
              />
              <span className="text-sm">{t(`basicInfo.paymentPolicies.${v}`)}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Cancellation Policy */}
      <div className="space-y-1">
        <label className="block text-sm font-medium text-gray-700">
          {t("basicInfo.cancellationPolicy")} *
        </label>
        <select
          value={formData.cancellationPolicy}
          onChange={(e) =>
            updateField(
              "cancellationPolicy",
              e.target.value as PropertyFormData["cancellationPolicy"]
            )
          }
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">—</option>
          {CANCELLATION_POLICIES.map((v) => (
            <option key={v} value={v}>
              {t(`basicInfo.cancellationPolicies.${v}`)}
            </option>
          ))}
        </select>
      </div>

      {/* Pet Friendly */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => updateField("petFriendly", !formData.petFriendly)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${formData.petFriendly ? "bg-blue-600" : "bg-gray-300"}`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.petFriendly ? "translate-x-6" : "translate-x-1"}`}
          />
        </button>
        <span className="text-sm font-medium text-gray-700">{t("basicInfo.petFriendly")}</span>
      </div>

      <button
        type="button"
        disabled={!isValid}
        onClick={onNext}
        className="w-full rounded-md bg-blue-600 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {t("navigation.next")}
      </button>
    </div>
  );
}
```

- [x] **Step 2: Create BilingualContentStep**

`src/modules/host/components/steps/BilingualContentStep.tsx`:

```tsx
"use client";

import { useTranslations } from "next-intl";
import { BilingualInput } from "@/shared/components/BilingualInput";
import type { PropertyFormData, BilingualFields } from "../PropertyForm";

type Props = {
  formData: PropertyFormData;
  updateTranslation: (lang: "th" | "en", field: keyof BilingualFields, value: string) => void;
  onNext: () => void;
  onBack: () => void;
};

export function BilingualContentStep({ formData, updateTranslation, onNext, onBack }: Props) {
  const t = useTranslations("host.createProperty");

  const isValid = (["th", "en"] as const).every((lang) =>
    (["name", "description", "address", "city", "province"] as const).every(
      (f) => formData.translations[lang][f].trim() !== ""
    )
  );

  const FIELDS: { field: keyof BilingualFields; multiline?: boolean }[] = [
    { field: "name" },
    { field: "description", multiline: true },
    { field: "address" },
    { field: "city" },
    { field: "province" },
  ];

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">{t("steps.content")}</h2>

      {FIELDS.map(({ field, multiline }) => (
        <BilingualInput
          key={field}
          label={t(`content.${field}`)}
          fieldName={field}
          valueTh={formData.translations.th[field]}
          valueEn={formData.translations.en[field]}
          onChange={(lang, value) => updateTranslation(lang, field, value)}
          multiline={multiline}
          required
        />
      ))}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex-1 rounded-md border border-gray-300 py-2 text-sm"
        >
          {t("navigation.back")}
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!isValid}
          className="flex-1 rounded-md bg-blue-600 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {t("navigation.next")}
        </button>
      </div>
    </div>
  );
}
```

- [x] **Step 3: Commit**

```bash
git add src/modules/host/components/steps/BasicInfoStep.tsx src/modules/host/components/steps/BilingualContentStep.tsx
git commit -m "feat: add BasicInfoStep and BilingualContentStep"
```

---

### Task 8: ReviewStep (Stub) + page.tsx

**Files:**

- Create: `src/modules/host/components/steps/ReviewStep.tsx`
- Create: `app/[locale]/(host)/properties/new/page.tsx`

- [x] **Step 1: Create ReviewStep stub (location/photos shown as placeholder until 3b/3d)**

`src/modules/host/components/steps/ReviewStep.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import type { PropertyFormData } from "../PropertyForm";
import type { AmenityWithTranslation } from "@/modules/host/queries/get-amenities";
import type { Locale } from "@/shared/types";

type Props = {
  formData: PropertyFormData;
  propertyId: string;
  amenities: AmenityWithTranslation[];
  locale: Locale;
  clearDraft: () => void;
  onBack: () => void;
};

export function ReviewStep({ formData, propertyId, amenities, locale, clearDraft, onBack }: Props) {
  const t = useTranslations("host.createProperty");
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const selectedAmenities = amenities.filter((a) => formData.amenityIds.includes(a.id));

  // BUG-05 FIX: handleSubmit must not silently do nothing server-side.
  // SP3: property status stays 'draft' (admin approval comes in SP4).
  // We still need to: clear draft, log to server, and redirect to host dashboard.
  // The audit log was already written by createPropertyDraft — just redirect cleanly.
  async function handleSubmit() {
    setIsSubmitting(true);
    clearDraft();
    // Redirect to host properties list (not guest /properties)
    router.push(`/${locale}/host/properties`);
  }

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">{t("review.title")}</h2>

      {/* Basic Info — reuse existing i18n label keys (type/bookingMode/paymentPolicy/cancellationPolicy)
          and enum value keys (types.hotel / bookingModes.instant / etc.)
          NOTE: typeLabel/bookingLabel/petFriendlyLabel/common.yes/common.no do NOT exist in en.json —
          use the field label keys already defined in basicInfo instead */}
      <section className="rounded-md border p-4 space-y-1">
        <h3 className="font-medium text-gray-700">{t("review.basicInfo")}</h3>
        <p className="text-sm text-gray-600">
          {t("basicInfo.type")}: {t(`basicInfo.types.${formData.type}`)} |{" "}
          {t("basicInfo.bookingMode")}: {t(`basicInfo.bookingModes.${formData.bookingMode}`)}
        </p>
        <p className="text-sm text-gray-600">
          {t("basicInfo.paymentPolicy")}: {t(`basicInfo.paymentPolicies.${formData.paymentPolicy}`)}{" "}
          | {t("basicInfo.cancellationPolicy")}:{" "}
          {t(`basicInfo.cancellationPolicies.${formData.cancellationPolicy}`)}
        </p>
        <p className="text-sm text-gray-600">
          {t("basicInfo.petFriendly")}: {formData.petFriendly ? t("common.yes") : t("common.no")}
        </p>
      </section>

      {/* Content */}
      <section className="rounded-md border p-4 space-y-1">
        <h3 className="font-medium text-gray-700">{t("review.content")}</h3>
        <p className="text-sm font-medium">
          {formData.translations.en.name} / {formData.translations.th.name}
        </p>
        <p className="text-sm text-gray-600">
          {formData.translations.en.address}, {formData.translations.en.city}
        </p>
      </section>

      {/* Location */}
      <section className="rounded-md border p-4 space-y-1">
        <h3 className="font-medium text-gray-700">{t("review.location")}</h3>
        <p className="text-sm text-gray-600">
          {formData.latitude !== null ? `${formData.latitude}, ${formData.longitude}` : "—"}
        </p>
      </section>

      {/* Amenities */}
      <section className="rounded-md border p-4 space-y-1">
        <h3 className="font-medium text-gray-700">{t("review.amenities")}</h3>
        {selectedAmenities.length === 0 ? (
          <p className="text-sm text-gray-400">{t("review.noAmenities")}</p>
        ) : (
          <p className="text-sm text-gray-600">{selectedAmenities.map((a) => a.name).join(", ")}</p>
        )}
      </section>

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex-1 rounded-md border border-gray-300 py-2 text-sm"
        >
          {t("navigation.back")}
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isSubmitting}
          className="flex-1 rounded-md bg-green-600 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {isSubmitting ? t("review.submitting") : t("review.submitButton")}
        </button>
      </div>
    </div>
  );
}
```

- [x] **Step 2: Create page.tsx**

`app/[locale]/(host)/properties/new/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/shared/lib/supabase/server";
import { getAmenities } from "@/modules/host/queries/get-amenities";
import { getHostProfileOrThrow } from "@/modules/host/queries/get-host-profile-or-throw";
import { PropertyForm } from "@/modules/host/components/PropertyForm";
import type { Locale } from "@/shared/types";

// page.tsx receives locale from Next.js [locale] dynamic segment — typed as Locale from shared/types
type Props = { params: Promise<{ locale: Locale }> };

export default async function NewPropertyPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations("host.createProperty");

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) redirect(`/${locale}/login?next=/${locale}/properties/new`);

  // BUG-06 FIX: Narrow catch to only HOST_PROFILE_NOT_FOUND.
  // A broad catch would redirect to become-host on DB errors too (misleading UX).
  let isHost = false;
  try {
    await getHostProfileOrThrow(user.id);
    isHost = true;
  } catch (err) {
    if (err instanceof Error && err.message === "HOST_PROFILE_NOT_FOUND") {
      redirect(`/${locale}/account/become-host`);
    }
    throw err; // unexpected DB error — let Next.js error boundary handle it
  }
  if (!isHost) redirect(`/${locale}/account/become-host`); // type-narrowing safety

  const amenities = await getAmenities(locale);

  return (
    <div>
      <header className="border-b px-4 py-4">
        <h1 className="text-2xl font-bold">{t("pageTitle")}</h1>
      </header>
      <PropertyForm amenities={amenities} locale={locale} />
    </div>
  );
}
```

- [x] **Step 3: Commit**

```bash
git add src/modules/host/components/steps/ReviewStep.tsx app/[locale]/\(host\)/properties/new/page.tsx
git commit -m "feat: add ReviewStep stub and new property page"
```

---

### Task 9: i18n Keys + index.ts + Build Check

**Files:**

- Modify: `messages/en.json`
- Modify: `messages/th.json`
- Modify: `src/modules/host/index.ts`

- [x] **Step 1: Add i18n keys to en.json**

Inside the `"host"` object in `messages/en.json`, add:

```json
"createProperty": {
  "pageTitle": "List Your Property",
  "steps": {
    "basicInfo": "Basic Info",
    "content": "Content",
    "location": "Location",
    "amenities": "Amenities",
    "photos": "Photos",
    "review": "Review"
  },
  "basicInfo": {
    "type": "Property Type",
    "bookingMode": "Booking Mode",
    "paymentPolicy": "Payment Policy",
    "cancellationPolicy": "Cancellation Policy",
    "petFriendly": "Pet Friendly",
    "types": {
      "hotel": "Hotel",
      "resort": "Resort",
      "condo": "Condominium",
      "rental_house": "Rental House"
    },
    "bookingModes": {
      "instant": "Instant Booking",
      "request": "Request to Book"
    },
    "paymentPolicies": {
      "full_upfront": "Full Payment Upfront",
      "deposit": "Deposit + Balance at Check-in",
      "monthly": "Monthly Installments"
    },
    "cancellationPolicies": {
      "flexible": "Flexible — full refund if cancelled 24hrs before check-in",
      "moderate": "Moderate — 50% refund if cancelled 5 days before",
      "strict": "Strict — 50% refund if cancelled 14 days before",
      "non_refundable": "Non-Refundable"
    }
  },
  "content": {
    "name": "Property Name",
    "description": "Description",
    "address": "Address",
    "city": "City",
    "province": "Province",
    "tabTh": "Thai",
    "tabEn": "English"
  },
  "location": {
    "title": "Property Location",
    "hint": "Click on the map or enter coordinates manually",
    "latitude": "Latitude",
    "longitude": "Longitude"
  },
  "amenities": {
    "title": "Select Amenities",
    "hint": "Select all that apply to your property"
  },
  "photos": {
    "title": "Property Photos",
    "hint": "Upload at least 1 photo. Max 20 photos, 10MB each.",
    "dragHint": "Drag & drop photos here or click to select",
    "uploading": "Uploading...",
    "done": "Uploaded",
    "error": "Upload failed",
    "retry": "Retry",
    "remove": "Remove",
    "preparing": "Preparing...",
    "maxPhotos": "Maximum 20 photos reached"
  },
  "review": {
    "title": "Review Your Listing",
    "basicInfo": "Basic Information",
    "content": "Property Details",
    "location": "Location",
    "amenities": "Amenities",
    "photos": "Photos",
    "noAmenities": "No amenities selected",
    "submitButton": "Submit for Review",
    "submitting": "Submitting..."
  },
  "navigation": {
    "next": "Next",
    "back": "Back",
    "step": "Step {current} of {total}"
  },
  "common": {
    "yes": "Yes",
    "no": "No"
  },
  "errors": {
    "generic": "Something went wrong. Please try again.",
    "hostProfileNotFound": "Host profile not found. Please complete the become-host setup.",
    "maxPhotos": "Maximum 20 photos allowed.",
    "fileTooLarge": "File must be under 10MB.",
    "invalidFileType": "Only JPEG, PNG, and WebP images are allowed.",
    "locationRequired": "Please select a location on the map.",
    "draftFailed": "Failed to save property. Please try again.",
    "uploadFailed": "Photo upload failed. Please retry."
  }
}
```

- [x] **Step 2: Add same keys to th.json (Thai translations)**

Inside the `"host"` object in `messages/th.json`, add:

```json
"createProperty": {
  "pageTitle": "ลงทะเบียนที่พักของคุณ",
  "steps": {
    "basicInfo": "ข้อมูลพื้นฐาน",
    "content": "รายละเอียด",
    "location": "ตำแหน่งที่ตั้ง",
    "amenities": "สิ่งอำนวยความสะดวก",
    "photos": "รูปภาพ",
    "review": "ตรวจสอบ"
  },
  "basicInfo": {
    "type": "ประเภทที่พัก",
    "bookingMode": "วิธีการจอง",
    "paymentPolicy": "นโยบายการชำระเงิน",
    "cancellationPolicy": "นโยบายการยกเลิก",
    "petFriendly": "อนุญาตให้นำสัตว์เลี้ยงเข้าพัก",
    "types": {
      "hotel": "โรงแรม",
      "resort": "รีสอร์ท",
      "condo": "คอนโดมิเนียม",
      "rental_house": "บ้านเช่า"
    },
    "bookingModes": {
      "instant": "จองได้ทันที",
      "request": "ส่งคำขอจอง"
    },
    "paymentPolicies": {
      "full_upfront": "ชำระเต็มจำนวนตอนจอง",
      "deposit": "มัดจำก่อน ส่วนที่เหลือชำระตอน check-in",
      "monthly": "ผ่อนรายเดือน"
    },
    "cancellationPolicies": {
      "flexible": "ยืดหยุ่น — คืนเงินเต็มหากยกเลิกก่อน 24 ชั่วโมง",
      "moderate": "ปานกลาง — คืน 50% หากยกเลิกก่อน 5 วัน",
      "strict": "เข้มงวด — คืน 50% หากยกเลิกก่อน 14 วัน",
      "non_refundable": "ไม่คืนเงิน"
    }
  },
  "content": {
    "name": "ชื่อที่พัก",
    "description": "คำอธิบาย",
    "address": "ที่อยู่",
    "city": "เมือง",
    "province": "จังหวัด",
    "tabTh": "ภาษาไทย",
    "tabEn": "ภาษาอังกฤษ"
  },
  "location": {
    "title": "ตำแหน่งที่พัก",
    "hint": "คลิกบนแผนที่หรือกรอกพิกัดด้วยตนเอง",
    "latitude": "ละติจูด",
    "longitude": "ลองจิจูด"
  },
  "amenities": {
    "title": "เลือกสิ่งอำนวยความสะดวก",
    "hint": "เลือกทั้งหมดที่มีในที่พักของคุณ"
  },
  "photos": {
    "title": "รูปภาพที่พัก",
    "hint": "อัปโหลดอย่างน้อย 1 รูป สูงสุด 20 รูป ขนาดไม่เกิน 10MB",
    "dragHint": "ลากและวางรูปภาพ หรือคลิกเพื่อเลือก",
    "uploading": "กำลังอัปโหลด...",
    "done": "อัปโหลดแล้ว",
    "error": "อัปโหลดไม่สำเร็จ",
    "retry": "ลองอีกครั้ง",
    "remove": "ลบ",
    "preparing": "กำลังเตรียม...",
    "maxPhotos": "ถึงจำนวนรูปสูงสุดแล้ว (20 รูป)"
  },
  "review": {
    "title": "ตรวจสอบที่พักของคุณ",
    "basicInfo": "ข้อมูลพื้นฐาน",
    "content": "รายละเอียดที่พัก",
    "location": "ตำแหน่งที่ตั้ง",
    "amenities": "สิ่งอำนวยความสะดวก",
    "photos": "รูปภาพ",
    "noAmenities": "ไม่ได้เลือกสิ่งอำนวยความสะดวก",
    "submitButton": "ส่งเพื่อตรวจสอบ",
    "submitting": "กำลังส่ง..."
  },
  "navigation": {
    "next": "ถัดไป",
    "back": "ย้อนกลับ",
    "step": "ขั้นตอนที่ {current} จาก {total}"
  },
  "common": {
    "yes": "ใช่",
    "no": "ไม่"
  },
  "errors": {
    "generic": "เกิดข้อผิดพลาด กรุณาลองอีกครั้ง",
    "hostProfileNotFound": "ไม่พบโปรไฟล์โฮสต์ กรุณาสมัครเป็นโฮสต์ก่อน",
    "maxPhotos": "อัปโหลดรูปได้สูงสุด 20 รูปต่อที่พัก",
    "fileTooLarge": "ไฟล์ต้องมีขนาดไม่เกิน 10MB",
    "invalidFileType": "รองรับเฉพาะไฟล์ JPEG, PNG และ WebP เท่านั้น",
    "locationRequired": "กรุณาเลือกตำแหน่งบนแผนที่",
    "draftFailed": "บันทึกที่พักไม่สำเร็จ กรุณาลองอีกครั้ง",
    "uploadFailed": "อัปโหลดรูปภาพไม่สำเร็จ กรุณาลองอีกครั้ง"
  }
}
```

- [x] **Step 3: Update index.ts**

`src/modules/host/index.ts` — add exports:

```ts
export { becomeHost } from "./actions/become-host";
export { createPropertyDraft } from "./actions/create-property-draft";
export { getPropertyPhotoSignedUrl } from "./actions/get-property-photo-signed-url";
export { savePropertyPhoto } from "./actions/save-property-photo";

export { BecomeHostForm } from "./components/BecomeHostForm";
export { PropertyForm } from "./components/PropertyForm";

export { getAmenities } from "./queries/get-amenities";
export { getHostProfileOrThrow } from "./queries/get-host-profile-or-throw";

export type { BecomeHostInput } from "./validators/become-host";
export type { CreatePropertyDraftInput, SavePropertyPhotoInput } from "./validators/property";
export type { AmenityWithTranslation } from "./queries/get-amenities";
export type { PropertyFormData, BilingualFields } from "./components/PropertyForm";
```

- [x] **Step 4: Run build — catch TypeScript errors**

```bash
pnpm build
```

Fix any type errors before continuing. Common issues: missing `get-amenities.ts` export (task below), missing steps that import from modules not yet created. For now, stub missing imports with empty files so build passes.

- [x] **Step 5: Commit Sub-PR 3a**

```bash
git add messages/en.json messages/th.json src/modules/host/index.ts
git commit -m "feat: add i18n keys and update host module exports"
git push origin feat/create-property-3a
# Open PR: feat/create-property-3a → feat/create-property
```

---

## Sub-PR 3b — LocationPicker (Leaflet)

Branch: `feat/create-property-3b` from `feat/create-property`

---

### Task 10: CSP Fix for OpenStreetMap

**Files:**

- Modify: `next.config.ts`

- [x] **Step 1: Add OpenStreetMap to CSP**

Open `next.config.ts`. In the `img-src` directive, add `https://*.tile.openstreetmap.org`. In `connect-src`, add `https://*.tile.openstreetmap.org`. Example diff:

```ts
"img-src 'self' data: blob: https://*.supabase.co https://*.tile.openstreetmap.org",
"connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.omise.co https://js.stripe.com https://*.tile.openstreetmap.org",
```

- [x] **Step 2: Build to verify CSP syntax**

```bash
pnpm build
```

Expected: build passes, no errors.

- [x] **Step 3: Commit**

```bash
git add next.config.ts
git commit -m "fix(csp): add OpenStreetMap tile domains for Leaflet map (B-02)"
```

---

### Task 11: LocationPicker + LocationStep

**Files:**

- Create: `src/modules/host/components/LocationPicker.tsx`
- Create: `src/modules/host/components/steps/LocationStep.tsx`

- [x] **Step 1: Install Leaflet**

```bash
pnpm add leaflet
pnpm add -D @types/leaflet
```

- [x] **Step 2: Create LocationPicker**

`src/modules/host/components/LocationPicker.tsx`:

```tsx
"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
// ⚠️ IMPLEMENTATION NOTE: Original plan imported PNGs from leaflet/dist/images/*.png
// and used markerIcon.src to get the URL. This failed at runtime because Turbopack
// returns PNG imports from node_modules as strings (not StaticImageData objects),
// so .src was undefined → "iconUrl not set" error.
// FIX: Copy PNGs to public/leaflet/ and reference as static URL strings.
// Run once: cp node_modules/leaflet/dist/images/marker-*.png public/leaflet/
//           cp node_modules/leaflet/dist/images/marker-shadow.png public/leaflet/

// Fix Leaflet default marker icons (broken in webpack/Turbopack bundlers)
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
      onChange(parseFloat(lat.toFixed(6)), parseFloat(lng.toFixed(6)));
    });

    leafletMap.current = map;
    // STALE-REF FIX: reset markerRef in cleanup so the next mount starts fresh.
    // Without this, markerRef.current still points to a destroyed Marker instance.
    return () => {
      map.remove();
      leafletMap.current = null;
      markerRef.current = null;
    };
  }, [onChange]);

  // Sync marker when lat/lng controlled externally (e.g. from input fields)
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

- [x] **Step 3: Create LocationStep**

`src/modules/host/components/steps/LocationStep.tsx`:

```tsx
"use client";

import dynamic from "next/dynamic";
import { Suspense, useCallback } from "react";
import { useTranslations } from "next-intl";
import type { PropertyFormData } from "../PropertyForm";

// BLOCKER: Leaflet accesses window at import — must be dynamic with ssr:false
const LocationPicker = dynamic(
  () => import("../LocationPicker").then((m) => m.LocationPicker),
  { ssr: false }
  // Note: loading skeleton is provided by the Suspense wrapper below
);

type Props = {
  formData: PropertyFormData;
  updateField: <K extends keyof PropertyFormData>(key: K, value: PropertyFormData[K]) => void;
  onNext: () => void;
  onBack: () => void;
};

export function LocationStep({ formData, updateField, onNext, onBack }: Props) {
  const t = useTranslations("host.createProperty");
  const isValid = formData.latitude !== null && formData.longitude !== null;

  // STALE-CLOSURE FIX: memoize the onChange callback so LocationPicker's useEffect dep array
  // gets a stable reference. Without this, every render creates a new arrow function →
  // Leaflet map is torn down and recreated on every keystroke.
  const handleLocationChange = useCallback(
    (lat: number, lng: number) => {
      updateField("latitude", lat);
      updateField("longitude", lng);
    },
    [updateField]
  );

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">{t("steps.location")}</h2>
      <p className="text-sm text-gray-500">{t("location.hint")}</p>

      {/* Error boundary: Leaflet may throw if DOM is not ready or CSS fails to load */}
      <Suspense
        fallback={<div className="h-[350px] w-full animate-pulse rounded-md bg-gray-200" />}
      >
        <LocationPicker
          latitude={formData.latitude}
          longitude={formData.longitude}
          onChange={handleLocationChange}
        />
      </Suspense>

      {/* Manual input fallback */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700">
            {t("location.latitude")}
          </label>
          <input
            type="number"
            step="0.000001"
            value={formData.latitude ?? ""}
            onChange={(e) => {
              // NaN guard: parseFloat('') === NaN, which would silently store NaN in state.
              // Use isNaN check to convert empty/unparseable values to null.
              const val = parseFloat(e.target.value);
              updateField("latitude", isNaN(val) ? null : val);
            }}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">
            {t("location.longitude")}
          </label>
          <input
            type="number"
            step="0.000001"
            value={formData.longitude ?? ""}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              updateField("longitude", isNaN(val) ? null : val);
            }}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex-1 rounded-md border border-gray-300 py-2 text-sm"
        >
          {t("navigation.back")}
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!isValid}
          className="flex-1 rounded-md bg-blue-600 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {t("navigation.next")}
        </button>
      </div>
    </div>
  );
}
```

- [x] **Step 4: Build**

```bash
pnpm build
```

Expected: passes. If Leaflet CSS or PNG import causes issues, add to `next.config.ts`:

```ts
// next.config.ts — inside the config object
transpilePackages: ['leaflet'],
```

If TypeScript complains about importing `.png` files, create `src/types/images.d.ts`:

```ts
declare module "*.png" {
  const value: { src: string; height: number; width: number };
  export default value;
}
```

- [x] **Step 5: Commit Sub-PR 3b**

```bash
git add src/modules/host/components/LocationPicker.tsx src/modules/host/components/steps/LocationStep.tsx src/types/images.d.ts package.json pnpm-lock.yaml
git commit -m "feat: add Leaflet LocationPicker with dynamic import (ssr:false)"
git push origin feat/create-property-3b
# Open PR: feat/create-property-3b → feat/create-property
```

---

## Sub-PR 3c — Amenities

Branch: `feat/create-property-3c` from `feat/create-property`

---

### Task 12: get-amenities + AmenitiesPicker + AmenitiesStep

**Files:**

- Create: `src/modules/host/queries/get-amenities.ts`
- Create: `src/modules/host/components/AmenitiesPicker.tsx`
- Create: `src/modules/host/components/steps/AmenitiesStep.tsx`

- [x] **Step 1: Create get-amenities query**

`src/modules/host/queries/get-amenities.ts`:

```ts
import { eq, and } from "drizzle-orm";
import { db } from "@/shared/db";
import { amenities, amenityTranslations } from "@/shared/db/schema/property";
import type { Locale } from "@/shared/types";

export type AmenityWithTranslation = {
  id: string;
  slug: string;
  icon: string;
  name: string;
};

export async function getAmenities(locale: Locale): Promise<AmenityWithTranslation[]> {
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

  return rows;
}
```

- [x] **Step 2: Create AmenitiesPicker**

`src/modules/host/components/AmenitiesPicker.tsx`:

```tsx
"use client";

import type { AmenityWithTranslation } from "@/modules/host/queries/get-amenities";

type Props = {
  amenities: AmenityWithTranslation[];
  selected: string[];
  onChange: (ids: string[]) => void;
};

export function AmenitiesPicker({ amenities, selected, onChange }: Props) {
  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {amenities.map((a) => {
        const isSelected = selected.includes(a.id);
        return (
          <button
            key={a.id}
            type="button"
            onClick={() => toggle(a.id)}
            className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors ${
              isSelected
                ? "border-blue-500 bg-blue-50 text-blue-700"
                : "border-gray-200 bg-white text-gray-700 hover:border-gray-300"
            }`}
          >
            <span>{a.icon}</span>
            <span className="truncate">{a.name}</span>
          </button>
        );
      })}
    </div>
  );
}
```

- [x] **Step 3: Create AmenitiesStep**

`src/modules/host/components/steps/AmenitiesStep.tsx`:

```tsx
"use client";

import { useTranslations } from "next-intl";
import { AmenitiesPicker } from "../AmenitiesPicker";
import type { PropertyFormData } from "../PropertyForm";
import type { AmenityWithTranslation } from "@/modules/host/queries/get-amenities";
import type { Locale } from "@/shared/types";

type Props = {
  formData: PropertyFormData;
  amenities: AmenityWithTranslation[];
  locale: Locale; // passed from parent but not needed here — amenities already have locale-aware names
  updateField: <K extends keyof PropertyFormData>(key: K, value: PropertyFormData[K]) => void;
  onNext: () => void;
  onBack: () => void;
};

// Note: locale prop is accepted for API consistency with other steps but not used directly.
// Amenities were fetched server-side with the correct locale, so `a.name` is already localized.
export function AmenitiesStep({ formData, amenities, updateField, onNext, onBack }: Props) {
  const t = useTranslations("host.createProperty");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{t("steps.amenities")}</h2>
        <p className="text-sm text-gray-500">{t("amenities.hint")}</p>
      </div>

      <AmenitiesPicker
        amenities={amenities}
        selected={formData.amenityIds}
        onChange={(ids) => updateField("amenityIds", ids)}
      />

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex-1 rounded-md border border-gray-300 py-2 text-sm"
        >
          {t("navigation.back")}
        </button>
        <button
          type="button"
          onClick={onNext}
          className="flex-1 rounded-md bg-blue-600 py-2 text-sm font-medium text-white"
        >
          {t("navigation.next")}
        </button>
      </div>
    </div>
  );
}
```

- [x] **Step 4: Build**

```bash
pnpm build
```

- [x] **Step 5: Commit Sub-PR 3c**

```bash
git add src/modules/host/queries/get-amenities.ts src/modules/host/components/AmenitiesPicker.tsx src/modules/host/components/steps/AmenitiesStep.tsx
git commit -m "feat: add amenities query, picker, and step"
git push origin feat/create-property-3c
# Open PR: feat/create-property-3c → feat/create-property
```

---

## Sub-PR 3d — Photo Upload

Branch: `feat/create-property-3d` from `feat/create-property`

---

### Task 13: Photo Server Actions + Tests

**Files:**

- Create: `src/modules/host/actions/get-property-photo-signed-url.ts`
- Create: `src/modules/host/actions/save-property-photo.ts`
- Create: `src/modules/host/__tests__/photo-actions.test.ts`

- [x] **Step 1: Write failing tests**

> ⚠️ IMPLEMENTATION NOTE: Tests were written after the actions (TDD catch-up), not before.
> Final test file has 12 tests (vs 9 in original plan) — added UNAUTHORIZED, INVALID_INPUT,
> PROPERTY_NOT_FOUND coverage for savePropertyPhoto. USER_ID uses UUID format to match real
> Supabase auth IDs. `rateLimit` mock has no default (each test sets it explicitly for clarity).
> Added `/* eslint-disable @typescript-eslint/no-explicit-any */` at top (required for vi mock patterns).

`src/modules/host/__tests__/photo-actions.test.ts`:

```ts
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/shared/db", () => ({
  db: { select: vi.fn(), insert: vi.fn() },
}));
vi.mock("@/shared/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));
vi.mock("@/shared/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));
// Rate limit mock: default to allowed (success: true) — individual tests can override
vi.mock("@/shared/middleware/rate-limit", () => ({
  rateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

import { db } from "@/shared/db";
import { createClient } from "@/shared/lib/supabase/server";
import { rateLimit } from "@/shared/middleware/rate-limit";
import { getPropertyPhotoSignedUrl } from "../actions/get-property-photo-signed-url";
import { savePropertyPhoto } from "../actions/save-property-photo";

// UUIDs required — USER_ID must match Supabase auth ID format for storagePath prefix checks
const PROPERTY_ID = "550e8400-e29b-41d4-a716-446655440000";
const USER_ID = "660e8400-e29b-41d4-a716-446655440000";

function mockAuth(userId: string | null = USER_ID) {
  vi.mocked(createClient).mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: userId ? { id: userId } : null },
        error: userId ? null : new Error("no session"),
      }),
    },
    storage: {
      from: vi.fn().mockReturnValue({
        createSignedUploadUrl: vi.fn().mockResolvedValue({
          data: { signedUrl: "https://signed.url/upload", path: "some/path" },
          error: null,
        }),
      }),
    },
  } as any);
}

function mockOwnership(found = true) {
  vi.mocked(db.select).mockReturnValue({
    from: vi.fn().mockReturnValue({
      innerJoin: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(found ? [{ propertyId: PROPERTY_ID }] : []),
      }),
    }),
  } as any);
}

describe("getPropertyPhotoSignedUrl", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns INVALID_PROPERTY_ID for non-UUID propertyId", async () => {
    const result = await getPropertyPhotoSignedUrl("not-a-uuid", "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "INVALID_PROPERTY_ID" });
  });

  it("returns UNAUTHORIZED when not authenticated", async () => {
    mockAuth(null);
    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "UNAUTHORIZED" });
  });

  it("returns RATE_LIMITED when rate limit exceeded", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: false } as any);
    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "RATE_LIMITED" });
  });

  it("returns INVALID_MIME_TYPE for disallowed MIME", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/gif", 1000);
    expect(result).toEqual({ success: false, error: "INVALID_MIME_TYPE" });
  });

  it("returns FILE_TOO_LARGE when size exceeds 10MB", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 11 * 1024 * 1024);
    expect(result).toEqual({ success: false, error: "FILE_TOO_LARGE" });
  });

  it("returns PROPERTY_NOT_FOUND when property does not belong to host", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    mockOwnership(false);
    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "PROPERTY_NOT_FOUND" });
  });

  it("returns signed URL on success", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([{ propertyId: PROPERTY_ID }]),
          }),
        }),
      } as any)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([{ count: 0 }]),
        }),
      } as any);

    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toMatchObject({
      success: true,
      signedUrl: expect.any(String),
      storagePath: expect.any(String),
    });
  });
});

describe("savePropertyPhoto", () => {
  beforeEach(() => vi.clearAllMocks());

  const VALID_STORAGE_PATH = `property-photos/${USER_ID}/${PROPERTY_ID}/photo.jpg`;
  const VALID_INPUT = {
    propertyId: PROPERTY_ID,
    storagePath: VALID_STORAGE_PATH,
    url: "https://example.com/photo.jpg",
    sortOrder: 0,
  };

  it("returns UNAUTHORIZED when not authenticated", async () => {
    mockAuth(null);
    const result = await savePropertyPhoto(VALID_INPUT);
    expect(result).toEqual({ success: false, error: "UNAUTHORIZED" });
  });

  it("returns INVALID_INPUT on bad input", async () => {
    mockAuth();
    const result = await savePropertyPhoto({
      propertyId: "bad",
      storagePath: "",
      url: "not-url",
      sortOrder: -1,
    });
    expect(result).toEqual({ success: false, error: "INVALID_INPUT" });
  });

  it("returns PROPERTY_NOT_FOUND when property not owned by host", async () => {
    mockAuth();
    mockOwnership(false);
    const result = await savePropertyPhoto(VALID_INPUT);
    expect(result).toEqual({ success: false, error: "PROPERTY_NOT_FOUND" });
  });

  it("returns INVALID_STORAGE_PATH when path prefix does not match user/propertyId", async () => {
    mockAuth();
    mockOwnership(true);
    const result = await savePropertyPhoto({
      ...VALID_INPUT,
      storagePath: `property-photos/other-user/${PROPERTY_ID}/photo.jpg`,
    });
    expect(result).toEqual({ success: false, error: "INVALID_STORAGE_PATH" });
  });

  it("returns success and inserts photo on valid input", async () => {
    mockAuth();
    mockOwnership(true);
    vi.mocked(db.insert).mockReturnValue({
      values: vi.fn().mockResolvedValue([]),
    } as any);

    const result = await savePropertyPhoto(VALID_INPUT);
    expect(result).toEqual({ success: true });
    expect(db.insert).toHaveBeenCalledOnce();
  });
});
```

- [x] **Step 2: Run — expect FAIL**

```bash
pnpm test src/modules/host/__tests__/photo-actions.test.ts
```

- [x] **Step 3: Create getPropertyPhotoSignedUrl**

`src/modules/host/actions/get-property-photo-signed-url.ts`:

```ts
"use server";

import { randomUUID } from "crypto";
import { eq, and, count } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/shared/db";
import { properties, propertyPhotos } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { rateLimit } from "@/shared/middleware/rate-limit";

const ALLOWED_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;
type AllowedMime = (typeof ALLOWED_MIMES)[number];
const MIME_EXT: Record<AllowedMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_SIZE = 10 * 1024 * 1024;
const MAX_PHOTOS = 20;

// UUID validation schema — prevents path traversal or malformed IDs reaching the DB
const uuidSchema = z.string().uuid();

type Result =
  | { success: true; signedUrl: string; storagePath: string }
  | { success: false; error: string };

export async function getPropertyPhotoSignedUrl(
  propertyId: string,
  mimeType: string,
  fileSizeBytes: number
): Promise<Result> {
  // 0. Validate propertyId is a valid UUID — prevents path injection in storagePath construction
  if (!uuidSchema.safeParse(propertyId).success)
    return { success: false, error: "INVALID_PROPERTY_ID" };

  // 1. Auth
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { success: false, error: "UNAUTHORIZED" };

  // 1b. Rate limit: max 20 signed URL requests per 5 min per user (B-03)
  // rateLimit(identifier, limitKey) — 'upload' key = 20 req / 5min (defined in rate-limit.ts)
  const { success: notLimited } = await rateLimit(user.id, "upload");
  if (!notLimited) return { success: false, error: "RATE_LIMITED" };

  // 2. Validate MIME
  if (!ALLOWED_MIMES.includes(mimeType as AllowedMime))
    return { success: false, error: "INVALID_MIME_TYPE" };

  // 3. Validate size (client-reported — defence-in-depth)
  if (fileSizeBytes > MAX_SIZE) return { success: false, error: "FILE_TOO_LARGE" };

  // 4. Verify property belongs to this host (IDOR prevention)
  const owned = await db
    .select({ propertyId: properties.id })
    .from(properties)
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
    )
    .where(eq(properties.id, propertyId));

  if (owned.length === 0) return { success: false, error: "PROPERTY_NOT_FOUND" };

  // 5. Check photo count cap
  const [countRow] = await db
    .select({ count: count() })
    .from(propertyPhotos)
    .where(eq(propertyPhotos.propertyId, propertyId));

  // Number() cast: Drizzle count() on PostgreSQL bigint may return string in some driver versions
  if (Number(countRow?.count ?? 0) >= MAX_PHOTOS)
    return { success: false, error: "MAX_PHOTOS_REACHED" };

  // 6. Generate server-side filename (V-02 — never use client filename)
  const ext = MIME_EXT[mimeType as AllowedMime];
  const storagePath = `property-photos/${user.id}/${propertyId}/${randomUUID()}.${ext}`;

  // 7. Create signed upload URL
  // NOTE: createSignedUploadUrl only accepts { upsert } — TTL is configured in Supabase Dashboard bucket settings
  const { data, error } = await supabase.storage
    .from("property-photos")
    .createSignedUploadUrl(storagePath);

  if (error || !data) {
    logger.error({ error, userId: user.id, propertyId }, "Failed to create signed upload URL");
    return { success: false, error: "SIGNED_URL_FAILED" };
  }

  return { success: true, signedUrl: data.signedUrl, storagePath };
}
```

- [x] **Step 4: Create savePropertyPhoto**

`src/modules/host/actions/save-property-photo.ts`:

```ts
"use server";

import { eq, and } from "drizzle-orm";
import { db } from "@/shared/db";
import { properties, propertyPhotos } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { savePropertyPhotoSchema } from "@/modules/host/validators/property";

type Result = { success: true } | { success: false; error: string };

export async function savePropertyPhoto(input: {
  propertyId: string;
  storagePath: string;
  url: string;
  sortOrder: number;
}): Promise<Result> {
  // 1. Auth
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { success: false, error: "UNAUTHORIZED" };

  // 2. Validate
  const parsed = savePropertyPhotoSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "INVALID_INPUT" };
  const data = parsed.data;

  // 3. Verify property belongs to this host (IDOR)
  const owned = await db
    .select({ propertyId: properties.id })
    .from(properties)
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
    )
    .where(eq(properties.id, data.propertyId));

  if (owned.length === 0) return { success: false, error: "PROPERTY_NOT_FOUND" };

  // 4. Verify storage path prefix (BLOCKER V-31)
  const expectedPrefix = `property-photos/${user.id}/${data.propertyId}/`;
  if (!data.storagePath.startsWith(expectedPrefix)) {
    logger.warn(
      { userId: user.id, storagePath: data.storagePath },
      "Storage path prefix mismatch — possible IDOR attempt"
    );
    return { success: false, error: "INVALID_STORAGE_PATH" };
  }

  // 5. Insert photo metadata — return DB row ID so client can sync id for deletePropertyPhoto
  const [inserted] = await db
    .insert(propertyPhotos)
    .values({
      propertyId: data.propertyId,
      storagePath: data.storagePath,
      url: data.url,
      thumbnailUrl: data.url,
      sortOrder: data.sortOrder,
    })
    .returning({ photoId: propertyPhotos.id });

  return { success: true, photoId: inserted.photoId };
}
```

- [x] **Step 5: Run tests — expect PASS**

```bash
pnpm test src/modules/host/__tests__/photo-actions.test.ts
```

- [x] **Step 6: Commit**

```bash
git add src/modules/host/actions/get-property-photo-signed-url.ts src/modules/host/actions/save-property-photo.ts src/modules/host/__tests__/photo-actions.test.ts
git commit -m "feat: add photo signed URL + save photo actions with tests"
```

---

### Task 14: PropertyPhotoUpload Component + PhotoStep

**Files:**

- Create: `src/modules/host/components/PropertyPhotoUpload.tsx`
- Create: `src/modules/host/components/steps/PhotoStep.tsx`

- [x] **Step 1: Create PropertyPhotoUpload**

`src/modules/host/components/PropertyPhotoUpload.tsx`:

```tsx
"use client";

import { useRef, useCallback } from "react";
import { useTranslations } from "next-intl";
import imageCompression from "browser-image-compression";
import { getPropertyPhotoSignedUrl } from "@/modules/host/actions/get-property-photo-signed-url";
import { savePropertyPhoto } from "@/modules/host/actions/save-property-photo";
import { clientEnv } from "@/config/env.client";

export type UploadedPhoto = {
  id: string; // client-only UUID for list key
  file?: File; // optional — restored photos from DB have no File object
  preview: string; // URL.createObjectURL for new uploads, "" for restored photos
  status: "pending" | "uploading" | "done" | "error";
  storagePath?: string;
  url?: string;
  error?: string;
  sortOrder: number;
};

type PhotosUpdater = (prev: UploadedPhoto[]) => UploadedPhoto[];

type Props = {
  propertyId: string;
  photos: UploadedPhoto[];
  // Accepts a functional updater to avoid stale-closure race conditions during parallel uploads
  onPhotosChange: (updater: PhotosUpdater) => void;
};

const MAX_PHOTOS = 20;
const ALLOWED_MIMES = ["image/jpeg", "image/png", "image/webp"];

export function PropertyPhotoUpload({ propertyId, photos, onPhotosChange }: Props) {
  const t = useTranslations("host.createProperty");
  const inputRef = useRef<HTMLInputElement>(null);

  // Functional update pattern: each parallel upload reads the *latest* photos state,
  // not the snapshot captured at the time uploadSinglePhoto was called (stale closure fix)
  const updatePhoto = useCallback(
    (id: string, patch: Partial<UploadedPhoto>) => {
      onPhotosChange((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    },
    [onPhotosChange]
  );

  async function uploadSinglePhoto(photo: UploadedPhoto): Promise<void> {
    // Guard: restored photos from DB have no File object — should never be re-uploaded
    if (!photo.file) return;
    updatePhoto(photo.id, { status: "uploading" });
    try {
      // 1. Client-side MIME check
      if (!ALLOWED_MIMES.includes(photo.file.type)) {
        updatePhoto(photo.id, { status: "error", error: "Invalid file type" });
        return;
      }
      if (photo.file.size > 10 * 1024 * 1024) {
        updatePhoto(photo.id, { status: "error", error: "File too large (max 10MB)" });
        return;
      }

      // 2. EXIF strip + compress via browser-image-compression
      const compressed = await imageCompression(photo.file, {
        maxSizeMB: 8,
        maxWidthOrHeight: 2000,
        useWebWorker: true,
        fileType: photo.file.type as "image/jpeg" | "image/png" | "image/webp",
      });

      // 3. Get signed upload URL from server
      const urlResult = await getPropertyPhotoSignedUrl(
        propertyId,
        compressed.type,
        compressed.size
      );
      if (!urlResult.success) {
        updatePhoto(photo.id, { status: "error", error: urlResult.error });
        return;
      }
      const { signedUrl, storagePath } = urlResult;

      // 4. Upload directly to Supabase Storage (bypass server)
      const uploadRes = await fetch(signedUrl, {
        method: "PUT",
        body: compressed,
        headers: { "Content-Type": compressed.type },
      });
      if (!uploadRes.ok) {
        updatePhoto(photo.id, { status: "error", error: "Upload failed" });
        return;
      }

      // 5. Build the stored URL from storagePath.
      //    IMPORTANT: This is a PRIVATE bucket — there is no /object/public/ endpoint.
      //    We store the storagePath in DB. For display (e.g. ReviewStep), use the
      //    blob preview URL already in photo.preview — server generates signed READ URLs in SP4.
      //    The url field in DB stores the canonical storage path for future signed URL generation.
      //    ENV FIX: use Zod-validated clientEnv instead of raw process.env (avoids runtime undefined)
      const storedUrl = `${clientEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${storagePath}`;
      // Note: storedUrl is NOT directly accessible — it requires a signed read URL (generated in SP4)

      // 6. Save metadata to DB
      const saveResult = await savePropertyPhoto({
        propertyId,
        storagePath,
        url: storedUrl,
        sortOrder: photo.sortOrder,
      });
      if (!saveResult.success) {
        updatePhoto(photo.id, { status: "error", error: "Failed to save photo" });
        return;
      }

      // BUG FIX: sync client id → DB row id so deletePropertyPhoto can find the record
      onPhotosChange((prev) =>
        prev.map((p) =>
          p.id === photo.id
            ? { ...p, id: saveResult.photoId, status: "done", storagePath, url: storedUrl }
            : p
        )
      );
    } catch (err) {
      // Log client-side upload errors for debugging (server logger not available here)
      console.error("[PropertyPhotoUpload] uploadSinglePhoto failed", err);
      updatePhoto(photo.id, { status: "error", error: "Unexpected error" });
    }
  }

  async function handleFilesSelected(files: FileList | null) {
    if (!files) return;
    // STALE-SNAPSHOT FIX: compute remaining + sortOrder inside the functional updater,
    // not from `photos` prop. If two drop events fire before React commits the first update,
    // both would read the same `photos.length` and assign colliding sortOrders.
    const allFiles = Array.from(files);
    let photosToUpload: UploadedPhoto[] = [];

    onPhotosChange((prev) => {
      const remaining = MAX_PHOTOS - prev.length;
      const newFiles = allFiles.slice(0, remaining);
      if (newFiles.length === 0) return prev;
      photosToUpload = newFiles.map((file, i) => ({
        id: crypto.randomUUID(),
        file,
        preview: URL.createObjectURL(file),
        status: "pending" as const,
        sortOrder: prev.length + i, // ← computed from latest prev, not stale prop
      }));
      return [...prev, ...photosToUpload];
    });

    // Parallel upload — Promise.allSettled so one failure doesn't cancel others
    if (photosToUpload.length > 0) {
      await Promise.allSettled(photosToUpload.map((p) => uploadSinglePhoto({ ...p })));
    }
  }

  function removePhoto(id: string) {
    const photo = photos.find((p) => p.id === id);
    if (photo) URL.revokeObjectURL(photo.preview);
    onPhotosChange((prev) => prev.filter((p) => p.id !== id));
  }

  return (
    <div className="space-y-4">
      {/* Drop zone */}
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFilesSelected(e.dataTransfer.files);
        }}
        className="flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-gray-300 p-8 text-center hover:border-blue-400"
      >
        <p className="text-sm text-gray-500">{t("photos.dragHint")}</p>
        <p className="text-xs text-gray-400 mt-1">{t("photos.hint")}</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => handleFilesSelected(e.target.files)}
        />
      </div>

      {/* Photo grid */}
      {photos.length > 0 && (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="relative aspect-square rounded-md overflow-hidden border"
            >
              {/* Restored photos have no blob preview (private bucket) — show placeholder */}
              {photo.preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- blob: URLs are not supported by next/image
                <img
                  src={photo.preview}
                  alt={`Property photo ${photo.sortOrder + 1}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full flex items-center justify-center bg-gray-100">
                  <svg
                    className="h-8 w-8 text-gray-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.5}
                      d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 18h16.5M3.75 6h16.5"
                    />
                  </svg>
                </div>
              )}

              {/* Status overlay */}
              {photo.status === "uploading" && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                </div>
              )}
              {photo.status === "error" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-red-500/80 p-2">
                  <p className="text-xs text-white text-center">{photo.error}</p>
                  <button
                    type="button"
                    onClick={() => uploadSinglePhoto(photo)}
                    className="mt-1 text-xs text-white underline"
                  >
                    {t("photos.retry")}
                  </button>
                </div>
              )}
              {photo.status === "done" && (
                <div className="absolute top-1 right-1 rounded-full bg-green-500 p-0.5">
                  <svg
                    className="h-3 w-3 text-white"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={3}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>
              )}

              {/* Remove button */}
              <button
                type="button"
                onClick={() => removePhoto(photo.id)}
                className="absolute bottom-1 right-1 rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
              >
                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-gray-400">
        {photos.length} / {MAX_PHOTOS} photos
      </p>
    </div>
  );
}
```

- [x] **Step 2: Create PhotoStep**

`src/modules/host/components/steps/PhotoStep.tsx`:

```tsx
"use client";

import { useRef, useEffect } from "react";
import { useTranslations } from "next-intl";
import { createPropertyDraft } from "@/modules/host/actions/create-property-draft";
import { getPropertyPhotos } from "@/modules/host/actions/get-property-photos";
import { PropertyPhotoUpload, type UploadedPhoto } from "../PropertyPhotoUpload";
import type { PropertyFormData } from "../PropertyForm";

type PhotosUpdater = (prev: UploadedPhoto[]) => UploadedPhoto[];

type Props = {
  formData: PropertyFormData;
  propertyId: string | null;
  setPropertyId: (id: string) => void;
  // photos lifted to PropertyForm so they survive step transitions (Back from Review → Photos)
  photos: UploadedPhoto[];
  onPhotosChange: (updater: PhotosUpdater) => void;
  onNext: () => void;
  onBack: () => void;
};

export function PhotoStep({
  formData,
  propertyId,
  setPropertyId,
  photos,
  onPhotosChange,
  onNext,
  onBack,
}: Props) {
  const t = useTranslations("host.createProperty");
  const [isCreatingDraft, setIsCreatingDraft] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  // RACE-CONDITION FIX: useRef tracks in-flight creation synchronously (useState batches updates).
  // Without this, two rapid clicks both pass the `if (propertyId) return` check and create two drafts.
  const isCreatingRef = useRef(false);

  // On page reload, photos state is lost (File objects can't be serialized to localStorage).
  // When propertyId is restored from localStorage, fetch existing photos from DB so the user
  // doesn't re-upload — which would create duplicates in Supabase Storage.
  useEffect(() => {
    if (!propertyId) return;
    getPropertyPhotos(propertyId).then((result) => {
      if (!result.success || result.photos.length === 0) return;
      const restored: UploadedPhoto[] = result.photos.map((p) => ({
        id: p.id,
        preview: "", // no blob URL — private bucket can't display directly
        status: "done" as const,
        storagePath: p.storagePath,
        url: p.url,
        sortOrder: p.sortOrder,
      }));
      // Functional updater: only restore if photos is still empty (guard against overwriting
      // in-progress uploads if effect fires at an unexpected time)
      onPhotosChange((prev) => (prev.length > 0 ? prev : restored));
    });
  }, [propertyId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Step 5 entry point: create draft first if not already created
  async function ensureDraftCreated(): Promise<string | null> {
    if (propertyId) return propertyId;
    if (isCreatingRef.current) return null; // already in flight — do nothing

    isCreatingRef.current = true;
    setIsCreatingDraft(true);
    setDraftError(null);
    try {
      const result = await createPropertyDraft({
        type: formData.type,
        bookingMode: formData.bookingMode,
        paymentPolicy: formData.paymentPolicy,
        cancellationPolicy: formData.cancellationPolicy,
        petFriendly: formData.petFriendly,
        latitude: formData.latitude,
        longitude: formData.longitude,
        translations: formData.translations,
        amenityIds: formData.amenityIds,
      });

      if (!result.success) {
        setDraftError(t("errors.draftFailed"));
        return null;
      }
      setPropertyId(result.propertyId);
      return result.propertyId;
    } finally {
      isCreatingRef.current = false;
      setIsCreatingDraft(false);
    }
  }

  const doneCount = photos.filter((p) => p.status === "done").length;
  const isUploading = photos.some((p) => p.status === "uploading");
  // canProceed: at least 1 photo done AND no uploads in progress.
  // Photos with 'error' status can be retried or removed — don't block user indefinitely.
  const canProceed = doneCount > 0 && !isUploading;

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">{t("steps.photos")}</h2>
      <p className="text-sm text-gray-500">{t("photos.hint")}</p>

      {isCreatingDraft && (
        <div className="rounded-md bg-blue-50 p-3 text-sm text-blue-700">
          {t("photos.preparing")}
        </div>
      )}

      {draftError && (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{draftError}</div>
      )}

      {/* BUG-01 FIX: Only ONE upload component rendered at a time.
          Before propertyId: show placeholder that triggers draft creation.
          After propertyId:  show the real upload component.
          Do NOT render both — it causes duplicate upload UIs and state conflicts. */}
      {!propertyId ? (
        <div
          onClick={async () => {
            await ensureDraftCreated();
          }}
          className="flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-gray-300 p-8 text-center hover:border-blue-400"
        >
          <p className="text-sm text-gray-500">{t("photos.dragHint")}</p>
          <p className="text-xs text-gray-400 mt-1">{t("photos.preparing")}</p>
        </div>
      ) : (
        <PropertyPhotoUpload
          propertyId={propertyId}
          photos={photos}
          onPhotosChange={onPhotosChange}
        />
      )}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onBack}
          disabled={isCreatingDraft}
          className="flex-1 rounded-md border border-gray-300 py-2 text-sm disabled:opacity-50"
        >
          {t("navigation.back")}
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!canProceed}
          className="flex-1 rounded-md bg-blue-600 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {t("navigation.next")}
        </button>
      </div>
    </div>
  );
}
```

- [x] **Step 3: Run full test suite**

```bash
pnpm test
```

Expected: all tests pass.

- [x] **Step 4: Build**

```bash
pnpm build
```

Expected: passes with no TypeScript errors.

- [x] **Step 5: Commit Sub-PR 3d**

```bash
git add src/modules/host/components/PropertyPhotoUpload.tsx src/modules/host/components/steps/PhotoStep.tsx
git commit -m "feat: add parallel photo upload with per-photo progress (3d)"
git push origin feat/create-property-3d
# Open PR: feat/create-property-3d → feat/create-property
```

---

## Final: Merge + Verify

- [x] **Step 1: Merge all sub-PRs into feat/create-property**

Merge order: 3a → 3b → 3c → 3d. Resolve any conflicts in `index.ts` (additive — keep all exports).

- [x] **Step 2: Run all tests**

```bash
pnpm test
```

Expected: all pass.

- [x] **Step 3: Final build**

```bash
pnpm build
```

Expected: passes. Fix any remaining type errors.

- [x] **Step 4: Manual smoke test**

1. Start dev server: `pnpm dev`
2. Log in as a host user
3. Navigate to `/en/properties/new`
4. Complete all 6 wizard steps
5. Verify in Drizzle Studio (`pnpm db:studio`):
   - `properties` row with `status = 'draft'`, `location` not NULL
   - Two `property_translations` rows (th + en)
   - `property_amenities` rows (if selected)
   - `property_photos` rows with valid `storage_path` and `url`
6. Verify photos exist in Supabase Storage `property-photos` bucket
7. Refresh browser on step 2 — confirm form data restored from localStorage

- [x] **Step 5: Open final PR**

```bash
git push origin feat/create-property
# Open PR: feat/create-property → feat/sub-project-3
```

---

## Post-Implementation Fixes

### Fix: `pnpm db:seed` — URL construction from individual env vars

**Problem:** `seed.ts` originally read `process.env.DATABASE_URL` after `dotenv.config()`, but `.env.local` stores individual parts (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) — not a combined `DATABASE_URL` key. The combined URL is only assembled in `src/config/env.server.ts` at runtime.

**Fix applied to `src/shared/db/seed.ts`:**

```ts
config({ path: ".env.local" });
const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
if (!DB_HOST || !DB_USER || !DB_PASSWORD || !DB_NAME)
  throw new Error("Missing DB env vars (DB_HOST, DB_USER, DB_PASSWORD, DB_NAME) in .env.local");
const DATABASE_URL = `postgresql://${DB_USER}:${encodeURIComponent(DB_PASSWORD)}@${DB_HOST}:${DB_PORT ?? 5432}/${DB_NAME}`;
```

**Also fixed:** `package.json` `db:seed` script changed from `npx tsx` → `pnpm dlx tsx` (npx not available in pnpm workspaces).

### Fix: `0001_custom_constraints.sql` — PostGIS `location` column was never applied

**Problem:** `createPropertyDraft` runs `UPDATE properties SET location = ST_SetSRID(...)` but the `location GEOGRAPHY(POINT, 4326)` column did not exist in the database. The file `src/shared/db/migrations/0001_custom_constraints.sql` was created manually and is **not** in the Drizzle journal (`meta/_journal.json`) — so `pnpm db:migrate` never executed it.

**Symptom:** `PostgresError: column "location" of relation "properties" does not exist` on every `createPropertyDraft` call.

**Fix:** Applied the migration manually using a one-off `tsx` script (now deleted) that called `sql.unsafe(stmt)` for each statement. Key statement applied:

```sql
ALTER TABLE properties ADD COLUMN IF NOT EXISTS location GEOGRAPHY(POINT, 4326);
CREATE INDEX IF NOT EXISTS idx_properties_location ON properties USING GIST (location);
```

**Action for future environments (staging/prod):** Run `0001_custom_constraints.sql` statements directly via `psql` or Supabase SQL Editor before deploying — this file is not auto-applied by `pnpm db:migrate`.

---

### Fix: Supabase Storage RLS — `property-photos` bucket needs upload policy

**Problem:** `getPropertyPhotoSignedUrl` calls `supabase.storage.from("property-photos").createSignedUploadUrl(...)` but gets `StorageApiError: new row violates row-level security policy (403)`. Supabase Storage has RLS enabled by default with no allow policies — so all INSERT operations are rejected even with a valid signed URL.

**Fix:** Add this RLS policy in Supabase Dashboard → Storage → `property-photos` → Policies:

```sql
CREATE POLICY "Authenticated users can upload own photos"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'property-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
```

> `foldername(name)[1]` = first path segment = `{userId}` (storage path is `property-photos/{userId}/{propertyId}/file.jpg`). This prevents any user from writing into another user's folder (IDOR).

**This is infra config — not a code change.** Must be applied manually in each Supabase project (dev/staging/prod).

**Status:** Fixed — policy updated to use `[2]` instead of `[1]` (storagePath includes bucket name prefix so userId is at index 2, not 1).

---

### Fix: `PropertyPhotoUpload` — photos stuck in `pending`, upload never triggered

**Problem:** In `handleFilesSelected`, `photosToUpload` was set inside a React functional state updater:

```tsx
let photosToUpload: UploadedPhoto[] = [];
onPhotosChange((prev) => {
  photosToUpload = newFiles.map(...); // set inside updater
  return [...prev, ...photosToUpload];
});
if (photosToUpload.length > 0) { // runs BEFORE updater executes in React 19
  await Promise.allSettled(...);
}
```

In React 19 concurrent mode, the updater function is not called synchronously when `setState` is invoked — it's deferred. So `photosToUpload` was still `[]` when the `if` check ran → `uploadSinglePhoto` was never called → all photos stayed in `"pending"` status forever → Next button stayed disabled.

**Symptom:** Photos appear in the grid with no spinner/checkmark/error overlay; Next button always disabled.

**Fix applied to `src/modules/host/components/PropertyPhotoUpload.tsx`:**

```tsx
async function handleFilesSelected(files: FileList | null) {
  if (!files) return;
  const allFiles = Array.from(files);
  const remaining = MAX_PHOTOS - photos.length;
  const newFiles = allFiles.slice(0, remaining);
  if (newFiles.length === 0) return;

  const newPhotos: UploadedPhoto[] = newFiles.map((file, i) => ({
    id: crypto.randomUUID(),
    file,
    preview: URL.createObjectURL(file),
    status: "pending" as const,
    sortOrder: photos.length + i,
  }));

  onPhotosChange((prev) => [...prev, ...newPhotos]);
  await Promise.allSettled(newPhotos.map((p) => uploadSinglePhoto({ ...p })));
}
```

Build `newPhotos` synchronously before calling `setState`, so it's immediately available for `uploadSinglePhoto`.

### Fix: Duplicate photos on reload — fetch existing photos from DB on step 5 mount

**Problem:** `photos` state lives in React memory — `File` objects cannot be serialized to localStorage, so page reload clears all photos. With `propertyId` restored from localStorage but `photos` empty, user re-uploads the same photos → duplicate rows in `property_photos` table and duplicate files in Supabase Storage.

**Fix — 4 files changed:**

1. **`src/modules/host/actions/get-property-photos.ts`** (new) — auth-guarded server action returning existing `property_photos` rows for a property
2. **`src/modules/host/components/PropertyPhotoUpload.tsx`** — `file?: File` (optional), guard in `uploadSinglePhoto`, placeholder UI for photos with no preview blob
3. **`src/modules/host/components/steps/PhotoStep.tsx`** — `useEffect` on `propertyId` change: fetch existing photos, populate state as `status: "done"` with empty preview

**`src/modules/host/actions/get-property-photos.ts`:**

```ts
"use server";

import { eq, and } from "drizzle-orm";
import { db } from "@/shared/db";
import { properties, propertyPhotos } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";
import { z } from "zod";

const uuidSchema = z.string().uuid();

type Result =
  | { success: true; photos: { id: string; storagePath: string; url: string; sortOrder: number }[] }
  | { success: false; error: string };

export async function getPropertyPhotos(propertyId: string): Promise<Result> {
  if (!uuidSchema.safeParse(propertyId).success)
    return { success: false, error: "INVALID_PROPERTY_ID" };

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return { success: false, error: "UNAUTHORIZED" };

  // Verify ownership (IDOR prevention)
  const owned = await db
    .select({ id: properties.id })
    .from(properties)
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
    )
    .where(eq(properties.id, propertyId));
  if (owned.length === 0) return { success: false, error: "NOT_FOUND" };

  const photos = await db
    .select({
      id: propertyPhotos.id,
      storagePath: propertyPhotos.storagePath,
      url: propertyPhotos.url,
      sortOrder: propertyPhotos.sortOrder,
    })
    .from(propertyPhotos)
    .where(eq(propertyPhotos.propertyId, propertyId))
    .orderBy(propertyPhotos.sortOrder);

  return { success: true, photos };
}
```

---

### Fix: Show real photo thumbnails using Supabase signed read URLs

**Problem:** Restored photos from DB show as placeholder icons because the `property-photos` bucket is private — there is no public URL. Supabase requires a signed URL (time-limited) to read private objects.

**Files changed:**

- Supabase Dashboard — add SELECT policy (infra, no code)
- `src/modules/host/actions/get-property-photos.ts` — batch-generate signed read URLs alongside DB query
- `src/modules/host/components/steps/PhotoStep.tsx` — use signed URL as `preview` when restoring

---

#### Step 1: Add Storage SELECT policy in Supabase Dashboard

Go to **Supabase Dashboard → Storage → `property-photos` → Policies → New Policy → For full customization**

- **Policy name:** `Authenticated users can read own photos`
- **Allowed operation:** tick ✅ **SELECT** only
- **Target roles:** `authenticated`
- **WITH CHECK expression:** _(leave blank — SELECT uses USING, not WITH CHECK)_
- **USING expression:**

```sql
bucket_id = 'property-photos'
AND (storage.foldername(name))[2] = auth.uid()::text
```

> Same folder structure as INSERT policy — `[2]` is userId because storagePath includes bucket name prefix.

---

#### Step 2: Modify `getPropertyPhotos` to return signed read URLs

`src/modules/host/actions/get-property-photos.ts` — add `createSignedUrls` batch call after DB query:

```ts
"use server";

import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/shared/db";
import { properties, propertyPhotos } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";

const uuidSchema = z.string().uuid();

type Photo = {
  id: string;
  storagePath: string;
  url: string;
  sortOrder: number;
  signedUrl: string; // signed read URL for thumbnail display (1hr TTL)
};
type Result = { success: true; photos: Photo[] } | { success: false; error: string };

export async function getPropertyPhotos(propertyId: string): Promise<Result> {
  if (!uuidSchema.safeParse(propertyId).success)
    return { success: false, error: "INVALID_PROPERTY_ID" };

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return { success: false, error: "UNAUTHORIZED" };

  const owned = await db
    .select({ id: properties.id })
    .from(properties)
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
    )
    .where(eq(properties.id, propertyId));
  if (owned.length === 0) return { success: false, error: "NOT_FOUND" };

  const rows = await db
    .select({
      id: propertyPhotos.id,
      storagePath: propertyPhotos.storagePath,
      url: propertyPhotos.url,
      sortOrder: propertyPhotos.sortOrder,
    })
    .from(propertyPhotos)
    .where(eq(propertyPhotos.propertyId, propertyId))
    .orderBy(propertyPhotos.sortOrder);

  if (rows.length === 0) return { success: true, photos: [] };

  // Batch-generate signed read URLs (1hr TTL) — one round-trip for all photos
  // storagePath in DB includes bucket subfolder prefix ("property-photos/{userId}/{propertyId}/{file}")
  // because createSignedUploadUrl was called with that full path — pass it as-is to createSignedUrls.
  // BUG FIX: do NOT strip "property-photos/" prefix — that path IS the actual path within the bucket.
  const paths = rows.map((r) => r.storagePath);
  const { data: signed, error: signedError } = await supabase.storage
    .from("property-photos")
    .createSignedUrls(paths, 60 * 60); // 1hr TTL

  if (signedError || !signed) {
    return { success: false, error: "SIGNED_URL_FAILED" };
  }

  const photos: Photo[] = rows.map((row, i) => ({
    ...row,
    signedUrl: signed[i]?.signedUrl ?? "",
  }));

  return { success: true, photos };
}
```

---

#### Step 3: Update `PhotoStep` useEffect to use signed URL as preview

`src/modules/host/components/steps/PhotoStep.tsx` — change `preview: ""` to `preview: p.signedUrl`:

```ts
useEffect(() => {
  if (!propertyId) return;
  getPropertyPhotos(propertyId).then((result) => {
    if (!result.success || result.photos.length === 0) return;
    const restored: UploadedPhoto[] = result.photos.map((p) => ({
      id: p.id,
      preview: p.signedUrl, // ← signed read URL for thumbnail display
      status: "done" as const,
      storagePath: p.storagePath,
      url: p.url,
      sortOrder: p.sortOrder,
    }));
    onPhotosChange((prev) => (prev.length > 0 ? prev : restored));
  });
}, [propertyId]); // eslint-disable-line react-hooks/exhaustive-deps
```

---

---

### Fix: Delete photo from Storage + DB when user clicks X

**Problem:** `removePhoto` in `PropertyPhotoUpload.tsx` only removes the photo from local React state. The DB row in `property_photos` and the file in Supabase Storage are never deleted — creating orphaned records that reappear on page reload.

**Files changed:**

- `src/modules/host/actions/delete-property-photo.ts` — new server action
- `src/modules/host/components/PropertyPhotoUpload.tsx` — call action in `removePhoto`

---

#### Step 1: Create `delete-property-photo.ts`

`src/modules/host/actions/delete-property-photo.ts`:

```ts
"use server";

import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/shared/db";
import { propertyPhotos, properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";

const uuidSchema = z.string().uuid();

type Result = { success: true } | { success: false; error: string };

export async function deletePropertyPhoto(photoId: string): Promise<Result> {
  if (!uuidSchema.safeParse(photoId).success) return { success: false, error: "INVALID_PHOTO_ID" };

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return { success: false, error: "UNAUTHORIZED" };

  // Fetch photo + verify ownership in one query (IDOR protection)
  const rows = await db
    .select({ storagePath: propertyPhotos.storagePath })
    .from(propertyPhotos)
    .innerJoin(properties, eq(properties.id, propertyPhotos.propertyId))
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
    )
    .where(eq(propertyPhotos.id, photoId));

  if (rows.length === 0) return { success: false, error: "NOT_FOUND" };

  const { storagePath } = rows[0];

  // Delete from Storage first — if this fails we keep the DB row (consistent)
  const { error: storageError } = await supabase.storage
    .from("property-photos")
    .remove([storagePath]);
  if (storageError) return { success: false, error: "STORAGE_DELETE_FAILED" };

  // Delete DB row
  await db.delete(propertyPhotos).where(eq(propertyPhotos.id, photoId));

  return { success: true };
}
```

---

#### Step 2: Update `removePhoto` in `PropertyPhotoUpload.tsx`

Only call the server action when the photo has a `storagePath` (i.e., it was fully uploaded). Photos that are still `pending` or `error` (no storagePath) only need state removal.

```tsx
import { deletePropertyPhoto } from "@/modules/host/actions/delete-property-photo";

// Replace existing removePhoto function:
function removePhoto(id: string) {
  const photo = photos.find((p) => p.id === id);
  if (!photo) return;

  // Revoke blob URL to free memory
  if (photo.preview?.startsWith("blob:")) URL.revokeObjectURL(photo.preview);

  // Optimistic removal — remove from UI immediately
  onPhotosChange((prev) => prev.filter((p) => p.id !== id));

  // If uploaded to Storage+DB, delete server-side (fire-and-forget; errors logged server-side)
  if (photo.storagePath) {
    deletePropertyPhoto(id);
  }
}
```

> **Why optimistic removal:** Waiting for the server round-trip before removing from UI feels sluggish. If the server delete fails (rare), the orphan stays in Storage/DB but the user can move on — acceptable tradeoff. The DB row would reappear on next reload, but that's a minor edge case.

---

## Acceptance Criteria Checklist

- [x] Property created with correct `host_id` (from `host_profiles.id`, not `user.id`)
- [x] Both `th` and `en` rows in `property_translations`
- [x] Amenities saved in `property_amenities`
- [x] Location stored as PostGIS `GEOGRAPHY(POINT, 4326)` — not NULL
- [x] Slug generated server-side: `slugify(en_name)-nanoid(6)`
- [x] Photos in private Supabase Storage `property-photos` bucket
- [x] Photo `url` and `storage_path` stored in `property_photos`
- [x] Files > 10MB rejected
- [x] Invalid MIME types rejected
- [x] `storage_path` prefix verified before DB insert
- [x] Max 20 photos enforced
- [x] EXIF stripped via `browser-image-compression`
- [x] Form state in localStorage (survives refresh on steps 1–4)
- [x] Parallel upload with per-photo progress UI
- [x] `LocationPicker` uses `dynamic({ ssr: false })`
- [x] All visible strings use i18n keys
- [x] `revalidatePath` called after draft creation
- [x] Audit log inserted on property creation
- [x] `pnpm build` passes

---

## Security & Correctness Hardening — Critical + High Issues

> **Source:** Comprehensive code review (2026-04-19) using security-reviewer + code-reviewer analysis.
> Issues are ordered by severity. All 8 issues (1 Critical, 7 High) must be fixed before this branch merges.

---

### FIND-001 🔴 Critical | `save-property-photo.ts` — Unhandled DB insert exception + orphaned Storage file

**Location:** `src/modules/host/actions/save-property-photo.ts`, line 55–66
**CVSS Category:** Reliability / Data Integrity
**CWE:** CWE-755 (Improper Handling of Exceptional Conditions)

**Problem:**
`db.insert(...).returning()` has no try/catch. If the DB throws (timeout, constraint violation, connection drop) after the file is already uploaded to Supabase Storage, the action propagates an unhandled exception (500). The Storage file exists with no corresponding DB record — an orphan that can never be found or deleted through the app.

**Impact:**

- Storage bucket accumulates unreachable files indefinitely
- Host loses the uploaded photo silently
- No server log entry for the failed insert (no logger call)

**Fix — `src/modules/host/actions/save-property-photo.ts`:**

```ts
// Replace the current bare insert with try/catch + structured error
try {
  const [inserted] = await db
    .insert(propertyPhotos)
    .values({
      propertyId: data.propertyId,
      storagePath: data.storagePath,
      url: data.url,
      thumbnailUrl: data.url,
      sortOrder: data.sortOrder,
    })
    .returning({ photoId: propertyPhotos.id });

  if (!inserted) {
    logger.error(
      { userId: user.id, storagePath: data.storagePath },
      "savePropertyPhoto: insert returned no row"
    );
    return { success: false, error: "INSERT_FAILED" };
  }
  return { success: true, photoId: inserted.photoId };
} catch (err) {
  logger.error(
    { err, userId: user.id, storagePath: data.storagePath },
    "savePropertyPhoto DB insert failed — orphaned storage file at storagePath"
  );
  return { success: false, error: "DB_INSERT_FAILED" };
}
```

**Why log `storagePath` on failure:** This is the only way ops can manually clean up the orphaned file. The log entry provides the exact bucket path needed for `supabase.storage.from("property-photos").remove([storagePath])`.

**Verification:** Run `pnpm test src/modules/host/__tests__/photo-actions.test.ts` — add test case for DB insert throw.

---

### FIND-002 🟠 High | `get-property-photo-signed-url.ts` — `photoSignedUrlSchema` not used (validator drift)

**Location:** `src/modules/host/actions/get-property-photo-signed-url.ts`, lines 30–40
**CVSS Category:** Input Validation
**CWE:** CWE-20 (Improper Input Validation)

**Problem:**
`photoSignedUrlSchema` exists in `validators/property.ts` and is exported and tested, but the action performs its own fragmented manual checks (inline UUID schema, manual MIME `includes()`, manual size check). If `photoSignedUrlSchema` is tightened in the future (e.g. MIME list changes, size cap reduces), the action silently keeps its old logic — validator and action drift apart undetected.

**Security note:** The UUID pre-auth check on `propertyId` (before calling `getUser()`) is intentional — it prevents path injection without a DB call. This should be preserved as a first guard.

**Fix — `src/modules/host/actions/get-property-photo-signed-url.ts`:**

```ts
import { photoSignedUrlSchema } from "@/modules/host/validators/property";

export async function getPropertyPhotoSignedUrl(
  propertyId: string,
  mimeType: string,
  fileSizeBytes: number
): Promise<Result> {
  // Pre-auth UUID guard — fast reject before DB/auth (keeps path injection prevention)
  if (!z.string().uuid().safeParse(propertyId).success)
    return { success: false, error: "INVALID_PROPERTY_ID" };

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { success: false, error: "UNAUTHORIZED" };

  // Single schema validates all three inputs together (replaces fragmented manual checks)
  const parsed = photoSignedUrlSchema.safeParse({ propertyId, mimeType, fileSizeBytes });
  if (!parsed.success) return { success: false, error: "INVALID_INPUT" };
  const data = parsed.data;

  // ... rest of action uses data.propertyId, data.mimeType, data.fileSizeBytes
}
```

**Verification:** All existing `getPropertyPhotoSignedUrl` tests in `photo-actions.test.ts` must still pass.

> ⚠️ **Breaking change on 2 test assertions:** Collapsing fragmented checks into `photoSignedUrlSchema` changes the error codes for MIME and size errors. Update these two test cases:
>
> ```ts
> // BEFORE (photo-actions.test.ts lines 76-88)
> expect(result).toEqual({ success: false, error: "INVALID_MIME_TYPE" });
> expect(result).toEqual({ success: false, error: "FILE_TOO_LARGE" });
>
> // AFTER — both now return the unified schema error
> expect(result).toEqual({ success: false, error: "INVALID_INPUT" });
> expect(result).toEqual({ success: false, error: "INVALID_INPUT" });
> ```
>
> The test _descriptions_ ("returns INVALID_MIME_TYPE for disallowed MIME" / "returns FILE_TOO_LARGE when size exceeds 10MB") should also be renamed to match the new error code.

---

### FIND-003 🟠 High | `photo-actions.test.ts` — `savePropertyPhoto` mock missing `.returning()` chain

**Location:** `src/modules/host/__tests__/photo-actions.test.ts`, `savePropertyPhoto` describe block
**CWE:** CWE-617 (Reachable Assertion / Incorrect Test)

**Problem:**
The DB mock for `savePropertyPhoto` does not include `.returning()` in its chain. The real action calls `.values(...).returning({ photoId: propertyPhotos.id })`, but the mock resolves at `.values()` and returns `[]`. In the actual code, `const [inserted] = []` → `inserted` is `undefined` → `inserted.photoId` throws `TypeError: Cannot read properties of undefined`. The test passes only because the mock bypasses this code path entirely. Also, the success assertion checks `{ success: true }` but the real return is `{ success: true, photoId: string }`.

**Fix — `src/modules/host/__tests__/photo-actions.test.ts`:**

```ts
// Inside the "returns success and inserts photo on valid input" test case:
vi.mocked(db.insert).mockReturnValue({
  values: vi.fn().mockReturnValue({
    returning: vi.fn().mockResolvedValue([{ photoId: "photo-db-uuid-123" }]),
  }),
} as any);

// Fix the assertion:
expect(result).toEqual({ success: true, photoId: "photo-db-uuid-123" });
```

Add additional test case for DB insert throwing:

```ts
it("returns DB_INSERT_FAILED when DB insert throws", async () => {
  mockAuth();
  // ... mock ownership check ...
  vi.mocked(db.insert).mockReturnValue({
    values: vi.fn().mockReturnValue({
      returning: vi.fn().mockRejectedValue(new Error("DB timeout")),
    }),
  } as any);

  const result = await savePropertyPhoto(VALID_INPUT);
  expect(result).toEqual({ success: false, error: "DB_INSERT_FAILED" });
});
```

**Verification:** `pnpm test src/modules/host/__tests__/photo-actions.test.ts` — all save tests pass, including the new DB-throw case.

---

### FIND-004 🟠 High | `delete-property-photo.ts` — No try/catch on `db.delete` (Storage/DB inconsistency on failure)

**Location:** `src/modules/host/actions/delete-property-photo.ts`, line 49
**CVSS Category:** Reliability / Data Integrity
**CWE:** CWE-755 (Improper Handling of Exceptional Conditions)

**Problem:**
Storage delete succeeds → `db.delete` throws → action propagates unhandled 500. The Storage file is gone but the DB row still exists, pointing to a non-existent file. Any subsequent `getPropertyPhotos` call will include this row, generate a signed URL for a missing file, and serve a broken image URL (or an empty string) to the review step.

**Fix — `src/modules/host/actions/delete-property-photo.ts`:**

```ts
// Replace bare db.delete with try/catch
try {
  await db.delete(propertyPhotos).where(eq(propertyPhotos.id, photoId));
} catch (err) {
  logger.error(
    { err, photoId, userId: user.id, storagePath },
    "deletePropertyPhoto: DB delete failed after Storage delete — stale DB record remains"
  );
  return { success: false, error: "DB_DELETE_FAILED" };
}
```

**Verification:** Add test case for DB delete throwing after successful Storage mock.

---

### FIND-005 🟠 High | `deletePropertyPhoto` has zero test coverage

**Location:** `src/modules/host/__tests__/photo-actions.test.ts` — describe block missing
**CVSS Category:** Testing / Security
**CWE:** CWE-1164 (Irrelevant Code / Missing Test)

**Problem:**
`deletePropertyPhoto` contains the most complex ownership query in the photo module (triple join: `propertyPhotos` → `properties` → `hostProfiles`). An IDOR bug here would let any authenticated user delete another host's photos. Zero test coverage means this critical path is never verified.

**Required test cases — add `describe("deletePropertyPhoto")` to `photo-actions.test.ts`:**

First, add new helper functions after the existing `mockOwnership` function. The delete action has a different query shape (two `innerJoin` calls) and needs `storage.remove` mocked separately:

```ts
// ─── helpers for deletePropertyPhoto tests ───────────────────────────────────

// Holds a reference to the remove mock so we can assert on it
let removeMock: ReturnType<typeof vi.fn>;

// Overrides createClient so storage.remove is trackable
function mockAuthForDelete(userId: string | null = USER_ID) {
  removeMock = vi.fn();
  vi.mocked(createClient).mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: userId ? { id: userId } : null },
        error: userId ? null : new Error("no session"),
      }),
    },
    storage: {
      from: vi.fn().mockReturnValue({ remove: removeMock }),
    },
  } as any);
}

// deletePropertyPhoto SELECT query: propertyPhotos → properties → hostProfiles (two innerJoins)
function mockPhotoOwnership(storagePath: string, found = true) {
  vi.mocked(db.select).mockReturnValue({
    from: vi.fn().mockReturnValue({
      innerJoin: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue(found ? [{ storagePath }] : []),
        }),
      }),
    }),
  } as any);
}

function mockStorageRemoveSuccess() {
  removeMock.mockResolvedValue({ error: null });
}

function mockStorageRemoveError(message: string) {
  removeMock.mockResolvedValue({ error: new Error(message) });
}
```

Then add the `deletePropertyPhoto` import and describe block:

```ts
import { deletePropertyPhoto } from "../actions/delete-property-photo";

describe("deletePropertyPhoto", () => {
  const PHOTO_ID = "550e8400-e29b-41d4-a716-446655440001";
  const STORAGE_PATH = `property-photos/${USER_ID}/${PROPERTY_ID}/photo.jpg`;

  beforeEach(() => vi.clearAllMocks());

  it("returns INVALID_PHOTO_ID for non-UUID input", async () => {
    const result = await deletePropertyPhoto("not-a-uuid");
    expect(result).toEqual({ success: false, error: "INVALID_PHOTO_ID" });
  });

  it("returns UNAUTHORIZED when not logged in", async () => {
    mockAuthForDelete(null);
    const result = await deletePropertyPhoto(PHOTO_ID);
    expect(result).toEqual({ success: false, error: "UNAUTHORIZED" });
  });

  it("returns NOT_FOUND for another user's photo (IDOR prevention)", async () => {
    mockAuthForDelete();
    mockPhotoOwnership(STORAGE_PATH, false); // DB returns empty — not owned by this user
    const result = await deletePropertyPhoto(PHOTO_ID);
    expect(result).toEqual({ success: false, error: "NOT_FOUND" });
    expect(removeMock).not.toHaveBeenCalled(); // Storage.remove must NOT be called
  });

  it("returns STORAGE_DELETE_FAILED when Storage.remove errors", async () => {
    mockAuthForDelete();
    mockPhotoOwnership(STORAGE_PATH);
    mockStorageRemoveError("RLS violation");
    const result = await deletePropertyPhoto(PHOTO_ID);
    expect(result).toEqual({ success: false, error: "STORAGE_DELETE_FAILED" });
    expect(vi.mocked(db.delete)).not.toHaveBeenCalled(); // DB delete must NOT be called
  });

  it("returns DB_DELETE_FAILED when db.delete throws after Storage succeeds", async () => {
    mockAuthForDelete();
    mockPhotoOwnership(STORAGE_PATH);
    mockStorageRemoveSuccess();
    vi.mocked(db.delete).mockReturnValue({
      where: vi.fn().mockRejectedValue(new Error("DB timeout")),
    } as any);
    const result = await deletePropertyPhoto(PHOTO_ID);
    expect(result).toEqual({ success: false, error: "DB_DELETE_FAILED" });
  });

  it("returns success and calls both Storage.remove and db.delete", async () => {
    mockAuthForDelete();
    mockPhotoOwnership(STORAGE_PATH);
    mockStorageRemoveSuccess();
    vi.mocked(db.delete).mockReturnValue({
      where: vi.fn().mockResolvedValue(undefined),
    } as any);
    const result = await deletePropertyPhoto(PHOTO_ID);
    expect(result).toEqual({ success: true });
    expect(removeMock).toHaveBeenCalledWith([STORAGE_PATH]);
  });
});
```

> **Note:** `db.delete` is not yet in the existing mock (`vi.mock("@/shared/db", ...)` only exposes `select` and `insert`). Add `delete: vi.fn()` to the db mock object at the top of the test file.

**Verification:** `pnpm test src/modules/host/__tests__/photo-actions.test.ts` — all 5 new cases pass.

---

### FIND-006 🟠 High | `PropertyPhotoUpload.tsx` — `removePhoto` may call delete with stale client UUID

**Location:** `src/modules/host/components/PropertyPhotoUpload.tsx`, `removePhoto` function + `UploadedPhoto` type
**CWE:** CWE-362 (Race Condition)

**Problem:**
After `uploadSinglePhoto` completes, the code swaps `photo.id` from a client UUID to the DB row UUID. If the user clicks X during the race window — after the state swap but before React re-renders — the rendered `photo.id` in the button's `onClick` is still the client UUID. Calling `deletePropertyPhoto(clientUUID)` returns NOT_FOUND, leaving an orphaned file in Storage + DB.

The plan's earlier fix (reading from `prev` inside the updater) doesn't actually solve this: `prev.find((p) => p.id === clientUUID)` returns `undefined` when state already has the DB UUID, so the photo is neither removed from the UI nor deleted from the server. Both operations silently fail.

**Root cause:** `id` is used as both the stable React key/filter key AND the DB identifier. Swapping it creates an unavoidable inconsistency window.

**Fix — add a separate `dbId` field so `id` is always stable:**

**Step 1: Update `UploadedPhoto` type:**

```ts
export type UploadedPhoto = {
  id: string; // stable client UUID — never changes; used as React key + UI filter
  dbId?: string; // DB row UUID — set after savePropertyPhoto; undefined until then
  file?: File;
  preview: string;
  status: "pending" | "uploading" | "done" | "error";
  storagePath?: string;
  url?: string;
  error?: string;
  sortOrder: number;
};
```

**Step 2: In `uploadSinglePhoto`, set `dbId` instead of swapping `id`:**

```ts
// BEFORE (swapped id — causes race):
onPhotosChange((prev) =>
  prev.map((p) =>
    p.id === photo.id
      ? { ...p, id: saveResult.photoId, status: "done", storagePath, url: storedUrl }
      : p
  )
);

// AFTER (id stays stable; dbId holds DB UUID):
onPhotosChange((prev) =>
  prev.map((p) =>
    p.id === photo.id
      ? { ...p, dbId: saveResult.photoId, status: "done", storagePath, url: storedUrl }
      : p
  )
);
```

**Step 3: In `removePhoto`, use `dbId` for the server delete call:**

```ts
function removePhoto(id: string) {
  const photo = photos.find((p) => p.id === id); // safe: id is stable client UUID, never swapped
  if (!photo) return;

  if (photo.preview?.startsWith("blob:")) URL.revokeObjectURL(photo.preview);

  onPhotosChange((prev) => prev.filter((p) => p.id !== id));

  // Use dbId (DB row UUID) for server delete; storagePath confirms upload completed
  if (photo.storagePath && photo.dbId) {
    deletePropertyPhoto(photo.dbId);
  }
}
```

**Step 4: Update `PhotoStep.tsx` restored photos to set `dbId`:**

```ts
const restored: UploadedPhoto[] = result.photos.map((p) => ({
  id: p.id, // for restored photos, id is the DB UUID (used as stable key)
  dbId: p.id, // also set dbId so removePhoto can find and delete the record
  preview: p.signedUrl,
  status: "done" as const,
  storagePath: p.storagePath,
  url: p.url,
  sortOrder: p.sortOrder,
}));
```

**Why this works:**

- New uploads: `id` = client UUID (never changes) → React key is stable, filter always finds the photo
- New uploads after save: `dbId` = DB UUID → delete action always gets the correct DB UUID
- Restored photos: `id` = DB UUID (stable), `dbId` = DB UUID → `removePhoto` uses `dbId` correctly
- No race window: `id` never changes, so the button's `onClick` always passes the correct lookup key

**Verification:** Upload a photo → immediately click X before the green checkmark renders. Check Supabase DB and Storage: the record and file must both be deleted. Also verify restored photos (reload page on step 5) can be deleted correctly.

---

### FIND-007 🟠 High | `PropertyPhotoUpload.tsx` — Blob URLs not revoked on component unmount (memory leak)

**Location:** `src/modules/host/components/PropertyPhotoUpload.tsx`
**CWE:** CWE-401 (Missing Release of Memory after Effective Lifetime)

**Problem:**
Blob URLs (`URL.createObjectURL(file)`) are created per photo on line 127 and stored in `photo.preview`. They are only revoked in `removePhoto`. If the user navigates away (Back button, closes tab, or advances to Review without manually deleting photos), all blob URLs remain allocated for the entire browser session. On mobile this can cause visible memory pressure.

**Fix — add cleanup `useEffect` to `PropertyPhotoUpload.tsx`:**

```ts
// Add inside PropertyPhotoUpload, after existing hooks:
useEffect(() => {
  return () => {
    // Revoke all blob URLs on unmount to free browser memory
    photos.forEach((p) => {
      if (p.preview?.startsWith("blob:")) URL.revokeObjectURL(p.preview);
    });
  };
}, []); // eslint-disable-line react-hooks/exhaustive-deps — intentional: runs only on unmount
```

**Why empty deps array:** We want this to run only on unmount, capturing the final `photos` via closure from the last render. A `[photos]` dep array would re-run (and revoke!) on every photos change — which would revoke URLs for photos still being displayed.

**Verification:** Open Chrome DevTools → Memory tab → take heap snapshot before and after navigating away from the photo step. Blob URL count should return to baseline.

---

### FIND-012 🟠 High | `PhotoStep.tsx` — `useEffect` suppresses exhaustive-deps for `onPhotosChange`

**Location:** `src/modules/host/components/steps/PhotoStep.tsx`, line 40–55
**CWE:** CWE-1265 (Unintended Reentrant Invocation / Stale Closure)

**Problem:**
`onPhotosChange` is called inside the `useEffect` but excluded from its dependency array (suppressed with `// eslint-disable-line`). In `PropertyForm.tsx` line 183, `onPhotosChange` is an inline arrow: `(updater) => setPhotos(updater)` — a new function reference on every render. Including it in the dep array would cause the effect to re-run on every parent render, fetching photos in a loop.

**Root cause is in `PropertyForm.tsx`** — the inline arrow is not memoized.

**Fix — Step 1: memoize `onPhotosChange` in `PropertyForm.tsx`:**

```ts
// Add useCallback wrapper
const handlePhotosChange = useCallback(
  (updater: (prev: UploadedPhoto[]) => UploadedPhoto[]) => {
    setPhotos(updater);
  },
  [] // setPhotos is stable — safe empty deps
);

// Pass to PhotoStep:
onPhotosChange = { handlePhotosChange };
```

**Fix — Step 2: remove eslint-disable and add `onPhotosChange` to dep array in `PhotoStep.tsx`:**

```ts
useEffect(() => {
  if (!propertyId) return;
  getPropertyPhotos(propertyId).then((result) => {
    if (!result.success || result.photos.length === 0) return;
    const restored: UploadedPhoto[] = result.photos.map((p) => ({
      id: p.id,
      preview: p.signedUrl,
      status: "done" as const,
      storagePath: p.storagePath,
      url: p.url,
      sortOrder: p.sortOrder,
    }));
    onPhotosChange((prev) => (prev.length > 0 ? prev : restored));
  });
}, [propertyId, onPhotosChange]); // onPhotosChange is now stable via useCallback
```

**Verification:** React StrictMode in dev will double-invoke the effect — photos must still be fetched exactly once and not loop.

---

### Implementation Order

Fix in this sequence to minimize test churn:

| Order | Issue    | Files                                                            | Status  |
| ----- | -------- | ---------------------------------------------------------------- | ------- |
| 1     | FIND-012 | `PropertyForm.tsx` → `PhotoStep.tsx`                             | ✅ Done |
| 2     | FIND-007 | `PropertyPhotoUpload.tsx`                                        | ✅ Done |
| 3     | FIND-006 | `PropertyPhotoUpload.tsx`                                        | ✅ Done |
| 4     | FIND-001 | `save-property-photo.ts`                                         | ✅ Done |
| 5     | FIND-004 | `delete-property-photo.ts`                                       | ✅ Done |
| 6     | FIND-002 | `get-property-photo-signed-url.ts`                               | ✅ Done |
| 7     | FIND-003 | `photo-actions.test.ts` (update existing mock)                   | ✅ Done |
| 8     | FIND-005 | `photo-actions.test.ts` (add deletePropertyPhoto describe block) | ✅ Done |

**Commits landed (2026-04-20):**

1. `820a042` — `fix(host): memoize onPhotosChange + stable dbId field + revoke blob URLs on unmount (FIND-012, FIND-006, FIND-007)`
2. `3f7ba41` — `fix(host): guard DB operations with try/catch in save + delete photo actions (FIND-001, FIND-004)`
3. `00e7847` — `fix(host): use photoSignedUrlSchema in action + fix savePropertyPhoto mock + add deletePropertyPhoto tests (FIND-002, FIND-003, FIND-005)`

---

## Post-Hardening Review (2026-04-20)

Comprehensive multi-skill review (security-reviewer + code-reviewer + systemic-debugger) run after initial hardening commits. Found additional issues.

### NEW-A: Bugs to Fix

#### NEW-A1 — No try/catch on ownership SELECT in `save-property-photo.ts`

**Severity:** High — DB timeout on ownership check propagates as unhandled 500

**Location:** `src/modules/host/actions/save-property-photo.ts` line 33

**Fix:** Wrap ownership `db.select` in try/catch:

```ts
let owned: { propertyId: string }[];
try {
  owned = await db
    .select({ propertyId: properties.id })
    .from(properties)
    .innerJoin(...)
    .where(eq(properties.id, data.propertyId));
} catch (err) {
  logger.error({ err, userId: user.id }, "savePropertyPhoto: DB ownership check failed");
  return { success: false, error: "DB_ERROR" };
}
if (owned.length === 0) return { success: false, error: "PROPERTY_NOT_FOUND" };
```

#### NEW-A2 — No try/catch on ownership SELECT in `delete-property-photo.ts`

**Severity:** High — same unhandled 500 on DB timeout

**Location:** `src/modules/host/actions/delete-property-photo.ts` line 26

**Fix:** Same pattern as NEW-A1 — wrap the `db.select` in try/catch returning `DB_ERROR`.

#### NEW-A3 — No try/catch on either SELECT in `get-property-photo-signed-url.ts`

**Severity:** High — ownership SELECT (line 56) and count SELECT (line 68) both unprotected

**Fix:** Wrap each in try/catch returning `DB_ERROR`.

#### NEW-A4 — No try/catch anywhere in `get-property-photos.ts`

**Severity:** High — ownership SELECT (line 32) and photos SELECT (line 42) both unprotected

**Fix:** Wrap each in try/catch returning `DB_ERROR`.

#### NEW-A5 — Blob URL cleanup useEffect captures stale `photos = []` (FIND-007 not fully fixed)

**Severity:** Medium — blob URLs are never revoked on unmount; memory leak

**Location:** `src/modules/host/components/PropertyPhotoUpload.tsx` lines 153–159

**Root cause:** `useEffect(() => () => cleanup, [])` runs cleanup with the `photos` array captured at mount (empty array). The fix must use a ref that always points to the latest `photos`.

**Fix:**

```ts
// Track latest photos in a ref so unmount cleanup sees current list (not stale mount-time closure)
const photosRef = useRef<UploadedPhoto[]>(photos);
useEffect(() => {
  photosRef.current = photos;
}, [photos]);

useEffect(() => {
  return () => {
    photosRef.current.forEach((p) => {
      if (p.preview?.startsWith("blob:")) URL.revokeObjectURL(p.preview);
    });
  };
}, []); // eslint-disable-line react-hooks/exhaustive-deps -- intentional: runs only on unmount
```

### NEW-B: Test Gaps to Fix

#### NEW-B1 — Dead `mockReturnValueOnce` in PROPERTY_NOT_FOUND test

**Location:** `src/modules/host/__tests__/photo-actions.test.ts` lines 136–143

**Problem:** After `mockOwnership(false)` (uses `mockReturnValue` = persistent), the action returns early with `PROPERTY_NOT_FOUND` before reaching the photo count SELECT — so the second `mockReturnValueOnce` is never consumed.

**Fix:** Remove the dead `mockReturnValueOnce` block (lines 136–143). The test works correctly with just `mockOwnership(false)`.

#### NEW-B2 — Missing `MAX_PHOTOS_REACHED` and `SIGNED_URL_FAILED` test cases

**Location:** `photo-actions.test.ts` — `getPropertyPhotoSignedUrl` describe block

**Fix:** Add two tests:

- Mock count = MAX_PHOTOS (20), expect `{ success: false, error: "MAX_PHOTOS_REACHED" }`
- Mock `createSignedUploadUrl` to return `{ data: null, error: new Error("storage error") }`, expect `{ success: false, error: "SIGNED_URL_FAILED" }`

#### NEW-B3 — Zero test coverage for `getPropertyPhotos`

**Location:** `photo-actions.test.ts` — no describe block for this action

**Fix:** Add `describe("getPropertyPhotos")` with tests for: `INVALID_PROPERTY_ID`, `UNAUTHORIZED`, `NOT_FOUND`, `SIGNED_URL_FAILED`, and success path.

### NEW-C: Deferred (Document Only, No Fix Now)

| ID     | Issue                                       | Reason Deferred                                                 |
| ------ | ------------------------------------------- | --------------------------------------------------------------- |
| NEW-C1 | `storedUrl` format wrong for private bucket | Display uses `createSignedUrls` anyway; not user-visible        |
| NEW-C2 | TOCTOU on photo count cap                   | Requires DB-level unique constraint or advisory lock; SP4 scope |
| NEW-C3 | `handleFilesSelected` stale snapshot        | Cosmetic edge case (extra file ignored); not a security issue   |

### NEW: Implementation Order

| Order | Issue      | Files                                                                      | Status  |
| ----- | ---------- | -------------------------------------------------------------------------- | ------- |
| 1     | NEW-A5     | `PropertyPhotoUpload.tsx` — photosRef cleanup fix                          | Pending |
| 2     | NEW-A1..A4 | All 4 actions — wrap ownership/count SELECTs in try/catch                  | Pending |
| 3     | NEW-B1     | `photo-actions.test.ts` — remove dead mock                                 | Pending |
| 4     | NEW-B2     | `photo-actions.test.ts` — add MAX_PHOTOS_REACHED + SIGNED_URL_FAILED tests | Pending |
| 5     | NEW-B3     | `photo-actions.test.ts` — add getPropertyPhotos describe block             | Pending |

**Target: 2 commits**

- Commit 4: `fix(host): add try/catch to DB SELECT queries in all actions + fix blob URL stale closure (NEW-A1..A5)`
- Commit 5: `fix(host): remove dead mock + add missing tests (NEW-B1..B3)`

**Final verification (2026-04-20):** ✅ 50/50 tests pass · `pnpm build` clean

---

## Round 2 — Code & Security Review (2026-04-20)

Second pass review found 9 Medium + 3 Low issues across validators, components, queries, and actions. None were addressed in prior commits.

---

### R2-M1 — No `max()` on bilingual fields in `validators/property.ts`

**Severity:** Medium — DB accepts unlimited string length; long inputs can slow queries and bypass UX constraints

**Location:** `src/modules/host/validators/property.ts` lines 9–15 — `bilingualFieldSchema`

**Fix:**

```ts
const bilingualFieldSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().min(1).max(5000),
  address: z.string().min(1).max(500),
  city: z.string().min(1).max(100),
  province: z.string().min(1).max(100),
});
```

---

### R2-M2 — Error messages hardcoded English in `PropertyPhotoUpload.tsx`

**Severity:** Medium — violates `next-intl` rule; Thai users see English-only errors

**Location:** `src/modules/host/components/PropertyPhotoUpload.tsx` lines 53, 57, 86, 100, 114

**Note:** i18n keys already exist in `messages/en.json` and `messages/th.json` — no new keys needed.

| Hardcoded string              | Replace with                  |
| ----------------------------- | ----------------------------- |
| `"Invalid file type"`         | `t("errors.invalidFileType")` |
| `"File too large (max 10MB)"` | `t("errors.fileTooLarge")`    |
| `"Upload failed"`             | `t("errors.uploadFailed")`    |
| `"Failed to save photo"`      | `t("errors.uploadFailed")`    |
| `"Unexpected error"`          | `t("errors.generic")`         |

---

### R2-M3 — `sortOrder` uses stale snapshot of `photos` prop in `handleFilesSelected`

**Severity:** Medium — if parent re-renders between two rapid selections, `photos.length` is stale → duplicate `sortOrder` values in DB

**Location:** `src/modules/host/components/PropertyPhotoUpload.tsx` line 130

**Root cause:** `sortOrder: photos.length + i` reads the prop value at render time. When called inside `onPhotosChange`, the actual `prev.length` may differ.

**Fix:** Pre-generate stable UUIDs and blob URLs outside the updater (since they don't depend on state), then compute `sortOrder` from `prev.length` inside the updater:

```ts
async function handleFilesSelected(files: FileList | null) {
  if (!files) return;
  const allFiles = Array.from(files);

  // Pre-generate IDs and blob URLs before the updater — these don't depend on state
  const candidates = allFiles.map((file) => ({
    id: crypto.randomUUID(),
    file,
    preview: URL.createObjectURL(file),
  }));

  let photosToUpload: UploadedPhoto[] = [];
  let droppedCount = 0;

  onPhotosChange((prev) => {
    const remaining = MAX_PHOTOS - prev.length;
    if (remaining <= 0) {
      droppedCount = candidates.length;
      return prev;
    }
    const accepted = candidates.slice(0, remaining);
    droppedCount = candidates.length - accepted.length;
    photosToUpload = accepted.map((c, i) => ({
      ...c,
      status: "pending" as const,
      sortOrder: prev.length + i, // uses latest prev.length, not stale snapshot
    }));
    return [...prev, ...photosToUpload];
  });

  // R2-M5: notify if some files were silently dropped
  if (droppedCount > 0) setDroppedWarning(true);

  await Promise.allSettled(photosToUpload.map((p) => uploadSinglePhoto({ ...p })));
}
```

**Note:** React executes `setState` updaters synchronously before returning — `photosToUpload` is populated before `Promise.allSettled` runs. In React Strict Mode (double-invocation), the result is idempotent because `candidates` is computed before the updater.

---

### R2-M4 — Private bucket URL stored with public-path format

**Severity:** Medium — URL schema is wrong for private Supabase bucket; should use `/authenticated/` segment

**Location:** `src/modules/host/components/PropertyPhotoUpload.tsx` line 91

**Current:**

```ts
const storedUrl = `${clientEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${storagePath}`;
// → .../storage/v1/object/property-photos/userId/...  (public path, unauthenticated)
```

**Fix:** Use the authenticated path so the stored URL accurately describes the access model:

```ts
// Authenticated private-bucket reference (storagePath already includes bucket prefix)
const storedUrl = `${clientEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/authenticated/${storagePath}`;
// → .../storage/v1/object/authenticated/property-photos/userId/...
```

**Important:** `storedUrl` is stored in DB as a reference only. `getPropertyPhotos` calls `createSignedUrls(paths)` using `storagePath` (bare path within the bucket), NOT `storedUrl`. The two fields serve different purposes and this change does not affect signed URL generation.

---

### R2-M5 — Files exceeding cap silently dropped without notifying user

**Severity:** Medium — user selects 5 files when cap=20 and 18 already uploaded; 3 are accepted, 2 disappear silently

**Location:** `src/modules/host/components/PropertyPhotoUpload.tsx` lines 121–123

**Fix:** Add a `droppedWarning` boolean state. When `droppedCount > 0` after the updater runs, show a warning banner using the existing i18n key `t("photos.maxPhotos")`. Auto-clear after 4 seconds.

```ts
const [droppedWarning, setDroppedWarning] = useState(false);

// In JSX, above the upload zone:
{droppedWarning && (
  <p className="text-sm text-amber-600">{t("photos.maxPhotos")}</p>
)}
```

Use `useEffect` to auto-clear:

```ts
useEffect(() => {
  if (!droppedWarning) return;
  const id = setTimeout(() => setDroppedWarning(false), 4000);
  return () => clearTimeout(id);
}, [droppedWarning]);
```

---

### R2-M6 — `PhotoStep.tsx` shows "Preparing..." before any action is taken

**Severity:** Medium — misleading UX; "Preparing..." implies loading but nothing is happening

**Location:** `src/modules/host/components/steps/PhotoStep.tsx` line 121

**Current:**

```tsx
<p className="text-xs text-gray-400 mt-1">{t("photos.preparing")}</p>
```

`photos.preparing` = "Preparing..." — shown as subtitle in the placeholder div before user clicks.

**Fix:** Replace with the informative hint instead:

```tsx
<p className="text-xs text-gray-400 mt-1">{t("photos.hint")}</p>
```

`photos.hint` = "Upload at least 1 photo. Max 20 photos, 10MB each." — accurate and actionable.

---

### R2-M7 — `ReviewStep.tsx` `isSubmitting` not reset if `router.push` throws

**Severity:** Medium — if navigation fails (network error), button stays permanently disabled; user must reload

**Location:** `src/modules/host/components/steps/ReviewStep.tsx` lines 35–39

**Fix:** Wrap `clearDraft()` in try/catch (not `router.push` — Next.js App Router `router.push` does **not throw** on navigation failure; it navigates to a 404 silently). `clearDraft()` can throw if localStorage is unavailable:

```ts
async function handleSubmit() {
  if (isSubmitting) return; // R2-M8: double-submit guard
  setIsSubmitting(true);
  try {
    clearDraft();
  } catch {
    setIsSubmitting(false);
    return;
  }
  router.push(`/${locale}/host/properties`);
}
```

**Note:** After `router.push` navigates away, the component unmounts and `isSubmitting` is irrelevant — no reset needed on the success path.

---

### R2-M8 — `ReviewStep.tsx` no double-submit guard at function level

**Severity:** Medium — `disabled={isSubmitting}` guards UI only; rapid programmatic calls or race conditions can bypass it

**Location:** `src/modules/host/components/steps/ReviewStep.tsx` `handleSubmit`

**Fix:** Add `if (isSubmitting) return;` at top of `handleSubmit` (combined with R2-M7 fix above).

---

### R2-M9 — `get-amenities.ts` `innerJoin` silently drops amenities with missing translations

**Severity:** Medium — a seeded amenity without a translation row for the requested locale vanishes from the list without any warning

**Location:** `src/modules/host/queries/get-amenities.ts` line 22

**Decision after review:** Keep `innerJoin` — switching to `leftJoin` introduces complexity, requires a type guard (`(r): r is AmenityWithTranslation => r.name !== null`), and creates a latent multi-tenant data-leak surface if amenity IDs become tenant-scoped in a future sprint. The `innerJoin` behavior is semantically correct: only amenities with a translation for the requested locale should appear in that locale's UI.

**Fix:** Keep `innerJoin`. Add a logger.warn by comparing the result count against the total amenity count:

```ts
import { count as countFn } from "drizzle-orm";
import { logger } from "@/shared/lib/logger";

// After the existing innerJoin query, add:
const [total] = await db.select({ count: countFn() }).from(amenities);
if (rows.length < Number(total?.count ?? 0)) {
  logger.warn(
    { locale, returned: rows.length, total: Number(total?.count ?? 0) },
    "getAmenities: some amenities have no translation for this locale — check seed data"
  );
}
return rows;
```

**Note:** This adds one extra SELECT (cheap — amenities table is small and rarely changes). Amenities are typically fetched once per page load and cached at the server component level.

---

### R2-L1 — `create-property-draft.ts` hardcodes locale strings in `revalidatePath`

**Severity:** Low — adding a new locale requires a code change

**Location:** `src/modules/host/actions/create-property-draft.ts` lines 130–131

**Fix:**

```ts
import { LOCALES } from "@/shared/types";
// ...
LOCALES.forEach((locale) => revalidatePath(`/${locale}/properties`, "page"));
```

---

### R2-L2 — `get-property-photos.ts` `signedUrl ?? ""` is ambiguous

**Severity:** Low — empty string fallback looks the same as "no preview" — caller cannot distinguish storage failure from missing preview

**Location:** `src/modules/host/actions/get-property-photos.ts` line 66 (post-linter renumber)

**Fix:** Use `null` as fallback and update the `Photo` type. In `PhotoStep.tsx`, filter out restored photos where `signedUrl` is null (don't restore unloadable photos to avoid broken thumbnails):

```ts
// get-property-photos.ts
type Photo = {
  id: string;
  storagePath: string;
  url: string;
  sortOrder: number;
  signedUrl: string | null;
};
// ...
signedUrl: signed[i]?.signedUrl ?? null,
```

```ts
// PhotoStep.tsx — use explicit type predicate so TypeScript narrows correctly (no `as string` cast)
type PhotoWithSignedUrl = (typeof result.photos)[number] & { signedUrl: string };

const restored: UploadedPhoto[] = result.photos
  .filter((p): p is PhotoWithSignedUrl => p.signedUrl !== null)
  .map((p) => ({
    id: p.id,
    dbId: p.id,
    preview: p.signedUrl, // narrowed to string by type predicate — no cast needed
    status: "done" as const,
    storagePath: p.storagePath,
    url: p.url,
    sortOrder: p.sortOrder,
  }));
```

**Why type predicate:** TypeScript does not automatically narrow `string | null` after `.filter((p) => p.signedUrl !== null)` for nested object properties. The explicit predicate `(p): p is PhotoWithSignedUrl` makes the narrowing explicit and removes the need for `as string` casts that would otherwise hide type errors in future refactors.

---

### R2-L3 — `PropertyForm.tsx` uses array index as `key` in progress bar

**Severity:** Low — steps array is static so no bugs occur today, but violates React best-practice

**Location:** `src/modules/host/components/PropertyForm.tsx` line 219

**Fix:**

```tsx
{STEP_LABELS.map((label, i) => (
  <div key={label} className="flex items-center">
```

---

### R2: Required Test Changes

| Fix   | File                          | What to add                                                                                                                |
| ----- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| R2-M1 | `property-validators.test.ts` | 5 tests: name >200, description >5000, address >500, city >100, province >100 chars → all reject                           |
| R2-M9 | `get-amenities.test.ts` (new) | 3 tests: happy path, some missing translations (logger.warn called), all missing (empty array)                             |
| R2-L2 | `photo-actions.test.ts`       | 1 test in `getPropertyPhotos`: mock `createSignedUrls` returning `[{ signedUrl: null }]` → verify response field is `null` |

**No component tests for R2-M3, R2-M5, R2-M7/M8** — React component unit tests don't exist in this codebase; these are verified manually via the dev server.

---

### R2: Implementation Order

Group by commit to minimize diff churn and test reruns:

| Order | Issues       | Files                                     | Commit   |
| ----- | ------------ | ----------------------------------------- | -------- |
| 1     | R2-M1        | `validators/property.ts`                  | Commit 6 |
| 2     | R2-M2        | `PropertyPhotoUpload.tsx`                 | Commit 6 |
| 3     | R2-M5        | `PropertyPhotoUpload.tsx`                 | Commit 6 |
| 4     | R2-M6        | `PhotoStep.tsx`                           | Commit 6 |
| 5     | R2-M3        | `PropertyPhotoUpload.tsx`                 | Commit 7 |
| 6     | R2-M4        | `PropertyPhotoUpload.tsx`                 | Commit 7 |
| 7     | R2-M7, R2-M8 | `ReviewStep.tsx`                          | Commit 7 |
| 8     | R2-M9        | `get-amenities.ts`                        | Commit 8 |
| 9     | R2-L1        | `create-property-draft.ts`                | Commit 8 |
| 10    | R2-L2        | `get-property-photos.ts`, `PhotoStep.tsx` | Commit 8 |
| 11    | R2-L3        | `PropertyForm.tsx`                        | Commit 8 |

**Commits:**

- Commit 6: `fix(host): add max() to bilingual fields + i18n error messages + cap notification + PhotoStep hint text (R2-M1, M2, M5, M6)`
- Commit 7: `fix(host): sortOrder in updater + authenticated storage URL + ReviewStep double-submit guard (R2-M3, M4, M7, M8)`
- Commit 8: `fix(host): innerJoin warn + locale loop revalidatePath + null signedUrl type predicate + stable progress key (R2-M9, L1, L2, L3)`
- Commit 9: `test(host): max length validation + getAmenities coverage + null signedUrl assertion (R2-M1, M9, L2 tests)`

---

## Round 3 — Production Bug Fixes (2026-04-20)

Two runtime bugs discovered during manual testing of the photo upload flow.

---

### BUG-01 — `handleFilesSelected`: `photosToUpload` always `[]` — no uploads ever happen

**Severity:** Critical — all photo uploads silently fail

**Location:** `src/modules/host/components/PropertyPhotoUpload.tsx` — `handleFilesSelected`

**Root cause:**
React 18 `setState(updater)` does NOT call the updater synchronously. The updater is queued and flushed after the current JavaScript execution context yields. The previous implementation assigned `photosToUpload` inside the updater and then immediately used it in `Promise.allSettled`:

```ts
let photosToUpload: UploadedPhoto[] = [];
onPhotosChange((prev) => {
  photosToUpload = accepted.map(...); // updater NOT called yet
  return [...prev, ...photosToUpload];
});
// photosToUpload is still [] here — updater has not run
await Promise.allSettled(photosToUpload.map((p) => uploadSinglePhoto({ ...p }))); // [] → no uploads
```

The photos appeared in the UI (React eventually flushed the update) in `"pending"` status with no overlay, but `uploadSinglePhoto` was never called for any of them.

**Symptom:** Photos appear in the grid after selection but never get a green checkmark, spinner, or error. No `getPropertyPhotoSignedUrl` or `savePropertyPhoto` calls appear in the terminal.

**Fix:** Compute `photosToUpload` synchronously before calling `onPhotosChange`, using `photos.length` from the prop (correct since `handleFilesSelected` is triggered by a single user event, not called concurrently):

```ts
const currentCount = photos.length;
const remaining = MAX_PHOTOS - currentCount;

if (remaining <= 0) {
  setDroppedWarning(true);
  return;
}

const accepted = candidates.slice(0, remaining);
if (candidates.length > accepted.length) setDroppedWarning(true);

const photosToUpload: UploadedPhoto[] = accepted.map((c, i) => ({
  ...c,
  status: "pending" as const,
  sortOrder: currentCount + i,
}));

onPhotosChange((prev) => [...prev, ...photosToUpload]); // functional updater still used for safe append
await Promise.allSettled(photosToUpload.map((p) => uploadSinglePhoto({ ...p }))); // now non-empty
```

---

### BUG-02 — Blob URLs revoked on step transition — photos show as broken on Back navigation

**Severity:** High — UX break: navigating step 5 → 6 → Back shows broken images

**Location:** `src/modules/host/components/PropertyPhotoUpload.tsx` (cleanup effect) + `src/modules/host/components/PropertyForm.tsx`

**Root cause:**
The `useEffect` cleanup in `PropertyPhotoUpload` revoked all blob URLs on unmount. `PropertyPhotoUpload` unmounts whenever the user leaves step 5 (e.g., clicks Next → step 6). When the user pressed Back to return to step 5:

1. `PropertyPhotoUpload` remounted
2. `getPropertyPhotos` was called and returned fresh signed URLs
3. BUT the restore condition `prev.length > 0 ? prev : restored` prevented restoration because photos were still in `PropertyForm.photos` state
4. The photos in state still had the revoked blob URLs as `preview` → images were broken

**Fix:** Move blob URL cleanup to `PropertyForm` (which unmounts only when the user actually leaves the page, not on step transitions). Remove the cleanup effect from `PropertyPhotoUpload` entirely.

`PropertyForm.tsx`:

```ts
import { useState, useEffect, useCallback, useRef } from "react";
// ...
const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
const photosRef = useRef<UploadedPhoto[]>([]);
useEffect(() => {
  photosRef.current = photos;
}, [photos]);
useEffect(() => {
  return () => {
    photosRef.current.forEach((p) => {
      if (p.preview?.startsWith("blob:")) URL.revokeObjectURL(p.preview);
    });
  };
}, []);
```

`PropertyPhotoUpload.tsx`: Remove `photosRef` tracking effect and cleanup effect. Keep `useRef` import (still needed for `inputRef`).

**Result:** Blob URLs remain valid across step 5 ↔ 6 transitions. Photos display correctly when navigating Back.

---

## Round 4 — Security Audit Fixes (2026-04-20)

> Full audit scope: all 5 server actions, 3 validators, 1 query, 10 components, 3 test files.
> Overall risk before fixes: **Low** — auth/IDOR fundamentals were solid. No Critical/High findings.

---

### FIND-001 (Medium) — FIXED: Client-supplied URL stored in DB without storagePath verification

**Symptom:** `savePropertyPhoto` accepted `{ storagePath, url }` from the client. `storagePath` was prefix-checked but `url` was only validated as `z.string().url()` — any URL including external domains passed.

**Risk:** A malicious host could store `url: "https://external-site.com/image.jpg"` in `property_photos.url` alongside a valid `storagePath`. If future code renders `propertyPhotos.url` directly (e.g., host dashboard thumbnails), it would display attacker-controlled images.

**Fix:**

- Removed `url` field from `savePropertyPhotoSchema` and from the action's input type
- Removed `url` from `PropertyPhotoUpload.tsx` call site (also removed now-unused `clientEnv` import)
- Server derives `url` from validated `storagePath`:

```ts
// save-property-photo.ts
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const derivedUrl = `${supabaseUrl}/storage/v1/object/authenticated/${data.storagePath}`;
```

**Files changed:** `src/modules/host/validators/property.ts`, `src/modules/host/actions/save-property-photo.ts`, `src/modules/host/components/PropertyPhotoUpload.tsx`

---

### FIND-002 (Medium) — FIXED: Stale propertyId in localStorage causes silent failure with no recovery

**Symptom:** If a draft property is deleted from the DB (admin cleanup, manual deletion) while the host's `propertyId` is still persisted in localStorage, the host re-enters step 5 with a stale ID. `ensureDraftCreated()` short-circuits because `propertyId` is set. All subsequent photo uploads return `PROPERTY_NOT_FOUND`. There was no user-visible recovery path — the only fix was manually clearing localStorage.

**Fix:** In `PhotoStep.useEffect`, handle the `NOT_FOUND` error from `getPropertyPhotos` by resetting `propertyId` to `null`. This causes `ensureDraftCreated()` to create a fresh draft on the next user interaction.

```ts
// PhotoStep.tsx
getPropertyPhotos(propertyId).then((result) => {
  if (!result.success) {
    if (result.error === "NOT_FOUND") setPropertyId(null);
    return;
  }
  // ... restore photos
});
```

Also updated `setPropertyId` prop type from `(id: string) => void` to `(id: string | null) => void`.

**Files changed:** `src/modules/host/components/steps/PhotoStep.tsx`

---

### FIND-003 (Low) — FIXED: `..` path segments bypass storagePath prefix check

**Symptom:** `save-property-photo.ts` used `data.storagePath.startsWith(expectedPrefix)` for path validation. A client could supply `property-photos/user1/prop1/../../other/file.jpg` which starts with the expected prefix and passes the check. Supabase/S3 storage does not resolve `..` as directory traversal (paths are opaque keys), so no cross-user file access was possible — but the check was logically weaker than intended and a corrupted DB record could be created.

**Fix:** Added explicit `..` rejection before the prefix check:

```ts
// save-property-photo.ts
if (data.storagePath.includes("..")) {
  logger.warn(
    { userId: user.id, storagePath: data.storagePath },
    "savePropertyPhoto: path traversal attempt"
  );
  return { success: false, error: "INVALID_STORAGE_PATH" };
}
```

**Files changed:** `src/modules/host/actions/save-property-photo.ts`

---

### FIND-004 (Low) — OPEN: No AbortController on getPropertyPhotos in PhotoStep

**Symptom:** `PhotoStep.useEffect` calls `getPropertyPhotos(propertyId).then(...)` with no cancellation. Rapid step 5 → 4 → 5 navigation can leave an in-flight request that calls `onPhotosChange` after a newer request has resolved. The `prev.length > 0 ? prev : restored` guard prevents overwriting in the common case, but a race between two responses arriving when photos is still empty could display stale data.

**Recommended fix:**

```ts
useEffect(() => {
  if (!propertyId) return;
  let cancelled = false;
  getPropertyPhotos(propertyId).then((result) => {
    if (cancelled || !result.success || result.photos.length === 0) return;
    // ... restore
  });
  return () => {
    cancelled = true;
  };
}, [propertyId, onPhotosChange]);
```

**Status:** Not yet fixed. Low probability race; no security impact.

---

### FIND-005 (Low) — OPEN: LocationPicker map rebuilds when onChange reference changes

**Symptom:** `LocationPicker.useEffect([onChange])` — Leaflet map is destroyed and rebuilt every time the `onChange` prop reference changes identity. Currently safe because `handleLocationChange` in `LocationStep` is wrapped in `useCallback([updateField])` and `updateField` in `PropertyForm` is `useCallback([])`. But this is three levels of implicit coupling — removing any `useCallback` in the chain causes the map to flicker and the host's location selection to be lost.

**Recommended fix:** Use a ref to decouple map init from `onChange`:

```ts
const onChangeRef = useRef(onChange);
useEffect(() => {
  onChangeRef.current = onChange;
});
// Map click handler: onChangeRef.current(lat, lng)
// Map init effect: deps = [] (run once only)
```

**Status:** Not yet fixed. No security impact; maintenance/fragility concern.

---

### FIND-006 (Info) — OPEN: ReviewStep Submit has no server action — property stays "draft" silently

**Symptom:** `ReviewStep.handleSubmit()` only calls `clearDraft()` and `router.push(...)`. No server action is called to change property status. The property remains in `draft` status in the DB permanently. The button label "Submit" implies to the host that the property is published.

**Note:** This is by design — admin approval flow is deferred to SP4. The UI feedback is the gap.

**Recommended fix (SP4):** Update button label to "Submit for Review" and show a confirmation message explaining the property will be reviewed before going live.

**Status:** Deferred to SP4 (admin approval workflow).

---

### FIND-007 (Info) — OPEN: getAmenities has no try/catch — DB error propagates to error boundary

**Symptom:** `getAmenities` is called in the server component page. If the DB is down, it throws unhandled, causing Next.js to render the nearest `error.tsx`. In production, no stack trace leaks. In development, the error page may expose DB details.

**Recommended fix:**

```ts
try {
  const rows = await db.select(...);
  // warn logic
  return rows;
} catch (err) {
  logger.error({ err }, "getAmenities: DB query failed");
  return [];
}
```

**Status:** Not yet fixed. No security impact in production.

---

### FIND-008 (Info) — OPEN: localStorage propertyId restored without UUID validation

**Symptom:** `PropertyForm.tsx` restores `propertyId` from localStorage with `as string` cast:

```ts
if (savedPropertyId) setPropertyId(savedPropertyId as string);
```

If localStorage is tampered (devtools), `propertyId` could be set to a non-string value. All downstream server actions validate it as UUID, so no security impact — but TypeScript safety is bypassed.

**Recommended fix:**

```ts
if (typeof savedPropertyId === "string" && z.string().uuid().safeParse(savedPropertyId).success) {
  setPropertyId(savedPropertyId);
}
```

**Status:** Not yet fixed. No security impact; type safety improvement.

---

### Test Coverage Gaps Identified

The following test cases are missing and should be added to close coverage gaps:

| Test file                       | Missing case                                                                |
| ------------------------------- | --------------------------------------------------------------------------- |
| `create-property-draft.test.ts` | HOST_PROFILE_NOT_FOUND — guest user (no host profile) calls action          |
| `create-property-draft.test.ts` | DB transaction failure — `db.transaction` throws → returns `DRAFT_FAILED`   |
| `photo-actions.test.ts`         | `savePropertyPhoto` INSERT_FAILED — `db.insert().returning()` returns `[]`  |
| `photo-actions.test.ts`         | `getPropertyPhotoSignedUrl` DB_ERROR — ownership check `db.select` throws   |
| `photo-actions.test.ts`         | `getPropertyPhotos` DB_ERROR — photos fetch throws after ownership succeeds |

---

## Round 5 — Public Bucket Migration (2026-04-21)

**Context:** `property-photos` Supabase Storage bucket changed from **private → public** so property photos can be displayed to unauthenticated guests browsing listings. Three files must be updated to stop using signed URLs and start using permanent public URLs instead.

**Security posture after change:**

- Ownership checks (DB JOIN `properties → hostProfiles → userId`) remain intact on all write/delete actions — no regression.
- Path traversal + prefix checks in `save-property-photo.ts` remain intact.
- READ access is now open to anyone with the URL (by design — guests must see photos).
- WRITE/DELETE still requires authenticated host who owns the property.

**Files to modify:**

| File                                               | Change                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `src/modules/host/actions/save-property-photo.ts`  | `/authenticated/` → `/public/` in derived URL                                                          |
| `src/modules/host/actions/get-property-photos.ts`  | Remove `createSignedUrls` call; remove `signedUrl` from `Photo` type; return `url` from DB directly    |
| `src/modules/host/components/steps/PhotoStep.tsx`  | Remove `PhotoWithUrl` type predicate + `.filter`; use `p.url` for `preview`                            |
| `src/modules/host/__tests__/photo-actions.test.ts` | Remove `createSignedUrlsMock`; delete `SIGNED_URL_FAILED` + `signedUrl: null` tests; update assertions |

---

### Task R5-1: Fix URL derivation in `save-property-photo.ts`

**Files:**

- Modify: `src/modules/host/actions/save-property-photo.ts:69`
- Modify: `src/modules/host/__tests__/photo-actions.test.ts` (URL assertion)

- [x] **Step 1: Update URL derivation**

In `save-property-photo.ts` line 69, change:

```ts
const derivedUrl = `${clientEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/authenticated/${data.storagePath}`;
```

to:

```ts
const derivedUrl = `${clientEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${data.storagePath}`;
```

- [x] **Step 2: Update test assertion**

In `photo-actions.test.ts`, find the `savePropertyPhoto` success test that asserts the URL. Change `/authenticated/` → `/public/` in the expected URL string.

- [x] **Step 3: Run tests**

```bash
pnpm test src/modules/host/__tests__/photo-actions.test.ts
```

Expected: savePropertyPhoto tests all pass.

- [x] **Step 4: Commit**

```bash
git add src/modules/host/actions/save-property-photo.ts src/modules/host/__tests__/photo-actions.test.ts
git commit -m "fix(host): derive public storage URL for property photos (bucket now public)"
```

---

### Task R5-2: Remove signed URL logic from `get-property-photos.ts`

**Files:**

- Modify: `src/modules/host/actions/get-property-photos.ts`
- Modify: `src/modules/host/__tests__/photo-actions.test.ts`

- [x] **Step 1: Rewrite `get-property-photos.ts`**

Replace the entire file with:

```ts
"use server";

import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/shared/db";
import { properties, propertyPhotos } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";

const uuidSchema = z.string().uuid();

type Photo = {
  id: string;
  storagePath: string;
  url: string;
  sortOrder: number;
};
type Result = { success: true; photos: Photo[] } | { success: false; error: string };

export async function getPropertyPhotos(propertyId: string): Promise<Result> {
  if (!uuidSchema.safeParse(propertyId).success)
    return { success: false, error: "INVALID_PROPERTY_ID" };

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return { success: false, error: "UNAUTHORIZED" };

  let owned: { id: string }[];
  try {
    owned = await db
      .select({ id: properties.id })
      .from(properties)
      .innerJoin(
        hostProfiles,
        and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
      )
      .where(eq(properties.id, propertyId));
  } catch (err) {
    logger.error(
      { err, userId: user.id, propertyId },
      "getPropertyPhotos: DB ownership check failed"
    );
    return { success: false, error: "DB_ERROR" };
  }
  if (owned.length === 0) return { success: false, error: "NOT_FOUND" };

  let rows: { id: string; storagePath: string; url: string; sortOrder: number }[];
  try {
    rows = await db
      .select({
        id: propertyPhotos.id,
        storagePath: propertyPhotos.storagePath,
        url: propertyPhotos.url,
        sortOrder: propertyPhotos.sortOrder,
      })
      .from(propertyPhotos)
      .where(eq(propertyPhotos.propertyId, propertyId))
      .orderBy(propertyPhotos.sortOrder);
  } catch (err) {
    logger.error({ err, userId: user.id, propertyId }, "getPropertyPhotos: DB photos fetch failed");
    return { success: false, error: "DB_ERROR" };
  }

  return { success: true, photos: rows };
}
```

- [x] **Step 2: Update `getPropertyPhotos` tests in `photo-actions.test.ts`**

Remove:

- `createSignedUrlsMock` variable and its setup in `beforeEach`
- `from: vi.fn().mockReturnValue({ createSignedUrls: createSignedUrlsMock })` from storage mock
- Test: `"returns SIGNED_URL_FAILED when createSignedUrls errors"`
- Test: `"returns signedUrl: null when createSignedUrls returns undefined for a path"`

Update success test `"returns photos with signedUrl on success"` → rename to `"returns photos with url on success"` and change assertion to:

```ts
expect(result).toEqual({
  success: true,
  photos: [
    {
      id: PHOTO_ROW.id,
      storagePath: PHOTO_ROW.storagePath,
      url: PHOTO_ROW.url,
      sortOrder: PHOTO_ROW.sortOrder,
    },
  ],
});
```

- [x] **Step 3: Run tests**

```bash
pnpm test src/modules/host/__tests__/photo-actions.test.ts
```

Expected: all getPropertyPhotos tests pass, no references to `createSignedUrls` remain.

- [x] **Step 4: Commit**

```bash
git add src/modules/host/actions/get-property-photos.ts src/modules/host/__tests__/photo-actions.test.ts
git commit -m "fix(host): remove signed URL logic from getPropertyPhotos — bucket is now public"
```

---

### Task R5-3: Update `PhotoStep.tsx` to use public URL for preview

**Files:**

- Modify: `src/modules/host/components/steps/PhotoStep.tsx`

- [x] **Step 1: Remove signed URL restore logic, use `url` directly**

Find the `useEffect` restore block. Replace:

```ts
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
```

with:

```ts
const restored: UploadedPhoto[] = result.photos.map((p) => ({
  id: p.id,
  dbId: p.id,
  preview: p.url, // public bucket — permanent URL, no TTL
  status: "done" as const,
  storagePath: p.storagePath,
  url: p.url,
  sortOrder: p.sortOrder,
}));
```

- [x] **Step 2: Run full test suite**

```bash
pnpm test
```

Expected: all 74 tests pass (minus the 2 removed signed URL tests = 72 tests).

- [x] **Step 3: Commit**

```bash
git add src/modules/host/components/steps/PhotoStep.tsx
git commit -m "fix(host): use public URL for restored photo preview in PhotoStep"
```

---

## Round 5 — Hotfix: storagePath bucket prefix bug (2026-04-21)

**Context:** After R5 was merged, photos still showed as broken images after page reload. Root cause: `storagePath` was constructed with `property-photos/` prefix (e.g. `property-photos/userId/propertyId/uuid.jpg`), which meant the file was stored at path `property-photos/userId/...` **inside** the `property-photos` bucket. The derived public URL omitted this extra `property-photos/` nesting — causing a path mismatch.

**Additionally:** Supabase Storage INSERT RLS policy checked `(storage.foldername(name))[2] = auth.uid()` (index 2 = userId when path was `property-photos/userId/...`). After removing the bucket prefix from storagePath, the userId is now at index 1 — so the policy also needed updating.

**Files modified:**

| File                                                        | Change                                                                                                                                         |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/modules/host/actions/get-property-photo-signed-url.ts` | storagePath: removed `property-photos/` prefix → `userId/propertyId/uuid.ext`                                                                  |
| `src/modules/host/actions/save-property-photo.ts`           | `expectedPrefix`: `property-photos/userId/propertyId/` → `userId/propertyId/`; `derivedUrl`: explicitly prepend `property-photos/` bucket name |
| `src/modules/host/__tests__/photo-actions.test.ts`          | Updated all storagePath fixtures to new format                                                                                                 |
| Supabase Dashboard (Storage RLS)                            | INSERT/DELETE policies: `(storage.foldername(name))[2]` → `[1]`; SELECT policies removed (redundant on public bucket)                          |

**Commits:**

- `fix(host): remove bucket name prefix from storagePath — fix broken public photo URLs`

**Test result:** 72/72 pass ✅

---

## Round 6 — Code Review Fixes (2026-04-21)

**Context:** PR #34 review by lead identified 2 critical issues and 1 major issue before merge into `feat/sub-project-3`.

| Finding | Severity | File                                                  | Fix                                                                                                              |
| ------- | -------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| CRIT-01 | Critical | `messages/en.json`, `messages/th.json`                | Added `common.yes` / `common.no` keys — missing keys caused next-intl runtime crash at ReviewStep                |
| CRIT-02 | Critical | `.gitignore`, `.playwright-mcp/`                      | Removed Playwright MCP debug artifacts from git tracking, added `.playwright-mcp/` to `.gitignore`               |
| MAJ-01  | Major    | `src/modules/host/components/PropertyPhotoUpload.tsx` | `deletePropertyPhoto()` was fire-and-forget — added `.then()` handler that reverts optimistic removal on failure |
| MAJ-02  | N/A      | —                                                     | Already resolved in R5 (`/authenticated/` → `/public/`) — reviewer saw pre-R5 code                               |

**Commits:**

- `fix(i18n): add common.yes / common.no keys — fixes ReviewStep runtime crash (CRIT-01)`
- `chore: remove playwright-mcp debug files, add to .gitignore (CRIT-02)`
- `fix(host): revert optimistic photo removal on deletePropertyPhoto failure (MAJ-01)`

**Test result:** 72/72 pass ✅
