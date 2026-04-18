# Create Property Form — Design Spec

**Date:** 2026-04-16
**Sprint:** SP3 Task 3
**Branch:** `feat/create-property` → PR into `feat/sub-project-3`
**Difficulty:** Hard
**Status:** Approved

---

## 1. Overview

Full property creation form for hosts. Covers basic info, bilingual content, PostGIS location, amenities (many-to-many), and photo upload to Supabase Storage.

**Approved approach:** Multi-step Wizard + Draft-first DB save (Approach B) + localStorage persistence + Parallel photo upload

---

## 2. Key Design Decisions

| Decision             | Choice                                             | Rationale                                              |
| -------------------- | -------------------------------------------------- | ------------------------------------------------------ |
| Form layout          | Multi-step wizard (6 steps)                        | UX ไม่ overwhelming, validate ทีละ step                |
| State management     | Draft-first DB save + localStorage                 | สอดคล้อง BLOCKER review notes, ข้อมูลไม่หายถ้า refresh |
| Photo upload         | Parallel (Promise.allSettled) + per-photo progress | fail ตัวเดียวไม่พังทั้งหมด                             |
| Storage bucket       | Private + signed read URLs                         | Draft photos ไม่รั่ว                                   |
| payment_policy scope | Property level (ไม่ใช่ room type)                  | UX ง่ายกว่า, schema ไม่ต้อง migrate, พอสำหรับ MVP      |
| Photo compression    | Client-side via browser-image-compression          | Strip EXIF, reduce size โดยไม่เปลี่ยน upload flow      |
| slug generation      | Server-side: slugify(en_name) + nanoid(6)          | Client ไม่สามารถ control slug ได้                      |
| BilingualInput       | Separate component (TH/EN tab switcher)            | Host-authored content ≠ i18n UI strings                |

---

## 3. Architecture Overview

### Data Flow

```
Steps 1-4:  React useState + localStorage (sync ทุก change, restore ตอน mount)
            ↓
Step 5:     createPropertyDraft()             ← Server Action
            → INSERT properties (status: draft)
            → UPDATE location (ST_MakePoint — same transaction)
            → INSERT property_translations (th + en)
            → INSERT property_amenities (batch)
            → INSERT audit_log
            → return { propertyId }
            ↓
            getPropertyPhotoSignedUrl(propertyId, mimeType, fileSizeBytes)
            → server validates: size, MIME, max 20 photos, rate limit
            → generates: property-photos/{userId}/{propertyId}/{uuid}.ext
            → returns signed upload URL (1hr TTL)
            ↓
            Client: browser-image-compression (EXIF strip) → PUT Supabase Storage
            savePropertyPhoto(propertyId, storagePath, url, sortOrder)
            ↓
Step 6:     Review → "Submit for Review"
            → status ยังเป็น "draft" (admin approve ใน SP4)
            → revalidatePath("/properties")
            → redirect /properties
            → clear localStorage
```

### Module Structure

```
src/modules/host/
├── actions/
│   ├── create-property-draft.ts
│   ├── get-property-photo-signed-url.ts
│   └── save-property-photo.ts
├── queries/
│   ├── get-amenities.ts
│   └── get-host-profile-or-throw.ts
├── components/
│   ├── PropertyForm.tsx                 (use client — wizard shell)
│   ├── steps/
│   │   ├── BasicInfoStep.tsx
│   │   ├── BilingualContentStep.tsx
│   │   ├── LocationStep.tsx
│   │   ├── AmenitiesStep.tsx
│   │   ├── PhotoStep.tsx
│   │   └── ReviewStep.tsx
│   ├── LocationPicker.tsx               (use client, dynamic ssr:false)
│   ├── AmenitiesPicker.tsx
│   └── PropertyPhotoUpload.tsx
├── validators/
│   └── property.ts
└── index.ts

src/shared/components/
└── BilingualInput.tsx                   (use client — TH/EN tab switcher)

app/[locale]/(host)/properties/new/
└── page.tsx                             (Server Component — auth + amenities fetch)
```

---

## 4. Wizard Steps

### Step 1: Basic Info

```
Fields:
  type                → Select: hotel | resort | condo | rental_house
  booking_mode        → Radio: instant | request
  payment_policy      → Radio: full_upfront | deposit | monthly
  cancellation_policy → Select: flexible | moderate | strict | non_refundable
  pet_friendly        → Toggle: boolean

Property Type Descriptions:
  hotel        → โรงแรม (multiple room types, reception, housekeeping)
  resort       → รีสอร์ท (leisure facilities, pool, spa)
  condo        → คอนโดมิเนียม (self-catering, long-stay)
  rental_house → บ้านเช่า (standalone house)

Booking Mode:
  instant → จองได้ทันที ไม่ต้องรอ host อนุมัติ
  request → host ต้องกด approve ก่อน

Payment Policy:
  full_upfront → จ่ายเต็มตอนจอง
  deposit      → deposit ก่อน ส่วนที่เหลือจ่าย check-in
  monthly      → ผ่อนรายเดือน (long-stay)

Cancellation Policy:
  flexible       → คืนเงินเต็ม ถ้ายกเลิกล่วงหน้า 24hr
  moderate       → คืน 50% ถ้ายกเลิกล่วงหน้า 5 วัน
  strict         → คืน 50% ถ้ายกเลิกล่วงหน้า 14 วัน
  non_refundable → ไม่คืนเงินทุกกรณี
```

### Step 2: Bilingual Content

```
ทุก field ผ่าน <BilingualInput> (TH tab + EN tab):
  name        → required, min 1 char
  description → required, min 1 char (textarea)
  address     → required, min 1 char
  city        → required, min 1 char
  province    → required, min 1 char

BilingualInput คือ component ที่ให้ host พิมพ์ content 2 ภาษา
ไม่ใช่ i18n (ไม่ได้เก็บใน messages/*.json)
เก็บลง property_translations table (locale='th' และ locale='en')
```

### Step 3: Location

```
UI:
  - Leaflet map picker (dynamic import, ssr: false — BLOCKER ถ้าไม่ทำ SSR crash)
  - Click map → set lat/lng อัตโนมัติ
  - lat/lng input fields (fallback + manual input)

Validation:
  latitude  → z.coerce.number().min(-90).max(90)   ← coerce เพราะ formData = string
  longitude → z.coerce.number().min(-180).max(180)
  (soft warning ถ้าอยู่นอก Thailand bounds: lat 5-21, lng 97-106)

CSP Fix (B-02):
  ต้องเพิ่ม https://*.tile.openstreetmap.org ใน img-src และ connect-src ของ next.config.ts
```

### Step 4: Amenities

```
UI:
  - Checkbox grid (3-4 columns)
  - icon + ชื่อ locale-aware (จาก amenity_translations)
  - amenities โหลดตอน page load (Server Component fetch → prop)

Validation:
  amenityIds → z.array(z.string().uuid())  ← empty array valid
```

### Step 5: Photos (หลังจาก createPropertyDraft สำเร็จ)

```
UI:
  - Drag & drop + click to select (input multiple)
  - Client-side preview: URL.createObjectURL ทันที
  - browser-image-compression: strip EXIF + resize ก่อน upload
  - Parallel upload: Promise.allSettled (แต่ละรูปอิสระ)
  - Per-photo progress state (NR-22):
      type UploadedPhoto = {
        file: File
        preview: string
        status: "pending" | "uploading" | "done" | "error"
        storagePath?: string
        url?: string
        error?: string
        sortOrder: number
      }
  - Retry เฉพาะรูปที่ error
  - Drag reorder → update sortOrder
  - Max 20 รูปต่อ property

Upload Flow ต่อรูป:
  1. client validates: size < 10MB, MIME ∈ [jpeg, png, webp]
  2. browser-image-compression (strip EXIF)
  3. getPropertyPhotoSignedUrl(propertyId, mimeType, fileSizeBytes)
  4. PUT → signed URL (Supabase Storage, bypass server)
  5. savePropertyPhoto(propertyId, storagePath, publicUrl, sortOrder)
```

### Step 6: Review + Submit

```
แสดง summary:
  - Basic info (type badge, policies)
  - Property name + description (TH + EN)
  - Address, City, Province (TH + EN)
  - Location (Leaflet mini-map หรือ lat/lng text)
  - Amenities (icon grid)
  - Photos (thumbnail strip)

กด "Submit for Review":
  - status ยังเป็น "draft" (admin approve → active ใน SP4 Edit Property)
  - revalidatePath("/properties")
  - redirect → /properties
  - localStorage.removeItem("property-draft-form")
```

---

## 5. Zod Schemas (`src/modules/host/validators/property.ts`)

```ts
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
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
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
```

---

## 6. Server Actions

### `create-property-draft.ts`

```
Pattern: "use server"
Return: { success: true; propertyId: string } | { success: false; fieldErrors: Record<string, string[]> }

Steps:
  1. supabase.auth.getUser()                  → Unauthorized ถ้าไม่ login
  2. createPropertyDraftSchema.safeParse(raw) → return fieldErrors ถ้า invalid
  3. getHostProfileOrThrow(user.id)           → ได้ hostProfileId (ไม่ใช่ user.id!)
  4. verifyAmenityIds(amenityIds)             → COUNT(*) WHERE id IN (...) ก่อน tx
  5. generateSlug(en_name)                   → slugify + nanoid(6)
  6. db.transaction():
       INSERT properties { hostId: hostProfileId, slug, type, status: 'draft', ... }
       → propertyId
       UPDATE SET location = ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
         (ต้องอยู่ใน tx เดียวกัน — BLOCKER DB-07)
       INSERT property_translations [th row, en row]
       INSERT property_amenities (batch, ถ้ามี)
       INSERT audit_log { entityType: 'property', action: 'property.created', ... }
  7. revalidatePath("/en/properties", "page")   ← revalidate TH locale
     revalidatePath("/th/properties", "page")   ← revalidate EN locale
     (route groups like (host) are NOT in the URL — regex pattern not supported)
  8. return { success: true, propertyId }
```

### `get-property-photo-signed-url.ts`

```
Return: { success: true; signedUrl: string; storagePath: string } | { success: false; error: string }

Security checks:
  1. getUser()
  2. verify property.host_id → host_profiles.user_id = user.id  (IDOR)
  3. fileSizeBytes > 10MB → reject (client-reported, validated again server-side)
  4. mimeType ∉ allowed → reject (client-reported)
  5. COUNT existing photos ≥ 20 → reject (V-04)
  6. rateLimit(userId, "upload") → max 20 req / 5min (B-03)

Note: magic bytes check (file-type) ทำได้ที่ client-side ก่อน request signed URL
(browser FileReader API) — server ไม่มี raw file bytes เพราะ client upload ตรงไป
Supabase Storage. Client-side check ป้องกัน accidental misuse ได้ แต่ไม่ป้องกัน
attacker ที่ตั้งใจ bypass — รับความเสี่ยงนี้ใน SP3, defer server-side sharp re-encode
(ผ่าน Supabase transform หรือ Edge Function) ไป SP4

Filename generation (V-02 — never use client filename):
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[mimeType]
  const storagePath = `property-photos/${user.id}/${propertyId}/${crypto.randomUUID()}.${ext}`
  → supabase.storage.from("property-photos").createSignedUploadUrl(storagePath, { expiresIn: 3600 })
```

### `save-property-photo.ts`

```
Security checks:
  1. getUser()
  2. verify property.host_id → host_profiles.user_id = user.id  (IDOR)
  3. storagePath.startsWith(`property-photos/${user.id}/${propertyId}/`)  (BLOCKER V-31)
  4. INSERT property_photos { propertyId, storagePath, url, thumbnailUrl: url, sortOrder }
     (thumbnailUrl = url ในตอนนี้ — thumbnail generation defer SP4)
```

### `get-host-profile-or-throw.ts` (query helper)

```
export async function getHostProfileOrThrow(userId: string): Promise<{ id: string }>
  → SELECT id FROM host_profiles WHERE user_id = userId
  → throw new Error("HOST_PROFILE_NOT_FOUND") ถ้าไม่เจอ
  → ใช้ใน ทุก server action ที่ต้องการ host_profiles.id (NR-10)
```

---

## 7. Security Checklist

### BLOCKERs (ต้องทำ ไม่มีข้อยกเว้น)

- [x] Leaflet: `dynamic(() => import('./LocationPicker'), { ssr: false })` — ป้องกัน SSR crash
- [x] Signed URL ออกหลังจากมี `propertyId` เท่านั้น — draft สร้างก่อน step 5
- [x] `storagePath` verify prefix `property-photos/{userId}/{propertyId}/` ใน `savePropertyPhoto`
- [x] `ST_MakePoint` UPDATE อยู่ใน `db.transaction()` เดียวกับ INSERT (DB-07)
- [x] `.safeParse()` + return `fieldErrors` ทุก action (ไม่ throw ZodError → 500)

### Critical

- [x] `getHostProfileOrThrow()` ทุก action — `host_id = host_profiles.id` ไม่ใช่ `user.id`
- [x] `z.coerce.number()` สำหรับ latitude/longitude (formData returns string)
- [x] Verify amenity IDs ใน DB ก่อน transaction (ป้องกัน FK timing oracle)
- [x] Filename server-generated เท่านั้น: `uuid.ext` (V-02 — ป้องกัน path traversal)
- [x] magic bytes check client-side ด้วย FileReader API ก่อน request signed URL
      (server-side sharp re-encode defer SP4 — direct upload flow ไม่มี raw bytes บน server)
- [x] Max 20 photos per property (V-04 — ป้องกัน Storage cost DoS)
- [x] Rate limit upload: 20 req / 5min ต่อ user (B-03)
- [x] EXIF strip ด้วย `browser-image-compression` client-side (V-22)

### Pre-SP3 Blockers (แก้ก่อนเริ่ม)

- [x] B-01: `proxy.ts` role enforcement (host role check)
- [x] B-02: CSP เพิ่ม `https://*.tile.openstreetmap.org` ใน `img-src` + `connect-src`
- [x] B-03: Upload rate limit key ใน `getRateLimitKey()` + inside server action
- [x] B-04: HSTS header ใน `next.config.ts`

---

## 8. i18n Keys

```json
// messages/en.json — เพิ่ม ใต้ "host"
{
  "host": {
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
          "flexible": "Flexible — Full refund if cancelled 24hrs before",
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
      "errors": {
        "generic": "Something went wrong. Please try again.",
        "hostProfileNotFound": "Host profile not found. Please complete the become-host flow.",
        "maxPhotos": "Maximum 20 photos allowed per property.",
        "fileTooLarge": "File must be under 10MB.",
        "invalidFileType": "Only JPEG, PNG, and WebP images are allowed.",
        "locationRequired": "Please select a location on the map.",
        "draftFailed": "Failed to save property. Please try again.",
        "uploadFailed": "Photo upload failed. Please retry."
      }
    }
  }
}
```

---

## 9. Sub-PR Split

| Sub-PR | Branch                    | Scope                                                        | Files                                                                                                                                                                                                          |
| ------ | ------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **3a** | `feat/create-property-3a` | Form shell + basic fields + server action (ไม่มี map/photos) | `property.ts`, `create-property-draft.ts`, `get-host-profile-or-throw.ts`, `PropertyForm.tsx`, `BasicInfoStep.tsx`, `BilingualContentStep.tsx`, `ReviewStep.tsx`, `BilingualInput.tsx`, `page.tsx`, `index.ts` |
| **3b** | `feat/create-property-3b` | Leaflet map integration                                      | `LocationPicker.tsx`, `LocationStep.tsx`                                                                                                                                                                       |
| **3c** | `feat/create-property-3c` | Amenities picker                                             | `get-amenities.ts`, `AmenitiesPicker.tsx`, `AmenitiesStep.tsx`                                                                                                                                                 |
| **3d** | `feat/create-property-3d` | Photo upload flow                                            | `get-property-photo-signed-url.ts`, `save-property-photo.ts`, `PropertyPhotoUpload.tsx`, `PhotoStep.tsx`                                                                                                       |

PRs: 3a → 3b → 3c → 3d แต่ละตัว PR เข้า `feat/create-property` แล้วค่อย PR เข้า `feat/sub-project-3`

---

## 10. Acceptance Criteria

- [ ] Property created with correct `host_id` (from `host_profiles.id`, not `user.id`)
- [ ] Both `th` and `en` rows inserted into `property_translations`
- [ ] Amenities saved correctly in `property_amenities`
- [ ] Location stored as PostGIS `GEOGRAPHY(POINT, 4326)` (not plain text)
- [ ] Slug generated server-side: `slugify(en_name)-nanoid(6)`
- [ ] Photos uploaded to private Supabase Storage `property-photos` bucket
- [ ] Photo public URL stored in `property_photos.url`
- [ ] File upload rejects > 10MB server-side
- [ ] File upload rejects non-image MIME types via magic bytes check
- [ ] `storage_path` prefix verified server-side before DB insert
- [ ] Max 20 photos enforced server-side
- [ ] EXIF data stripped from uploaded photos
- [ ] Form state persists in localStorage (survives refresh on steps 1-4)
- [ ] Parallel photo upload with per-photo progress UI
- [ ] LocationPicker wrapped with `dynamic({ ssr: false })` (no SSR crash)
- [ ] All visible strings use i18n keys (no hardcoded text)
- [ ] `revalidatePath` called after successful draft creation
- [ ] Audit log inserted on property creation
- [ ] `pnpm build` passes with no TypeScript errors

---

## 11. Out of Scope (SP3)

- Status transition `draft → pending_review` — ทำใน SP4 Edit Property
- Thumbnail generation via sharp — thumbnailUrl = url ไปก่อน
- Server-side image resize — defer SP4
- Slug editing by host — server-generated only ใน SP3
- RLS policies — Task 7 (Sprint 4)
